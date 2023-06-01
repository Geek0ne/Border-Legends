/**
 * 边境传说 — 采集物生成系统
 * 矿石/草药/松果三类采集点：贴地放置、待机浮动、采集后定时重生
 */
import * as THREE from 'three';
import { mergeGroupMeshes } from '../environment/BatchUtils';

export interface Collectible {
  id: number;
  itemId: string;
  name: string;
  mesh: THREE.Group;
  baseY: number;
  respawnTimer: number; // >0 表示已采集，计时重生
}

export interface CollectibleSpawnerOptions {
  count?: number;
  area?: number;
  heightAt?: (x: number, z: number) => number;
  respawnSeconds?: number;
  theme?: 'mountain' | 'jungle' | 'city';
  /** 固定位置采集物（如平台上的能量核心） */
  fixedSpawns?: Array<{ x: number; z: number; y: number; itemId: string; name: string }>;
}

interface CollectibleDef {
  itemId: string;
  name: string;
  weight: number;
  build: () => THREE.Group;
}

const crystal = new THREE.MeshStandardMaterial({
  color: 0x66e0ff, emissive: 0x2288cc, emissiveIntensity: 0.6,
  roughness: 0.25, metalness: 0.2, flatShading: true,
});
const ore = new THREE.MeshStandardMaterial({ color: 0x77726a, roughness: 0.95, flatShading: true });
const herbLeaf = new THREE.MeshStandardMaterial({
  color: 0x4fbe5a, emissive: 0x114422, emissiveIntensity: 0.35, roughness: 0.8, flatShading: true,
});
const herbGlow = new THREE.MeshStandardMaterial({
  color: 0xaaffcc, emissive: 0x44ff88, emissiveIntensity: 0.9, roughness: 0.4,
});
const pine = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9, flatShading: true });

function buildOreVein(): THREE.Group {
  const g = new THREE.Group();
  // 岩基
  for (let i = 0; i < 3; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + Math.random() * 0.12, 0), ore);
    rock.position.set((Math.random() - 0.5) * 0.4, 0.12, (Math.random() - 0.5) * 0.4);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.castShadow = true;
    g.add(rock);
  }
  // 发光晶簇
  for (let i = 0; i < 4; i++) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34 + Math.random() * 0.2, 5), crystal);
    shard.position.set((Math.random() - 0.5) * 0.35, 0.28, (Math.random() - 0.5) * 0.35);
    shard.rotation.set((Math.random() - 0.5) * 0.7, Math.random() * Math.PI, (Math.random() - 0.5) * 0.7);
    shard.castShadow = true;
    g.add(shard);
  }
  return g;
}

function buildHerb(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.38, 4), herbLeaf);
    const a = (i / 5) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.12, 0.19, Math.sin(a) * 0.12);
    leaf.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    leaf.castShadow = true;
    g.add(leaf);
  }
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), herbGlow);
  glow.position.y = 0.42;
  g.add(glow);
  return g;
}

function buildPineCone(): THREE.Group {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 7), pine);
  cone.position.y = 0.15;
  cone.castShadow = true;
  g.add(cone);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 5, 8), pine);
  ring.position.y = 0.13;
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  return g;
}

const moonPetal = new THREE.MeshStandardMaterial({
  color: 0xdff4ff, emissive: 0x8fd8ff, emissiveIntensity: 0.85, roughness: 0.35,
});
const moonCore = new THREE.MeshStandardMaterial({
  color: 0xffffff, emissive: 0xbfe9ff, emissiveIntensity: 1.4, roughness: 0.2,
});
const venomShell = new THREE.MeshStandardMaterial({
  color: 0x7fae4a, roughness: 0.45, transparent: true, opacity: 0.85, flatShading: true,
});

function buildMoonflower(): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.5, 5), herbLeaf);
  stem.position.y = 0.25;
  g.add(stem);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), moonPetal);
    petal.position.set(Math.cos(a) * 0.1, 0.52, Math.sin(a) * 0.1);
    petal.scale.set(1.4, 0.5, 0.8);
    petal.rotation.y = -a;
    g.add(petal);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), moonCore);
  core.position.y = 0.55;
  g.add(core);
  return g;
}

function buildVenomSac(): THREE.Group {
  const g = new THREE.Group();
  const pod = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), venomShell);
  pod.position.y = 0.22;
  pod.scale.set(1, 1.3, 1);
  pod.castShadow = true;
  g.add(pod);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 6), pine);
  cap.position.y = 0.44;
  g.add(cap);
  return g;
}

const DEFS: CollectibleDef[] = [
  { itemId: 'iron_ore', name: '铁矿石', weight: 35, build: buildOreVein },
  { itemId: 'herb', name: '草药', weight: 40, build: buildHerb },
  { itemId: 'pinecone', name: '松果', weight: 25, build: buildPineCone },
];

