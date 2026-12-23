// Keyboard + touch input. Exposes smooth throttle/steer and edge-triggered actions.

export interface ControlState {
  throttle: number;
  steer: number;
  drift: boolean;
  throwQueued: boolean;
}

export class Input {
  private keys: Record<string, boolean> = {};
  private touch = { gas: false, brake: false, steerL: false, steerR: false, drift: false, throw: false };
  private throwQueued = false;
  readonly isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  private lastRoll = 0;

  onRoll?: () => void;

  constructor() {
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
  }

  private onTouchStart(e: Event) {
    // prevent browser scrolling / zoom during gameplay
    if ((e.target as HTMLElement).closest('.tc, #scene')) e.preventDefault();
  }

  reset() {
    this.keys = {};
    this.touch = { gas: false, brake: false, steerL: false, steerR: false, drift: false, throw: false };
  }

  private key(e: KeyboardEvent, down: boolean) {
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (down && !this.keys[k]) {
      if (k === 'e' || k === ' ') { /* handled below */ }
      if (k === 'e' || k === 'q') this.throwQueued = true;
    }
    this.keys[k] = down;
  }

  setTouch(btn: keyof typeof this.touch, down: boolean) {
    this.touch[btn] = down;
    if (btn === 'throw' && down) this.throwQueued = true;
  }

  getState(): ControlState {
    const k = this.keys;
    let throttle = 0;
    if (k['w'] || k['arrowup'] || this.touch.gas) throttle += 1;
    if (k['s'] || k['arrowdown'] || this.touch.brake) throttle -= 1;
    let steer = 0;
    if (k['a'] || k['arrowleft'] || this.touch.steerL) steer -= 1;
    if (k['d'] || k['arrowright'] || this.touch.steerR) steer += 1;
    const drift = !!(k['shift'] || this.touch.drift);
    const tq = this.throwQueued;
    this.throwQueued = false;
    return { throttle, steer, drift, throwQueued: tq };
  }
}
