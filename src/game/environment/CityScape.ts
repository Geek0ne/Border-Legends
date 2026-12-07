/**
 * 边境传说 — 城市废墟场景
 * 建筑群 / 霓虹灯牌 / 高架轨道 / 路灯 / 残骸 / 可站立平台
 */
import * as THREE from 'three';
import { batchByMaterial } from './BatchUtils';

export interface CityScapeHandle {
  /** 每帧驱动霓虹闪烁 */
  update(delta: number): void;
  /** 可站立平台（加入地面检测） */
  colliders: THREE.Mesh[];
  /** 相机遮挡盒（建筑 / 轨道 / 平台的简化 AABB） */
  occluderBoxes: THREE.Box3[];
}

export interface CityScapeOptions {
  heightAt: (x: number, z: number) => number;
  platforms: Array<{ x: number; z: number; width: number; depth: number; height: number }>;
  seed?: number;
}

const BUILDING_MATS = [
  new THREE.MeshStandardMaterial({ color: 0x2c2c38, roughness: 0.9, metalness: 0.15, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x34303c, roughness: 0.85, metalness: 0.2, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x272a33, roughness: 0.92, metalness: 0.1, flatShading: true }),
];

const WINDOW_MATS = [
  new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x4ab6e8, emissiveIntensity: 1.8 }),
  new THREE.MeshStandardMaterial({ color: 0xffe3a0, emissive: 0xd8a83a, emissiveIntensity: 1.6 }),
  new THREE.MeshStandardMaterial({ color: 0xe0b0ff, emissive: 0xa04ae8, emissiveIntensity: 1.7 }),
];

const NEON_COLORS = [0xff3b8d, 0x3bf0ff, 0xb46bff, 0xffd23b];

/** 共享信标材质：所有楼顶信标合并后统一闪烁 */
const BEACON_MAT = new THREE.MeshStandardMaterial({
  color: 0xff6b8d, emissive: 0xff2b6b, emissiveIntensity: 1.4,
});

/** 霓虹材质按颜色共享，便于合并 draw call */
const NEON_MAT_MAP = new Map<number, THREE.MeshStandardMaterial>();
function getNeonMaterial(color: number, intensity: number): THREE.MeshStandardMaterial {
  const existing = NEON_MAT_MAP.get(color);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity,
  });
  NEON_MAT_MAP.set(color, mat);
  return mat;
}

