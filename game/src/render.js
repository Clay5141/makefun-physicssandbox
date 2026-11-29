// render.js — draws the whole scene on one canvas: a sunny sky with drifting
// clouds and hills, grassy ledges, every part with its own material look,
// ropes, particles, the build ghost and the wrecking ball's chain.

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.clouds = [];
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: Math.random() * 1400, y: 40 + Math.random() * 180,
        s: 0.6 + Math.random() * 0.9, v: 6 + Math.random() * 10,
      });
    }
    this.sunAngle = 0;
  }

  resize(w, h) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    // Letterbox the 1280x800 arena into the window, centred.
    this.scale = Math.min(w / 1280, h / 800);
    this.ox = (w - 1280 * this.scale) / 2;
    this.oy = (h - 800 * this.scale) / 2;
    this.dpr = dpr;
    this.w = w; this.h = h;
  }

  /** Convert a client point into arena coordinates (same transform as draw). */
  toArena(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) - this.ox) / this.scale,
      y: ((clientY - rect.top) - this.oy) / this.scale,
    };
  }

  draw(world, view) {
    const ctx = this.ctx;
    const { w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#1d2a3d';
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy);
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, 800);
    sky.addColorStop(0, '#6db3f2');
    sky.addColorStop(0.55, '#a5d3f7');
    sky.addColorStop(1, '#dff2fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 800);
    // sun (kept clear of the toolbar and the goals panel)
    ctx.save();
    ctx.translate(980, 84);
    ctx.fillStyle = '#ffd94a';
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,74,0.55)';
    ctx.lineWidth = 7;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + this.sunAngle;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      ctx.lineTo(Math.cos(a) * 68, Math.sin(a) * 68);
      ctx.stroke();
    }
    ctx.restore();
    // clouds drift with the wind
    for (const c of this.clouds) {
      c.x += (c.v + world.wind * 60) * 0.016;
      if (c.x > 1280 + 140) c.x = -140;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 26 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x + 26 * c.s, c.y + 4, 20 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x - 28 * c.s, c.y + 6, 18 * c.s, 0, Math.PI * 2);
      ctx.fill();
    }
    // distant hills
    ctx.fillStyle = '#8fc98a';
    ctx.beginPath();
    ctx.moveTo(0, 800 - 130);
    ctx.quadraticCurveTo(1280 * 0.25, 800 - 260, 1280 * 0.5, 800 - 140);
    ctx.quadraticCurveTo(1280 * 0.75, 800 - 230, 1280, 800 - 150);
    ctx.lineTo(1280, 800); ctx.lineTo(0, 800); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7cbf77';
    ctx.beginPath();
    ctx.moveTo(0, 800 - 90);
    ctx.quadraticCurveTo(1280 * 0.3, 800 - 170, 1280 * 0.62, 800 - 100);
    ctx.quadraticCurveTo(1280 * 0.85, 800 - 160, 1280, 800 - 105);
    ctx.lineTo(1280, 800); ctx.lineTo(0, 800); ctx.closePath(); ctx.fill();

    ctx.save();
    if (world.shake > 0) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    this.drawGround(ctx, world);
    this.drawJoints(ctx, world);
    for (const b of world.bodies) if (!b.dead) this.drawBody(ctx, b);
    this.drawParticles(ctx, world);
    if (view) this.drawOverlay(ctx, world, view);
    ctx.restore();
  }

  drawGround(ctx, world) {
    for (const g of world.ground) {
      const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len;
      ctx.fillStyle = '#5d8a4a';
      ctx.beginPath();
      ctx.moveTo(g.x1, g.y1);
      ctx.lineTo(g.x2, g.y2);
      ctx.lineTo(g.x2 + nx * 26, g.y2 + ny * 26);
      ctx.lineTo(g.x1 + nx * 26, g.y1 + ny * 26);
      ctx.closePath(); ctx.fill();
      // grass fringe
      ctx.strokeStyle = '#79b264';
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let d = 0; d <= len; d += 14) {
        const x = g.x1 + (dx / len) * d, y = g.y1 + (dy / len) * d;
        ctx.moveTo(x, y);
        ctx.lineTo(x - nx * 7, y - ny * 7);
      }
      ctx.stroke();
      // dirt speckles
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let d = 8; d < len; d += 34) {
        ctx.beginPath();
        ctx.arc(g.x1 + (dx / len) * d + nx * 14, g.y1 + (dy / len) * d + ny * 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawJoints(ctx, world) {
    for (const j of world.joints) {
      if (j.dead || !j.rope) continue;
      const pa = j.anchorA(), pb = j.anchorB();
      ctx.strokeStyle = '#d9c9a3';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
    // wrecking-ball chain: a thick dark line from its anchor to the ball
    for (const j of world.joints) {
      if (j.dead || j.rope || !j.wreck) continue;
      const pa = j.anchorA(), pb = j.anchorB();
      ctx.strokeStyle = '#3a3f4a';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
  }

  drawBody(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.kind === 'circle') {
      if (b.material === 'wheel') {
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = b.edge; ctx.lineWidth = 4; ctx.stroke();
        ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 3;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * (b.r - 5), Math.sin(a) * (b.r - 5)); ctx.stroke();
        }
        ctx.fillStyle = '#e8ecf2';
        ctx.beginPath(); ctx.arc(0, 0, b.r * 0.28, 0, Math.PI * 2); ctx.fill();
      } else if (b.material === 'rope') {
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      } else {
        // ball with a glossy highlight
        const grad = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.1, 0, 0, b.r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, b.color);
        grad.addColorStop(1, b.edge);
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(-b.r * 0.2, -b.r * 0.25, b.r * 0.45, Math.PI * 0.9, Math.PI * 1.7); ctx.stroke();
      }
    } else if (b.star) {
      ctx.fillStyle = b.color;
      ctx.strokeStyle = b.edge; ctx.lineWidth = 3;
      ctx.beginPath();
      const R = b.w * 0.62, r = R * 0.45;
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? R : r;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      // box: coloured face, darker edge, material texture
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.strokeStyle = b.edge; ctx.lineWidth = 3;
      ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
      if (b.material === 'wood') {
        ctx.strokeStyle = 'rgba(90,50,10,0.45)'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-b.w / 2 + 4, 0); ctx.lineTo(b.w / 2 - 4, 0);
        ctx.stroke();
        ctx.fillStyle = '#5a320a';
        ctx.beginPath(); ctx.arc(-b.w / 2 + 7, -b.h / 2 + 7, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(b.w / 2 - 7, b.h / 2 - 7, 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (b.material === 'steel') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, 3);
        ctx.fillStyle = '#4a5563';
        for (let x = -b.w / 2 + 10; x < b.w / 2 - 4; x += 26) {
          ctx.beginPath(); ctx.arc(x, 0, 3, 0, Math.PI * 2); ctx.fill();
        }
      } else if (b.material === 'crate') {
        ctx.strokeStyle = 'rgba(120,80,10,0.6)'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-b.w / 2, -b.h / 2); ctx.lineTo(b.w / 2, b.h / 2);
        ctx.moveTo(b.w / 2, -b.h / 2); ctx.lineTo(-b.w / 2, b.h / 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawParticles(ctx, world) {
    for (const p of world.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      ctx.restore();
    }
  }

  /** Drag ghost, grab line and wind arrows over the scene. */
  drawOverlay(ctx, world, view) {
    if (view.drag && view.tool !== 'grab' && view.tool !== 'erase') {
      const { x1, y1, x2, y2 } = view.drag;
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      if (view.tool === 'wood' || view.tool === 'steel' || view.tool === 'rope') {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else {
        const r = Math.hypot(x2 - x1, y2 - y1);
        ctx.beginPath(); ctx.arc(x1, y1, Math.max(8, r), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    if (view.grabbed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(view.grabbed.x, view.grabbed.y);
      ctx.lineTo(view.mouse.x, view.mouse.y); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(view.mouse.x, view.mouse.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (world.wind !== 0) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
      const dir = world.wind > 0 ? '→→→' : '←←←';
      for (let i = 0; i < 4; i++) {
        ctx.fillText(dir, 60 + i * 300, 150 + (i % 2) * 90);
      }
      ctx.restore();
    }
  }
}
