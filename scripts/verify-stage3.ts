/**
 * Stage 3 性能优化 + 移动端体验 · 自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 合批缓存：命中 / 未命中 / invalidate 失效 / dispose 释放语义
 * 2. LOD 分级：距离阈值切换、级别不重复触发、策略切换强制重评级
 * 3. 移动端降配：LOD 阈值收紧、草叶密度与预算削减
 * 4. 触摸手势状态机：单指拖动≠捏合、双指捏合缩放、单击/双击识别
 * 5. 集成：确定性随机源下 scatterVegetation 注册 LOD + 同种子构建命中缓存
 * 6. 性能烟测（宽松阈值，防抖动）
 *
 * 运行：npm run verify:stage3
 */

import * as THREE from 'three';
import {
  batchByMaterial, batchWithVertexColor,
  getBatchCacheStats, resetBatchCacheStats, invalidateBatchCache, disposeBatchCache,
} from '../src/game/environment/BatchUtils';
import {
  LODManager, makeLodItem, computeLODTier, resolveLODPolicy,
  grassVisibleFraction, grassBladeBudget, resetLODManager, getLODManager,
  DESKTOP_LOD_POLICY, MOBILE_LOD_POLICY,
} from '../src/game/environment/LODManager';
import {
  scatterVegetation, createGrassChunks,
} from '../src/game/environment/Vegetation';
import { TouchGestureRecognizer, GestureConfig } from '../src/engine/TouchGestures';

// ===== 确定性随机源（mulberry32），保证验证可复现 =====
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(0xB0DE1);

let failures = 0;
let checks = 0;