export function buildCityScape(scene: THREE.Scene, opts: CityScapeOptions): CityScapeHandle {
  const heightAt = opts.heightAt;
  const group = new THREE.Group();
  const neonMaterials = new Set<THREE.MeshStandardMaterial>();
  const colliders: THREE.Mesh[] = [];
  const occluderBoxes: THREE.Box3[] = [];

  /** 为建筑/平台生成相机遮挡 AABB（旋转体取最大边近似） */
  const addBox = (
    cx: number, cy: number, cz: number,
    w: number, h: number, d: number,
  ): void => {
    occluderBoxes.push(new THREE.Box3().setFromCenterAndSize(
      new THREE.Vector3(cx, cy, cz),
      new THREE.Vector3(Math.max(w, d), h, Math.max(w, d)),
    ));
  };

  // ====== 高层建筑环 ======
  const towerCount = 26;
  for (let i = 0; i < towerCount; i++) {
    const angle = (i / towerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
    const radius = 30 + Math.random() * 55;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const w = 4 + Math.random() * 5;
    const d = 4 + Math.random() * 5;
    const h = 9 + Math.random() * 20;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), BUILDING_MATS[i % BUILDING_MATS.length]);
    body.position.set(x, heightAt(x, z) + h / 2, z);
    body.rotation.y = angle + Math.PI / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    addBox(x, heightAt(x, z) + h / 2, z, w, h, d);

    // 窗户条带（朝向广场一侧，lookAt 保证可见）
    const toCenterX = -Math.cos(angle);
    const toCenterZ = -Math.sin(angle);
    const windowMat = WINDOW_MATS[i % WINDOW_MATS.length];
    const rows = Math.min(Math.floor(h / 2.8), 6);
    for (let r = 0; r < rows; r++) {
      if (Math.random() < 0.25) continue;
      const wy = heightAt(x, z) + 1.8 + r * 2.5;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.3, 0.08), windowMat);
      strip.position.set(
        x + toCenterX * (d / 2 + 0.08),
        wy,
        z + toCenterZ * (d / 2 + 0.08),
      );
      strip.lookAt(0, wy, 0);
      group.add(strip);
    }

    // 楼顶信标
    neonMaterials.add(BEACON_MAT);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), BEACON_MAT);
    beacon.position.set(x, heightAt(x, z) + h + 0.3, z);
    group.add(beacon);

    // 部分建筑挂霓虹竖牌
    if (i % 3 === 0) {
      const neonMat = getNeonMaterial(NEON_COLORS[i % NEON_COLORS.length], 1.1);
      neonMaterials.add(neonMat);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, h * 0.45, 0.12), neonMat);
      sign.position.set(
        x + Math.sin(angle + Math.PI / 2) * (d / 2 + 0.12),
        heightAt(x, z) + h * 0.55,
        z + Math.cos(angle + Math.PI / 2) * (d / 2 + 0.12),
      );
      sign.rotation.y = angle;
      group.add(sign);
    }
  }

  // ====== 广场近处低层建筑（增强城市包围感）======
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.5;
    const radius = 22 + (i % 2) * 4;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const w = 3.5 + Math.random() * 2;
    const d = 3.5 + Math.random() * 2;
    const h = 5.5 + Math.random() * 4;
    const baseY = heightAt(x, z);
    const rotY = angle + Math.PI;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), BUILDING_MATS[(i + 1) % BUILDING_MATS.length]);
    body.position.set(x, baseY + h / 2, z);
    body.rotation.y = rotY;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    addBox(x, baseY + h / 2, z, w, h, d);

    // 面向广场的窗户与霓虹
    const toPlazaX = -Math.cos(angle);
    const toPlazaZ = -Math.sin(angle);
    const windowMat = WINDOW_MATS[i % WINDOW_MATS.length];
    for (let r = 0; r < 3; r++) {
      const wy = baseY + 1.4 + r * 1.8;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.26, 0.08), windowMat);
      strip.position.set(
        x + toPlazaX * (d / 2 + 0.08),
        wy,
        z + toPlazaZ * (d / 2 + 0.08),
      );
      strip.lookAt(0, wy, 0);
      group.add(strip);
    }
    const neonMat = getNeonMaterial(NEON_COLORS[(i + 1) % NEON_COLORS.length], 1.3);
    neonMaterials.add(neonMat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 0.1), neonMat);
    const signY = baseY + h * 0.62;
    sign.position.set(
      x + toPlazaX * (d / 2 + 0.16),
      signY,
      z + toPlazaZ * (d / 2 + 0.16),
    );
    sign.lookAt(0, signY, 0);
    group.add(sign);
  }

  // ====== 高架轨道 ======
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x3d3d46, roughness: 0.8, metalness: 0.4, flatShading: true });
  const trackY = heightAt(0, -32) + 5.2;
  const track = new THREE.Mesh(new THREE.BoxGeometry(150, 0.45, 2.4), trackMat);
  track.position.set(0, trackY, -32);
  track.castShadow = true;
  group.add(track);
  addBox(0, trackY, -32, 150, 0.45, 2.4);
  for (let i = -3; i <= 3; i++) {
    const px = i * 22;
    const pillarHeight = trackY - heightAt(px, -32);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, pillarHeight, 1.1), trackMat);
    pillar.position.set(px, heightAt(px, -32) + pillarHeight / 2, -32);
    pillar.castShadow = true;
    group.add(pillar);
  }
  // 轨道灯带
  const railGlow = new THREE.MeshStandardMaterial({
    color: 0x3bf0ff, emissive: 0x1a9fb8, emissiveIntensity: 1.0,
  });
  const railStrip = new THREE.Mesh(new THREE.BoxGeometry(150, 0.08, 0.12), railGlow);
  railStrip.position.set(0, trackY + 0.28, -30.9);
  group.add(railStrip);
  neonMaterials.add(railGlow);

  // ====== 广场路灯 ======
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7, metalness: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c0, emissive: 0xffc766, emissiveIntensity: 1.1,
  });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 12;
    const z = Math.sin(angle) * 12;
    const baseY = heightAt(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.2, 5), poleMat);
    pole.position.set(x, baseY + 1.6, z);
    group.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lampMat);
    lamp.position.set(x, baseY + 3.3, z);
    group.add(lamp);
  }

  // ====== 残骸 ======
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 1, flatShading: true });
  for (let i = 0; i < 22; i++) {
    const x = (Math.random() - 0.5) * 90;
    const z = (Math.random() - 0.5) * 90;
    if (Math.sqrt(x * x + z * z) < 5) continue;
    const size = 0.3 + Math.random() * 0.9;
    const debris = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.6, size * 1.2), debrisMat);
    debris.position.set(x, heightAt(x, z) + size * 0.3, z);
    debris.rotation.set(Math.random() * 0.5, Math.random() * Math.PI, Math.random() * 0.5);
    debris.castShadow = true;
    group.add(debris);
  }

  // ====== 可站立平台 ======
  const platformMat = new THREE.MeshStandardMaterial({
    color: 0x4a4a55, roughness: 0.85, metalness: 0.25, flatShading: true,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x66e0ff, emissive: 0x2299cc, emissiveIntensity: 0.7,
  });
  for (const p of opts.platforms) {
    const baseY = heightAt(p.x, p.z);
    const block = new THREE.Mesh(new THREE.BoxGeometry(p.width, p.height, p.depth), platformMat);
    block.position.set(p.x, baseY + p.height / 2, p.z);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);
    colliders.push(block);
    addBox(p.x, baseY + p.height / 2, p.z, p.width, p.height, p.depth);

    // 平台顶面发光边
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(p.width + 0.12, 0.06, p.depth + 0.12),
      edgeMat,
    );
    edge.position.set(p.x, baseY + p.height + 0.03, p.z);
    group.add(edge);
  }

  // 合并建筑/窗户/灯带等静态网格；平台方块保留独立网格作为地面碰撞体
  // cacheKey：同种子重复构建复用已合并几何体（合批缓存）
  const batched = batchByMaterial(group, {
    chunkSize: 80,
    skip: new Set<THREE.Object3D>(colliders),
    cacheKey: `cityscape:${opts.seed ?? 0}`,
  });
  scene.add(batched);

  const neonList = Array.from(neonMaterials);
  let time = 0;
  return {
    colliders,
    occluderBoxes,
    update(delta: number): void {
      time += delta;
      for (let i = 0; i < neonList.length; i++) {
        const mat = neonList[i];
        const flicker = 0.85 + Math.sin(time * (3 + i * 0.7) + i) * 0.18;
        mat.emissiveIntensity = Math.max(0.3, flicker);
      }
    },
  };
}
