/**
 * 边境传说 — 植被系统
 * 松树/阔叶树/灌木/花草/风场摆动的草地
 * 所有植被位置通过 terrain.heightAt 贴合地表
 *
 * Stage 3：树木按区块构建「完整网格 + 低模替身」双表示，草地按区块拆分并
 * 依据相机距离切换草叶密度（LODManager 驱动，移动端自动降级）
 */
import * as THREE from 'three';
import { Noise2D } from './Noise';
import { batchWithVertexColor } from './BatchUtils';
import {
  getLODManager, makeLodItem, grassVisibleFraction, grassBladeBudget,
} from './LODManager';
import { isTouchDevice } from '../../utils';

export interface VegetationHandle {
  group: THREE.Group;
  /** 每帧驱动风场 */
  update(delta: number): void;
}

/** 共享风场时间 uniform（草叶摆动） */
const windUniform = { value: 0 };

/** 不规则岩石（噪声形变的十二面体） */
export function createBoulder(size: number, noise: Noise2D, seed: number): THREE.Mesh {
  const geo = new THREE.DodecahedronGeometry(size, 1);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + noise.noise(p.getX(i) * 0.9 + seed, p.getZ(i) * 0.9 - seed) * 0.32;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8a8478, roughness: 0.95, metalness: 0.04, flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 松树：弯曲树干 + 三层不规则树冠 + 零星高光色差 */
function createPine(scale: number): THREE.Group {
  const g = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.16 * scale, 0.34 * scale, 3.4 * scale, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.95, flatShading: true });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.7 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const hues = [0.32, 0.34, 0.30];
  for (let i = 0; i < 3; i++) {
    const radius = (1.85 - i * 0.48) * scale;
    const h = 2.3 * scale;
    const geo = new THREE.ConeGeometry(radius, h, 8, 2);
    // 轻微形变，去掉"完美圆锥"感
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < p.count; v++) {
      const k = 1 + Math.sin(v * 12.9898 + i * 78.233) * 0.07;
      p.setX(v, p.getX(v) * k);
      p.setZ(v, p.getZ(v) * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(hues[i], 0.52, 0.22 + i * 0.035),
      roughness: 0.88, flatShading: true,
    });
    const cone = new THREE.Mesh(geo, mat);
    cone.position.y = (3.1 + i * 1.35) * scale;
    cone.castShadow = true;
    g.add(cone);
  }
  return g;
}

/** 阔叶树：弯曲树干 + 团状树冠（多个不规则球） */
function createLeafyTree(scale: number): THREE.Group {
  const g = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.18 * scale, 0.42 * scale, 3.8 * scale, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.95, flatShading: true });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.9 * scale;
  trunk.rotation.z = 0.06;
  trunk.castShadow = true;
  g.add(trunk);

  const blobs = 5;
  for (let i = 0; i < blobs; i++) {
    const r = (1.15 + Math.sin(i * 4.7) * 0.35) * scale;
    const geo = new THREE.IcosahedronGeometry(r, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < p.count; v++) {
      const k = 1 + Math.sin(v * 7.13 + i * 3.1) * 0.16;
      p.setXYZ(v, p.getX(v) * k, p.getY(v) * k * 0.85, p.getZ(v) * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.27 + (i % 3) * 0.015, 0.55, 0.26 + (i % 2) * 0.05),
      roughness: 0.9, flatShading: true,
    });
    const blob = new THREE.Mesh(geo, mat);
    const a = (i / blobs) * Math.PI * 2;
    blob.position.set(Math.cos(a) * 0.9 * scale, (4.1 + Math.sin(i * 2.2) * 0.55) * scale, Math.sin(a) * 0.9 * scale);
    blob.castShadow = true;
    g.add(blob);
  }
  return g;
}

/** 灌木：两三个小团 */
function createBush(scale: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.IcosahedronGeometry((0.45 + i * 0.12) * scale, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.3 + i * 0.012, 0.5, 0.24 + i * 0.03),
      roughness: 0.92, flatShading: true,
    });
    const blob = new THREE.Mesh(geo, mat);
    blob.position.set((Math.random() - 0.5) * 0.6 * scale, 0.32 * scale + i * 0.1, (Math.random() - 0.5) * 0.6 * scale);
    blob.scale.y = 0.72;
    blob.castShadow = true;
    g.add(blob);
  }
  return g;
}

export type TreeKind = 'pine' | 'leafy' | 'bush';

/**
 * 低模树/灌木替身（中距离 LOD）：
 * 每株只保留 1-2 个基础几何体的色块轮廓，三角数不足完整网格的 1/10
 */
