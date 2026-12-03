// Keyboard, on-screen joystick, jump button and drag-to-look / wheel-to-zoom.
// All listeners are registered through the Disposer so they can be removed.
//
//   keys   { [KeyboardEvent.code]: 1|0 }
//   stick  { x, y } in -1..1 (touch joystick)
//   read(out) fills out.mx / out.mz (raw movement axes) and out.run
export class PlayerInput {
  constructor({ disposer, canvas, stickEl, knobEl, jumpEl, onJump, onLook, onZoom }) {
    const K = this.keys = {};
    const sv = this.stick = { x: 0, y: 0 };

    // Pointer capture can throw if the pointer is already gone; input must not crash.
    const capture = (el, id) => { try { el.setPointerCapture(id); } catch (err) { /* ignore */ } };

    disposer.on(window, 'keydown', (e) => {
      if (/INPUT/.test(e.target.tagName || '')) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) onJump(); }
      K[e.code] = 1;
    });
    disposer.on(window, 'keyup', (e) => { K[e.code] = 0; });
    disposer.on(window, 'blur', () => { for (const k in K) K[k] = 0; });

    disposer.on(jumpEl, 'pointerdown', (e) => { e.preventDefault(); onJump(); });

    let sid = null;
    const moveStick = (e) => {
      const r = stickEl.getBoundingClientRect(), h = r.width / 2;
      let dx = e.clientX - r.left - h, dy = e.clientY - r.top - h;
      const d = Math.hypot(dx, dy), m = Math.min(1, d / (h * .8));
      if (d > 0) { dx /= d; dy /= d; }
      sv.x = dx * m;
      sv.y = dy * m;
      knobEl.style.transform = 'translate(' + sv.x * h * .7 + 'px,' + sv.y * h * .7 + 'px)';
    };
    disposer.on(stickEl, 'pointerdown', (e) => { sid = e.pointerId; capture(stickEl, sid); moveStick(e); });
    disposer.on(stickEl, 'pointermove', (e) => { if (e.pointerId === sid) moveStick(e); });
    const endStick = (e) => {
      if (e.pointerId === sid) { sid = null; sv.x = sv.y = 0; knobEl.style.transform = 'none'; }
    };
    disposer.on(stickEl, 'pointerup', endStick);
    disposer.on(stickEl, 'pointercancel', endStick);

    let lid = null, lx = 0, ly = 0;
    disposer.on(canvas, 'pointerdown', (e) => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; capture(canvas, lid); });
    disposer.on(canvas, 'pointermove', (e) => {
      if (e.pointerId !== lid) return;
      onLook(e.clientX - lx, e.clientY - ly);
      lx = e.clientX;
      ly = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId === lid) lid = null; };
    disposer.on(canvas, 'pointerup', endLook);
    disposer.on(canvas, 'pointercancel', endLook);
    disposer.on(canvas, 'wheel', (e) => { e.preventDefault(); onZoom(e.deltaY); }, { passive: false });
  }

  read(out) {
    const K = this.keys, sv = this.stick;
    out.mx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + sv.x;
    out.mz = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0) + sv.y;
    out.run = K.ShiftLeft || K.ShiftRight || Math.hypot(sv.x, sv.y) > .85;
    return out;
  }
}
