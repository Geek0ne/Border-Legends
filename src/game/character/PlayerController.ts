/**
 * 边境传说 — 玩家控制器
 * 管理角色移动、跳跃、冲刺、翻滚等物理行为
 * 包含碰撞检测（地面、墙壁、障碍物）
 */

import * as THREE from 'three';
import { CharacterModel, CharacterState } from './CharacterModel';
import { InputState } from '../../types';
import { GroundDetector } from '../collision/GroundDetector';

export interface PlayerPhysics {
  velocity: THREE.Vector3;
  isGrounded: boolean;
  isJumping: boolean;
  isSprinting: boolean;
  isRolling: boolean;
}

// ===== 事件接口 =====
export interface PlayerAttackEvent {
  type: 'attack';
  timestamp: number;
}

export interface PlayerHitEvent {
  type: 'hit';
  timestamp: number;
  targetId: string;
  damage: number;
}

export interface PlayerDeathEvent {
  type: 'death';
  timestamp: number;
  cause: string;
}

export interface PlayerLevelUpEvent {
  type: 'levelUp';
  timestamp: number;
  fromLevel: number;
  toLevel: number;
}

export type PlayerEvent = PlayerAttackEvent | PlayerHitEvent | PlayerDeathEvent | PlayerLevelUpEvent;

export type PlayerEventListener = (event: PlayerEvent) => void;

/** 可攀爬区域（藤蔓/岩壁） */
export interface ClimbZone {
  x: number;
  z: number;
  radius: number;
  baseY: number;
  height: number;
}

/** 减速区域（沼泽等） */
export interface SlowZone {
  x: number;
  z: number;
  radius: number;
  factor: number;
}

export class PlayerController {
  private character: CharacterModel;
  private physics: PlayerPhysics;
  private groundDetector: GroundDetector | null = null;

  // 运动参数
  private walkSpeed: number = 3.0;
  private runSpeed: number = 6.0;
  private sprintSpeed: number = 10.0;
  private jumpForce: number = 8.0;
  private gravity: number = -20.0;
  private rollDuration: number = 0.6;
  private rollSpeed: number = 12.0;
  private airFriction: number = 0.95;
  /** 下坡/台阶吸附高度：接近地面且下落中直接贴地，防止抽搐 */
  private groundSnapTolerance: number = 0.8;

  // 相机角度
  private cameraAngleY: number = 0;
  private cameraAngleX: number = 0;

  // 翻滚状态
  private rollTimer: number = 0;

  // 攀爬状态
  private climbZones: ClimbZone[] = [];
  private isClimbing: boolean = false;
  private climbZone: ClimbZone | null = null;
  private climbSpeed: number = 2.4;

  // 潜行状态
  private _isSneaking: boolean = false;

  // 减速区域（沼泽）
  private slowZones: SlowZone[] = [];

  // ===== 事件系统 =====
  private listeners: PlayerEventListener[] = [];

  /** 注册事件监听器 */
  public addEventListener(listener: PlayerEventListener): void {
    this.listeners.push(listener);
  }

  /** 移除事件监听器 */
  public removeEventListener(listener: PlayerEventListener): void {
    const idx = this.listeners.indexOf(listener);
    if (idx >= 0) this.listeners.splice(idx, 1);
  }

