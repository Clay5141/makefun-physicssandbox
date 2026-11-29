// challenges.js — three goals beyond free play, each checked every frame
// against the live world: topple the tower, bridge the gap, knock the star
// down. Completing one fires a chime, confetti and a toast; all three earns
// a fireworks show.

export class Challenges {
  constructor(world, hooks) {
    this.world = world;
    this.hooks = hooks; // { toast(msg), chime(), fireworks(x, y) }
    this.done = { tower: false, bridge: false, star: false };
    this.towerBlocks = []; // bodies of the red tower, tagged at build time
    this.starBody = null;
    this.gapX1 = 560; this.gapX2 = 720; this.gapY = 700;
  }

  reset() {
    this.done = { tower: false, bridge: false, star: false };
    this.towerBlocks = [];
    this.starBody = null;
  }

  markTower(block) { this.towerBlocks.push({ body: block, x0: block.x, y0: block.y }); }
  markStar(body) { this.starBody = body; }

  check() {
    if (!this.done.tower && this.towerBlocks.length > 0) {
      let fallen = 0;
      for (const t of this.towerBlocks) {
        const b = t.body;
        // a block counts as fallen only when it has really moved from
        // where the tower was built (resting on the ground does not count)
        if (b.dead) { fallen++; continue; }
        if (Math.abs(b.x - t.x0) > 60 || Math.abs(b.y - t.y0) > 60) fallen++;
      }
      if (fallen >= 3) this.complete('tower', 'Tower toppled! The red tower is down!', 1080, 560);
    }
    if (!this.done.bridge) {
      for (const b of this.world.bodies) {
        if (b.dead || b.fixed || b.material === 'rope') continue;
        const r = b.kind === 'circle' ? b.r : Math.max(b.w, b.h) / 2;
        if (b.x > this.gapX1 + 20 && b.x < this.gapX2 - 20 &&
            b.y > this.gapY - 90 && b.y < this.gapY + 30 &&
            Math.abs(b.vx) < 60 && Math.abs(b.vy) < 60) {
          this.complete('bridge', 'Bridge built! Something is resting over the gap!', 640, 620);
          break;
        }
      }
    }
    if (!this.done.star && this.starBody) {
      const s = this.starBody;
      if (s.dead || s.y > 660) {
        this.complete('star', 'Star knocked down! Shiny!', s.x, Math.min(s.y, 640));
      }
    }
  }

  complete(key, message, x, y) {
    this.done[key] = true;
    const el = document.getElementById(`goal-${key}`);
    if (el) { el.classList.add('done'); el.querySelector('.tick').textContent = '★'; }
    const count = Object.values(this.done).filter(Boolean).length;
    const foot = document.getElementById('goalsFoot');
    if (foot) foot.textContent = count === 3 ? 'All done! Fireworks!' : `${count} of 3 challenges done — keep going!`;
    this.hooks.toast(message);
    this.hooks.chime();
    this.world.burst(x, y, 40, '#ffd94a', 420, 1.2, 5);
    this.world.burst(x, y, 30, '#ff7ab8', 360, 1.1, 5);
    this.world.burst(x, y, 30, '#7ad4ff', 360, 1.1, 5);
    if (this.done.tower && this.done.bridge && this.done.star) {
      this.hooks.toast('ALL CHALLENGES DONE! Fireworks!');
      for (let i = 0; i < 5; i++) {
        setTimeout(() => this.hooks.fireworks(200 + Math.random() * 880, 180 + Math.random() * 240), i * 260);
      }
    }
  }

  get score() {
    return (this.done.tower ? 100 : 0) + (this.done.bridge ? 150 : 0) + (this.done.star ? 100 : 0);
  }
}
