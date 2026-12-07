/**
 * 边境传说 — 山地关卡场景
 * 环境系统：渐变天空 + 太阳/云层 + FBM 地形 + 远景雪山 + 植被/风场
 * 含玩家角色控制器与收集品
 */

import * as THREE from 'three';
import { Scene } from './Scene';
import { CharacterModel, CharacterState } from '../character/CharacterModel';
import { PlayerController } from '../character/PlayerController';
import { GroundDetector } from '../collision/GroundDetector';
import { buildEnvironment, EnvironmentHandle } from '../environment/EnvironmentBuilder';
import { createVineClimbSpots, createSwampPools, createWaterfalls, JungleWaterHandle } from '../environment/JungleFlora';
import { ClimbZone, SlowZone } from '../character/PlayerController';
import { getLevelDef, LevelDef, LevelId } from '../../data/levels/LevelDefs';
import { isTouchDevice } from '../../utils';

export class DefaultScene extends Scene {
  private groundDetector: GroundDetector = new GroundDetector();
  private playerController: PlayerController | null = null;
  private groundMeshes: THREE.Mesh[] = [];
  private env: EnvironmentHandle | null = null;
  private water: JungleWaterHandle | null = null;
  private level: LevelDef;
  /** 收集品标记缓存，避免每帧遍历整个场景 */
  private collectibleMarkers: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, levelId: LevelId = 'mountain_pass') {
    super(scene, camera, getLevelDef(levelId).scene);
    this.level = getLevelDef(levelId);
  }

  async load(): Promise<void> {
    this.setSceneConfig();

    // 环境：天空 + 地形 + 岩石 + 植被（按关卡主题）
    this.env = buildEnvironment(this.scene, {
      size: 260,
      seed: this.level.id === 'emerald_jungle' ? 4242 : (this.level.id === 'ruined_metropolis' ? 9001 : 1337),
      theme: this.level.theme,
      platforms: this.level.platforms,
    });
    this.groundMeshes.push(...this.env.colliders);

    // 山地关卡保留显式收集品标记（丛林使用动态采集物）
    if (this.level.theme === 'mountain') {
      this.createCollectibleMarkers();
    } else if (this.level.climbZones.length > 0) {
      // 丛林：藤蔓攀爬点
      createVineClimbSpots(this.scene, this.level.climbZones, (x, z) => this.env!.heightAt(x, z));
      console.log(`[DefaultScene] 攀爬藤蔓 ${this.level.climbZones.length} 处`);
    }

    if (this.level.theme === 'jungle') {
      // 丛林水域：沼泽与瀑布
      const heightAt = (x: number, z: number) => this.env!.heightAt(x, z);
      const swamps = createSwampPools(this.scene, this.level.swamps, heightAt);
      const falls = createWaterfalls(this.scene, this.level.waterfalls, heightAt);
      this.water = {
        update: (delta: number) => {
          swamps.update(delta);
          falls.update(delta);
        },
      };
      console.log(`[DefaultScene] 沼泽 ${this.level.swamps.length} 处 / 瀑布 ${this.level.waterfalls.length} 处`);
    }

    if (this.level.theme === 'city') {
      console.log(`[DefaultScene] 城市平台 ${this.level.platforms.length} 个 / 能量核心 ${this.level.fixedCollectibles.length} 个`);
    }

    // 注册碰撞体到地面检测器
    this.groundDetector.setColliders(this.groundMeshes);

    // 创建玩家角色
    this.setupPlayer();

    console.log(`[DefaultScene] ${this.level.name} 场景加载完成（环境系统 + 玩家角色）`);
  }

  /** 当前关卡 id */
  public getLevelId(): LevelId {
    return this.level.id;
  }

  /** 本关可攀爬区域（按地形高度计算底座） */
  public getClimbZones(): ClimbZone[] {
    if (!this.env) return [];
    return this.level.climbZones.map((zone) => ({
      ...zone,
      baseY: this.env!.heightAt(zone.x, zone.z),
    }));
  }

  /** 本关减速区域（沼泽） */
  public getSlowZones(): SlowZone[] {
    return this.level.swamps.map((s) => ({
      x: s.x, z: s.z, radius: s.radius, factor: 0.55,
    }));
  }

  private setSceneConfig(): void {
    const config = this.config;
    const fogColor = new THREE.Color(config.environment.fogColor);
    this.scene.fog = new THREE.FogExp2(fogColor, config.environment.fogDensity);
    this.scene.background = new THREE.Color(config.environment.backgroundColor);

    const ambientColor = new THREE.Color(config.environment.ambientColor);
    const ambientLight = new THREE.AmbientLight(ambientColor, config.environment.ambientLight);
    this.scene.add(ambientLight);

    const dirColor = new THREE.Color(config.environment.directionalLight.color);
    const dirLight = new THREE.DirectionalLight(dirColor, config.environment.directionalLight.intensity);
    dirLight.position.set(
      config.environment.directionalLight.position[0],
      config.environment.directionalLight.position[1],
      config.environment.directionalLight.position[2]
    );
    dirLight.castShadow = true;
    const shadowSize = isTouchDevice() ? 1024 : 2048;
    dirLight.shadow.mapSize.width = shadowSize;
    dirLight.shadow.mapSize.height = shadowSize;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 200;
    dirLight.shadow.camera.left = -80;
    dirLight.shadow.camera.right = 80;
    dirLight.shadow.camera.top = 80;
    dirLight.shadow.camera.bottom = -80;
    this.scene.add(dirLight);

    const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x4a6741, 0.3);
    this.scene.add(hemiLight);
  }



  /**
   * 创建收集品标记
   */
  private createCollectibleMarkers(): void {
    const markers = [
      { x: 10, z: 10, label: '矿石' },
      { x: -12, z: 8, label: '草药' },
      { x: 8, z: -15, label: '松果' },
      { x: -20, z: -10, label: '矿石' },
      { x: 25, z: -25, label: '草药' },
    ];

    const groundY = (x: number, z: number): number => (this.env ? this.env.heightAt(x, z) : 0);

    for (const m of markers) {
      // 发光水晶体（保留 0xffff00 emissive 语义，供 update() 浮动动画识别）
      const geo = new THREE.OctahedronGeometry(0.38, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffe066, emissive: 0xffff00, emissiveIntensity: 0.7,
        transparent: true, opacity: 0.85, roughness: 0.25, metalness: 0.1,
      });
      const marker = new THREE.Mesh(geo, mat);
      marker.position.set(m.x, groundY(m.x, m.z) + 1, m.z);
      marker.scale.y = 1.6;
      this.scene.add(marker);
      this.collectibleMarkers.push(marker);

      // 标签
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 0, 256, 64);
        ctx.fillStyle = '#ffff00';
        ctx.font = 'bold 28px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`[E] ${m.label}`, 128, 32);
      }

      const texture = new THREE.CanvasTexture(canvas);
      const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(m.x, groundY(m.x, m.z) + 2.6, m.z);
      sprite.scale.set(3, 0.75, 1);
      this.scene.add(sprite);
    }
  }

  /**
   * 设置玩家角色
   */
  private setupPlayer(): void {
    // 创建角色模型（落在地形表面）
    const spawnY = this.env ? this.env.heightAt(0, 0) : 0;
    const character = new CharacterModel();
    character.getRoot().position.set(0, spawnY + 0.1, 0);
    this.scene.add(character.getRoot());

    // 创建地面检测器
    this.groundDetector.setColliders(this.groundMeshes);

    // 创建玩家控制器
    this.playerController = new PlayerController(character, this.groundDetector);
  }

  /**
   * 获取玩家位置（供其他系统使用）
   */
  public getPlayerPosition(): THREE.Vector3 | null {
    if (!this.playerController) return null;
    return this.playerController.getCharacter().getPosition();
  }

  /**
   * 获取角色模型
   */
  public getCharacter(): CharacterModel {
    return this.playerController?.getCharacter() || new CharacterModel();
  }

  /** 场景创建的角色控制器（含地面碰撞检测），供引擎复用 */
  public getPlayerController(): PlayerController | null {
    return this.playerController;
  }

  /** 死亡后在关卡出生点复活 */
  public respawnPlayer(): void {
    if (!this.playerController) return;
    const spawn = this.level.spawn;
    const y = this.env ? this.env.heightAt(spawn.x, spawn.z) : 0;
    this.playerController.respawnAt(spawn.x, y + 0.1, spawn.z);
  }

  public getGroundDetector(): GroundDetector | null {
    return this.groundDetector;
  }

  /** 地形高度采样（敌人/采集物贴地、任务地标判定） */
  public getHeightAt(x: number, z: number): number {
    return this.env ? this.env.heightAt(x, z) : 0;
  }

  /** 相机遮挡盒：岩石 / 建筑 / 平台的简化 AABB（用于相机防穿模） */
  public getCameraOccluderBoxes(): THREE.Box3[] {
    return this.env ? this.env.occluderBoxes : [];
  }

  update(delta: number): void {
    // 环境动画（云层漂移 + 草地风场）+ LOD 分级（树木/岩石/草丛）
    this.env?.update(delta, this.camera.position);
    // 沼泽/瀑布动画
    this.water?.update(delta);

    // 收集品标记上下浮动动画（只遍历缓存的标记，避免全场景 traverse）
    const time = this.clock.getElapsedTime() || 0;
    for (const marker of this.collectibleMarkers) {
      const baseY = this.env ? this.env.heightAt(marker.position.x, marker.position.z) + 1 : 1;
      marker.position.y = baseY + Math.sin(time * 2 + marker.position.x) * 0.3;
      marker.rotation.y += delta * 1.2;
      const mat = marker.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.7 + Math.sin(time * 3 + marker.position.z) * 0.15;
    }
  }

  /**
   * 检查玩家是否与收集品标记相邻
   */
  public getNearbyCollectibles(playerPos: THREE.Vector3, radius: number = 3): string[] {
    const nearby: string[] = [];
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Sprite) {
        const dist = obj.position.distanceTo(playerPos);
        if (dist < radius) {
          nearby.push(`${obj.position.x.toFixed(1)},${obj.position.z.toFixed(1)}`);
        }
      }
    });
    return nearby;
  }
}

