// main.js — Tumbleworks entry point: builds the world, the demo scene, the
// toolbar wiring and the game loop. The world is a 1280x800 arena with a
// grassy floor, a gap to bridge, a red tower to topple and a golden star
// to knock down.

import { World, Body, Joint } from './physics.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { Challenges } from './challenges.js';
import { makeBeam, makeBall, makeWheel, makeCrate, makeStar } from './parts.js';
import { stageShot } from './shots.js';

export const ARENA_W = 1280;
export const ARENA_H = 800;
export const GROUND_Y = 700;

const canvas = document.getElementById('game');
const world = new World(ARENA_W, ARENA_H);
const renderer = new Renderer(canvas);
const sound = new SoundBank();
const challenges = new Challenges(world, {
  toast: (msg) => toast(msg),
  chime: () => sound.chime(),
  fireworks: (x, y) => fireworks(x, y),
});
let tool = 'wood';
let score = 0;
let wreckBall = null;
let wreckAnchor = null;

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = 'none'; }, 2600);
}

function fireworks(x, y) {
  const colors = ['#ffd94a', '#ff7ab8', '#7ad4ff', '#8dff9e', '#ff9d2e'];
  world.burst(x, y, 36, colors[Math.floor(Math.random() * colors.length)], 480, 1.3, 5, 0.4);
  sound.pop();
}

world.onImpact = (x, y, strength, material) => {
  sound.thud(strength);
  if (strength > 500) {
    world.burst(x, y, Math.min(10, strength / 90), material === 'steel' ? '#c8ccd4' : '#d9b380', 160, 0.5, 3);
  }
};
world.onBreak = (joint) => {
  const pa = joint.anchorA();
  world.burst(pa.x, pa.y, 12, '#e8dcc0', 200, 0.6, 3);
  sound.creak();
};

function buildGround() {
  world.ground.length = 0;
  // left ledge, the gap, right ledge, plus a high shelf for the star
  world.addGround(0, GROUND_Y, 560, GROUND_Y);
  world.addGround(720, GROUND_Y, ARENA_W, GROUND_Y);
  world.addGround(980, 470, 1180, 470);
}

/** The opening scene: a tower, a bridge kit, a little wheel car, the star. */
export function buildDemo() {
  world.clearDynamic();
  challenges.reset();
  document.querySelectorAll('#goals .goal').forEach((el) => {
    el.classList.remove('done');
    el.querySelector('.tick').textContent = '○';
  });
  score = challenges.score;
  wreckBall = null; wreckAnchor = null;
  buildGround();
  // red tower of crates on the right ledge
  const towerX = 1080;
  for (let row = 0; row < 4; row++) {
    const n = row === 3 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const x = towerX + (i - (n - 1) / 2) * 54;
      const c = makeCrate(x, GROUND_Y - 27 - row * 54, 52, row === 0 ? '#c0392b' : '#e05a4e');
      world.addBody(c);
      challenges.markTower(c);
    }
  }
  // a plank bridge already spans the gap, so the player sees a finished
  // build (and the bridge challenge) working from the first second
  world.addBody(makeBeam(480, GROUND_Y - 12, 740, GROUND_Y - 12, 'wood'));
  // a little wheel car on the left: two wheels joined to a wood chassis
  const carX = 260, carY = GROUND_Y - 46;
  const chassis = makeBeam(carX - 55, carY - 26, carX + 55, carY - 26, 'wood');
  world.addBody(chassis);
  for (const wx of [carX - 38, carX + 38]) {
    const wheel = makeWheel(wx, carY, 26);
    world.addBody(wheel);
    world.addJoint(new Joint(chassis, wheel, wx - carX, 0, 0, 0, { rest: 0, stiffness: 1, breakForce: 2000 }));
    wheel.vx = 60;
  }
  chassis.vx = 60;
  // a few balls rolling in from the left
  for (let i = 0; i < 3; i++) {
    const ball = makeBall(120 + i * 60, 300 - i * 90, 22 + i * 4);
    ball.vx = 140 + i * 40;
    world.addBody(ball);
  }
  // the golden star on its high shelf
  const star = makeStar(1080, 470 - 30, 56);
  world.addBody(star);
  challenges.markStar(star);
  // a small wood pyramid to play with, left of the gap
  world.addBody(makeCrate(430, GROUND_Y - 27, 52));
  world.addBody(makeCrate(486, GROUND_Y - 27, 52));
  world.addBody(makeBeam(408, GROUND_Y - 66, 508, GROUND_Y - 66, 'wood'));
  updateHud();
}