export function createTreeProxy(kind: TreeKind, scale: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'bush') {
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.62 * scale, 0),
      new THREE.MeshStandardMaterial({ color: 0x2f5d2c, roughness: 0.95, flatShading: true }),
    );
    blob.position.y = 0.34 * scale;
    blob.scale.y = 0.72;
    g.add(blob);
    return g;
  }

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2 * scale, 0.36 * scale, 3.4 * scale, 5),
    new THREE.MeshStandardMaterial({
      color: kind === 'pine' ? 0x6b4a2c : 0x7a5230, roughness: 0.95, flatShading: true,
    }),
  );
  trunk.position.y = 1.7 * scale;
  g.add(trunk);

  if (kind === 'pine') {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.75 * scale, 4.6 * scale, 6, 1),
      new THREE.MeshStandardMaterial({ color: 0x2e5527, roughness: 0.9, flatShading: true }),
    );
    cone.position.y = 3.9 * scale;
    g.add(cone);
  } else {
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.7 * scale, 0),
      new THREE.MeshStandardMaterial({ color: 0x35662f, roughness: 0.92, flatShading: true }),
    );
    blob.position.y = 4.3 * scale;
    blob.scale.y = 0.85;
    g.add(blob);
  }
  return g;
}

export interface GrassChunk {
  mesh: THREE.InstancedMesh;
  /** 完整密度时的实例数（LOD 削减的基准） */
  baseCount: number;
  /** 区块中心（LOD 距离判定用） */
  x: number;
  z: number;
}

/**
 * 草地：实例化草叶 + 顶点风摆，按区块拆分以支持密度 LOD
 * （近处完整密度 → 中距降低草叶密度 → 远处隐藏）
 */
