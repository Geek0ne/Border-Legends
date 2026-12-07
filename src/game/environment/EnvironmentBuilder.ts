/**
 * 边境传说 — 环境构建器
 * 一键装配：天空 / 地形 / 远山 / 岩石 / 植被
 * 支持山地与丛林两种主题
 */
import * as THREE from 'three';
import { Noise2D } from './Noise';
import { SkySystem } from './SkySystem';
import { Terrain, TerrainPalette, MOUNTAIN_PALETTE, JUNGLE_PALETTE, CITY_PALETTE } from './Terrain';
import { createMountainRing } from './Mountains';
import { scatterVegetation, createBoulder, VegetationHandle } from './Vegetation';
import { scatterJungleFlora, JungleFloraHandle } from './JungleFlora';
import { buildCityScape, CityScapeHandle } from './CityScape';
import {
  getLODManager, resetLODManager, makeLodItem, LODManager,
} from './LODManager';
import { disposeBatchCache } from './BatchUtils';
import type { LevelTheme } from '../../data/levels/LevelDefs';

export interface EnvironmentHandle {
  terrain: Terrain;
  sky: SkySystem;
  /** 需要参与碰撞检测的网格（地形 + 大岩石） */
  colliders: THREE.Mesh[];
  /** 相机遮挡盒（岩石 / 建筑 / 平台的简化 AABB），用于相机防穿模 */
  occluderBoxes: THREE.Box3[];
  /** 地形高度采样 */
  heightAt(x: number, z: number): number;
  /** 每帧驱动云层/风场/LOD（相机位置供 LOD 分级） */
  update(delta: number, cameraPosition?: THREE.Vector3): void;
  /** LOD 管理器（树木/岩石/草丛分级） */
  getLOD(): LODManager;
  /** 关卡切换时释放：清空合批缓存与 LOD 注册 */
  dispose(): void;
}

export interface EnvironmentOptions {
  size?: number;
  seed?: number;
  theme?: LevelTheme;
  skyHorizon?: string;
  skyZenith?: string;
  sunDirection?: THREE.Vector3;
  /** 城市关卡的可站立平台 */
  platforms?: Array<{ x: number; z: number; width: number; depth: number; height: number }>;
}

