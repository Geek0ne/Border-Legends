/**
 * 边境传说 — 改进版相机控制器
 * 支持：平滑跟随、走路晃动、动态 FOV、鼠标滚轮缩放、镜头抖动
 * 
 * 修复：相机绕玩家旋转时，轨道中心移动导致旋转感觉不对的问题
 * - 减少相机位置跟随延迟（提高 follow speed）
 * - 相机目标位置更新后立即生效，不再滞后
 * - 修复鼠标 delta 轮询导致的视角跳跃
 */

import * as THREE from 'three';
import { InputState } from '../types';

export interface CameraState {
  yaw: number;
  pitch: number;
  distance: number;
  heightOffset: number;
}

export interface CameraShake {
  intensity: number;
  duration: number;
  elapsed: number;
}

export class CameraController {
  private target: THREE.Object3D;
  private camera: THREE.PerspectiveCamera;
  private state: CameraState;
  private input: InputState;
  private sensitivity: number;
  private minPitch: number;
  private maxPitch: number;
  private minDistance: number;
  private maxDistance: number;

  // 平滑跟随 - 提高速度让相机更跟手
  private followSpeed: number = 8;
  private currentPos: THREE.Vector3;
  private currentLookAt: THREE.Vector3;

  // 走路晃动
  private bobEnabled: boolean = true;
  private bobIntensity: number = 0.05;
  private bobFrequency: number = 6;
  private bobPhase: number = 0;

  // 动态 FOV
  private baseFOV: number = 60;
  private sprintFOV: number = 75;
  private currentFOV: number = 60;

  // 镜头抖动
  private shake: CameraShake | null = null;

  // 缩放过渡
  private targetDistance: number = 10;
  private zoomSpeed: number = 5;

  // 事件
  private onShake?: (intensity: number) => void;

  // 角度平滑过渡 - 加快平滑速度减少延迟
  private smoothedYaw: number;
  private smoothedPitch: number;
  private angleSmoothSpeed: number = 25;

  // 新增：记录上一帧的 yaw/pitch，用于检测跳跃
  private lastYaw: number = 0;
  private lastPitch: number = 0;

  // 新增：鼠标移动累积器（防止单帧过大 delta 导致跳跃）
  private accumulatedDeltaX: number = 0;
  private accumulatedDeltaY: number = 0;
  private maxDeltaPerFrame: number = 100; // 最大单帧像素移动

  // 地面高度采样（防止相机穿入地形）
  private heightAtProvider: ((x: number, z: number) => number) | null = null;
  /** 相机与地面的最小间隙 */
  private groundClearance: number = 0.5;

  // ===== 相机遮挡检测（防穿模）=====
  /** 遮挡体 AABB 列表（岩石 / 建筑 / 平台的简化碰撞盒） */
  private occluderBoxes: THREE.Box3[] | null = null;
  /** 注视点在目标之上的高度（约角色胸口） */
  private focusHeight: number = 1.2;
  /** 相机被遮挡时与遮挡物保持的间隙 */
  private occlusionMargin: number = 0.35;
  /** 被遮挡时相机与角色的最小距离（避免贴脸） */
  private occlusionMinDistance: number = 1.2;
  /** 上一帧遮挡状态（外部可读取用于验证/调试） */
  public lastOcclusion: { hit: boolean; distance: number; idealDistance: number } = {
    hit: false, distance: 0, idealDistance: 0,
  };

  // 复用临时向量，避免每帧分配
  private _focus = new THREE.Vector3();
  private _toCam = new THREE.Vector3();
  private _ray = new THREE.Ray();
  private _hitPoint = new THREE.Vector3();

  // 遮挡检测缓存：角度/距离/目标位置变化超过阈值才重新计算
  private occludedDistance: number = 10;
  private occYaw: number = NaN;
  private occPitch: number = NaN;
  private occDistance: number = NaN;
  private occTargetPos = new THREE.Vector3(Infinity, Infinity, Infinity);

  constructor(
    camera: THREE.PerspectiveCamera,
    target: THREE.Object3D,
    input: InputState
  ) {
    this.camera = camera;
    this.target = target;
    this.input = input;
    this.currentPos = new THREE.Vector3();
    this.currentLookAt = new THREE.Vector3();

    this.state = {
      yaw: 0,
      pitch: Math.PI / 6,
      distance: 10,
      heightOffset: 3,
    };

    // 初始化平滑角度
    this.smoothedYaw = this.state.yaw;
    this.smoothedPitch = this.state.pitch;

    this.targetDistance = 10;
    this.sensitivity = 0.003;
    // 视角下限不低于水平线：相机钻到地面下方时，背面剔除会让整个地形消失
    this.minPitch = 0.02;
    this.maxPitch = Math.PI / 2.5;
    this.minDistance = 3;
    this.maxDistance = 25;
  }

