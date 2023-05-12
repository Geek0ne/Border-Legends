/**
 * 边境传说 — 丛林植被
 * 棕榈树 / 巨型蕨类 / 发光蘑菇 / 遗迹石柱，贴合地形散布
 */
import * as THREE from 'three';

export interface JungleFloraHandle {
  update(delta: number): void;
}

const MAT = {
  trunk: new THREE.MeshStandardMaterial({ color: 0x5a4327, roughness: 0.95, flatShading: true }),
  trunkLight: new THREE.MeshStandardMaterial({ color: 0x6f5535, roughness: 0.95, flatShading: true }),
  frond: new THREE.MeshStandardMaterial({ color: 0x2f7a3a, roughness: 0.85, side: THREE.DoubleSide, flatShading: true }),
  frondDark: new THREE.MeshStandardMaterial({ color: 0x1f5a2c, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }),
  fern: new THREE.MeshStandardMaterial({ color: 0x3c8a45, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }),
  stone: new THREE.MeshStandardMaterial({ color: 0x6b6d5e, roughness: 0.98, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 1, flatShading: true }),
  mushroomStem: new THREE.MeshStandardMaterial({ color: 0xd8e6c8, roughness: 0.8 }),
  mushroomCap: new THREE.MeshStandardMaterial({
    color: 0x76e0ff, emissive: 0x2ba6c9, emissiveIntensity: 0.9, roughness: 0.4,
  }),
};

function buildPalm(height: number, lean: number): THREE.Group {
  const g = new THREE.Group();
  const segments = 4;
  let y = 0;
  let x = 0;
  for (let i = 0; i < segments; i++) {
    const radius = 0.22 - i * 0.035;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.85, radius, height / segments, 6),
      i % 2 === 0 ? MAT.trunk : MAT.trunkLight
    );
    seg.position.set(x, y + height / (segments * 2), 0);
    seg.rotation.z = -lean * (i / segments);
    seg.castShadow = true;
    g.add(seg);
    y += height / segments;
    x += Math.sin(lean) * (height / segments) * 0.55;
  }

  // 树冠：放射状叶片
  const crown = new THREE.Group();
  crown.position.set(x, y, 0);
  const frondCount = 7;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2;
    const frond = new THREE.Group();
    const len = 2.1 + Math.random() * 0.7;
    const blade = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, len, 4, 1, true),
      i % 2 === 0 ? MAT.frond : MAT.frondDark
    );
    blade.position.set(0, len / 2 - 0.1, 0);
    blade.rotation.x = Math.PI / 2;
    blade.rotation.z = Math.PI / 2;
    blade.castShadow = true;
    frond.add(blade);
    frond.rotation.y = angle;
    frond.rotation.z = 0.28 + Math.random() * 0.12;
    crown.add(frond);
  }
  // 椰子
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), MAT.trunk);
    nut.position.set(Math.cos(i * 2.1) * 0.22, -0.15, Math.sin(i * 2.1) * 0.22);
    crown.add(nut);
  }
  g.add(crown);
  g.userData.crown = crown;
  return g;
}

function buildFern(scale: number): THREE.Group {
  const g = new THREE.Group();
  const leaves = 6 + Math.floor(Math.random() * 3);
  for (let i = 0; i < leaves; i++) {
    const len = (0.9 + Math.random() * 0.6) * scale;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, len, 3, 1, true), MAT.fern);
    leaf.position.set(0, len * 0.42, 0);
    leaf.rotation.x = Math.PI / 2 + 0.35;
    leaf.rotation.z = (i / leaves) * Math.PI * 2;
    leaf.rotation.y = (i / leaves) * Math.PI * 2;
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

function buildMushroom(scale: number): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.34 * scale, 5), MAT.mushroomStem);
  stem.position.y = 0.17 * scale;
  g.add(stem);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT.mushroomCap);
  cap.position.y = 0.34 * scale;
  cap.scale.y = 0.6;
  g.add(cap);
  return g;
}

function buildRuin(): THREE.Group {
  const g = new THREE.Group();
  const columnCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < columnCount; i++) {
    const h = 1.6 + Math.random() * 2.6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, h, 8), MAT.stone);
    col.position.set(i * 1.5 - columnCount * 0.5, h / 2, Math.random() * 0.6);
    col.rotation.z = (Math.random() - 0.5) * 0.12;
    col.castShadow = true;
    col.receiveShadow = true;
    g.add(col);

    const moss = new THREE.Mesh(new THREE.SphereGeometry(0.3, 7, 5), MAT.moss);
    moss.position.set(col.position.x, h * 0.75, col.position.z + 0.2);
    moss.scale.set(1.2, 0.35, 1);
    g.add(moss);
  }
  return g;
}

/**
 * 散布丛林植被
 */
export function scatterJungleFlora(
  scene: THREE.Scene,
  heightAt: (x: number, z: number) => number,
  seed: number = 11
): JungleFloraHandle {
  const group = new THREE.Group();
  const area = 190;
  const swayers: Array<{ crown: THREE.Object3D; phase: number; amp: number }> = [];

  // 棕榈树
  for (let i = 0; i < 18; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    if (Math.sqrt(x * x + z * z) < 12) continue;
    const y = heightAt(x, z);
    if (y > 7.5) continue;
    const palm = buildPalm(4.5 + Math.random() * 3.5, (Math.random() - 0.5) * 0.35);
    palm.position.set(x, y, z);
    palm.rotation.y = Math.random() * Math.PI * 2;
    group.add(palm);
    const crown = palm.userData.crown as THREE.Object3D | undefined;
    if (crown) swayers.push({ crown, phase: Math.random() * Math.PI * 2, amp: 0.02 + Math.random() * 0.02 });
  }

  // 巨型蕨类
  for (let i = 0; i < 34; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    if (Math.sqrt(x * x + z * z) < 8) continue;
    const y = heightAt(x, z);
    if (y > 7) continue;
    const fern = buildFern(0.9 + Math.random() * 1.1);
    fern.position.set(x, y, z);
    fern.rotation.y = Math.random() * Math.PI * 2;
    group.add(fern);
  }

  // 发光蘑菇
  for (let i = 0; i < 34; i++) {
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    const y = heightAt(x, z);
    const mushroom = buildMushroom(0.8 + Math.random() * 1.2);
    mushroom.position.set(x, y, z);
    group.add(mushroom);
  }

  // 遗迹石柱
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4;
    const r = 16 + Math.random() * 8;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const ruin = buildRuin();
    ruin.position.set(x, heightAt(x, z), z);
    ruin.rotation.y = Math.random() * Math.PI * 2;
    group.add(ruin);
  }

  scene.add(group);

  return {
    update(_delta: number): void {
      const t = performance.now() * 0.001;
      for (const s of swayers) {
        s.crown.rotation.z = Math.sin(t * 0.9 + s.phase) * s.amp;
      }
    },
  };
}