export function buildEnvironment(scene: THREE.Scene, opts: EnvironmentOptions = {}): EnvironmentHandle {
  const seed = opts.seed ?? 1337;
  const size = opts.size ?? 260;
  const theme = opts.theme ?? 'mountain';
  const isJungle = theme === 'jungle';
  const isCity = theme === 'city';
  const noise = new Noise2D(seed + 5);

  // 新场景构建：清空上一场的 LOD 注册（合批缓存保留，同场景重建可命中）
  const lod = resetLODManager();

  // ====== 地形 ======
  const palette: TerrainPalette = isCity ? CITY_PALETTE : (isJungle ? JUNGLE_PALETTE : MOUNTAIN_PALETTE);
  const terrain = new Terrain(size, 128, seed, palette);
  scene.add(terrain.mesh);

  // ====== 天空 ======
  const sky = new SkySystem({
    horizonColor: opts.skyHorizon ?? (isCity ? '#6a5a8a' : (isJungle ? '#a7c4a0' : '#b9d2e6')),
    zenithColor: opts.skyZenith ?? (isCity ? '#221b38' : (isJungle ? '#2f5d45' : '#4478b8')),
    sunColor: isCity ? '#e0d0ff' : (isJungle ? '#eaffd2' : '#fff2d0'),
    sunDirection: opts.sunDirection
      ?? (isCity
        ? new THREE.Vector3(-0.35, 0.55, 0.45)
        : (isJungle ? new THREE.Vector3(0.35, 0.55, 0.4) : new THREE.Vector3(0.55, 0.62, 0.55))),
  });
  scene.add(sky.group);

  // ====== 远山（山地专属）======
  if (!isJungle && !isCity) {
    createMountainRing(scene, seed + 17);
  }

  // ====== 大岩石（碰撞体）======
  const colliders: THREE.Mesh[] = [terrain.mesh];
  const occluderBoxes: THREE.Box3[] = [];
  if (!isCity) {
    const boulderSpots = isJungle
      ? [
          { x: 18, z: 16, s: 2.2 },
          { x: -22, z: 24, s: 2.6 },
          { x: 26, z: -18, s: 2.0 },
        ]
      : [
          { x: 20, z: 15, s: 2.6 },
          { x: -15, z: 25, s: 3.1 },
          { x: 30, z: -20, s: 2.2 },
          { x: -25, z: -15, s: 3.4 },
          { x: 10, z: -35, s: 2.4 },
          { x: -34, z: 32, s: 2.8 },
        ];
    for (const spot of boulderSpots) {
      const rock = createBoulder(spot.s, noise, spot.x * 3.7 + spot.z);
      const baseY = terrain.heightAt(spot.x, spot.z);
      rock.position.set(spot.x, baseY + spot.s * 0.32, spot.z);
      rock.rotation.y = spot.x * 0.7;
      scene.add(rock);
      colliders.push(rock);
      // 相机遮挡盒：岩石近似为略缩的立方体（噪声形变后半径约 s*1.3）
      occluderBoxes.push(new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(spot.x, baseY + spot.s * 0.32 + spot.s * 0.8, spot.z),
        new THREE.Vector3(spot.s * 2.0, spot.s * 1.9, spot.s * 2.0),
      ));
    }

    // 散布小岩石（装饰）：完整网格近景 / 低模色块中景 / 远处隐藏（LOD）
    const decorRocks = isJungle ? 12 : 26;
    const proxyGeo = new THREE.DodecahedronGeometry(1, 0);
    const proxyMat = new THREE.MeshStandardMaterial({
      color: 0x8a8478, roughness: 0.95, metalness: 0.04, flatShading: true,
    });
    for (let i = 0; i < decorRocks; i++) {
      const x = (Math.random() - 0.5) * 190;
      const z = (Math.random() - 0.5) * 190;
      if (Math.sqrt(x * x + z * z) < 10) continue;
      const size = 0.3 + Math.random() * 0.8;
      const rock = createBoulder(size, noise, i * 13.1);
      const y = terrain.heightAt(x, z) + 0.15;
      rock.position.set(x, y, z);
      rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      scene.add(rock);

      // 低模替身：共享几何体的色块（噪声形变后半径约 size*1.3）
      const proxy = new THREE.Mesh(proxyGeo, proxyMat);
      proxy.position.copy(rock.position);
      proxy.scale.setScalar(size * 1.25);
      proxy.visible = false;
      scene.add(proxy);

      lod.add(makeLodItem(x, y, z, (tier) => {
        rock.visible = tier === 0;
        proxy.visible = tier === 1;
      }));
    }
  }

  // ====== 植被 / 城市 ======
  let vegetation: VegetationHandle | JungleFloraHandle | CityScapeHandle | null = null;
  if (isCity) {
    const city = buildCityScape(scene, {
      heightAt: (x, z) => terrain.heightAt(x, z),
      platforms: opts.platforms ?? [],
      seed,
    });
    colliders.push(...city.colliders);
    occluderBoxes.push(...city.occluderBoxes);
    vegetation = city;
  } else if (isJungle) {
    vegetation = scatterJungleFlora(scene, (x, z) => terrain.heightAt(x, z), seed + 31);
  } else {
    vegetation = scatterVegetation(scene, (x, z) => terrain.heightAt(x, z), seed + 31);
  }

  return {
    terrain,
    sky,
    colliders,
    occluderBoxes,
    heightAt: (x: number, z: number) => terrain.heightAt(x, z),
    update(delta: number, cameraPosition?: THREE.Vector3): void {
      sky.update(delta);
      vegetation?.update(delta);
      if (cameraPosition) lod.update(cameraPosition.x, cameraPosition.y, cameraPosition.z);
    },
    getLOD(): LODManager {
      return getLODManager();
    },
    dispose(): void {
      disposeBatchCache();
      resetLODManager();
    },
  };
}
