/**
 * 边境传说 — 移动端触控
 * 左侧虚拟摇杆移动、右侧拖动视角、攻击/跳跃/互动按钮
 * 右侧手势：双指捏合缩放镜头、双击锁定/释放视角（TouchGestureRecognizer）
 */

import { isTouchDevice } from '../utils';
import { TouchGestureRecognizer } from './TouchGestures';

export type TouchButtonName = 'attack' | 'jump' | 'interact';

export interface TouchControlCallbacks {
  /** 摇杆输入：x 向右，y 向前（-1..1） */
  onMove: (x: number, y: number) => void;
  /** 视角拖动增量 */
  onLook: (dx: number, dy: number) => void;
  onButton: (name: TouchButtonName, pressed: boolean) => void;
  /** 快捷技能槽 0-3 */
  onSkill: (slot: number) => void;
  /** 双指捏合缩放：spanDelta > 0 手指张开（拉近镜头） */
  onZoom?: (spanDelta: number) => void;
  /** 双击锁定/释放视角状态变化 */
  onViewLockChange?: (locked: boolean) => void;
}

const STICK_RADIUS = 42;

export class TouchControls {
  private active: boolean = false;
  private callbacks: TouchControlCallbacks;
  private joystick: HTMLElement | null = null;
  private knob: HTMLElement | null = null;
  private stickPointer: number | null = null;
  private lookPointer: number | null = null;
  private lastLookX: number = 0;
  private lastLookY: number = 0;
  /** 手势识别状态机（单指拖动 / 双指捏合 / 双击） */
  private recognizer: TouchGestureRecognizer | null = null;
  /** 双击锁定视角（对齐桌面端双击锁指针的体验） */
  private viewLocked: boolean = false;
  private lockHint: HTMLElement | null = null;

  constructor(callbacks: TouchControlCallbacks) {
    this.callbacks = callbacks;
    if (!isTouchDevice()) return;

    const root = document.getElementById('touch-controls');
    const joystick = document.getElementById('touch-joystick');
    const knob = document.getElementById('touch-joystick-knob');
    const look = document.getElementById('touch-look');
    if (!root || !joystick || !knob || !look) return;

    this.active = true;
    document.body.classList.add('touch-device');
    root.classList.remove('hidden');

    this.joystick = joystick;
    this.knob = knob;

    // 双击锁定视角提示徽标
    const hint = document.createElement('div');
    hint.id = 'touch-view-lock';
    hint.classList.add('hidden');
    hint.textContent = '🔒 视角已锁定 · 双击屏幕解锁';
    document.body.appendChild(hint);
    this.lockHint = hint;

    this.bindJoystick();
    this.bindLook(look);
    this.bindButtons();
    this.bindSkills();
  }

  public isActive(): boolean { return this.active; }

  /** 视角是否处于锁定状态（锁定后拖动不再旋转镜头，捏合缩放仍可用） */
  public isViewLocked(): boolean { return this.viewLocked; }

  /** 锁定/释放视角（双击自动切换，也可外部调用） */
  public setViewLocked(locked: boolean): void {
    this.viewLocked = locked;
    document.body.classList.toggle('view-locked', locked);
    this.lockHint?.classList.toggle('hidden', !locked);
    this.callbacks.onViewLockChange?.(locked);
  }

  private bindJoystick(): void {
    const joystick = this.joystick;
    const knob = this.knob;
    if (!joystick || !knob) return;

    const update = (clientX: number, clientY: number) => {
      const rect = joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > STICK_RADIUS) {
        dx = (dx / dist) * STICK_RADIUS;
        dy = (dy / dist) * STICK_RADIUS;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.callbacks.onMove(dx / STICK_RADIUS, -dy / STICK_RADIUS);
    };

    const reset = () => {
      this.stickPointer = null;
      knob.style.transform = 'translate(0, 0)';
      this.callbacks.onMove(0, 0);
    };

    joystick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.stickPointer = e.pointerId;
      try { joystick.setPointerCapture(e.pointerId); } catch { /* 合成事件无捕获 */ }
      update(e.clientX, e.clientY);
    });
    joystick.addEventListener('pointermove', (e) => {
      if (this.stickPointer !== e.pointerId) return;
      e.preventDefault();
      update(e.clientX, e.clientY);
    });
    joystick.addEventListener('pointerup', (e) => {
      if (this.stickPointer === e.pointerId) reset();
    });
    joystick.addEventListener('pointercancel', () => reset());
  }

  private bindLook(look: HTMLElement): void {
    // 手势状态机：单指拖动→视角；双指捏合→缩放；双击→锁定/释放视角
    this.recognizer = new TouchGestureRecognizer({
      onLook: (dx, dy) => {
        if (this.viewLocked) return;
        this.callbacks.onLook(dx, dy);
      },
      onZoom: (spanDelta) => this.callbacks.onZoom?.(spanDelta),
      onDoubleTap: () => this.setViewLocked(!this.viewLocked),
    });
    const recognizer = this.recognizer;

    look.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      recognizer.pointerDown(e.pointerId, e.clientX, e.clientY, performance.now());
      this.lookPointer = e.pointerId;
      try { look.setPointerCapture(e.pointerId); } catch { /* 合成事件无捕获 */ }
    });
    look.addEventListener('pointermove', (e) => {
      if (recognizer.activeCount() === 0) return;
      e.preventDefault();
      recognizer.pointerMove(e.pointerId, e.clientX, e.clientY, performance.now());
    });
    const release = (e: PointerEvent) => {
      recognizer.pointerUp(e.pointerId, e.clientX, e.clientY, performance.now());
      if (this.lookPointer === e.pointerId) this.lookPointer = null;
    };
    look.addEventListener('pointerup', release);
    look.addEventListener('pointercancel', (e) => {
      recognizer.pointerCancel(e.pointerId);
      if (this.lookPointer === e.pointerId) this.lookPointer = null;
    });
  }

  private bindButtons(): void {
    const bindings: Array<[string, TouchButtonName]> = [
      ['touch-attack', 'attack'],
      ['touch-jump', 'jump'],
      ['touch-interact', 'interact'],
    ];
    for (const [id, name] of bindings) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        (btn as HTMLElement).classList.add('pressed');
        this.callbacks.onButton(name, true);
      });
      const release = (e: PointerEvent) => {
        e.preventDefault();
        (btn as HTMLElement).classList.remove('pressed');
        this.callbacks.onButton(name, false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', (e) => {
        if (e.buttons !== 0) release(e);
      });
    }
  }

  private bindSkills(): void {
    const buttons = document.querySelectorAll<HTMLElement>('#touch-skills [data-skill]');
    buttons.forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        this.callbacks.onSkill(Number(btn.dataset.skill ?? 0));
      });
      const release = () => btn.classList.remove('pressed');
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }
}
