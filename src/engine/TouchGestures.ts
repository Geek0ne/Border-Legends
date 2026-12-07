/**
 * 边境传说 — 触摸手势识别状态机（纯逻辑，无 DOM 依赖）
 *
 * 识别手势：
 *  - 单指拖动        → 视角增量（look）
 *  - 双指捏合/张开   → 镜头缩放（zoom，跨度增大为正 = 拉近）
 *  - 单击            → tap
 *  - 快速双击同位置  → doubleTap（锁定/释放视角）
 *
 * 约束：
 *  - 单指拖动永远不会触发 zoom（拖动 ≠ 捏合）
 *  - 捏合期间抑制 look，避免视角跳动
 *  - 捏合结束后剩余手指以当前位置为新基准继续拖动（无跳变），且不再判定 tap
 *  - 双击需两次 tap 在时间/空间阈值内；拖动过的触点不参与 tap 判定
 */

export interface GestureConfig {
  /** 双击最大间隔（ms） */
  doubleTapMs: number;
  /** 双击两次触点最大间距（px） */
  doubleTapMaxMove: number;
  /** 判定为「点击」的最长按压时长（ms） */
  tapMaxDurationMs: number;
  /** 判定为「点击」的最大位移（px） */
  tapMaxMove: number;
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  doubleTapMs: 320,
  doubleTapMaxMove: 28,
  tapMaxDurationMs: 280,
  tapMaxMove: 12,
};

export interface GestureCallbacks {
  /** 单指拖动视角增量（px） */
  onLook: (dx: number, dy: number) => void;
  /** 双指捏合跨度变化（px）：> 0 手指张开（拉近镜头），< 0 收拢（拉远） */
  onZoom: (spanDelta: number) => void;
  /** 快速双击（锁定/释放视角） */
  onDoubleTap: (x: number, y: number) => void;
  /** 单击（可选） */
  onTap?: (x: number, y: number) => void;
}

interface PointerState {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTime: number;
  /** 路径总位移（px） */
  moved: number;
  tapCandidate: boolean;
}

interface PinchState {
  a: number;
  b: number;
  /** 上一次两指间距（px） */
  span: number;
}

export class TouchGestureRecognizer {
  private config: GestureConfig;
  private callbacks: GestureCallbacks;
  private pointers = new Map<number, PointerState>();
  private pinch: PinchState | null = null;
  private lastTap: { x: number; y: number; t: number } | null = null;

  constructor(callbacks: GestureCallbacks, config: Partial<GestureConfig> = {}) {
    this.callbacks = callbacks;
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
  }

  public activeCount(): number {
    return this.pointers.size;
  }

  public isPinching(): boolean {
    return this.pinch !== null;
  }

  /** 是否处于单指视角拖动（恰好一根手指且不在捏合） */
  public isDragging(): boolean {
    return this.pinch === null && this.pointers.size === 1;
  }

  /** 清空全部状态（触摸层失活/切后台时调用） */
  public reset(): void {
    this.pointers.clear();
    this.pinch = null;
    this.lastTap = null;
  }

  public pointerDown(id: number, x: number, y: number, time: number): void {
    if (this.pointers.has(id)) return;
    // 只跟踪前两个触点，多余的忽略（系统手势/误触保护）
    if (this.pointers.size >= 2) return;

    if (this.pointers.size === 1 && !this.pinch) {
      // 第二根手指落下 → 进入捏合；两指都不再产生 look / tap
      const first = this.pointers.values().next().value as PointerState;
      first.tapCandidate = false;
      this.pointers.set(id, {
        id, x, y, startX: x, startY: y, startTime: time, moved: 0, tapCandidate: false,
      });
      this.pinch = {
        a: first.id,
        b: id,
        span: Math.hypot(x - first.x, y - first.y),
      };
      return;
    }

    this.pointers.set(id, {
      id, x, y, startX: x, startY: y, startTime: time, moved: 0, tapCandidate: true,
    });
  }

  public pointerMove(id: number, x: number, y: number, _time: number): void {
    const p = this.pointers.get(id);
    if (!p) return;
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;
    p.moved += Math.hypot(dx, dy);
    if (p.moved > this.config.tapMaxMove) p.tapCandidate = false;

    if (this.pinch) {
      // 捏合期间抑制 look，只输出跨度变化
      if (id !== this.pinch.a && id !== this.pinch.b) return;
      const a = this.pointers.get(this.pinch.a);
      const b = this.pointers.get(this.pinch.b);
      if (!a || !b) return;
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      const delta = span - this.pinch.span;
      if (delta !== 0) this.callbacks.onZoom(delta);
      this.pinch.span = span;
      return;
    }

    // 单指拖动 ≠ 捏合：只产生 look
    if (dx !== 0 || dy !== 0) this.callbacks.onLook(dx, dy);
  }

  public pointerUp(id: number, x: number, y: number, time: number): void {
    if (this.pinch && (id === this.pinch.a || id === this.pinch.b)) {
      // 捏合结束：剩余手指以当前位置为基准继续拖动（无跳变），且不判定 tap
      this.pinch = null;
      this.pointers.delete(id);
      for (const p of this.pointers.values()) p.tapCandidate = false;
      return;
    }

    const p = this.pointers.get(id);
    if (!p) return;
    this.pointers.delete(id);
    const duration = time - p.startTime;
    const dist = Math.hypot(x - p.startX, y - p.startY);
    if (!p.tapCandidate || duration > this.config.tapMaxDurationMs || dist > this.config.tapMaxMove) {
      return;
    }

    // 点击：判定单击 / 双击
    const last = this.lastTap;
    if (
      last
      && time - last.t <= this.config.doubleTapMs
      && Math.hypot(x - last.x, y - last.y) <= this.config.doubleTapMaxMove
    ) {
      this.lastTap = null;
      this.callbacks.onDoubleTap(x, y);
    } else {
      this.lastTap = { x, y, t: time };
      this.callbacks.onTap?.(x, y);
    }
  }

  public pointerCancel(id: number): void {
    if (this.pinch && (id === this.pinch.a || id === this.pinch.b)) {
      this.pinch = null;
      this.pointers.delete(id);
      for (const p of this.pointers.values()) p.tapCandidate = false;
      return;
    }
    this.pointers.delete(id);
  }
}
