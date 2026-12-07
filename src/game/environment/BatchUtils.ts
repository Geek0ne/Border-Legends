/**
 * 边境传说 - 静态网格批处理
 * 将大量装饰网格按材质 + 区块合并，降低 draw call，同时保留分块视锥剔除
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 全局风场时间（植被摆动 shader 共用） */
export const swayUniform = { value: 0 };

export interface BatchOptions {
  /** 合并区块大小（世界单位），越大 draw call 越少但剔除粒度越粗 */
  chunkSize?: number;
  /** 强制设置投影/接收阴影；不填则沿用原网格标记 */
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** 不参与合并的对象（如地面碰撞体） */
  skip?: Set<THREE.Object3D>;
  /**
   * 合批结果缓存键（如 `veg:trees:1337`）。
   * 同一键重复构建时直接复用已合并几何体，跳过 merge，避免重复合并与内存抖动。
   * 注意：缓存命中时输出沿用首次构建的材质，调用方需保证同键输入结构一致；
   * 关卡切换时调用 invalidateBatchCache / disposeBatchCache 释放。
   */
  cacheKey?: string;
}

// ===== 合批结果缓存 =====

export interface BatchCacheStats {
  /** 当前缓存条目数 */
  entries: number;
  /** 缓存命中（复用已合并几何体）次数 */
  hits: number;
  /** 缓存未命中（重新合并）次数 */
  misses: number;
  /** 实际执行 mergeGeometries 的次数 */
  merges: number;
}

interface CachedMergedMesh {
  geometry: THREE.BufferGeometry;
  /** null = 使用调用方提供的材质（batchWithVertexColor 语义） */
  material: THREE.Material | null;
  castShadow: boolean;
  receiveShadow: boolean;
  /** 来源区块键（cx:cz），供 LOD 分块配对 */
  chunkKey: string;
}

interface BatchCacheEntry {
  userKey: string;
  meshes: CachedMergedMesh[];
}

const batchCache = new Map<string, BatchCacheEntry>();
const batchCacheStats = { hits: 0, misses: 0, merges: 0 };

export function getBatchCacheStats(): BatchCacheStats {
  return { entries: batchCache.size, hits: batchCacheStats.hits, misses: batchCacheStats.misses, merges: batchCacheStats.merges };
}

/** 清零计数（不影响缓存条目，供验证/调试使用） */
export function resetBatchCacheStats(): void {
  batchCacheStats.hits = 0;
  batchCacheStats.misses = 0;
  batchCacheStats.merges = 0;
}

/** 失效缓存：传入 cacheKey 失效对应条目；不传则失效全部（不释放几何体，下次命中重建） */
export function invalidateBatchCache(cacheKey?: string): void {
  if (cacheKey === undefined) {
    batchCache.clear();
    return;
  }
  for (const [key, entry] of batchCache) {
    if (entry.userKey === cacheKey) batchCache.delete(key);
  }
}

/** 释放全部缓存几何体并清空（关卡切换时调用） */
export function disposeBatchCache(): void {
  for (const entry of batchCache.values()) {
    for (const mesh of entry.meshes) mesh.geometry.dispose();
  }
  batchCache.clear();
}

function cacheKeyFor(userKey: string, opts: BatchOptions): string {
  return `${userKey}|cs=${opts.chunkSize ?? 60}|cast=${opts.castShadow ?? 'auto'}|recv=${opts.receiveShadow ?? 'auto'}`;
}

/** 给材质注入按世界坐标摆动的顶点位移（用于合并后的植被） */
export function applyWindSway(material: THREE.Material, strength: number = 0.03): void {
  const mat = material as THREE.MeshStandardMaterial;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = swayUniform;
    shader.vertexShader = `uniform float uSwayTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float swayPhase = uSwayTime * 1.4 + position.x * 0.12 + position.z * 0.16;
       float swayWeight = max(position.y - 0.6, 0.0) * ${strength.toFixed(3)};
       transformed.x += sin(swayPhase) * swayWeight;
       transformed.z += cos(swayPhase * 0.8) * swayWeight * 0.6;`
    );
  };
  mat.needsUpdate = true;
}

/** 统一几何体属性，保证 mergeGeometries 不会因属性差异失败 */
function prepareGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  let geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  if (geo.index) {
    const nonIndexed = geo.toNonIndexed();
    geo.dispose();
    geo = nonIndexed;
  }
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      geo.deleteAttribute(name);
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

