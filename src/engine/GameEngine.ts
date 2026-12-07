/**
 * 边境传说 — Three.js 游戏引擎
 * 管理渲染、输入、场景、相机
 * 
 * 更新 (v1.2):
 * - 将攻击判定从 PlayerController 中解耦，改为事件驱动
 * - GameEngine 作为中央事件处理器，负责攻击检测、伤害计算、音效触发
 * - 优化相机更新顺序（先更新玩家，再更新相机）
 */

import * as THREE from 'three';
import { Renderer } from './Renderer';
import { CameraController } from './CameraController';
import { InputHandler } from './InputHandler';
import { TouchControls } from './TouchControls';
import { Scene } from '../game/scenes/Scene';
import { DefaultScene } from '../game/scenes/DefaultScene';
import { PlayerController, PlayerEvent, PlayerAttackEvent } from '../game/character/PlayerController';
import { GameOrchestrator } from '../GameOrchestrator';
import { LevelId, getActiveLevelId, setActiveLevelId } from '../data/levels/LevelDefs';
import { CharacterDef } from '../types';

// 攻击判定配置
const ATTACK_CONFIG = {
  range: 3.0,
  arcAngle: Math.PI / 2, // 90度扇形
  cooldown: 0.3,
  hitCooldown: 0.15,
};

export class GameEngine {
  private renderer: Renderer;
  private cameraController: CameraController;
  private inputHandler: InputHandler;
  private currentScene: Scene | null = null;
  private player: THREE.Object3D;
  private playerController: PlayerController | null = null;
  private isRunning: boolean = false;
  private touchControls: TouchControls | null = null;

  // ===== 玩法层（敌人/任务/战斗反馈/存档/技能） =====
  private orchestrator: GameOrchestrator | null = null;
  private gameplayStarted: boolean = false;
  private fxCanvas: HTMLCanvasElement | null = null;
  private debugEl: HTMLElement | null = null;

  // ===== v1.2: 攻击事件系统 =====
  private attackCooldownTimer: number = 0;
  private hitCooldownTimer: number = 0;
  private hitEnemies: Set<string> = new Set(); // 防止单帧重复伤害

  // ===== 鼠标拖拽视角 =====
  private readonly gameCanvas: HTMLCanvasElement;
  private draggingView: boolean = false;
  private lastMouseX: number = 0;
  private lastMouseY: number = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.gameCanvas = canvas;
    this.renderer = new Renderer(canvas);

    // 创建玩家对象
    this.player = new THREE.Object3D();
    this.player.position.set(0, 0.5, 0);
    this.renderer.getScene().add(this.player);

    // 创建输入处理器
    this.inputHandler = new InputHandler();

    // 移动端触控：摇杆移动 / 右侧拖动视角 / 攻击跳跃互动按钮
    // 右侧手势：双指捏合缩放镜头、双击锁定/释放视角
    this.touchControls = new TouchControls({
      onMove: (x, y) => this.inputHandler.setVirtualMove(x, y),
      onLook: (dx, dy) => this.cameraController.onMouseMove(dx * 1.6, dy * 1.6),
      onZoom: (spanDelta) => this.cameraController.onPinchZoom(spanDelta),
      onViewLockChange: (locked) => {
        console.log(locked ? '[Touch] 视角已锁定（双击解锁）' : '[Touch] 视角已释放');
      },
      onButton: (name, pressed) => {
        if (name === 'interact') {
          if (pressed) this.synthesizeKey('KeyE', 'e');
          return;
        }
        if (name === 'attack') {
          this.inputHandler.setVirtualButton('attack', pressed);
          if (pressed) this.orchestrator?.triggerAttack();
          return;
        }
        this.inputHandler.setVirtualButton('jump', pressed);
      },
      onSkill: (slot) => this.orchestrator?.castSkillBySlot(slot),
    });

    // 创建相机控制器
    this.cameraController = new CameraController(
      this.renderer.getCamera(),
      this.player,
      this.inputHandler.getState()
    );

    // 添加渲染回调
    this.renderer.addRenderCallback((delta) => {
      this.onRender(delta);
    });

    // 鼠标拖拽/滚轮控制视角
    this.setupMouseLook();

