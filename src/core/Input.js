// 键鼠输入管理。键盘状态 + 鼠标移动累积量 + 指针锁定。
export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.mouseLeftPressed = false; // 本帧内是否按下左键（用于半自动/可靠开火）
    this.locked = false;
    this.wheel = 0;
    this._justPressed = new Set();
    this._listeners = {};

    this._onKeyDown = (e) => {
      const code = e.code;
      if (!this.keys.has(code)) this._justPressed.add(code);
      this.keys.add(code);
      this._emit('keydown', code, e);
      // 阻止页面滚动 / Tab 跳焦
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      this._emit('keyup', e.code, e);
    };
    this._onMouseMove = (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    };
    this._onMouseDown = (e) => {
      if (e.button === 0) { this.mouseLeft = true; this.mouseLeftPressed = true; }
      if (e.button === 2) this.mouseRight = true;
      this._emit('mousedown', e.button, e);
    };
    this._onMouseUp = (e) => {
      if (e.button === 0) this.mouseLeft = false;
      if (e.button === 2) this.mouseRight = false;
      this._emit('mouseup', e.button, e);
    };
    this._onWheel = (e) => { this.wheel += Math.sign(e.deltaY); };
    this._onContext = (e) => e.preventDefault();
    this._onLockChange = () => {
      this.locked = document.pointerLockElement === this.dom;
      this._emit('lockchange', this.locked);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    this.dom.addEventListener('contextmenu', this._onContext);
    document.addEventListener('pointerlockchange', this._onLockChange);
  }

  on(type, fn) {
    (this._listeners[type] ||= []).push(fn);
  }
  _emit(type, ...args) {
    (this._listeners[type] || []).forEach((fn) => fn(...args));
  }

  requestLock() {
    if (this.dom.requestPointerLock) this.dom.requestPointerLock();
  }
  exitLock() {
    if (document.exitPointerLock) document.exitPointerLock();
  }

  isDown(code) { return this.keys.has(code); }
  pressed(code) { return this._justPressed.has(code); }

  // 每帧末尾调用，清空累积量
  endFrame() {
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.mouseLeftPressed = false;
    this._justPressed.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    this.dom.removeEventListener('contextmenu', this._onContext);
    document.removeEventListener('pointerlockchange', this._onLockChange);
  }
}