function updateHud() {
  const parts = world.bodies.filter((b) => !b.fixed && !b.dead).length;
  document.getElementById('hudParts').textContent = String(parts);
  document.getElementById('hudScore').textContent = String(score + challenges.score);
  document.getElementById('hudGrav').textContent = world.gravityFlip > 0 ? 'Gravity ↓' : 'Gravity ↑';
}

function setTool(next) {
  tool = next;
  sound.click();
  document.querySelectorAll('#bar button[data-tool]').forEach((btn) => {
    btn.classList.toggle('on', btn.dataset.tool === next);
  });
}

function flipGravity() {
  world.gravityFlip *= -1;
  sound.whoosh();
  toast(world.gravityFlip > 0 ? 'Gravity is normal again' : 'Gravity flipped! Everything falls UP!');
  updateHud();
}

function wreckingBall() {
  const x = 640 + (Math.random() - 0.5) * 300;
  const ball = new Body({
    kind: 'circle', x, y: 60, r: 46,
    material: 'steel', color: '#3a3f4a', density: 3,
    restitution: 0.2, friction: 0.6,
  });
  ball.edge = '#14181f';
  world.addBody(ball);
  const chain = new Joint(null, ball, x, 0, 0, 0, { rest: 60, stiffness: 1, breakForce: Infinity });
  chain.wreck = true;
  world.addJoint(chain);
  wreckBall = ball; wreckAnchor = chain;
  sound.whoosh();
  toast('Wrecking ball incoming!');
}

function clearParts() {
  world.clearDynamic();
  challenges.reset();
  buildGround();
  const star = makeStar(1080, 470 - 30, 56);
  world.addBody(star);
  challenges.markStar(star);
  score = 0;
  toast('Cleared — a fresh patch of grass.');
  updateHud();
}

function togglePause() {
  world.paused = !world.paused;
  document.getElementById('pauseBtn').textContent = world.paused ? '▶️ Resume' : '⏸️ Pause';
}

const input = new Input(canvas, world, {
  tool: () => tool,
  setTool,
  sound,
  windDir: 1,
  spawn: (body) => { world.addBody(body); score += 2; updateHud(); },
  explode: (x, y) => { world.explode(x, y); sound.boom(); score += 5; updateHud(); },
  flipGravity,
  wreckingBall,
  clearParts,
  buildDemo,
  togglePause,
}, renderer);

// toolbar buttons
document.querySelectorAll('#bar button[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});
document.getElementById('windBtn').addEventListener('pointerdown', () => input.setWind(true));
document.getElementById('windBtn').addEventListener('pointerup', () => input.setWind(false));
document.getElementById('windBtn').addEventListener('pointerleave', () => input.setWind(false));
document.getElementById('gravBtn').addEventListener('click', flipGravity);
document.getElementById('wreckBtn').addEventListener('click', wreckingBall);
document.getElementById('demoBtn').addEventListener('click', buildDemo);
document.getElementById('muteBtn').addEventListener('click', () => {
  const muted = sound.toggleMute();
  document.getElementById('muteBtn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
});
document.getElementById('clearBtn').addEventListener('click', clearParts);
document.getElementById('pauseBtn').addEventListener('click', togglePause);

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

buildDemo();
setTool('wood');

// screenshot staging: ?shot=cover|motion|build runs a fixed scene and
// freezes it, so a headless browser captures the same frame every time.
const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) {
  // Stage the frozen scene; the loop below keeps painting it, so a late
  // window resize (which clears the canvas) cannot leave a blank frame.
  stageShot(shotName, { world, buildDemo, buildGround, challenges });
  updateHud();
}

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= STEP) { world.step(STEP); acc -= STEP; }
  challenges.check();
  renderer.draw(world, input.view());
  if (Math.floor(now / 500) !== Math.floor((now - dt * 1000) / 500)) updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
