/**
 * 边境传说 - 移动端触控
 * 左侧虚拟摇杆移动、右侧拖动视角、攻击/跳跃/互动按钮
 */

import { isTouchDevice } from '../utils';

export type TouchButtonName = 'attack' | 'jump' | 'interact';

export interface TouchControlCallbacks {
  /** 摇杆输入：x 向右，y 向前（-1..1） */
  onMove: (x: number, y: number) => void;
  /** 视角拖动增量 */
  onLook: (dx: number, dy: number) => void;
  onButton: (name: TouchButtonName, pressed: boolean) => void;
  /** 快捷技能槽 0-3 */
  onSkill: (slot: number) => void;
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
    this.bindJoystick();
    this.bindLook(look);
    this.bindButtons();
    this.bindSkills();
  }

  public isActive(): boolean { return this.active; }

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
    look.addEventListener('pointerdown', (e) => {
      if (this.lookPointer !== null) return;
      e.preventDefault();
      this.lookPointer = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      try { look.setPointerCapture(e.pointerId); } catch { /* 合成事件无捕获 */ }
    });
    look.addEventListener('pointermove', (e) => {
      if (this.lookPointer !== e.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.callbacks.onLook(dx, dy);
    });
    const release = (e: PointerEvent) => {
      if (this.lookPointer === e.pointerId) this.lookPointer = null;
    };
    look.addEventListener('pointerup', release);
    look.addEventListener('pointercancel', release);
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
