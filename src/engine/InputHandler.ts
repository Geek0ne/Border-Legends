/**
 * 边境传说 — 输入处理器
 * 管理键盘输入、鼠标输入
 */

import { InputState } from '../types';

export class InputHandler {
  private keys: Map<string, boolean> = new Map();
  private mouse: { x: number; y: number; dx: number; dy: number; buttons: number } = {
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    buttons: 0,
  };
  private state: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    attack: false,
    interact: false,
    menu: false,
    sneak: false,
  };

  // ===== 触屏虚拟输入 =====
  private virtualMove = { x: 0, y: 0 };
  private virtualButtons = { attack: false, jump: false, sprint: false };

  constructor() {
    this.bindEvents();
    this.updateState();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.set(e.code, true);
      this.updateState();
    });

    window.addEventListener('keyup', (e) => {
      // 必须 delete；用 set(false) 时 keys.has() 仍为 true，会导致松键后持续移动
      this.keys.delete(e.code);
      this.updateState();
    });

    window.addEventListener('mousemove', (e) => {
      this.mouse.dx = e.movementX || 0;
      this.mouse.dy = e.movementY || 0;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });

    window.addEventListener('mousedown', (e) => {
      // 点击 UI 面板（背包/合成等）不应触发攻击
      const target = e.target as HTMLElement | null;
      const onGameCanvas = target?.id === 'game-canvas';
      if (e.button === 0 && !onGameCanvas && !document.pointerLockElement) return;
      this.mouse.buttons |= (1 << e.button);
      this.updateState();
    });

    window.addEventListener('mouseup', (e) => {
      this.mouse.buttons &= ~(1 << e.button);
      this.updateState();
    });

    window.addEventListener('dblclick', () => {
      const canvas = document.getElementById('game-canvas');
      if (canvas && !document.pointerLockElement) {
        canvas.requestPointerLock();
      } else if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    });

    // 失焦/切后台时清空按键，避免 keyup 丢失导致角色持续移动
    window.addEventListener('blur', () => this.resetAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });
  }

  private resetAll(): void {
    this.keys.clear();
    this.mouse.buttons = 0;
    this.virtualMove = { x: 0, y: 0 };
    this.virtualButtons = { attack: false, jump: false, sprint: false };
    this.updateState();
  }

  private updateState(): void {
    const move = this.virtualMove;
    this.state.forward = this.keys.has('KeyW') || this.keys.has('ArrowUp') || move.y > 0.3;
    this.state.backward = this.keys.has('KeyS') || this.keys.has('ArrowDown') || move.y < -0.3;
    this.state.left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || move.x < -0.3;
    this.state.right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || move.x > 0.3;
    this.state.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualButtons.sprint;
    this.state.jump = this.keys.has('Space') || this.virtualButtons.jump;
    this.state.attack = (this.mouse.buttons & 1) !== 0 || this.virtualButtons.attack;
    this.state.interact = this.keys.has('KeyE');
    this.state.menu = this.keys.has('Escape') || this.keys.has('Tab');
    this.state.sneak = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
  }

  /** 触屏摇杆：x 向右，y 向前（范围 -1..1） */
  public setVirtualMove(x: number, y: number): void {
    this.virtualMove.x = Math.max(-1, Math.min(1, x));
    this.virtualMove.y = Math.max(-1, Math.min(1, y));
    this.updateState();
  }

  /** 触屏按钮 */
  public setVirtualButton(name: 'attack' | 'jump' | 'sprint', pressed: boolean): void {
    this.virtualButtons[name] = pressed;
    this.updateState();
  }

  public getState(): InputState {
    return { ...this.state };
  }

  public resetMouseDelta(): void {
    this.mouse.dx = 0;
    this.mouse.dy = 0;
  }

  public getMouseDelta(): { dx: number; dy: number } {
    return { dx: this.mouse.dx, dy: this.mouse.dy };
  }

  public isPointerLocked(): boolean {
    return document.pointerLockElement !== null;
  }

  public requestPointerLock(): void {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.requestPointerLock();
    }
  }
}
