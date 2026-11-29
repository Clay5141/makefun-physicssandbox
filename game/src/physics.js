// physics.js — Tumbleworks' own tiny rigid-body engine: circles and boxes,
// gravity, impulse collisions with friction, and breakable distance joints.
// No library, no network: everything here is written for this game.

export const GRAVITY = 1500; // px / s^2, points down (flips with gravityFlip)

let nextBodyId = 1;

/** A rigid body: a circle or an oriented box. */
export class Body {
  constructor(opts) {
    this.id = nextBodyId++;
    this.kind = opts.kind; // 'circle' | 'box'
    this.x = opts.x; this.y = opts.y;
    this.vx = 0; this.vy = 0;
    this.angle = opts.angle || 0;
    this.angVel = 0;
    this.w = opts.w || 0; this.h = opts.h || 0; // box half-extents are w/2, h/2
    this.r = opts.r || 0; // circle radius
    this.fixed = !!opts.fixed;
    this.material = opts.material || 'wood';
    this.color = opts.color || '#c98f4e';
    this.label = opts.label || '';
    this.restitution = opts.restitution ?? 0.15;
    this.friction = opts.friction ?? 0.45;
    this.density = opts.density ?? 1;
    this.breakable = !!opts.breakable;
    this.health = opts.health ?? 100;
    this.dead = false;
    this.sleepy = 0; // frames spent nearly still, used to damp jitter
    this.computeMass();
  }

  computeMass() {
    if (this.fixed) { this.invMass = 0; this.invI = 0; return; }
    const area = this.kind === 'circle' ? Math.PI * this.r * this.r : this.w * this.h;
    const mass = Math.max(0.05, area * this.density / 10000);
    this.invMass = 1 / mass;
    const inertia = this.kind === 'circle'
      ? 0.5 * mass * this.r * this.r
      : mass * (this.w * this.w + this.h * this.h) / 12;
    this.invI = 1 / Math.max(1, inertia);
  }

  corner(dx, dy) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return { x: this.x + dx * c - dy * s, y: this.y + dx * s + dy * c };
  }

  corners() {
    const hw = this.w / 2, hh = this.h / 2;
    return [this.corner(-hw, -hh), this.corner(hw, -hh), this.corner(hw, hh), this.corner(-hw, hh)];
  }

  axes() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  }

  /** Velocity of the body at a world point (for friction and joints). */
  pointVelocity(px, py) {
    const rx = px - this.x, ry = py - this.y;
    return { x: this.vx - this.angVel * ry, y: this.vy + this.angVel * rx };
  }

  applyImpulse(ix, iy, px, py) {
    if (this.fixed) return;
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    const rx = px - this.x, ry = py - this.y;
    this.angVel += (rx * iy - ry * ix) * this.invI;
  }
}

/** A breakable distance joint between two bodies (or one body and a fixed point). */
export class Joint {
  constructor(a, b, ax, ay, bx, by, opts = {}) {
    this.a = a; this.b = b; // Body or null (null = fixed world anchor)
    this.ax = ax; this.ay = ay; // local offsets on a (world coords when a is null)
    this.bx = bx; this.by = by;
    this.rest = opts.rest ?? 0;
    this.stiffness = opts.stiffness ?? 0.9;
    this.breakForce = opts.breakForce ?? Infinity;
    this.maxForce = 0;
    this.dead = false;
    this.rope = !!opts.rope;
  }

  anchorA() {
    if (!this.a) return { x: this.ax, y: this.ay };
    return this.a.corner(this.ax, this.ay);
  }
  anchorB() {
    if (!this.b) return { x: this.bx, y: this.by };
    return this.b.corner(this.bx, this.by);
  }

  solve() {
    const pa = this.anchorA(), pb = this.anchorB();
    let dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const diff = (dist - this.rest) / dist;
    this.maxForce = Math.max(this.maxForce, Math.abs(diff) * 1000);
    const invA = this.a ? this.a.invMass : 0;
    const invB = this.b ? this.b.invMass : 0;
    const sum = invA + invB;
    if (sum === 0) return;
    const k = this.stiffness * diff / sum;
    dx *= k; dy *= k;
    if (this.a) { this.a.x += dx * invA; this.a.y += dy * invA; }
    if (this.b) { this.b.x -= dx * invB; this.b.y -= dy * invB; }
  }
}

