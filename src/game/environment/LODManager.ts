/**
 * 边境传说 — LOD 分级与移动端降配
 *
 * 按「相机距离」为远景装饰物（树木 / 岩石 / 草丛）切换三级表示：
 *   tier 0 = 完整网格（近距离）
 *   tier 1 = 简化网格 / 降低草叶密度（中距离）
 *   tier 2 = 隐藏（远距离，雾效覆盖）
 *
 * 移动端沿用 isTouchDevice() 检测自动降级：阈值更近、草叶密度削减更激进。
 * 本模块为纯逻辑（无 DOM / WebGL 依赖），可在 Node 验证脚本中直接断言。
 */

import { isTouchDevice } from '../../utils';

export type LODTier = 0 | 1 | 2;

export interface LODPolicy {
  /** 距离 ≤ fullDistance → tier 0（完整网格） */
  fullDistance: number;
  /** 距离 ≤ simplifiedDistance → tier 1（简化），再远 tier 2（隐藏） */
  simplifiedDistance: number;
}

/** 桌面端 LOD 阈值 */
export const DESKTOP_LOD_POLICY: LODPolicy = { fullDistance: 60, simplifiedDistance: 120 };

/** 移动端 LOD 阈值（更早降级，降低 GPU 压力） */
export const MOBILE_LOD_POLICY: LODPolicy = { fullDistance: 40, simplifiedDistance: 85 };

/** 按平台解析 LOD 策略（移动端自动降级） */
export function resolveLODPolicy(isMobile: boolean): LODPolicy {
  const policy = isMobile ? MOBILE_LOD_POLICY : DESKTOP_LOD_POLICY;
  return { fullDistance: policy.fullDistance, simplifiedDistance: policy.simplifiedDistance };
}

/** 距离 → LOD 级别（边界值归入更高保真级别） */
export function computeLODTier(distance: number, policy: LODPolicy): LODTier {
  if (distance <= policy.fullDistance) return 0;
  if (distance <= policy.simplifiedDistance) return 1;
  return 2;
}

/** 草叶可见密度（tier → 实例数比例）；移动端削减更激进，tier 2 直接隐藏 */
export function grassVisibleFraction(tier: LODTier, isMobile: boolean): number {
  if (tier === 0) return 1;
  if (tier === 1) return isMobile ? 0.35 : 0.55;
  return 0;
}

/** 草叶实例预算（移动端降配项，与既有移动端草叶数量缩减一致） */
export function grassBladeBudget(isMobile: boolean): number {
  return isMobile ? 2200 : 4200;
}

export interface LODItem {
  x: number;
  y: number;
  z: number;
  /** 切换 LOD 级别时调用（仅级别变化时触发） */
  setTier(tier: LODTier): void;
}

/** 用回调快速构造 LOD 条目 */
export function makeLodItem(
  x: number,
  y: number,
  z: number,
  apply: (tier: LODTier) => void,
): LODItem {
  return { x, y, z, setTier: apply };
}

export interface LODStats {
  full: number;
  simplified: number;
  hidden: number;
  /** setTier 被触发的总次数 */
  changes: number;
  /** update 被调用的总次数 */
  updates: number;
}

interface LODEntry {
  item: LODItem;
  /** -1 = 尚未应用 */
  lastTier: number;
}

export class LODManager {
  private policy: LODPolicy;
  private entries: LODEntry[] = [];
  private changes = 0;
  private updates = 0;

  constructor(policy: LODPolicy = resolveLODPolicy(isTouchDevice())) {
    this.policy = { ...policy };
  }

  public add(item: LODItem): void {
    this.entries.push({ item, lastTier: -1 });
  }

  public remove(item: LODItem): void {
    const index = this.entries.findIndex((e) => e.item === item);
    if (index >= 0) this.entries.splice(index, 1);
  }

  public clear(): void {
    this.entries = [];
    this.changes = 0;
    this.updates = 0;
  }

  public size(): number {
    return this.entries.length;
  }

  public getPolicy(): LODPolicy {
    return { ...this.policy };
  }

  /** 切换策略（如运行时检测到移动端）；全部条目下帧强制重新评级 */
  public setPolicy(policy: LODPolicy): void {
    this.policy = { ...policy };
    for (const entry of this.entries) entry.lastTier = -1;
  }

  /** 按相机位置刷新全部条目的 LOD 级别，返回本次发生切换的条目数 */
  public update(cameraX: number, cameraY: number, cameraZ: number): number {
    this.updates++;
    let changed = 0;
    for (const entry of this.entries) {
      const dx = entry.item.x - cameraX;
      const dy = entry.item.y - cameraY;
      const dz = entry.item.z - cameraZ;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const tier = computeLODTier(distance, this.policy);
      if (tier !== entry.lastTier) {
        entry.lastTier = tier;
        entry.item.setTier(tier);
        this.changes++;
        changed++;
      }
    }
    return changed;
  }

  public getStats(): LODStats {
    let full = 0;
    let simplified = 0;
    let hidden = 0;
    for (const entry of this.entries) {
      if (entry.lastTier === 0) full++;
      else if (entry.lastTier === 1) simplified++;
      else if (entry.lastTier === 2) hidden++;
    }
    return { full, simplified, hidden, changes: this.changes, updates: this.updates };
  }
}

// ===== 全局单例（场景构建注册、每帧随相机更新） =====

let sharedManager: LODManager | null = null;

/** 获取全局 LOD 管理器（懒初始化，按当前设备解析策略） */
export function getLODManager(): LODManager {
  if (!sharedManager) sharedManager = new LODManager(resolveLODPolicy(isTouchDevice()));
  return sharedManager;
}

/** 重置全局 LOD 管理器（清空条目并按当前设备重建策略），返回新实例 */
export function resetLODManager(policy?: LODPolicy): LODManager {
  sharedManager = new LODManager(policy ?? resolveLODPolicy(isTouchDevice()));
  return sharedManager;
}