  public onMouseMove(deltaX: number, deltaY: number): void {
    // 累积 delta 并限制单帧最大移动
    this.accumulatedDeltaX += deltaX;
    this.accumulatedDeltaY += deltaY;
    
    const dx = Math.max(-this.maxDeltaPerFrame, Math.min(this.maxDeltaPerFrame, this.accumulatedDeltaX));
    const dy = Math.max(-this.maxDeltaPerFrame, Math.min(this.maxDeltaPerFrame, this.accumulatedDeltaY));
    
    this.state.yaw -= dx * this.sensitivity;
    this.state.pitch -= dy * this.sensitivity;
    this.state.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.state.pitch));
    
    // 消费掉已处理的 delta
    this.accumulatedDeltaX -= dx;
    this.accumulatedDeltaY -= dy;
  }

  public onWheel(deltaY: number): void {
    this.targetDistance += -deltaY * 0.5;
    this.targetDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.targetDistance));
  }

  /**
   * 双指捏合缩放（移动端）
   * @param spanDelta 两指间距变化（px）：> 0 手指张开 → 拉近镜头
   */
  public onPinchZoom(spanDelta: number): void {
    this.targetDistance += -spanDelta * 0.03;
    this.targetDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.targetDistance));
  }

  public addShake(intensity: number = 0.3, duration: number = 0.3): void {
    if (intensity > 0) {
      this.shake = { intensity, duration, elapsed: 0 };
      this.onShake?.(intensity);
    }
  }

  public update(delta: number): void {
    // 平滑距离过渡
    this.state.distance += (this.targetDistance - this.state.distance) * Math.min(1, delta * this.zoomSpeed);

    // 角度平滑过渡（提高速度减少延迟）
    const angleSmoothFactor = Math.min(1, delta * this.angleSmoothSpeed);
    this.smoothedYaw += (this.state.yaw - this.smoothedYaw) * angleSmoothFactor;
    this.smoothedPitch += (this.state.pitch - this.smoothedPitch) * angleSmoothFactor;

    // 更新平滑角度记录（用于检测跳跃）
    this.lastYaw = this.state.yaw;
    this.lastPitch = this.state.pitch;

    const { yaw, pitch, distance, heightOffset } = this.state;

    // 使用平滑后的角度计算理想位置
    const idealX = this.target.position.x + distance * Math.sin(this.smoothedYaw) * Math.cos(this.smoothedPitch);
    const idealY = this.target.position.y + heightOffset + distance * Math.sin(this.smoothedPitch);
    const idealZ = this.target.position.z + distance * Math.cos(this.smoothedYaw) * Math.cos(this.smoothedPitch);
    const idealPos = new THREE.Vector3(idealX, idealY, idealZ);

    // ===== 相机遮挡检测 =====
    // 从注视点（角色胸口）向理想相机位置射线，与遮挡体 AABB（岩石/建筑/平台）
    // 求交；命中时把相机拉近到命中点之前，避免镜头钻进模型内部出现穿模/空腔。
    // 仅在角度/距离/目标位置变化时计算，静止时复用缓存结果
    this._focus.set(
      this.target.position.x,
      this.target.position.y + this.focusHeight,
      this.target.position.z
    );
    this._toCam.copy(idealPos).sub(this._focus);
    const idealDistance = this._toCam.length();

    const needCheck = Math.abs(this.smoothedYaw - this.occYaw) > 0.001
      || Math.abs(this.smoothedPitch - this.occPitch) > 0.001
      || Math.abs(this.state.distance - this.occDistance) > 0.01
      || this.occTargetPos.distanceToSquared(this.target.position) > 0.0004;

    if (this.occluderBoxes && this.occluderBoxes.length > 0 && idealDistance > 0.001) {
      if (needCheck) {
        this._toCam.divideScalar(idealDistance);
        this._ray.set(this._focus, this._toCam);
        let hitDist = Infinity;
        for (const box of this.occluderBoxes) {
          const point = this._ray.intersectBox(box, this._hitPoint);
          if (point) {
            const d = point.distanceTo(this._focus);
            if (d < hitDist) hitDist = d;
          }
        }
        this.occludedDistance = hitDist < idealDistance
          ? Math.max(this.occlusionMinDistance, hitDist - this.occlusionMargin)
          : this.state.distance;
        this.lastOcclusion = {
          hit: hitDist < idealDistance,
          distance: this.occludedDistance,
          idealDistance,
        };
        this.occYaw = this.smoothedYaw;
        this.occPitch = this.smoothedPitch;
        this.occDistance = this.state.distance;
        this.occTargetPos.copy(this.target.position);
      }
      if (this.occludedDistance < this.state.distance) {
        this._toCam.copy(idealPos).sub(this._focus).normalize();
        idealPos.copy(this._focus).addScaledVector(this._toCam, this.occludedDistance);
      }
    }

    if (this.occludedDistance < this.state.distance) {
      // 被遮挡：立即贴到拉近后的位置，避免 lerp 过程穿过遮挡体
      this.currentPos.copy(idealPos);
    } else {
      // 无遮挡：平滑回到理想位置
      const followFactor = Math.min(1, delta * 60);
      this.currentPos.lerp(idealPos, followFactor);
    }

    // 走路晃动
    if (this.bobEnabled) {
      const isMoving = this.input.forward || this.input.backward || this.input.left || this.input.right;
      if (isMoving) {
        this.bobPhase += delta * this.bobFrequency;
        const bobY = Math.sin(this.bobPhase) * this.bobIntensity;
        this.currentPos.y += bobY;
      } else {
        this.bobPhase = 0;
      }
    }

    // 动态 FOV
    const isSprinting = this.input.sprint;
    const targetFOV = isSprinting ? this.sprintFOV : this.baseFOV;
    this.currentFOV += (targetFOV - this.currentFOV) * Math.min(1, delta * 6);
    this.camera.fov = this.currentFOV;
    this.camera.updateProjectionMatrix();

    // 镜头抖动
    let shakeOffset = new THREE.Vector3();
    if (this.shake) {
      this.shake.elapsed += delta;
      if (this.shake.elapsed >= this.shake.duration) {
        this.shake = null;
      } else {
        const remaining = this.shake.duration - this.shake.elapsed;
        const decay = remaining / this.shake.duration;
        shakeOffset.x = (Math.random() - 0.5) * 2 * this.shake.intensity * decay;
        shakeOffset.y = (Math.random() - 0.5) * 2 * this.shake.intensity * decay;
        shakeOffset.z = (Math.random() - 0.5) * 2 * this.shake.intensity * decay;
      }
    }

    this.camera.position.copy(this.currentPos).add(shakeOffset);

    // 相机不得穿入地形：低于所在位置地面时抬升（含晃动/抖动偏移后的最终位置）
    if (this.heightAtProvider) {
      const groundY = this.heightAtProvider(
        this.camera.position.x,
        this.camera.position.z
      ) + this.groundClearance;
      if (this.camera.position.y < groundY) {
        this.camera.position.y = groundY;
      }
    }

    this.camera.lookAt(this.target.position.x, this.target.position.y + 1, this.target.position.z);
  }

  public getState(): CameraState { return { ...this.state }; }
  public setYaw(yaw: number): void { this.state.yaw = yaw; }
  public setPitch(pitch: number): void { this.state.pitch = pitch; }
  public getTarget(): THREE.Object3D { return this.target; }
  public setTarget(target: THREE.Object3D): void { this.target = target; }
  public getSensitivity(): number { return this.sensitivity; }
  public setSensitivity(sensitivity: number): void { this.sensitivity = sensitivity; }
  public setFollowSpeed(speed: number): void { this.followSpeed = speed; }
  public setBobEnabled(enabled: boolean): void { this.bobEnabled = enabled; }
  public setBobIntensity(intensity: number): void { this.bobIntensity = intensity; }
  public setBaseFOV(fov: number): void { this.baseFOV = fov; }
  public setSprintFOV(fov: number): void { this.sprintFOV = fov; }
  public setZoomSpeed(speed: number): void { this.zoomSpeed = speed; }
  public setOnShake(cb: (intensity: number) => void): void { this.onShake = cb; }
  public getShake(): CameraShake | null { return this.shake; }
  public setInput(input: InputState): void { this.input = input; }

  /** 注入地形高度采样，用于防止相机穿入地面 */
  public setHeightAtProvider(provider: ((x: number, z: number) => number) | null): void {
    this.heightAtProvider = provider;
  }

  /** 注入相机遮挡盒（岩石 / 建筑 / 平台的 AABB），用于防穿模 */
  public setOccluderBoxes(boxes: THREE.Box3[] | null): void {
    this.occluderBoxes = boxes;
  }

  public getSmoothedAngles(): { yaw: number; pitch: number } {
    return { yaw: this.smoothedYaw, pitch: this.smoothedPitch };
  }
  
  // 新增：消费累积的鼠标 delta
  public consumeAccumulatedDelta(): void {
    this.accumulatedDeltaX = 0;
    this.accumulatedDeltaY = 0;
  }
}