const JUNGLE_DEFS: CollectibleDef[] = [
  { itemId: 'moonflower', name: '月光花', weight: 45, build: buildMoonflower },
  { itemId: 'herb', name: '草药', weight: 30, build: buildHerb },
  { itemId: 'venom_gland', name: '毒囊', weight: 25, build: buildVenomSac },
];

const energyMat = new THREE.MeshStandardMaterial({
  color: 0x8fe8ff, emissive: 0x33c8ff, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.4,
});
const energyCoreMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, emissive: 0x9be8ff, emissiveIntensity: 1.6, roughness: 0.2,
});
const scrapMat = new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.9, metalness: 0.5, flatShading: true });

function buildEnergyCore(): THREE.Group {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), energyMat);
  shell.position.y = 0.35;
  shell.rotation.set(0.4, 0.6, 0.2);
  g.add(shell);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), energyCoreMat);
  core.position.y = 0.35;
  g.add(core);
  return g;
}

function buildScrap(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const piece = new THREE.Mesh(
      new THREE.BoxGeometry(0.18 + Math.random() * 0.16, 0.08, 0.12 + Math.random() * 0.12),
      scrapMat,
    );
    piece.position.set((Math.random() - 0.5) * 0.3, 0.08 + i * 0.08, (Math.random() - 0.5) * 0.3);
    piece.rotation.set(Math.random(), Math.random() * Math.PI, Math.random());
    g.add(piece);
  }
  return g;
}

const CITY_DEFS: CollectibleDef[] = [
  { itemId: 'scrap_metal', name: '废金属', weight: 55, build: buildScrap },
  { itemId: 'herb', name: '草药', weight: 25, build: buildHerb },
  { itemId: 'energy_core', name: '能量核心', weight: 20, build: buildEnergyCore },
];

export class CollectibleSpawner {
  private scene: THREE.Scene;
  private items: Collectible[] = [];
  private nextId: number = 1;
  private clock: number = 0;
  private heightAt: (x: number, z: number) => number;
  private respawnSeconds: number;
  private defs: CollectibleDef[];

  constructor(scene: THREE.Scene, opts: CollectibleSpawnerOptions = {}) {
    this.scene = scene;
    this.heightAt = opts.heightAt ?? (() => 0);
    this.respawnSeconds = opts.respawnSeconds ?? 30;
    this.defs = opts.theme === 'jungle'
      ? JUNGLE_DEFS
      : (opts.theme === 'city' ? CITY_DEFS : DEFS);

    const count = opts.count ?? 18;
    const area = opts.area ?? 120;
    for (let i = 0; i < count; i++) {
      this.spawnOne(area);
    }

    // 固定位置采集物（能量核心等）
    for (const spec of opts.fixedSpawns ?? []) {
      this.spawnFixed(spec);
    }
  }

  private spawnFixed(spec: { x: number; z: number; y: number; itemId: string; name: string }): void {
    const allDefs = [...DEFS, ...JUNGLE_DEFS, ...CITY_DEFS];
    const def = allDefs.find((d) => d.itemId === spec.itemId) ?? this.defs[0];
    const mesh = def.build();
    mergeGroupMeshes(mesh);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(mesh);
    this.items.push({
      id: this.nextId++,
      itemId: spec.itemId,
      name: spec.name,
      mesh,
      baseY: spec.y,
      respawnTimer: 0,
    });
  }

  private spawnOne(area: number): void {
    const total = this.defs.reduce((s, d) => s + d.weight, 0);
    let roll = Math.random() * total;
    let def = this.defs[0];
    for (const d of this.defs) {
      roll -= d.weight;
      if (roll <= 0) { def = d; break; }
    }
    const x = (Math.random() - 0.5) * area;
    const z = (Math.random() - 0.5) * area;
    const y = this.heightAt(x, z);
    const mesh = def.build();
    mergeGroupMeshes(mesh);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(mesh);
    this.items.push({
      id: this.nextId++,
      itemId: def.itemId,
      name: def.name,
      mesh,
      baseY: y,
      respawnTimer: 0,
    });
  }

  /** 每帧：浮动动画 + 重生计时 */
  public tick(delta: number): void {
    this.clock += delta;
    for (const item of this.items) {
      if (item.respawnTimer > 0) {
        item.respawnTimer -= delta;
        if (item.respawnTimer <= 0) {
          item.mesh.visible = true;
        }
        continue;
      }
      item.mesh.position.y = item.baseY + Math.sin(this.clock * 1.8 + item.id) * 0.06;
      item.mesh.rotation.y += delta * 0.35;
    }
  }

  /** 找最近的可采集物 */
  public findNearby(pos: { x: number; z: number }, radius: number = 3.2): Collectible | null {
    let best: Collectible | null = null;
    let bestDist = radius;
    for (const item of this.items) {
      if (item.respawnTimer > 0) continue;
      const d = Math.hypot(item.mesh.position.x - pos.x, item.mesh.position.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  /** 采集：隐藏并启动重生计时 */
  public gather(item: Collectible): void {
    item.mesh.visible = false;
    item.respawnTimer = this.respawnSeconds;
  }
}