  public emit(event: PlayerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  // 输入
  private currentInput: InputState = {
    forward: false, backward: false, left: false, right: false,
    sprint: false, jump: false, attack: false, interact: false, menu: false,
  };
  // 移动方向
  private moveDir: THREE.Vector3 = new THREE.Vector3();

  // ===== 状态暴露（供 HUD/其他系统读取） =====
  private _isRolling: boolean = false;
  private _isSprinting: boolean = false;
  private _isGrounded: boolean = true;
  private _isJumping: boolean = false;

  constructor(character: CharacterModel, groundDetector?: GroundDetector) {
    this.character = character;
    this.physics = {
      velocity: new THREE.Vector3(),
      isGrounded: true,
      isJumping: false,
      isSprinting: false,
      isRolling: false,
    };
    if (groundDetector) {
      this.groundDetector = groundDetector;
    }
  }

  /**
   * 更新玩家控制器
   */
  public update(delta: number, cameraForward: THREE.Vector3, cameraRight: THREE.Vector3): void {
    this.character.update(delta);
    this.updateClimb(delta);
    if (!this.isClimbing) {
      this.updateMovement(delta, cameraForward, cameraRight);
      this.updatePhysics(delta);
      this.updateRoll(delta);
      this.updateAttack(delta);
    } else {
      // 攀爬时停止水平移动与攻击
      this._isSprinting = false;
      this._isSneaking = false;
    }
    this.syncCharacter();
    this.updateStateExpose();
  }

  // ==================== 攀爬 ====================

  /** 设置本关可攀爬区域（藤蔓岩壁） */
  public setClimbZones(zones: ClimbZone[]): void {
    this.climbZones = zones;
  }

  /** 设置本关减速区域（沼泽） */
  public setSlowZones(zones: SlowZone[]): void {
    this.slowZones = zones;
  }

  private slowFactorAt(pos: THREE.Vector3): number {
    let factor = 1;
    for (const zone of this.slowZones) {
      if (Math.hypot(pos.x - zone.x, pos.z - zone.z) <= zone.radius) {
        factor = Math.min(factor, zone.factor);
      }
    }
    return factor;
  }

  public getIsClimbing(): boolean { return this.isClimbing; }

  private findClimbZone(pos: THREE.Vector3): ClimbZone | null {
    for (const zone of this.climbZones) {
      if (Math.hypot(pos.x - zone.x, pos.z - zone.z) > zone.radius) continue;
      const topY = zone.baseY + zone.height;
      // 只在墙面高度范围内可攀附
      if (pos.y < zone.baseY - 1 || pos.y > topY - 0.2) continue;
      return zone;
    }
    return null;
  }

  private updateClimb(delta: number): void {
    const pos = this.character.getPosition();

    if (!this.isClimbing) {
      // 靠近藤蔓并按下跳跃键 → 攀附
      if (this.currentInput.jump && this.physics.isGrounded) {
        const zone = this.findClimbZone(pos);
        if (zone) {
          this.isClimbing = true;
          this.climbZone = zone;
          this.physics.velocity.set(0, 0, 0);
          this.physics.isGrounded = false;
          this.character.setState(CharacterState.CLIMB);
          this.character.resetStateTime();
        }
      }
      return;
    }

    const zone = this.climbZone;
    if (!zone || !this.currentInput.jump) {
      // 松开按键或离开区域 → 下落
      this.isClimbing = false;
      this.climbZone = null;
      this.physics.isGrounded = false;
      this.character.setState(CharacterState.FALL);
      return;
    }

    const topY = zone.baseY + zone.height;
    pos.y = Math.min(topY + 0.05, pos.y + this.climbSpeed * delta);
    this.physics.velocity.set(0, 0, 0);

    if (pos.y >= topY) {
      // 到达顶部：站上平台
      this.isClimbing = false;
      this.climbZone = null;
      this.physics.isGrounded = true;
      this.physics.velocity.set(0, 0, 0);
      this.character.setState(CharacterState.IDLE);
    }
  }

  public setInput(input: InputState): void {
    this.currentInput = input;
  }

  /**
   * 处理移动
   */
  private updateMovement(delta: number, cameraForward: THREE.Vector3, cameraRight: THREE.Vector3): void {
    const pos = this.character.getPosition();
    let moveX = 0;
    let moveZ = 0;

    if (this.currentInput.forward) moveZ -= 1;
    if (this.currentInput.backward) moveZ += 1;
    if (this.currentInput.left) moveX -= 1;
    if (this.currentInput.right) moveX += 1;

    const moveLength = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (moveLength > 0) {
      moveX /= moveLength;
      moveZ /= moveLength;

      const forward = new THREE.Vector3().copy(cameraForward);
      forward.y = 0; forward.normalize();
      const right = new THREE.Vector3().copy(cameraRight);
      right.y = 0; right.normalize();

      // 计算世界空间的移动方向
      this.moveDir.set(0, 0, 0);
      this.moveDir.addScaledVector(forward, -moveZ);
      this.moveDir.addScaledVector(right, moveX);
      this.moveDir.normalize();

      // 角色始终面向移动方向（平滑由模型插值完成）
      this.character.setTargetYaw(Math.atan2(this.moveDir.x, this.moveDir.z));
    } else {
      // 无移动时，角色朝向相机前方
      const forward = new THREE.Vector3().copy(cameraForward);
      forward.y = 0; forward.normalize();
      this.character.setTargetYaw(Math.atan2(forward.x, forward.z));
    }

    // 决定移动状态
    const isMoving = moveLength > 0;
    const sneaking = !!this.currentInput.sneak && this.physics.isGrounded;
    this._isSneaking = sneaking && isMoving;
    this._isSprinting = this.currentInput.sprint && this.physics.isGrounded && isMoving && !sneaking;

    let speed: number;
    let newState: CharacterState;

    if (this.physics.isRolling) {
      speed = this.rollSpeed;
      newState = CharacterState.ROLL;
    } else if (this._isSneaking) {
      // 潜行：速度大幅降低
      speed = this.walkSpeed * 0.45;
      newState = CharacterState.WALK;
    } else if (this._isSprinting) {
      speed = this.sprintSpeed;
      newState = CharacterState.SPRINT;
    } else if (isMoving) {
      speed = this.currentInput.sprint ? this.runSpeed : this.walkSpeed;
      newState = speed > this.walkSpeed ? CharacterState.RUN : CharacterState.WALK;
    } else {
      speed = 0;
      newState = CharacterState.IDLE;
    }

    // 沼泽等区域减速
    speed *= this.slowFactorAt(pos);

    if (isMoving) {
      const moveVector = new THREE.Vector3(
        this.moveDir.x * speed,
        this.physics.velocity.y,
        this.moveDir.z * speed
      );
      this.physics.velocity.copy(moveVector);
    } else if (this.physics.isGrounded && !this.physics.isRolling) {
      // 松开移动键立即停住，避免滑步
      this.physics.velocity.x = 0;
      this.physics.velocity.z = 0;
    }

    this.character.setState(newState);
  }

  /**
   * 处理物理（重力、跳跃）
   */
  private updatePhysics(delta: number): void {
    const pos = this.character.getPosition();

    // 地面检测
    if (this.groundDetector) {
      const groundHeight = this.groundDetector.getGroundHeight(pos);
      const minGroundY = groundHeight + this.character.getCollisionHeight() / 2 - 0.05;

      if (pos.y <= minGroundY) {
        pos.y = minGroundY;
        if (!this.physics.isGrounded) {
          this.physics.isJumping = false;
        }
        this.physics.isGrounded = true;
        this.physics.velocity.y = 0;
      } else if (this.physics.velocity.y <= 0 && pos.y - minGroundY <= this.groundSnapTolerance) {
        // 下坡 / 台阶：贴近地面且正在下落时直接吸附，避免「下落一帧→弹回」的抽搐
        pos.y = minGroundY;
        if (!this.physics.isGrounded) {
          this.physics.isJumping = false;
        }
        this.physics.isGrounded = true;
        this.physics.velocity.y = 0;
      } else {
        this.physics.isGrounded = false;
      }
    } else {
      // 无地面检测器时，假设地面高度为 0
      if (pos.y <= 0.05) {
        pos.y = 0;
        this.physics.isGrounded = true;
        this.physics.velocity.y = 0;
      } else {
        this.physics.isGrounded = false;
      }
    }

    // 重力
    if (!this.physics.isGrounded) {
      this.physics.velocity.y += this.gravity * delta;
    }

    // 跳跃
    if (this.currentInput.jump && this.physics.isGrounded && !this.physics.isRolling) {
      this.physics.velocity.y = this.jumpForce;
      this.physics.isGrounded = false;
      this.physics.isJumping = true;
      this.character.setState(CharacterState.JUMP);
    }

    // 更新位置
    pos.x += this.physics.velocity.x * delta;
    pos.y += this.physics.velocity.y * delta;
    pos.z += this.physics.velocity.z * delta;

    // 空中状态
    if (!this.physics.isGrounded && !this.physics.isJumping) {
      this.character.setState(this.physics.velocity.y < 0 ? CharacterState.FALL : CharacterState.JUMP);
    }

    // 空中摩擦
    if (!this.physics.isGrounded) {
      this.physics.velocity.x *= this.airFriction;
      this.physics.velocity.z *= this.airFriction;
    }
  }

  /**
   * 处理翻滚
   */
  private updateRoll(delta: number): void {
    // 翻滚触发：sprint + jump 同时按下，与跳跃区分开
    if (this.currentInput.sprint && this.currentInput.jump && this.physics.isGrounded && !this.physics.isRolling) {
      this.physics.isGrounded = false;
      this.physics.velocity.y = 3;
      this.physics.velocity.x *= 2;
      this.physics.velocity.z *= 2;
      this._isRolling = true;
      this.character.setState(CharacterState.ROLL);
    }

    if (this._isRolling) {
      this.rollTimer += delta;
      if (this.rollTimer >= this.rollDuration) {
        this._isRolling = false;
        this.physics.isGrounded = true;
        this.character.setState(CharacterState.IDLE);
      }
    }
  }

  /**
   * 处理攻击 — 改为事件派发
   * @param delta 帧间隔
   */
  private updateAttack(delta: number): void {
    if (this.currentInput.attack && this.character.getState() !== CharacterState.ATTACK) {
      this.character.setState(CharacterState.ATTACK);
      // 重置攻击计时器（CharacterModel.stateTime）
      this.character.resetStateTime();

      // 派发攻击事件（由外部系统处理实际伤害计算）
      this.emit({
        type: 'attack',
        timestamp: Date.now(),
      });
    }
  }

  /**
   * 同步角色旋转
   */
  private syncCharacter(): void {
    const root = this.character.getRoot();
    const targetYaw = this.character.getTargetYaw();
    // delta-independent exponential interpolation at 15 rad/s
    const lerpFactor = 1 - Math.pow(0.15, 60 * 0.016);
    root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetYaw, lerpFactor);
  }

