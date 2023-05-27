/**
 * 边境传说 — 城市废墟场景
 * 建筑群 / 霓虹灯牌 / 高架轨道 / 路灯 / 残骸 / 可站立平台
 */
import * as THREE from 'three';

export interface CityScapeHandle {
  /** 每帧驱动霓虹闪烁 */
  update(delta: number): void;
  /** 可站立平台（加入地面检测） */
  colliders: THREE.Mesh[];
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
  new THREE.MeshStandardMaterial({ color: 0x7ad4ff, emissive: 0x2a86b8, emissiveIntensity: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xb8872a, emissiveIntensity: 0.8 }),
  new THREE.MeshStandardMaterial({ color: 0xd08bff, emissive: 0x7a2bb8, emissiveIntensity: 0.9 }),
];

const NEON_COLORS = [0xff3b8d, 0x3bf0ff, 0xb46bff, 0xffd23b];

export function buildCityScape(scene: THREE.Scene, opts: CityScapeOptions): CityScapeHandle {
  const heightAt = opts.heightAt;
  const group = new THREE.Group();
  const neonMaterials: THREE.MeshStandardMaterial[] = [];
  const colliders: THREE.Mesh[] = [];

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

    // 窗户条带（正面）
    const rows = Math.floor(h / 2.4);
    const windowMat = WINDOW_MATS[i % WINDOW_MATS.length];
    for (let r = 0; r < Math.min(rows, 6); r++) {
      if (Math.random() < 0.25) continue;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.22, 0.06), windowMat);
      strip.position.set(
        x + Math.sin(angle + Math.PI / 2) * (d / 2 + 0.04),
        heightAt(x, z) + 1.4 + r * 2.2,
        z + Math.cos(angle + Math.PI / 2) * (d / 2 + 0.04),
      );
      strip.rotation.y = angle;
      group.add(strip);
    }

    // 部分建筑挂霓虹竖牌
    if (i % 3 === 0) {
      const neonMat = new THREE.MeshStandardMaterial({
        color: NEON_COLORS[i % NEON_COLORS.length],
        emissive: NEON_COLORS[i % NEON_COLORS.length],
        emissiveIntensity: 1.1,
      });
      neonMaterials.push(neonMat);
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

  // ====== 高架轨道 ======
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x3d3d46, roughness: 0.8, metalness: 0.4, flatShading: true });
  const trackY = heightAt(0, -32) + 5.2;
  const track = new THREE.Mesh(new THREE.BoxGeometry(150, 0.45, 2.4), trackMat);
  track.position.set(0, trackY, -32);
  track.castShadow = true;
  group.add(track);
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
  neonMaterials.push(railGlow);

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

    // 平台顶面发光边
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(p.width + 0.12, 0.06, p.depth + 0.12),
      edgeMat,
    );
    edge.position.set(p.x, baseY + p.height + 0.03, p.z);
    group.add(edge);
  }

  scene.add(group);

  let time = 0;
  return {
    colliders,
    update(delta: number): void {
      time += delta;
      for (let i = 0; i < neonMaterials.length; i++) {
        const mat = neonMaterials[i];
        const flicker = 0.85 + Math.sin(time * (3 + i * 0.7) + i) * 0.18;
        mat.emissiveIntensity = Math.max(0.3, flicker);
      }
    },
  };
}
