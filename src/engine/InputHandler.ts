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
    this.updateState();
  }

  private updateState(): void {
    this.state.forward = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    this.state.backward = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    this.state.left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    this.state.right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    this.state.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.state.jump = this.keys.has('Space');
    this.state.attack = (this.mouse.buttons & 1) !== 0;
    this.state.interact = this.keys.has('KeyE');
    this.state.menu = this.keys.has('Escape') || this.keys.has('Tab');
    this.state.sneak = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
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