export function createGrassChunks(
  heightAt: (x: number, z: number) => number,
  area: number,
  mobile: boolean,
): GrassChunk[] {
  const blade = new THREE.BufferGeometry();
  // 两片细长三角形构成一根草叶（十字交叉，任意角度都可见）
  const verts = new Float32Array([
    -0.045, 0, 0, 0.045, 0, 0, 0, 1, 0,
    0, 0, -0.045, 0, 0, 0.045, 0, 1, 0,
  ]);
  blade.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  blade.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x69a34e,
    side: THREE.DoubleSide,
    roughness: 1,
  });

  // 风摆：按世界位置相位 + 高度加权
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
       vec4 wpos = instanceMatrix * vec4(transformed, 1.0);
       float sway = sin(uTime * 1.7 + wpos.x * 0.22 + wpos.z * 0.27) * 0.22 * max(transformed.y, 0.0);
       transformed.x += sway;
       transformed.z += sway * 0.6;
       #endif`
    );
  };

  // 移动端减少草叶实例总量（降配项）
  const count = grassBladeBudget(mobile);
  const chunkSize = 46;

  interface BladePlacement {
    x: number; y: number; z: number;
    rotY: number; sx: number; sy: number;
    color: THREE.Color;
  }
  const buckets = new Map<string, BladePlacement[]>();
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 3) {
    guard++;
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    const y = heightAt(x, z);
    if (y > 6.5) continue; // 高处不长草（留给岩石/雪）
    const s = 0.7 + Math.random() * 0.9;
    const placement: BladePlacement = {
      x, y, z,
      rotY: Math.random() * Math.PI * 2,
      sx: s,
      sy: s * (0.8 + Math.random() * 0.8),
      color: new THREE.Color().setHSL(
        0.26 + Math.random() * 0.06, 0.5 + Math.random() * 0.15, 0.3 + Math.random() * 0.14,
      ),
    };
    const key = `${Math.floor(x / chunkSize)}:${Math.floor(z / chunkSize)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(placement);
    placed++;
  }

  const chunks: GrassChunk[] = [];
  const dummy = new THREE.Object3D();
  for (const [key, placements] of buckets) {
    const grass = new THREE.InstancedMesh(blade, mat, placements.length);
    for (let i = 0; i < placements.length; i++) {
      const b = placements[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.sx, b.sy, b.sx);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
      grass.setColorAt(i, b.color);
    }
    grass.castShadow = false;
    grass.receiveShadow = true;
    const [cx, cz] = key.split(':').map(Number);
    chunks.push({
      mesh: grass,
      baseCount: placements.length,
      x: (cx + 0.5) * chunkSize,
      z: (cz + 0.5) * chunkSize,
    });
  }
  return chunks;
}

/**
 * 撒植被：松树/阔叶树/灌木/草/花，全部贴合地形
 * 树木/草丛注册到 LODManager，按相机距离切换完整/简化/隐藏
 */
export function scatterVegetation(
  scene: THREE.Scene,
  heightAt: (x: number, z: number) => number,
  seed: number = 7
): VegetationHandle {
  const lod = getLODManager();
  const mobile = isTouchDevice();
  // 树木 + 灌木（参与投影）与花草分开收集，便于合并时控制阴影
  const treeGroup = new THREE.Group();
  const proxyGroup = new THREE.Group();
  const noise = new Noise2D(seed);
  const area = 200;

  interface TreeSpec {
    kind: TreeKind;
    x: number; y: number; z: number;
    scale: number; rotY: number;
  }
  const specs: TreeSpec[] = [];

  // 树木（避开中心出生点）
  for (let i = 0; i < 90; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    if (Math.sqrt(x * x + z * z) < 12) continue;
    const y = heightAt(x, z);
    if (y > 8.5) continue; // 高处不长树
    const scale = 0.75 + Math.random() * 0.85;
    const kind: TreeKind = Math.random() < 0.55 ? 'pine' : 'leafy';
    specs.push({ kind, x, y: y - 0.05, z, scale, rotY: Math.random() * Math.PI * 2 });
  }

  // 灌木
  for (let i = 0; i < 45; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    if (Math.sqrt(x * x + z * z) < 9) continue;
    const y = heightAt(x, z);
    if (y > 7) continue;
    specs.push({ kind: 'bush', x, y, z, scale: 0.8 + Math.random() * 0.9, rotY: 0 });
  }

  // 完整网格 + 低模替身（同位置同朝向）
  for (const spec of specs) {
    const full = spec.kind === 'pine'
      ? createPine(spec.scale)
      : spec.kind === 'leafy' ? createLeafyTree(spec.scale) : createBush(spec.scale);
    full.position.set(spec.x, spec.y, spec.z);
    full.rotation.y = spec.rotY;
    treeGroup.add(full);

    const proxy = createTreeProxy(spec.kind, spec.scale);
    proxy.position.set(spec.x, spec.y, spec.z);
    proxy.rotation.y = spec.rotY;
    proxy.visible = false;
    proxyGroup.add(proxy);
  }

  const flowerGroup = createFlowers(heightAt, area * 0.7);
  const grassChunks = createGrassChunks(heightAt, area * 0.92, mobile);

  // 顶点色合并：90 棵树 + 45 灌木 + 花草从数百 draw call 降到约 10 个分块网格
  // cacheKey：同种子重复构建直接复用已合并几何体（合批缓存）
  const vegMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    flatShading: true,
  });
  const root = new THREE.Group();
  root.name = 'vegetation';
  const fullBatch = batchWithVertexColor(treeGroup, vegMaterial, {
    chunkSize: 60, castShadow: true, receiveShadow: true, cacheKey: `veg:trees:${seed}`,
  });
  const lowBatch = batchWithVertexColor(proxyGroup, vegMaterial, {
    chunkSize: 60, castShadow: false, receiveShadow: true, cacheKey: `veg:trees-low:${seed}`,
  });
  root.add(fullBatch);
  root.add(lowBatch);
  root.add(batchWithVertexColor(flowerGroup, vegMaterial, {
    chunkSize: 72, castShadow: false, receiveShadow: false, cacheKey: `veg:flowers:${seed}`,
  }));

  // ===== 树木分块 LOD：近处完整网格 → 中距低模替身 → 远处隐藏 =====
  const collectChunks = (batch: THREE.Group): Map<string, THREE.Mesh> => {
    const map = new Map<string, THREE.Mesh>();
    for (const child of batch.children) {
      const mesh = child as THREE.Mesh;
      const key = mesh.userData?.chunkKey;
      if (typeof key === 'string') map.set(key, mesh);
    }
    return map;
  };
  const fullByChunk = collectChunks(fullBatch);
  const lowByChunk = collectChunks(lowBatch);
  const chunkKeys = new Set<string>([...fullByChunk.keys(), ...lowByChunk.keys()]);
  for (const key of chunkKeys) {
    const fullMesh = fullByChunk.get(key) ?? null;
    const lowMesh = lowByChunk.get(key) ?? null;
    const ref = fullMesh ?? lowMesh;
    if (!ref) continue;
    ref.geometry.computeBoundingBox();
    const center = new THREE.Vector3();
    ref.geometry.boundingBox?.getCenter(center);
    lod.add(makeLodItem(center.x, center.y, center.z, (tier) => {
      if (fullMesh) fullMesh.visible = tier === 0;
      if (lowMesh) lowMesh.visible = tier === 1;
    }));
  }

  // ===== 草丛分块 LOD：完整密度 → 降密度 → 隐藏 =====
  for (const chunk of grassChunks) {
    root.add(chunk.mesh);
    const baseCount = chunk.baseCount;
    lod.add(makeLodItem(chunk.x, 0, chunk.z, (tier) => {
      const n = Math.round(baseCount * grassVisibleFraction(tier, mobile));
      chunk.mesh.count = n;
      chunk.mesh.visible = n > 0;
    }));
  }

  scene.add(root);
  return {
    group: root,
    update(delta: number): void {
      windUniform.value += delta;
    },
  };
}

/** 花草点缀 */
function createFlowers(heightAt: (x: number, z: number) => number, area: number): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xe85d75, 0xf2c14e, 0xb388eb, 0xff8c42, 0xffffff];
  for (let i = 0; i < 120; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    const y = heightAt(x, z);
    if (y > 5) continue;
    const stemGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.32, 4);
    const stem = new THREE.Mesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x3f7a3c, roughness: 1 }));
    const headGeo = new THREE.SphereGeometry(0.075, 6, 5);
    const head = new THREE.Mesh(headGeo, new THREE.MeshStandardMaterial({
      color: colors[i % colors.length], roughness: 0.7,
    }));
    const flower = new THREE.Group();
    stem.position.y = 0.16;
    head.position.y = 0.34;
    flower.add(stem, head);
    flower.position.set(x, y, z);
    flower.rotation.y = Math.random() * Math.PI * 2;
    g.add(flower);
  }
  return g;
}