  /** 同步暴露状态 */
  private updateStateExpose(): void {
    this._isGrounded = this.physics.isGrounded;
    this._isJumping = this.physics.isJumping;
  }

  public setCameraAngle(angleY: number): void {
    this.cameraAngleY = angleY;
  }

  /** 死亡复活：重置位置、速度与动作状态 */
  public respawnAt(x: number, y: number, z: number): void {
    this.character.getRoot().position.set(x, y, z);
    this.physics.velocity.set(0, 0, 0);
    this.physics.isGrounded = true;
    this.physics.isJumping = false;
    this.isClimbing = false;
    this._isRolling = false;
    this._isSprinting = false;
    this._isSneaking = false;
    this._isJumping = false;
    this.character.setState(CharacterState.IDLE);
    this.character.resetStateTime();
  }

  public getPhysics(): PlayerPhysics { return { ...this.physics }; }
  public getCharacter(): CharacterModel { return this.character; }
  public getCameraAngleY(): number { return this.cameraAngleY; }
  public getCameraAngleX(): number { return this.cameraAngleX; }
  public getCameraAngles(): { x: number; y: number } {
    return { x: this.cameraAngleX, y: this.cameraAngleY };
  }

  // ===== 暴露用 getter =====
  public getIsRolling(): boolean { return this._isRolling; }
  public getIsSprinting(): boolean { return this._isSprinting; }
  public getIsSneaking(): boolean { return this._isSneaking; }
  public getIsGrounded(): boolean { return this._isGrounded; }
  public getIsJumping(): boolean { return this._isJumping; }

  // ===== v1.2: 事件系统公开方法 =====
  public getListeners(): ReadonlyArray<PlayerEventListener> {
    return this.listeners;
  }
}