function chunkKey(object: THREE.Object3D, chunkSize: number): string {
  const p = new THREE.Vector3();
  object.getWorldPosition(p);
  const cx = Math.floor(p.x / chunkSize);
  const cz = Math.floor(p.z / chunkSize);
  return `${cx}:${cz}`;
}

/** 收集容器内可合并的网格并转换为世界坐标几何体 */
function collectMeshes(
  container: THREE.Object3D,
  opts: BatchOptions,
): Array<{ mesh: THREE.Mesh; key: string }> {
  const chunkSize = opts.chunkSize ?? 60;
  const result: Array<{ mesh: THREE.Mesh; key: string }> = [];
  container.updateMatrixWorld(true);
  container.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return;
    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;
    if (mesh.userData.batchSkip || opts.skip?.has(mesh)) return;
    // 合并后仅保留世界位置坐标系，因此位置缓存在 mesh.matrixWorld 中
    result.push({ mesh, key: chunkKey(mesh, chunkSize) });
  });
  return result;
}

/** 将容器内网格按「材质 + 区块」合并，返回新的容器 */
export function batchByMaterial(container: THREE.Object3D, opts: BatchOptions = {}): THREE.Group {
  const output = new THREE.Group();
  output.name = 'batched';
  // 跳过合并的对象（如碰撞体）需要保留到新容器，避免从场景消失
  const skipped: THREE.Object3D[] = [];
  container.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.batchSkip || opts.skip?.has(obj)) skipped.push(obj);
  });
  const entries = collectMeshes(container, opts);
  // ===== 合批缓存命中：复用已合并几何体，释放本次新生成的源几何体 =====
  const cacheKey = opts.cacheKey;
  const internalKey = cacheKey ? cacheKeyFor(cacheKey, opts) : null;
  const cached = internalKey ? batchCache.get(internalKey) : undefined;
  if (internalKey && cached) {
    batchCacheStats.hits++;
    for (const chunk of cached.meshes) {
      const mesh = new THREE.Mesh(chunk.geometry, chunk.material as THREE.Material);
      mesh.castShadow = chunk.castShadow;
      mesh.receiveShadow = chunk.receiveShadow;
      mesh.userData.chunkKey = chunk.chunkKey;
      output.add(mesh);
    }
    // 源几何体不再参与合并，直接释放避免内存抖动
    // （材质多为模块级共享单例或调用方持有，保留不释放）
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    for (const { mesh } of entries) {
      if (!disposedGeometries.has(mesh.geometry)) {
        disposedGeometries.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    }
    for (const obj of skipped) output.add(obj);
    if (container.parent) container.parent.remove(container);
    return output;
  }
  if (internalKey) batchCacheStats.misses++;

  const buckets = new Map<string, {
    material: THREE.Material;
    geometries: THREE.BufferGeometry[];
    castShadow: boolean;
    receiveShadow: boolean;
    chunkKey: string;
  }>();

  for (const { mesh, key } of entries) {
    const material = mesh.material as THREE.Material;
    const bucketKey = `${material.uuid}|${key}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        material,
        geometries: [],
        castShadow: opts.castShadow ?? false,
        receiveShadow: opts.receiveShadow ?? false,
        chunkKey: key,
      };
      buckets.set(bucketKey, bucket);
    }
    if (opts.castShadow === undefined) bucket.castShadow = bucket.castShadow || mesh.castShadow;
    if (opts.receiveShadow === undefined) bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    bucket.geometries.push(prepareGeometry(mesh));
  }

  const disposedGeometries = new Set<THREE.BufferGeometry>();
  for (const { mesh } of entries) {
    if (!disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
  }

  const mergedMeshes: Array<{ mesh: THREE.Mesh; chunkKey: string }> = [];
  for (const bucket of buckets.values()) {
    if (bucket.geometries.length === 0) continue;
    batchCacheStats.merges++;
    const merged = mergeGeometries(bucket.geometries, false);
    for (const geo of bucket.geometries) geo.dispose();
    if (!merged) {
      console.warn('[BatchUtils] 合并失败，保留原网格');
      continue;
    }
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.chunkKey = bucket.chunkKey;
    output.add(mesh);
    mergedMeshes.push({ mesh, chunkKey: bucket.chunkKey });
  }

  if (internalKey) {
    batchCache.set(internalKey, {
      userKey: cacheKey as string,
      meshes: mergedMeshes.map(({ mesh, chunkKey }) => ({
        geometry: mesh.geometry,
        material: mesh.material as THREE.Material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        chunkKey,
      })),
    });
  }

  for (const obj of skipped) output.add(obj);
  if (container.parent) container.parent.remove(container);

  return output;
}

/**
 * 就地合并一个 Group 内的所有子网格（保留根节点变换与 userData）
 * 用于敌人模型：每个敌人从十余次 draw call 降为每个材质一次
 */
export function mergeGroupMeshes(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (obj === (root as unknown as THREE.Mesh)) return;
    meshes.push(obj as THREE.Mesh);
  });
  if (meshes.length === 0) return;

  const buckets = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[] }>();
  for (const mesh of meshes) {
    let geo = mesh.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld));
    if (geo.index) {
      const nonIndexed = geo.toNonIndexed();
      geo.dispose();
      geo = nonIndexed;
    }
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    const material = mesh.material as THREE.Material;
    let bucket = buckets.get(material.uuid);
    if (!bucket) {
      bucket = { material, geometries: [] };
      buckets.set(material.uuid, bucket);
    }
    bucket.geometries.push(geo);
  }

  for (const mesh of meshes) {
    mesh.parent?.remove(mesh);
    mesh.geometry.dispose();
  }

  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geometries, false);
    for (const geo of bucket.geometries) geo.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

/**
 * 合并为一个带顶点色的网格（用于颜色随机、材质各异的植被）
 * 保留分块，避免整体合并导致视锥剔除失效
 */
export function batchWithVertexColor(
  container: THREE.Object3D,
  material: THREE.Material,
  opts: BatchOptions = {},
): THREE.Group {
  const output = new THREE.Group();
  output.name = 'batched-color';
  const entries = collectMeshes(container, opts);

  // ===== 合批缓存命中：复用已合并几何体（材质使用本次调用方提供的 material） =====
  const cacheKey = opts.cacheKey;
  const internalKey = cacheKey ? cacheKeyFor(cacheKey, opts) : null;
  const cached = internalKey ? batchCache.get(internalKey) : undefined;
  if (internalKey && cached) {
    batchCacheStats.hits++;
    for (const chunk of cached.meshes) {
      const mesh = new THREE.Mesh(chunk.geometry, material);
      mesh.castShadow = chunk.castShadow;
      mesh.receiveShadow = chunk.receiveShadow;
      mesh.userData.chunkKey = chunk.chunkKey;
      output.add(mesh);
    }
    // 与未命中路径一致：消费掉源几何体与源材质
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    const disposedMaterials = new Set<THREE.Material>();
    for (const { mesh } of entries) {
      if (!disposedGeometries.has(mesh.geometry)) {
        disposedGeometries.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mat = mesh.material as THREE.Material;
      if (!disposedMaterials.has(mat)) {
        disposedMaterials.add(mat);
        mat.dispose();
      }
    }
    if (container.parent) container.parent.remove(container);
    return output;
  }
  if (internalKey) batchCacheStats.misses++;

  const buckets = new Map<string, {
    geometries: THREE.BufferGeometry[];
    castShadow: boolean;
    receiveShadow: boolean;
    chunkKey: string;
  }>();

  for (const { mesh, key } of entries) {
    const source = mesh.material as THREE.MeshStandardMaterial;
    const geo = prepareGeometry(mesh);
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const color = source.color ?? new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        geometries: [],
        castShadow: opts.castShadow ?? false,
        receiveShadow: opts.receiveShadow ?? false,
        chunkKey: key,
      };
      buckets.set(key, bucket);
    }
    if (opts.castShadow === undefined) bucket.castShadow = bucket.castShadow || mesh.castShadow;
    if (opts.receiveShadow === undefined) bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    bucket.geometries.push(geo);
  }

  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  for (const { mesh } of entries) {
    if (!disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material as THREE.Material;
    if (!disposedMaterials.has(mat)) {
      disposedMaterials.add(mat);
      mat.dispose();
    }
  }

  const mergedMeshes: Array<{ mesh: THREE.Mesh; chunkKey: string }> = [];
  for (const bucket of buckets.values()) {
    batchCacheStats.merges++;
    const merged = mergeGeometries(bucket.geometries, false);
    for (const geo of bucket.geometries) geo.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.chunkKey = bucket.chunkKey;
    output.add(mesh);
    mergedMeshes.push({ mesh, chunkKey: bucket.chunkKey });
  }

  if (internalKey) {
    batchCache.set(internalKey, {
      userKey: cacheKey as string,
      meshes: mergedMeshes.map(({ mesh, chunkKey }) => ({
        geometry: mesh.geometry,
        material: null,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        chunkKey,
      })),
    });
  }

  if (container.parent) container.parent.remove(container);
  return output;
}
