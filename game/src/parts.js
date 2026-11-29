// parts.js — the buildable parts: wood planks, steel beams, balls, wheels,
// crates, ropes and bombs. Each factory returns a Body (or bodies + joints)
// with the material, colour and feel the game promises in the toolbar.

import { Body, Joint } from './physics.js';

export const PARTS = {
  wood: { name: 'Wood plank', color: '#c98f4e', edge: '#8a5a28', density: 1 },
  steel: { name: 'Steel beam', color: '#9aa7b5', edge: '#5d6b7a', density: 2.2 },
  ball: { name: 'Bouncy ball', color: '#e84a5f', edge: '#a12738', density: 0.8 },
  wheel: { name: 'Wheel', color: '#2f3542', edge: '#14181f', density: 1.4 },
  crate: { name: 'Crate', color: '#d9a441', edge: '#8f6420', density: 0.9 },
  star: { name: 'Golden star', color: '#ffd94a', edge: '#c79a12', density: 1 },
};

/** A plank or beam stretched between two drag points. */
export function makeBeam(x1, y1, x2, y2, material) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.max(30, Math.min(320, Math.hypot(dx, dy)));
  const thick = material === 'steel' ? 12 : 16;
  const p = PARTS[material];
  const body = new Body({
    kind: 'box', x: (x1 + x2) / 2, y: (y1 + y2) / 2,
    w: len, h: thick, angle: Math.atan2(dy, dx),
    material, color: p.color, density: p.density,
    restitution: material === 'steel' ? 0.1 : 0.2, friction: 0.5,
  });
  body.edge = p.edge;
  return body;
}

/** A bouncy ball, sized by the drag (or a default when just clicked). */
export function makeBall(x, y, r = 24) {
  const p = PARTS.ball;
  // balls come in three bright colours so a pile of them reads at a glance
  const colors = [['#e84a5f', '#a12738'], ['#f5a623', '#b97a12'], ['#4a90e8', '#2456a1']];
  const [color, edge] = colors[Math.floor(Math.random() * colors.length)];
  const body = new Body({
    kind: 'circle', x, y, r: Math.max(10, Math.min(60, r)),
    material: 'ball', color, density: p.density,
    restitution: 0.72, friction: 0.35,
  });
  body.edge = edge;
  return body;
}

/** A wheel: a heavy-rimmed circle that rolls well and spins freely. */
export function makeWheel(x, y, r = 30) {
  const p = PARTS.wheel;
  const body = new Body({
    kind: 'circle', x, y, r: Math.max(16, Math.min(56, r)),
    material: 'wheel', color: p.color, density: p.density,
    restitution: 0.25, friction: 0.9,
  });
  body.edge = p.edge;
  body.hub = true;
  return body;
}

/** A square crate that stacks and topples. */
export function makeCrate(x, y, size = 52, color = null) {
  const p = PARTS.crate;
  const body = new Body({
    kind: 'box', x, y, w: size, h: size,
    material: 'crate', color: color || p.color, density: p.density,
    restitution: 0.08, friction: 0.55,
  });
  body.edge = p.edge;
  return body;
}

/** The golden star the player must knock down. */
export function makeStar(x, y, size = 56) {
  const p = PARTS.star;
  const body = new Body({
    kind: 'box', x, y, w: size, h: size,
    material: 'star', color: p.color, density: p.density,
    restitution: 0.3, friction: 0.4,
  });
  body.edge = p.edge;
  body.star = true;
  return body;
}

/**
 * A rope between two points: a chain of small links joined by breakable
 * distance joints. Each end anchors to whatever body is under the point,
 * or to a fixed world point when the player drags from empty sky.
 */
export function makeRope(world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 40) return null;
  const links = Math.max(4, Math.min(14, Math.round(len / 26)));
  const made = [];
  const anchorA = bodyAt(world, x1, y1);
  const anchorB = bodyAt(world, x2, y2);
  let prev = null;
  let prevPoint = { x: x1, y: y1 };
  for (let i = 1; i < links; i++) {
    const t = i / links;
    const lx = x1 + (x2 - x1) * t, ly = y1 + (y2 - y1) * t;
    const link = new Body({
      kind: 'circle', x: lx, y: ly, r: 5,
      material: 'rope', color: '#e8dcc0', density: 0.4,
      restitution: 0.1, friction: 0.2,
    });
    world.addBody(link);
    made.push(link);
    const j = new Joint(prev, link,
      prev ? 0 : 0, prev ? 0 : 0, 0, 0,
      { rest: len / links, stiffness: 1, breakForce: 900, rope: true });
    if (!prev) {
      // first joint: anchor to the body under the start point, or fix in sky
      j.a = anchorA;
      j.ax = anchorA ? anchorA === null ? 0 : localOffset(anchorA, x1, y1).x : 0;
      j.ay = anchorA ? localOffset(anchorA, x1, y1).y : 0;
      if (!anchorA) { j.a = null; j.ax = x1; j.ay = y1; }
    } else {
      j.a = prev; j.ax = 0; j.ay = 0;
    }
    world.addJoint(j);
    prev = link;
    prevPoint = { x: lx, y: ly };
  }
  // last joint: to the body under the end point, or a fixed sky point
  const end = new Joint(prev, anchorB, 0, 0,
    anchorB ? localOffset(anchorB, x2, y2).x : x2,
    anchorB ? localOffset(anchorB, x2, y2).y : y2,
    { rest: len / links, stiffness: 1, breakForce: 900, rope: true });
  if (!anchorB) { end.b = null; end.bx = x2; end.by = y2; }
  world.addJoint(end);
  return made;
}

function localOffset(body, wx, wy) {
  const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
  const dx = wx - body.x, dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** The topmost dynamic body whose shape contains the point, or null. */
export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.fixed || b.dead) continue;
    if (b.kind === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
    } else {
      const o = localOffset(b, x, y);
      if (Math.abs(o.x) <= b.w / 2 && Math.abs(o.y) <= b.h / 2) return b;
    }
  }
  return null;
}
