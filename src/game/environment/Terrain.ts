/**
 * 边境传说 — 地形系统
 * FBM 噪声起伏 + 顶点着色（草/岩/雪按高度与坡度混合）
 * 提供 heightAt() 供植被、岩石、角色落点采样
 */
import * as THREE from 'three';
import { Noise2D } from './Noise';

export interface TerrainPalette {
  grassLow: string;
  grassHigh: string;
  rock: string;
  dirt: string;
  /** 设为 null 表示该主题不出现积雪 */
  snow?: string | null;
}

export const MOUNTAIN_PALETTE: TerrainPalette = {
  grassLow: '#3f7a3c',
  grassHigh: '#5c9450',
  rock: '#7d7468',
  dirt: '#7a6a4f',
  snow: '#e8eef2',
};

export const JUNGLE_PALETTE: TerrainPalette = {
  grassLow: '#245030',
  grassHigh: '#3a7a45',
  rock: '#55604a',
  dirt: '#463a28',
  snow: null,
};

export const CITY_PALETTE: TerrainPalette = {
  grassLow: '#3a3a45',
  grassHigh: '#4b4b58',
  rock: '#6f6f7a',
  dirt: '#4a4238',
  snow: null,
};

export class Terrain {
  public readonly mesh: THREE.Mesh;
  private noise: Noise2D;

  constructor(
    size: number = 260,
    segments: number = 128,
    seed: number = 1337,
    palette: TerrainPalette = MOUNTAIN_PALETTE,
  ) {
    this.noise = new Noise2D(seed);

    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    // ====== 起伏 ======
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.heightAt(x, z));
    }
    geo.computeVertexNormals();

    // ====== 顶点着色：草 → 岩 → 雪 ======
    const colors = new Float32Array(pos.count * 3);
    const normals = geo.attributes.normal as THREE.BufferAttribute;
    const grassLow = new THREE.Color(palette.grassLow);
    const grassHigh = new THREE.Color(palette.grassHigh);
    const rockCol = new THREE.Color(palette.rock);
    const snowCol = palette.snow ? new THREE.Color(palette.snow) : null;
    const dirtCol = new THREE.Color(palette.dirt);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const slope = 1 - normals.getY(i); // 0 平坦 → 1 峭壁

      // 基础草色随高度变浅，混一点泥土色制造斑驳
      const t = THREE.MathUtils.clamp((y + 4) / 12, 0, 1);
      tmp.copy(grassLow).lerp(grassHigh, t);
      const patch = this.noise.noise(pos.getX(i) * 0.08, pos.getZ(i) * 0.08) * 0.5 + 0.5;
      tmp.lerp(dirtCol, patch * 0.28);

      // 陡坡露岩
      tmp.lerp(rockCol, THREE.MathUtils.smoothstep(slope, 0.18, 0.55));
      // 高处积雪（丛林主题无雪）
      if (snowCol) {
        tmp.lerp(snowCol, THREE.MathUtils.smoothstep(y, 7.5, 11));
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.position.y = 0;
  }

  /**
   * 地形高度采样（与生成时完全一致的公式）
   * 中心活动区压平，远处起伏加大
   */
  public heightAt(x: number, z: number): number {
    const rolling = this.noise.fbm(x * 0.013, z * 0.013, 4) * 7.0;
    const detail = this.noise.fbm(x * 0.06 + 31.7, z * 0.06 + 11.3, 2) * 1.1;
    const dist = Math.sqrt(x * x + z * z);
    const flat = THREE.MathUtils.smoothstep(dist, 16, 60); // 0=中心平地 1=野外
    return (rolling + detail) * (0.12 + 0.88 * flat);
  }
}
