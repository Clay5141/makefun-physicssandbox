// shots.js — deterministic screenshot scenes for ?shot=cover|motion|build.
// Each one plays the real physics forward from a fresh world for a fixed
// number of steps with a seeded random stream, then freezes, so a headless
// browser captures the same frame every time. The frame is what a short
// game really looks like — nothing is drawn only for the screenshot.

import { Body, Joint } from './physics.js';
import { makeBeam, makeBall, makeWheel, makeCrate, makeStar } from './parts.js';

const STEP = 1 / 60;

/** Small seeded stream, so the staged frame never changes between runs. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runSteps(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) world.step(STEP);
}

/** Cover: a wrecking ball smashes the red tower mid-collapse, dust flying. */
function stageCover(world, buildDemo) {
  buildDemo();
  // hang a wrecking ball from a visible sky anchor, already swinging at the tower
  const ball = new Body({
    kind: 'circle', x: 700, y: 180, r: 46,
    material: 'steel', color: '#3a3f4a', density: 3,
    restitution: 0.2, friction: 0.6,
  });
  ball.edge = '#14181f';
  ball.vx = 320;
  world.addBody(ball);
  const chain = new Joint(null, ball, 880, 70, 0, 0, { rest: 200, stiffness: 1, breakForce: Infinity });
  chain.wreck = true;
  world.addJoint(chain);
  // a small blast at the tower's foot so splinters are already in the air
  world.explode(1080, 660, 170, 1200);
  // freeze early: crates still tumbling mid-air, not yet a settled pile
  runSteps(world, 0.9);
}

/** Motion: the wheel car rolls, balls bounce across the arena. */
function stageMotion(world, buildDemo) {
  buildDemo();
  for (let i = 0; i < 4; i++) {
    const ball = makeBall(150 + i * 90, 180 - i * 60, 20 + i * 5);
    ball.vx = 220 + i * 30;
    ball.vy = -80;
    world.addBody(ball);
  }
  const wheel = makeWheel(420, 620, 30);
  wheel.vx = 260;
  world.addBody(wheel);
  runSteps(world, 1.6);
}

/** Build: a finished plank bridge over the gap, a rope swing, a tidy stack. */
function stageBuild(world, buildGround, challenges) {
  world.clearDynamic();
  challenges.reset();
  buildGround();
  // one long plank spans the whole gap, resting on both ledges; a steel
  // plank crosses it, and a ball rests on top of the finished bridge
  world.addBody(makeBeam(480, 688, 740, 688, 'wood'));
  world.addBody(makeBeam(560, 672, 700, 672, 'steel'));
  const ball = makeBall(620, 630, 24);
  world.addBody(ball);
  // a rope swing hangs from the sky on the left
  const swing = makeCrate(300, 560, 46);
  world.addBody(swing);
  const ropeTop = new Joint(null, swing, 300, 120, 0, -20, { rest: 380, stiffness: 1, breakForce: 2000 });
  ropeTop.rope = true;
  world.addJoint(ropeTop);
  // a neat crate pyramid beside the gap, clear of the bridge
  world.addBody(makeCrate(900, 673, 52));
  world.addBody(makeCrate(956, 673, 52));
  world.addBody(makeCrate(928, 620, 52));
  // the golden star still waits on its shelf
  const star = makeStar(1080, 440, 56);
  world.addBody(star);
  challenges.markStar(star);
  runSteps(world, 1.4);
  challenges.check();
}

/**
 * Set the world to the named scene (cover, motion or build; anything else
 * is the cover) and freeze it for the screenshot.
 */
export function stageShot(name, ctx) {
  const { world, buildDemo, buildGround, challenges } = ctx;
  const seed = name === 'motion' ? 21 : name === 'build' ? 42 : 7;
  const realRandom = Math.random;
  Math.random = mulberry32(seed);
  try {
    if (name === 'motion') stageMotion(world, buildDemo);
    else if (name === 'build') stageBuild(world, buildGround, challenges);
    else stageCover(world, buildDemo);
  } finally {
    Math.random = realRandom;
  }
  world.paused = true;
}
