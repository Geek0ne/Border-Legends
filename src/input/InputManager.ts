/**
 * 边境传说 - 输入管理器
 * 处理键盘和鼠标输入，转换为游戏事件
 */

export interface InputState {
    keys: Set<string>;
    mousePos: { x: number; y: number };
    mouseButton: number;
    mousePressed: boolean;
    attack: boolean;
    interact: boolean;
    inventory: boolean;
    skillTree: boolean;
    map: boolean;
    menu: boolean;
}

/** 需要阻止浏览器默认行为的游戏按键（不含 F5/Ctrl+R 等系统快捷键） */
const GAME_KEY_CODES = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
    'KeyE', 'KeyI', 'KeyT', 'KeyC', 'KeyM', 'KeyP', 'KeyZ', 'KeyX',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Tab',
]);

function isGameKey(code: string): boolean {
    return GAME_KEY_CODES.has(code);
}

export class InputManager {
    private keys: Set<string> = new Set();
    private mousePos: { x: number; y: number } = { x: 0, y: 0 };
    private mouseButton: number = -1;
    private mousePressed: boolean = false;
    private pressedThisFrame: Set<string> = new Set();
    private mousePressedThisFrame: boolean = false;
    // 左键点击 / 拖动区分
    private leftClickCandidate: boolean = false;
    private leftDragDistance: number = 0;
    private leftPressX: number = 0;
    private leftPressY: number = 0;

    constructor() {
        this.bindEvents();
    }

    private bindEvents(): void {
        window.addEventListener('keydown', (e: KeyboardEvent) => {
            this.keys.add(e.code);
            this.pressedThisFrame.add(e.code);
            // 只拦截游戏按键，避免阻断 F5 / Ctrl+R 等浏览器快捷键
            if (isGameKey(e.code)) e.preventDefault();
        });

        window.addEventListener('keyup', (e: KeyboardEvent) => {
            this.keys.delete(e.code);
            if (isGameKey(e.code)) e.preventDefault();
        });

        window.addEventListener('mousemove', (e: MouseEvent) => {
            this.mousePos = { x: e.clientX, y: e.clientY };
            if (this.leftClickCandidate) {
                this.leftDragDistance = Math.max(
                    this.leftDragDistance,
                    Math.hypot(e.clientX - this.leftPressX, e.clientY - this.leftPressY)
                );
                if (this.leftDragDistance > 6) this.leftClickCandidate = false;
            }
        });

        window.addEventListener('mousedown', (e: MouseEvent) => {
            const target = e.target as HTMLElement | null;
            const onGameCanvas = target?.id === 'game-canvas';
            const locked = !!document.pointerLockElement;
            // 仅左键在游戏画布上按下才进入攻击判定；点 UI 按钮不挥剑
            if (e.button === 0 && !onGameCanvas && !locked) return;
            this.mouseButton = e.button;
            this.mousePressed = true;
            if (e.button === 0) {
                if (locked) {
                    this.mousePressedThisFrame = true;
                } else {
                    this.leftClickCandidate = true;
                    this.leftDragDistance = 0;
                    this.leftPressX = e.clientX;
                    this.leftPressY = e.clientY;
                }
            }
        });

        window.addEventListener('mouseup', (e: MouseEvent) => {
            if (e.button === 0) {
                // 未拖动的左键点击才触发攻击
                if (this.leftClickCandidate && this.leftDragDistance <= 6) {
                    this.mousePressedThisFrame = true;
                }
                this.leftClickCandidate = false;
            }
            if (this.mouseButton === e.button) {
                this.mouseButton = -1;
                this.mousePressed = false;
            }
        });
    }

    public poll(): InputState | null {
        if (this.pressedThisFrame.size === 0 && !this.mousePressedThisFrame) {
            return null;
        }

        const state: InputState = {
            keys: new Set(this.keys),
            mousePos: { ...this.mousePos },
            mouseButton: this.mouseButton,
            mousePressed: this.mousePressed,
            attack: this.mousePressedThisFrame || this.keys.has('KeyZ') || this.keys.has('KeyX'),
            interact: this.pressedThisFrame.has('KeyE'),
            inventory: this.pressedThisFrame.has('KeyI'),
            skillTree: this.pressedThisFrame.has('KeyT'),
            map: this.pressedThisFrame.has('KeyM'),
            menu: this.pressedThisFrame.has('KeyP') || this.pressedThisFrame.has('Escape'),
        };

        this.pressedThisFrame.clear();
        this.mousePressedThisFrame = false;
        return state;
    }

    public isKeyJustPressed(code: string): boolean {
        return this.pressedThisFrame.has(code);
    }

    public isMousePressed(): boolean {
        return this.mousePressedThisFrame;
    }

    public getMousePos(): { x: number; y: number } {
        return { ...this.mousePos };
    }
}