    console.log('[GameEngine] 引擎已初始化');
    console.log('[GameEngine] WASD 移动 | 鼠标控制视角 | 左键攻击');
    console.log('[GameEngine] Shift 冲刺 | 空格 翻滚 | E 互动');
  }

  /**
   * 鼠标视角控制：
   * - 按住左键或右键拖动旋转视角
   * - 指针锁定后移动鼠标旋转
   * - 滚轮缩放
   */
  private setupMouseLook(): void {
    const canvas = this.gameCanvas;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousedown', (e) => {
      if (!this.gameplayStarted) return;
      if (e.button !== 0 && e.button !== 2) return;
      // 只有从游戏画布起手才进入拖拽，避免在背包/合成等面板里拖动也转视角
      if (e.target !== canvas) return;
      this.draggingView = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
      // 指针锁定：直接使用 movement 增量
      if (document.pointerLockElement === canvas) {
        this.cameraController.onMouseMove(e.movementX || 0, e.movementY || 0);
        return;
      }
      if (!this.draggingView) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.cameraController.onMouseMove(dx, dy);
    });

    window.addEventListener('mouseup', () => { this.draggingView = false; });
    window.addEventListener('blur', () => { this.draggingView = false; });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cameraController.onWheel(e.deltaY);
    }, { passive: false });
  }

  /**
   * 初始化游戏引擎（异步加载场景）
   */
  async init(): Promise<void> {
    // 关卡：URL ?level= 优先，其次本地存储（并写回存储，刷新后保持一致）
    const levelId: LevelId = getActiveLevelId();
    setActiveLevelId(levelId);

    // 创建当前关卡场景
    this.currentScene = new DefaultScene(
      this.renderer.getScene(),
      this.renderer.getCamera(),
      levelId,
    );

    // 加载场景
    await this.currentScene.load();

    // 相机防穿地：注入本关地形高度采样
    this.cameraController.setHeightAtProvider(
      (x, z) => (this.currentScene as any)?.getHeightAt?.(x, z) ?? 0
    );
    // 相机防穿模：注入本关遮挡盒（岩石 / 建筑 / 平台的 AABB）
    this.cameraController.setOccluderBoxes(
      (this.currentScene as any)?.getCameraOccluderBoxes?.() ?? null
    );

    // 获取角色并复用场景创建的角色控制器（带地面碰撞检测）
    const character = (this.currentScene as any)?.getCharacter?.() as any;
    if (character) {
      const sceneController = (this.currentScene as any)?.getPlayerController?.() as PlayerController | null;
      this.playerController = sceneController ?? new PlayerController(character);
      this.playerController.setClimbZones((this.currentScene as any)?.getClimbZones?.() ?? []);
      this.playerController.setSlowZones((this.currentScene as any)?.getSlowZones?.() ?? []);

      // ===== v1.2: 订阅玩家攻击事件 =====
      this.playerController.addEventListener(this.onPlayerEvent);
    }

    // 玩法层：敌人 / BOSS / 任务 / 战斗反馈 / 拾取 / 存档 / 技能
    this.setupGameplay();

    // 开始渲染循环
    this.isRunning = true;
    this.renderer.start();

    console.log('[GameEngine] 场景加载完成');
    console.log('[GameEngine] 双击画布锁定鼠标 | 开始游戏');
  }

  /**
   * 初始化玩法层（GameOrchestrator），并把角色真实位置注入战斗/任务系统
   */
  private setupGameplay(): void {
    const fxCanvas = document.getElementById('fx-canvas') as HTMLCanvasElement | null;
    if (!fxCanvas) {
      console.warn('[GameEngine] 未找到 #fx-canvas，玩法叠加层不可用');
      return;
    }
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;

    this.fxCanvas = fxCanvas;
    const levelId: LevelId = (this.currentScene as any)?.getLevelId?.() ?? 'mountain_pass';
    this.orchestrator = new GameOrchestrator(
      this.renderer.getRenderer(),
      this.renderer.getScene(),
      this.renderer.getCamera(),
      fxCanvas,
      (x, z) => (this.currentScene as any)?.getHeightAt?.(x, z) ?? 0,
      levelId,
    );
    this.orchestrator.setPlayerPositionProvider(() => ({
      x: this.player.position.x,
      z: this.player.position.z,
    }));
    // 死亡复活：回到本关出生点并同步引擎侧的玩家坐标
    this.orchestrator.setRespawnPlayerHandler(() => {
      (this.currentScene as any)?.respawnPlayer?.();
      const position = this.playerController?.getCharacter().getPosition();
      if (position) this.player.position.copy(position);
    });

    window.addEventListener('resize', this.onOverlayResize);

    // 调试模式（?debug=1）：左下角显示角色坐标/落地状态，便于自动化验证
    if (new URLSearchParams(window.location.search).has('debug')) {
      const el = document.createElement('div');
      el.id = 'debug-state';
      el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:50;'
        + 'color:#7CFC00;font:12px/1.5 monospace;background:rgba(0,0,0,0.65);padding:4px 8px;border-radius:4px;';
      document.body.appendChild(el);
      this.debugEl = el;
    }
  }

  private updateDebugState(): void {
    if (!this.debugEl) return;
    const p = this.player.position;
    const grounded = this.playerController?.getIsGrounded() ?? false;
    const state = this.playerController?.getCharacter().getState() ?? '-';
    const input = this.inputHandler.getState();
    const keys = (['forward', 'backward', 'left', 'right'] as const)
      .filter((k) => input[k]).join(',') || '-';
    const charYaw = this.playerController?.getCharacter().getRoot().rotation.y ?? 0;
    const camYaw = this.cameraController.getSmoothedAngles().yaw;
    const renderInfo = this.renderer.getLastRenderStats();
    this.debugEl.textContent =
      `pos ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} | grounded ${grounded} | ${state}`
      + ` | input ${keys} | charYaw ${charYaw.toFixed(2)} | camYaw ${camYaw.toFixed(2)}`
      + ` | calls ${renderInfo.calls} | tris ${renderInfo.triangles}`;
  }

  private onOverlayResize = (): void => {
    if (!this.fxCanvas || !this.orchestrator) return;
    this.fxCanvas.width = window.innerWidth;
    this.fxCanvas.height = window.innerHeight;
    this.orchestrator.resizeOverlay(window.innerWidth, window.innerHeight);
  };

  /** 触屏按钮 → 合成键盘事件（供玩法层 InputManager 消费） */
  private synthesizeKey(code: string, key: string): void {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
  }

  /** 是否有模态界面打开（选人 / 背包 / 合成 / 通关 / 对话） */
  private isModalOpen(): boolean {
    if (!this.gameplayStarted) return true;
    return !!document.querySelector('.overlay-screen:not(.hidden)')
      || !!document.querySelector('#dialogue-panel:not(.hidden)');
  }

  /** 由角色选择界面「开始冒险」触发，激活玩法层 */
  public startGameplay(): void {
    if (!this.orchestrator || this.gameplayStarted) return;
    this.gameplayStarted = true;
    this.orchestrator.start();
    console.log('[GameEngine] 玩法层已激活（任务/敌人/BOSS）');
  }

  /**
   * 每帧更新
   * 修复关键：先更新玩家位置，再更新相机
   */
  onRender(delta: number): void {
    // 模态面板（背包/合成/对话/通关）打开时冻结移动与攻击
    const modalOpen = this.isModalOpen();
    const input = this.inputHandler.getState();
    if (modalOpen) {
      input.forward = false;
      input.backward = false;
      input.left = false;
      input.right = false;
      input.sprint = false;
      input.jump = false;
      input.attack = false;
      input.interact = false;
      input.sneak = false;
    }

    // 1. 先更新输入和玩家控制器
    this.cameraController.setInput(input);
    
    if (this.playerController) {
      this.playerController.setInput(input);
      
      // 计算相机方向向量（相机位于玩家后方的 +Z 侧，因此视线前方取反）
      const angles = this.cameraController.getSmoothedAngles();
      const cameraForward = new THREE.Vector3(-Math.sin(angles.yaw), 0, -Math.cos(angles.yaw)).normalize();
      const cameraRight = new THREE.Vector3(0, 0, 0);
      cameraRight.crossVectors(cameraForward, new THREE.Vector3(0, 1, 0)).normalize();
      
      // 更新玩家（在相机之前！）
      this.playerController.update(delta, cameraForward, cameraRight);
    }

    // 2. 先更新玩家位置（在相机 update 之前）
    if (this.playerController) {
      const charPos = this.playerController.getCharacter().getPosition();
      this.player.position.copy(charPos);
    }

    // 3. 相机目标跟随玩家位置（直接赋值，不滞后）
    this.cameraController.getTarget().position.copy(this.player.position);

    // 4. 最后更新相机（此时目标位置已是最新的）
    this.cameraController.update(delta);

    // 5. 更新场景
    if (this.currentScene) {
      this.currentScene.update(delta);
    }

    // 6. 玩法层（敌人 AI / 任务进度 / 战斗反馈 / 2D 叠加层）
    if (this.orchestrator && this.gameplayStarted) {
      this.orchestrator.setPlayerStealth(this.playerController?.getIsSneaking() ?? false);
      this.orchestrator.update(Math.min(delta, 0.1));
      this.orchestrator.renderOverlay();
    }

    // 7. 调试信息
    this.updateDebugState();
  }

  /** ===== v1.2: 玩家事件处理 ===== */
  private onPlayerEvent = (event: PlayerEvent): void => {
    switch (event.type) {
      case 'attack':
        this.handleAttack(event as PlayerAttackEvent);
        break;
      case 'hit':
        // 命中反馈（浮动文字、音效等）
        this.handleHit(event);
        break;
      default:
        break;
    }
  };

  /**
   * v1.2: 处理玩家攻击事件
   * - 在玩家前方扇形范围内检测敌人
   * - 对范围内的敌人造成攻击伤害
   */
  private handleAttack(event: PlayerAttackEvent): void {
    // 冷却检查
    if (this.attackCooldownTimer > 0) return;
    this.attackCooldownTimer = ATTACK_CONFIG.cooldown;

    const playerPos = this.player.position;
    // 使用角色朝向（root.rotation.y 由控制器平滑转向），而不是始终为 0 的占位对象
    const character = (this.currentScene as any)?.getCharacter?.();
    const playerYaw: number = character?.getRoot?.().rotation.y ?? 0;
    const forward = new THREE.Vector3(
      Math.sin(playerYaw), 0, Math.cos(playerYaw)
    ).normalize();

    // 获取场景中所有敌人并检测命中
    const enemies = (this.currentScene as any)?.getAliveEnemies?.() || [];
    for (const enemy of enemies) {
      const dx = enemy.mesh.position.x - playerPos.x;
      const dz = enemy.mesh.position.z - playerPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > ATTACK_CONFIG.range) continue;

      // 检查是否在攻击扇形范围内
      const dirToEnemy = new THREE.Vector3(dx, 0, dz).normalize();
      const dot = forward.dot(dirToEnemy);
      const angle = Math.acos(Math.min(1, Math.max(-1, dot)));

      if (angle > ATTACK_CONFIG.arcAngle / 2) continue;

      // 命中！
      const damage = this.calculateDamage(dist);
      const enemyKey = enemy.def.id;

      if (this.hitCooldownTimer <= 0) {
        this.applyDamageToEnemy(enemy, damage);
        this.hitEnemies.add(enemyKey);

        // 派发命中事件
        this.playerController?.emit({
          type: 'hit',
          timestamp: Date.now(),
          targetId: enemyKey,
          damage: damage,
        });
      }
    }

    // 清除已击中的敌人（允许重新攻击）
    if (this.hitCooldownTimer <= 0) {
      this.hitCooldownTimer = ATTACK_CONFIG.hitCooldown;
    }
  }

  /**
   * v1.2: 计算伤害值
   * 基于距离衰减 + 随机浮动
   */
  private calculateDamage(distance: number): number {
    const baseDamage = 10;
    const distanceFactor = 1 - (distance / ATTACK_CONFIG.range) * 0.5;
    const randomFactor = 0.8 + Math.random() * 0.4;
    return Math.round(baseDamage * distanceFactor * randomFactor);
  }

  /**
   * v1.2: 对敌人应用伤害
   */
  private applyDamageToEnemy(enemy: any, damage: number): void {
    if (!enemy || !enemy.mesh) return;
    if (!(enemy as any).isDead) {
      const hud = (this.currentScene as any)?.getHUDSystem?.();
      if (hud && typeof hud.addFloatingText === 'function') {
        hud.addFloatingText('-' + damage, enemy.position.x, enemy.position.z, 0xff4444);
      }
      (enemy as any).currentHp -= damage;
      // 击杀检测
      if ((enemy as any).currentHp <= 0) {
        (enemy as any).isDead = true;
        (enemy as any).mesh.visible = false;
        console.log('[GameEngine] 击杀敌人:', (enemy as any).def?.name);
      }
    }
  }

  /**
   * v1.2: 处理命中反馈
   */
  private handleHit(event: any): void {
    // 可以在这里添加命中音效、屏幕闪烁等反馈
    // 暂留扩展点
  }

  /**
   * 加载新场景
   */
  async loadScene(scene: Scene): Promise<void> {
    if (this.currentScene) {
      await this.currentScene.unload();
    }
    this.currentScene = scene;
    await scene.load();
  }

  /**
   * 停止引擎
   */
  stop(): void {
    this.isRunning = false;
    this.renderer.stop();
  }

  // ==================== Getters ====================
  getRenderer(): Renderer { return this.renderer; }
  getCameraController(): CameraController { return this.cameraController; }
  getInputHandler(): InputHandler { return this.inputHandler; }
  getCurrentScene(): Scene | null { return this.currentScene; }
  getPlayer(): THREE.Object3D { return this.player; }
  getPlayerController(): PlayerController | null { return this.playerController; }
  getOrchestrator(): GameOrchestrator | null { return this.orchestrator; }

  /**
   * 获取相机前方方向（用于角色移动）
   */
  getCameraForward(): THREE.Vector3 {
    const angles = this.cameraController.getSmoothedAngles();
    return new THREE.Vector3(-Math.sin(angles.yaw), 0, -Math.cos(angles.yaw)).normalize();
  }

  /**
   * 获取相机右方方向（用于角色移动）
   */
  getCameraRight(): THREE.Vector3 {
    const angles = this.cameraController.getSmoothedAngles();
    const forward = new THREE.Vector3(-Math.sin(angles.yaw), 0, -Math.cos(angles.yaw));
    const right = new THREE.Vector3();
    right.crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    return right;
  }
}
