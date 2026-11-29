// input.js — mouse and keyboard: drag to build, grab and throw, erase,
// bomb, wind. The pointer is converted into world coordinates through the
// canvas scale, and the grab tool steers a body with a soft spring so
// throwing feels like tossing, not teleporting.

import { makeBeam, makeBall, makeWheel, makeCrate, makeRope, bodyAt } from './parts.js';

export class Input {
  constructor(canvas, world, hooks, renderer) {
    this.canvas = canvas;
    this.world = world;
    this.hooks = hooks; // { spawn(body), tool(), setTool(t), sound, explode(x,y) }
    this.renderer = renderer;
    this.mouse = { x: 0, y: 0, down: false };
    this.drag = null; // {tool, x1, y1, x2, y2}
    this.grabbed = null; // {body, ox, oy}
    this.grabSpring = 0;
    this.winding = false;
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => { if (e.key === 'w' || e.key === 'W') this.setWind(false); });
  }

  toWorld(e) {
    // the renderer letterboxes the 1280x800 arena into the window; convert
    // the pointer through the same transform the scene is drawn with
    return this.renderer.toArena(e.clientX, e.clientY);
  }

  onDown(e) {
    const p = this.toWorld(e);
    this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true;
    const tool = this.hooks.tool();
    if (tool === 'grab') {
      const b = bodyAt(this.world, p.x, p.y);
      if (b) {
        this.grabbed = { body: b, ox: p.x - b.x, oy: p.y - b.y };
        this.hooks.sound.pop();
      }
      return;
    }
    if (tool === 'erase') {
      const b = bodyAt(this.world, p.x, p.y);
      if (b && !b.fixed) {
        this.world.burst(b.x, b.y, 14, '#ffffff', 220, 0.6, 4);
        this.world.removeBody(b);
        this.hooks.sound.pop();
      }
      return;
    }
    if (tool === 'bomb') {
      this.hooks.explode(p.x, p.y);
      return;
    }
    this.drag = { tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  }

  onMove(e) {
    const p = this.toWorld(e);
    this.mouse.x = p.x; this.mouse.y = p.y;
    if (this.drag) { this.drag.x2 = p.x; this.drag.y2 = p.y; }
    if (this.grabbed) {
      const b = this.grabbed.body;
      // spring the body toward the cursor; the throw comes from its speed
      const tx = p.x - this.grabbed.ox, ty = p.y - this.grabbed.oy;
      b.vx += (tx - b.x) * 0.22;
      b.vy += (ty - b.y) * 0.22;
      b.vx *= 0.86; b.vy *= 0.86;
      b.angVel *= 0.9;
    }
  }

  onUp(e) {
    this.mouse.down = false;
    if (this.grabbed) { this.grabbed = null; return; }
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    if (d.tool === 'wood' || d.tool === 'steel') {
      if (len < 24) return;
      this.hooks.spawn(makeBeam(d.x1, d.y1, d.x2, d.y2, d.tool));
      this.hooks.sound.creak();
    } else if (d.tool === 'ball') {
      this.hooks.spawn(makeBall(d.x1, d.y1, len > 12 ? len : 24));
      this.hooks.sound.pop();
    } else if (d.tool === 'wheel') {
      this.hooks.spawn(makeWheel(d.x1, d.y1, len > 14 ? len : 30));
      this.hooks.sound.pop();
    } else if (d.tool === 'crate') {
      this.hooks.spawn(makeCrate(d.x1, d.y1, 52));
      this.hooks.sound.thud(300);
    } else if (d.tool === 'rope') {
      const links = makeRope(this.world, d.x1, d.y1, d.x2, d.y2);
      if (links) this.hooks.sound.creak();
    }
  }

  setWind(on) {
    this.winding = on;
    this.world.wind = on ? (this.hooks.windDir || 1) : 0;
    if (on) this.hooks.sound.whoosh();
  }

  onKey(e) {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    const tools = { 1: 'wood', 2: 'steel', 3: 'ball', 4: 'wheel', 5: 'crate', 6: 'rope', 7: 'grab', 8: 'erase', 9: 'bomb' };
    if (tools[k]) { this.hooks.setTool(tools[k]); return; }
    if (k === ' ') { e.preventDefault(); this.hooks.togglePause(); }
    else if (k === 'f') this.hooks.flipGravity();
    else if (k === 'b') this.hooks.wreckingBall();
    else if (k === 'c') this.hooks.clearParts();
    else if (k === 'r') this.hooks.buildDemo();
    else if (k === 'w') this.setWind(true);
    else if (k === 'm') {
      const muted = this.hooks.sound.toggleMute();
      const btn = document.getElementById('muteBtn');
      if (btn) btn.textContent = muted ? '🔇 Muted' : '🔊 Sound';
    }
  }

  /** View state the renderer needs (drag ghost, grab line, mouse). */
  view() {
    return {
      drag: this.drag,
      grabbed: this.grabbed ? { x: this.grabbed.body.x, y: this.grabbed.body.y } : null,
      mouse: this.mouse,
      tool: this.hooks.tool(),
    };
  }
}