/** The world: bodies, joints, ground segments, particles and the step. */
export class World {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.bodies = [];
    this.joints = [];
    this.ground = []; // static {x1,y1,x2,y2} segments, drawn as grassy ledges
    this.particles = [];
    this.gravityFlip = 1;
    this.wind = 0; // -1..1, blown by the wind toy
    this.time = 0;
    this.shake = 0;
    this.paused = false;
    this.onImpact = null; // (x, y, strength, material) => void
    this.onBreak = null; // (joint) => void
  }

  addBody(body) { this.bodies.push(body); return body; }
  addJoint(joint) { this.joints.push(joint); return joint; }
  addGround(x1, y1, x2, y2) { this.ground.push({ x1, y1, x2, y2 }); }

  removeBody(body) {
    body.dead = true;
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
  }

  clearDynamic() {
    for (const b of this.bodies) if (!b.fixed) b.dead = true;
    this.bodies = this.bodies.filter((b) => b.fixed);
    this.joints = [];
    this.particles = [];
  }

  burst(x, y, count, color, speed, life, size, gravityScale = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3,
        life: life * (0.5 + Math.random() * 0.5), maxLife: life,
        size: size * (0.6 + Math.random() * 0.8), color,
        gravityScale, spin: (Math.random() - 0.5) * 12, angle: Math.random() * 6,
      });
    }
  }

  step(dt) {
    if (this.paused) return;
    this.time += dt;
    const g = GRAVITY * this.gravityFlip;
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const b of this.bodies) {
        if (b.fixed || b.dead) continue;
        b.vy += g * h;
        if (this.wind !== 0) b.vx += this.wind * 900 * h * b.invMass * 40;
        // gentle air drag so wild spins settle instead of jittering forever
        b.vx *= (1 - 0.08 * h); b.vy *= (1 - 0.01 * h); b.angVel *= (1 - 0.25 * h);
        b.x += b.vx * h; b.y += b.vy * h; b.angle += b.angVel * h;
      }
      this.collide();
      for (let i = 0; i < 3; i++) {
        for (const j of this.joints) if (!j.dead) j.solve();
      }
      for (const j of this.joints) {
        if (!j.dead && j.breakForce !== Infinity && j.maxForce > j.breakForce) {
          j.dead = true;
          if (this.onBreak) this.onBreak(j);
        }
        j.maxForce *= 0.9;
      }
      this.joints = this.joints.filter((j) => !j.dead);
    }
    // walls: keep everything inside the arena, using each body's true
    // extent in the wall direction (a long plank is thin when flat)
    for (const b of this.bodies) {
      if (b.fixed || b.dead) continue;
      const extX = b.kind === 'circle' ? b.r
        : (Math.abs(Math.cos(b.angle)) * b.w + Math.abs(Math.sin(b.angle)) * b.h) / 2;
      const extY = b.kind === 'circle' ? b.r
        : (Math.abs(Math.sin(b.angle)) * b.w + Math.abs(Math.cos(b.angle)) * b.h) / 2;
      if (b.x < extX) { b.x = extX; if (b.vx < 0) b.vx = -b.vx * 0.4; }
      if (b.x > this.width - extX) { b.x = this.width - extX; if (b.vx > 0) b.vx = -b.vx * 0.4; }
      if (this.gravityFlip > 0 && b.y > this.height - extY) { b.y = this.height - extY; if (b.vy > 0) b.vy = -b.vy * 0.35; }
      if (this.gravityFlip < 0 && b.y < extY) { b.y = extY; if (b.vy < 0) b.vy = -b.vy * 0.35; }
    }
    this.bodies = this.bodies.filter((b) => !b.dead);
    // particles
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += GRAVITY * p.gravityScale * 0.35 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.angle += p.spin * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.shake = Math.max(0, this.shake - dt * 30);
  }

  collide() {
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      if (a.dead) continue;
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j];
        if (b.dead || (a.fixed && b.fixed)) continue;
        this.collidePair(a, b);
      }
      for (const g of this.ground) this.collideGround(a, g);
    }
  }

  /** Resolve one pair: circle-circle, circle-box or box-box (SAT). */
  collidePair(a, b) {
    let nx = 0, ny = 0, pen = 0, px = 0, py = 0;
    if (a.kind === 'circle' && b.kind === 'circle') {
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), r = a.r + b.r;
      if (d >= r || d === 0) return;
      nx = dx / d; ny = dy / d; pen = r - d;
      px = a.x + nx * a.r; py = a.y + ny * a.r;
    } else if (a.kind === 'circle' || b.kind === 'circle') {
      const circle = a.kind === 'circle' ? a : b;
      const box = a.kind === 'circle' ? b : a;
      const flip = a.kind !== 'circle';
      const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
      const lx = (circle.x - box.x) * c - (circle.y - box.y) * s;
      const ly = (circle.x - box.x) * s + (circle.y - box.y) * c;
      const hw = box.w / 2, hh = box.h / 2;
      const qx = Math.max(-hw, Math.min(hw, lx));
      const qy = Math.max(-hh, Math.min(hh, ly));
      let dx = lx - qx, dy = ly - qy;
      let d2 = dx * dx + dy * dy;
      if (d2 > circle.r * circle.r) return;
      if (d2 < 0.0001) {
        // circle centre inside the box: push out along the shallowest face
        const ox = hw - Math.abs(lx), oy = hh - Math.abs(ly);
        if (ox < oy) { dx = lx > 0 ? ox : -ox; dy = 0; }
        else { dx = 0; dy = ly > 0 ? oy : -oy; }
        d2 = dx * dx + dy * dy;
      }
      const d = Math.sqrt(d2);
      const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
      nx = (dx * wc - dy * ws) / d; ny = (dx * ws + dy * wc) / d;
      pen = circle.r - d;
      px = circle.x - nx * circle.r; py = circle.y - ny * circle.r;
      if (flip) { nx = -nx; ny = -ny; }
    } else {
      // box-box: SAT over both boxes' axes, keep the shallowest push-out.
      // Contacts are the corners that actually penetrate the other box
      // (up to two, so a plank resting on another cannot spin on one pin).
      const axes = [...a.axes(), ...b.axes()];
      let bestPen = Infinity, bestAxis = null;
      for (const ax of axes) {
        const pa = this.project(a, ax), pb = this.project(b, ax);
        const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
        if (overlap <= 0) return;
        if (overlap < bestPen) { bestPen = overlap; bestAxis = ax; }
      }
      const dx = b.x - a.x, dy = b.y - a.y;
      if (bestAxis.x * dx + bestAxis.y * dy < 0) { bestAxis = { x: -bestAxis.x, y: -bestAxis.y }; }
      const nx = bestAxis.x, ny = bestAxis.y, pen = bestPen;
      const pts = [];
      for (const p of a.corners()) if (this.pointInBox(p, b)) pts.push(p);
      for (const p of b.corners()) if (this.pointInBox(p, a)) pts.push(p);
      let contacts = pts;
      if (contacts.length > 2) {
        // keep the two farthest apart, so the pair braces the whole overlap
        let best = [contacts[0], contacts[1]], bestD = -1;
        for (let i = 0; i < contacts.length; i++) {
          for (let j = i + 1; j < contacts.length; j++) {
            const d = (contacts[i].x - contacts[j].x) ** 2 + (contacts[i].y - contacts[j].y) ** 2;
            if (d > bestD) { bestD = d; best = [contacts[i], contacts[j]]; }
          }
        }
        contacts = best;
      }
      if (contacts.length === 0) contacts = [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
      const share = 1 / contacts.length;
      for (const p of contacts) this.resolveContact(a, b, nx, ny, pen, p.x, p.y, share);
      return;
    }
    this.resolveContact(a, b, nx, ny, pen, px, py);
  }

  /** Whether a world point lies inside a box (with a hair of slack). */
  pointInBox(p, box) {
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const lx = (p.x - box.x) * c - (p.y - box.y) * s;
    const ly = (p.x - box.x) * s + (p.y - box.y) * c;
    return Math.abs(lx) <= box.w / 2 + 1 && Math.abs(ly) <= box.h / 2 + 1;
  }

  project(box, axis) {
    let min = Infinity, max = -Infinity;
    for (const p of box.corners()) {
      const d = p.x * axis.x + p.y * axis.y;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    return { min, max };
  }

  resolveContact(a, b, nx, ny, pen, px, py, share = 1) {
    const invA = a.invMass, invB = b.invMass;
    const sum = invA + invB;
    if (sum === 0) return;
    // positional correction (split across the contact points, a little slop
    // so resting stacks stay calm)
    const corr = Math.max(pen - 0.5, 0) * 0.8 * share / sum;
    if (!a.fixed) { a.x -= nx * corr * invA; a.y -= ny * corr * invA; }
    if (!b.fixed) { b.x += nx * corr * invB; b.y += ny * corr * invB; }
    // relative velocity at the contact point
    const va = a.pointVelocity(px, py), vb = b.pointVelocity(px, py);
    const rvx = vb.x - va.x, rvy = vb.y - va.y;
    const vn = rvx * nx + rvy * ny;
    // effective mass at the contact point, rotation included: an impulse
    // off a long plank's centre must not spin it like a pinwheel
    const rax = px - a.x, ray = py - a.y;
    const rbx = px - b.x, rby = py - b.y;
    const rnA = rax * ny - ray * nx;
    const rnB = rbx * ny - rby * nx;
    const effN = invA + invB + a.invI * rnA * rnA + b.invI * rnB * rnB;
    if (vn < 0) {
      const rest = Math.max(a.restitution, b.restitution);
      const jn = -(1 + rest) * vn / effN;
      const ix = jn * nx, iy = jn * ny;
      a.applyImpulse(-ix, -iy, px, py);
      b.applyImpulse(ix, iy, px, py);
      const impact = -vn;
      if (impact > 180 && this.onImpact) this.onImpact(px, py, impact, a.material === 'steel' || b.material === 'steel' ? 'steel' : 'wood');
      // friction along the tangent, with the tangent effective mass
      const tx = -ny, ty = nx;
      const rtA = rax * ty - ray * tx;
      const rtB = rbx * ty - rby * tx;
      const effT = invA + invB + a.invI * rtA * rtA + b.invI * rtB * rtB;
      const vt = rvx * tx + rvy * ty;
      const mu = Math.sqrt(a.friction * b.friction);
      const jt = Math.max(-mu * jn, Math.min(mu * jn, -vt / effT));
      a.applyImpulse(-jt * tx, -jt * ty, px, py);
      b.applyImpulse(jt * tx, jt * ty, px, py);
    }
  }

  /** A body against a static ground segment, checked corner by corner so a
   * long plank rests on its ends instead of bouncing on an imaginary ball. */
  collideGround(body, g) {
    const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
    const len = Math.hypot(dx, dy);
    const len2 = dx * dx + dy * dy;
    // ground normal points up (screen y grows down, so up is (dy, -dx))
    const nx = dy / len, ny = -dx / len;
    const up = this.gravityFlip > 0 ? { x: nx, y: ny } : { x: -nx, y: -ny };
    const points = body.kind === 'circle'
      ? [{ x: body.x, y: body.y, r: body.r }]
      : body.corners().map((p) => ({ x: p.x, y: p.y, r: 0 }));
    for (const pt of points) {
      let t = ((pt.x - g.x1) * dx + (pt.y - g.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = g.x1 + dx * t, cy = g.y1 + dy * t;
      const relX = pt.x - cx, relY = pt.y - cy;
      const dist = relX * up.x + relY * up.y - (pt.r || 0);
      if (dist >= 0 || dist < -60) continue;
      const pen = -dist;
      const inv = body.invMass;
      if (inv === 0) return;
      // push the body out along the ground normal
      body.x += up.x * pen; body.y += up.y * pen;
      const rx = pt.x - body.x, ry = pt.y - body.y;
      const rn = rx * up.y - ry * up.x;
      const effInv = inv + body.invI * rn * rn;
      const v = body.pointVelocity(pt.x, pt.y);
      const vn = v.x * up.x + v.y * up.y;
      if (vn < 0) {
        const jn = -(1 + body.restitution * 0.5) * vn / effInv;
        body.applyImpulse(up.x * jn, up.y * jn, pt.x, pt.y);
        const tx = -up.y, ty = up.x;
        const vt = v.x * tx + v.y * ty;
        const jt = Math.max(-body.friction * jn, Math.min(body.friction * jn, -vt / effInv));
        body.applyImpulse(tx * jt, ty * jt, pt.x, pt.y);
        if (-vn > 220 && this.onImpact) this.onImpact(pt.x, pt.y, -vn, 'ground');
      }
    }
  }

  /** Radial blast: flings bodies, breaks weak joints, shakes the view. */
  explode(x, y, radius = 260, power = 780) {
    this.shake = 14;
    this.burst(x, y, 42, '#ff9d2e', 520, 0.9, 5);
    this.burst(x, y, 26, '#ffdf6b', 380, 0.7, 4);
    this.burst(x, y, 18, '#5b5b66', 260, 1.4, 6, 0.6);
    for (const b of this.bodies) {
      if (b.fixed || b.dead) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius) continue;
      const fall = 1 - d / radius;
      // a flat velocity kick, the same for light and heavy parts: the blast
      // throws things across the arena without launching them off the sky
      const imp = power * fall;
      b.vx += (dx / d) * imp;
      b.vy += (dy / d) * imp - 160 * fall;
      b.angVel += (Math.random() - 0.5) * 12 * fall;
    }
    for (const j of this.joints) {
      if (j.breakForce !== Infinity) {
        const pa = j.anchorA();
        if (Math.hypot(pa.x - x, pa.y - y) < radius * 0.8) j.dead = true;
      }
    }
    this.joints = this.joints.filter((j) => !j.dead);
  }
}