function check(name: string, cond: boolean, detail = ''): void {
  checks++;
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n[${title}]`);
}

function eq(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

// ===== 测试容器构造 =====
function makeContainer(count: number, mats: THREE.Material[], offset = 0): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats[i % mats.length]);
    mesh.position.set(i * 3 + offset, 0, (i % 4) * 2);
    g.add(mesh);
  }
  return g;
}

function countEvents(events: Array<{ type: string }>, type: string): number {
  return events.filter((e) => e.type === type).length;
}

// ============================================================
// 1. 合批缓存（batchByMaterial）
// ============================================================
section('合批缓存（batchByMaterial）');
disposeBatchCache();
resetBatchCacheStats();
const matA = new THREE.MeshStandardMaterial({ color: 0xff0000 });
const matB = new THREE.MeshStandardMaterial({ color: 0x00ff00 });

const c1 = makeContainer(6, [matA, matB]);
const r1 = batchByMaterial(c1, { cacheKey: 'test:static' });
let stats = getBatchCacheStats();
check('首次构建为缓存未命中', stats.misses === 1 && stats.hits === 0, JSON.stringify(stats));
check('首次构建执行合并', stats.merges === 2, `merges=${stats.merges}`);
check('输出按材质合并（2 个网格）', r1.children.length === 2, `children=${r1.children.length}`);
const g1a = (r1.children[0] as THREE.Mesh).geometry;
const g1b = (r1.children[1] as THREE.Mesh).geometry;

// 命中：同键重复构建
let disposedOnHit = 0;
const c2 = makeContainer(6, [matA, matB]);
for (const child of c2.children) {
  (child as THREE.Mesh).geometry.addEventListener('dispose', () => disposedOnHit++);
}
const r2 = batchByMaterial(c2, { cacheKey: 'test:static' });
stats = getBatchCacheStats();
check('同键二次构建命中缓存', stats.hits === 1 && stats.misses === 1, JSON.stringify(stats));
check('命中后 merges 不增加', stats.merges === 2, `merges=${stats.merges}`);
check('命中复用已合并几何体（同一 BufferGeometry）',
  (r2.children[0] as THREE.Mesh).geometry === g1a && (r2.children[1] as THREE.Mesh).geometry === g1b);
check('命中输出沿用缓存材质',
  (r2.children[0] as THREE.Mesh).material === matA && (r2.children[1] as THREE.Mesh).material === matB);
check('命中时释放本次源几何体（6 个）', disposedOnHit === 6, `disposed=${disposedOnHit}`);

// 不同键不互相命中
const c3 = makeContainer(6, [matA, matB]);
batchByMaterial(c3, { cacheKey: 'test:other' });
stats = getBatchCacheStats();
check('不同 cacheKey 不互相命中', stats.misses === 2 && stats.hits === 1, JSON.stringify(stats));

// invalidate：单键失效后重新合并
invalidateBatchCache('test:static');
const c4 = makeContainer(6, [matA, matB]);
const r4 = batchByMaterial(c4, { cacheKey: 'test:static' });
stats = getBatchCacheStats();
check('invalidate 后重新合并（misses/merges 增加）',
  stats.misses === 3 && stats.merges === 6, JSON.stringify(stats));
check('失效后输出为新几何体', (r4.children[0] as THREE.Mesh).geometry !== g1a);
check('条目数正确（test:static + test:other）', stats.entries === 2, `entries=${stats.entries}`);

// skip 对象在命中路径保留
const keepGeo = new THREE.BoxGeometry(1, 1, 1);
let keepDisposed = 0;
keepGeo.addEventListener('dispose', () => keepDisposed++);
const keep = new THREE.Mesh(keepGeo, matB);
keep.userData.batchSkip = true;
keep.position.set(7, 0, 3);
const c5 = makeContainer(4, [matA]);
c5.add(keep);
const r5 = batchByMaterial(c5, { cacheKey: 'test:skip' });
check('未命中输出保留 skip 对象', r5.children.includes(keep));

const keep2Geo = new THREE.BoxGeometry(1, 1, 1);
let keep2Disposed = 0;
keep2Geo.addEventListener('dispose', () => keep2Disposed++);
const keep2 = new THREE.Mesh(keep2Geo, matB);
keep2.userData.batchSkip = true;
keep2.position.set(7, 0, 3);
const c6 = makeContainer(4, [matA]);
c6.add(keep2);
const r6 = batchByMaterial(c6, { cacheKey: 'test:skip' });
check('命中输出保留 skip 对象', r6.children.includes(keep2));
check('skip 对象几何体未被释放', keep2Disposed === 0 && keepDisposed === 0);

// invalidate 全量 + dispose 释放
invalidateBatchCache();
stats = getBatchCacheStats();
check('无参 invalidate 清空全部条目', stats.entries === 0, `entries=${stats.entries}`);

const c7 = makeContainer(4, [matA]);
const r7 = batchByMaterial(c7, { cacheKey: 'test:dispose' });
const cachedGeo = (r7.children[0] as THREE.Mesh).geometry;
let cachedDisposed = 0;
cachedGeo.addEventListener('dispose', () => cachedDisposed++);
disposeBatchCache();
stats = getBatchCacheStats();
check('disposeBatchCache 释放缓存几何体', cachedDisposed === 1);
check('disposeBatchCache 清空条目', stats.entries === 0, `entries=${stats.entries}`);

// ============================================================
// 2. 合批缓存（batchWithVertexColor）
// ============================================================
section('合批缓存（batchWithVertexColor）');
resetBatchCacheStats();
const colorMat = new THREE.MeshStandardMaterial({ vertexColors: true });
const vc1 = makeContainer(3, [matA]);
const vr1 = batchWithVertexColor(vc1, colorMat, { cacheKey: 'test:color' });
stats = getBatchCacheStats();
check('顶点色合批首次未命中', stats.misses === 1 && stats.hits === 0, JSON.stringify(stats));
const vg1 = (vr1.children[0] as THREE.Mesh).geometry;

const vc2 = makeContainer(3, [matA]);
const vr2 = batchWithVertexColor(vc2, colorMat, { cacheKey: 'test:color' });
stats = getBatchCacheStats();
check('顶点色合批二次构建命中', stats.hits === 1 && stats.misses === 1, JSON.stringify(stats));
check('顶点色命中复用几何体', (vr2.children[0] as THREE.Mesh).geometry === vg1);
check('顶点色命中输出使用调用方材质', (vr2.children[0] as THREE.Mesh).material === colorMat);
check('顶点色命中后 merges 不增加', stats.merges === 1, `merges=${stats.merges}`);
invalidateBatchCache('test:color');

// ============================================================
// 3. LOD 距离阈值与切换
// ============================================================
section('LOD 距离阈值与切换');
const desktop = resolveLODPolicy(false);
const mobile = resolveLODPolicy(true);
check('桌面 LOD 阈值', desktop.fullDistance === DESKTOP_LOD_POLICY.fullDistance
  && desktop.simplifiedDistance === DESKTOP_LOD_POLICY.simplifiedDistance);
check('移动端阈值严格更近（自动降级）',
  mobile.fullDistance < desktop.fullDistance && mobile.simplifiedDistance < desktop.simplifiedDistance);
check('tier 边界：距离 = fullDistance → 完整', computeLODTier(desktop.fullDistance, desktop) === 0);
check('略超 fullDistance → 简化', computeLODTier(desktop.fullDistance + 0.01, desktop) === 1);
check('距离 = simplifiedDistance → 简化', computeLODTier(desktop.simplifiedDistance, desktop) === 1);
check('略超 simplifiedDistance → 隐藏', computeLODTier(desktop.simplifiedDistance + 0.01, desktop) === 2);
check('零距离 → 完整', computeLODTier(0, desktop) === 0);

const tiers: number[] = [];
const item = makeLodItem(0, 0, 100, (t) => tiers.push(t));
const mgr = new LODManager(desktop);
mgr.add(item);
check('update 返回切换条目数', mgr.update(0, 0, 0) === 1);
check('中距离切换到简化网格', tiers.length === 1 && tiers[0] === 1, JSON.stringify(tiers));
check('级别未变不重复触发 setTier', mgr.update(0, 0, 0) === 0 && tiers.length === 1);
mgr.update(0, 0, 50);
check('靠近后切换回完整网格', tiers.length === 2 && tiers[1] === 0, JSON.stringify(tiers));
mgr.update(0, 0, 250);
check('拉远后切换到隐藏', tiers.length === 3 && tiers[2] === 2, JSON.stringify(tiers));
const lodStats = mgr.getStats();
check('LOD 统计计数正确', lodStats.changes === 3 && lodStats.hidden === 1 && lodStats.full === 0
  && lodStats.simplified === 0, JSON.stringify(lodStats));
mgr.remove(item);
check('remove 后条目移除', mgr.size() === 0 && mgr.update(0, 0, 0) === 0 && tiers.length === 3);

// setPolicy 强制重新评级
const tiers2: number[] = [];
const mgr2 = new LODManager(desktop);
mgr2.add(makeLodItem(0, 0, 100, (t) => tiers2.push(t)));
mgr2.update(0, 0, 0);
check('切换策略前为简化级', tiers2.length === 1 && tiers2[0] === 1);
mgr2.setPolicy(mobile);
check('切换策略后强制重新评级', mgr2.update(0, 0, 0) === 1 && tiers2[1] === 2, JSON.stringify(tiers2));
check('getPolicy 返回当前策略', mgr2.getPolicy().fullDistance === MOBILE_LOD_POLICY.fullDistance);

// ============================================================
// 4. 移动端降配生效
// ============================================================
section('移动端降配生效');
const mDesk = new LODManager(desktop);
mDesk.add(makeLodItem(0, 0, 50, () => {}));
mDesk.update(0, 0, 0);
check('桌面 50 距离保持完整网格', mDesk.getStats().full === 1);
const mMob = new LODManager(mobile);
mMob.add(makeLodItem(0, 0, 50, () => {}));
mMob.update(0, 0, 0);
check('移动端同距离提前降级为简化', mMob.getStats().simplified === 1, JSON.stringify(mMob.getStats()));

check('近距草叶密度完整', grassVisibleFraction(0, false) === 1 && grassVisibleFraction(0, true) === 1);
check('中距草叶密度削减（桌面 55%）', eq(grassVisibleFraction(1, false), 0.55));
check('移动端草叶削减更激进', grassVisibleFraction(1, true) < grassVisibleFraction(1, false));
check('远距草叶隐藏', grassVisibleFraction(2, false) === 0 && grassVisibleFraction(2, true) === 0);
check('移动端草叶预算更低', grassBladeBudget(true) < grassBladeBudget(false));
check('草叶预算与既有降配一致', grassBladeBudget(false) === 4200 && grassBladeBudget(true) === 2200);

const flatHeight = (): number => 0.5;
const chunksDesk = createGrassChunks(flatHeight, 184, false);
const chunksMob = createGrassChunks(flatHeight, 184, true);
const totalDesk = chunksDesk.reduce((sum, c) => sum + c.baseCount, 0);
const totalMob = chunksMob.reduce((sum, c) => sum + c.baseCount, 0);
check('草丛按区块拆分（≥ 2 块）', chunksDesk.length >= 2, `chunks=${chunksDesk.length}`);
check('桌面草叶总量 = 预算', totalDesk === grassBladeBudget(false), `total=${totalDesk}`);
check('移动端草叶总量 = 降配预算', totalMob === grassBladeBudget(true), `total=${totalMob}`);

// ============================================================
// 5. 触摸手势状态机
// ============================================================
section('触摸手势状态机');
interface GestureEvent { type: string; dx?: number; dy?: number; delta?: number; }
function makeGestureRecorder(config?: Partial<GestureConfig>) {
  const events: GestureEvent[] = [];
  const rec = new TouchGestureRecognizer({
    onLook: (dx, dy) => events.push({ type: 'look', dx, dy }),
    onZoom: (delta) => events.push({ type: 'zoom', delta }),
    onDoubleTap: () => events.push({ type: 'doubleTap' }),
    onTap: () => events.push({ type: 'tap' }),
  }, config);
  return { rec, events };
}

// 单指拖动 ≠ 捏合
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 100, 100, 0);
  rec.pointerMove(1, 120, 110, 30);
  rec.pointerMove(1, 140, 130, 60);
  rec.pointerUp(1, 140, 130, 90);
  check('单指拖动产生视角增量', countEvents(events, 'look') === 2, JSON.stringify(events));
  check('单指拖动 ≠ 捏合（无 zoom 事件）', countEvents(events, 'zoom') === 0);
  check('拖动结束不误判点击', countEvents(events, 'tap') === 0 && countEvents(events, 'doubleTap') === 0);
  const looks = events.filter((e) => e.type === 'look');
  check('视角增量数值正确', looks[0].dx === 20 && looks[0].dy === 10 && looks[1].dx === 20 && looks[1].dy === 20);
}

// 双指捏合缩放
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 100, 100, 0);
  check('单指时 isDragging', rec.isDragging() && !rec.isPinching());
  rec.pointerDown(2, 200, 100, 50);
  check('双指落下进入捏合', rec.isPinching() && !rec.isDragging());
  rec.pointerMove(2, 220, 100, 80);   // 跨度 100 → 120
  rec.pointerMove(2, 190, 100, 110);  // 跨度 120 → 90
  const zooms = events.filter((e) => e.type === 'zoom');
  check('捏合产生 zoom 事件', zooms.length === 2, JSON.stringify(events));
  check('张开为正 / 收拢为负', eq(zooms[0].delta ?? 0, 20) && eq(zooms[1].delta ?? 0, -30));
  check('捏合期间抑制视角拖动', countEvents(events, 'look') === 0);
  rec.pointerUp(2, 190, 100, 140);
  check('抬起一指后退出捏合', !rec.isPinching());
  rec.pointerUp(1, 100, 100, 170);
  check('捏合全程不误判点击', countEvents(events, 'tap') === 0 && countEvents(events, 'doubleTap') === 0);
}

// 捏合后剩余手指无跳变
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 100, 100, 0);
  rec.pointerDown(2, 200, 100, 50);
  rec.pointerMove(2, 250, 100, 80);
  rec.pointerUp(2, 250, 100, 110);
  rec.pointerMove(1, 110, 105, 140);  // 捏合结束后剩余手指小幅移动
  rec.pointerUp(1, 110, 105, 170);
  const looks = events.filter((e) => e.type === 'look');
  check('捏合后剩余手指拖动无跳变',
    looks.length === 1 && Math.abs(looks[0].dx ?? 999) <= 20 && Math.abs(looks[0].dy ?? 999) <= 20,
    JSON.stringify(events));
  check('捏合参与指不误判 tap', countEvents(events, 'tap') === 0 && countEvents(events, 'doubleTap') === 0);
}

// 单击 / 双击
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 50, 50, 1000);
  rec.pointerUp(1, 50, 50, 1100);
  check('单击产生 tap', countEvents(events, 'tap') === 1);
  check('单击不触发双击', countEvents(events, 'doubleTap') === 0);
  rec.pointerDown(1, 52, 51, 1200);
  rec.pointerUp(1, 52, 51, 1280);
  check('快速双击恰好触发一次 doubleTap', countEvents(events, 'doubleTap') === 1, JSON.stringify(events));
  check('双击中的第二击不追加 tap', countEvents(events, 'tap') === 1);
  rec.pointerDown(1, 52, 51, 5000);
  rec.pointerUp(1, 52, 51, 5080);
  check('第三击为新 tap（不与第二击配对）',
    countEvents(events, 'tap') === 2 && countEvents(events, 'doubleTap') === 1);
}

// 双击判定阈值
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 0, 0, 0);
  rec.pointerUp(1, 0, 0, 80);
  rec.pointerDown(1, 0, 0, 1000);
  rec.pointerUp(1, 0, 0, 1080);
  check('间隔过长不判双击', countEvents(events, 'doubleTap') === 0 && countEvents(events, 'tap') === 2);
}
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 0, 0, 0);
  rec.pointerUp(1, 0, 0, 80);
  rec.pointerDown(1, 200, 200, 150);
  rec.pointerUp(1, 200, 200, 230);
  check('落点距离过远不判双击', countEvents(events, 'doubleTap') === 0 && countEvents(events, 'tap') === 2);
}

// 拖动松开不判 tap
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 0, 0, 0);
  rec.pointerMove(1, 80, 0, 50);
  rec.pointerUp(1, 80, 0, 100);
  check('拖动松开不误判 tap', countEvents(events, 'tap') === 0 && countEvents(events, 'doubleTap') === 0);
  check('拖动仍有视角增量', countEvents(events, 'look') === 1);
}

// 捏合中取消
{
  const { rec, events } = makeGestureRecorder();
  rec.pointerDown(1, 100, 100, 0);
  rec.pointerDown(2, 200, 100, 50);
  rec.pointerCancel(1);
  check('取消后状态干净', !rec.isPinching() && rec.activeCount() === 1);
  rec.pointerUp(2, 200, 100, 100);
  check('取消/抬起不误判点击', countEvents(events, 'tap') === 0 && countEvents(events, 'doubleTap') === 0);
}

// ============================================================
// 6. 集成：scatterVegetation（确定性随机源）
// ============================================================
section('集成：植被 LOD 注册与合批缓存');
disposeBatchCache();
resetBatchCacheStats();
resetLODManager(resolveLODPolicy(false));
const scene = new THREE.Scene();
const handle = scatterVegetation(scene, flatHeight, 99);
const lod = getLODManager();
check('植被构建注册 LOD 条目（树木/草丛分块）', lod.size() > 0, `size=${lod.size()}`);
check('植被组已加入场景', scene.children.includes(handle.group));

lod.update(0, 5, 0);
const near = lod.getStats();
check('近景存在完整网格级别条目', near.full > 0, JSON.stringify(near));
lod.update(0, 5, 400);
const far = lod.getStats();
check('相机拉远后全部隐藏', far.hidden === lod.size() && far.full === 0, JSON.stringify(far));
check('拉远/拉近发生级别切换', far.changes >= lod.size(), `changes=${far.changes}`);

let before = getBatchCacheStats();
const scene2 = new THREE.Scene();
scatterVegetation(scene2, flatHeight, 99);
let after = getBatchCacheStats();
check('同种子二次构建命中合批缓存', after.hits >= before.hits + 3, JSON.stringify({ before, after }));
check('命中后不再执行合并', after.merges === before.merges, `before=${before.merges} after=${after.merges}`);

disposeBatchCache();
resetLODManager();

// ============================================================
// 7. 性能烟测（宽松阈值，防抖动）
// ============================================================
section('性能烟测（宽松阈值）');
const perfMgr = new LODManager(desktop);
for (let i = 0; i < 300; i++) {
  const x = Math.random() * 200 - 100;
  const z = Math.random() * 200 - 100;
  perfMgr.add(makeLodItem(x, 0, z, () => {}));
}
const t0 = Date.now();
for (let i = 0; i < 1000; i++) {
  perfMgr.update(Math.sin(i * 0.01) * 50, 5, Math.cos(i * 0.01) * 50);
}
const lodElapsed = Date.now() - t0;
check('300 条目 × 1000 帧 LOD 更新 < 5000ms', lodElapsed < 5000, `actual=${lodElapsed}ms`);

const t1 = Date.now();
for (let i = 0; i < 50; i++) {
  const c = makeContainer(6, [matA, matB]);
  batchByMaterial(c, { cacheKey: 'perf:hot' });
}
const cacheElapsed = Date.now() - t1;
check('50 次缓存命中重建 < 5000ms', cacheElapsed < 5000, `actual=${cacheElapsed}ms`);
disposeBatchCache();

console.log('\n========================================');
console.log(`Stage 3 性能/移动端验证：${checks - failures}/${checks} 通过`);
console.log('========================================');
process.exit(failures === 0 ? 0 : 1);
