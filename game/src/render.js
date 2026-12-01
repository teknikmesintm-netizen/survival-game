// EMBERWOOD — Survive the Wild
// Canvas renderer: world, entities, night lighting and HUD.
// Re-authored in a fresh post-opening session; vanilla JS, no libraries.
import { VIEW, WORLD, PLAYER, WOLF, COSTS, BERRY_FOOD, MEAT_FOOD, PALETTE, FONT } from './config.js';
import { nearestResource, inFirelight, clockOf } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;
export const SCREEN_WIN = 4;

const VW = VIEW.w ?? VIEW.width ?? 1280;
const VH = VIEW.h ?? VIEW.height ?? 720;
const WW = WORLD.w ?? WORLD.width ?? 2560;
const WH = WORLD.h ?? WORLD.height ?? 1600;
const TAU = Math.PI * 2;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// Deterministic hash from x/y in [0, 1): rock shading, berry placement, flowers.
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Rounded-rectangle path helper.
function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function drawText(ctx, str, x, y, font, color, align = 'center', baseline = 'middle') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

// ---- Item icons (drawn centred at x, y, fitting a size x size box) ----
function drawIcon(ctx, kind, x, y, s) {
  const h = s / 2;
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'wood') {
    // Brown log with a lighter end and a ring.
    ctx.fillStyle = PALETTE.treeTrunk;
    rr(ctx, -h, -h * 0.45, s, h * 0.9, h * 0.45);
    ctx.fill();
    ctx.fillStyle = PALETTE.dirt;
    ctx.beginPath();
    ctx.arc(h * 0.62, 0, h * 0.42, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(h * 0.62, 0, h * 0.24, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-h * 0.55, -h * 0.2);
    ctx.lineTo(h * 0.2, -h * 0.2);
    ctx.stroke();
  } else if (kind === 'stone') {
    // Grey faceted polygon with a lighter facet.
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      const r = h * (0.82 + 0.18 * hash(i * 7 + 3, i * 11 + 5));
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    ctx.fillStyle = PALETTE.rock;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'berry') {
    // Three red circles with a green stem.
    ctx.strokeStyle = PALETTE.bush;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.55);
    ctx.quadraticCurveTo(h * 0.2, -h * 0.85, h * 0.45, -h * 0.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.berry;
    const offs = [[-h * 0.42, h * 0.25], [h * 0.38, h * 0.3], [0, -h * 0.25]];
    for (const [ox, oy] of offs) {
      ctx.beginPath();
      ctx.arc(ox, oy, h * 0.34, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(-h * 0.5, h * 0.16, h * 0.09, 0, TAU);
    ctx.fill();
  } else if (kind === 'fiber') {
    // Three curved pale-green blades.
    ctx.strokeStyle = PALETTE.fibre;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    const blades = [[-0.5, -0.9], [0, -1], [0.5, -0.85]];
    for (const [bx, by] of blades) {
      ctx.beginPath();
      ctx.moveTo(bx * h * 0.5, h * 0.8);
      ctx.quadraticCurveTo(bx * h, 0, bx * h, by * h);
      ctx.stroke();
    }
  } else if (kind === 'meat') {
    // Brown ellipse with a white bone line.
    ctx.fillStyle = '#9c6644';
    ellipse(ctx, 0, 0, h * 0.85, h * 0.55);
    ctx.fill();
    ctx.strokeStyle = '#f2ede2';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-h * 0.55, h * 0.25);
    ctx.lineTo(h * 0.55, -h * 0.25);
    ctx.stroke();
    ctx.fillStyle = '#f2ede2';
    for (const [bx, by] of [[-h * 0.62, h * 0.3], [h * 0.62, -h * 0.3]]) {
      ctx.beginPath();
      ctx.arc(bx, by, h * 0.16, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---- Ground ----
let cachedPatches = null;
let cachedFlowers = null;

function defaultPatches() {
  if (cachedPatches) return cachedPatches;
  cachedPatches = [];
  for (let i = 0; i < 56; i++) {
    cachedPatches.push({
      x: hash(i, 7) * WW,
      y: hash(i, 13) * WH,
      rx: 50 + hash(i, 21) * 110,
      ry: 30 + hash(i, 29) * 60,
      light: hash(i, 37) > 0.5,
    });
  }
  return cachedPatches;
}

function defaultFlowers() {
  if (cachedFlowers) return cachedFlowers;
  const cols = ['#f6d365', '#f78fb3', '#c39bd3', '#ffffff', '#ff9d7a'];
  cachedFlowers = [];
  for (let i = 0; i < 90; i++) {
    cachedFlowers.push({
      x: hash(i, 51) * WW,
      y: hash(i, 61) * WH,
      c: cols[Math.floor(hash(i, 71) * cols.length)],
    });
  }
  return cachedFlowers;
}

function drawGround(ctx, state) {
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, WW, WH);

  // Translucent ground patches, dark or light variant.
  const patches = state.patches || defaultPatches();
  ctx.globalAlpha = 0.16;
  for (const pt of patches) {
    ctx.fillStyle = pt.light ? PALETTE.grassLight : PALETTE.grassDark;
    ellipse(ctx, pt.x, pt.y, pt.rx, pt.ry);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dirt ellipse at the spawn clearing.
  const sp = state.spawn || { x: WW / 2, y: WH / 2 };
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = PALETTE.dirt;
  ellipse(ctx, sp.x, sp.y, 190, 130);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Pond: water ellipse, lighter inner ellipse, four reed strokes at its edge.
  const pond = state.pond || { x: 2050, y: 320, rx: 230, ry: 135 };
  ctx.fillStyle = PALETTE.water;
  ellipse(ctx, pond.x, pond.y, pond.rx, pond.ry);
  ctx.fill();
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = PALETTE.waterLight;
  ellipse(ctx, pond.x, pond.y, pond.rx * 0.68, pond.ry * 0.62);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PALETTE.bush;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = -0.6 + i * 0.4;
    const ex = pond.x + Math.cos(a) * pond.rx * 0.92;
    const ey = pond.y + Math.sin(a) * pond.ry * 0.92 - 6;
    ctx.beginPath();
    ctx.moveTo(ex, ey + 12);
    ctx.quadraticCurveTo(ex + 3, ey - 6, ex - 2, ey - 18);
    ctx.stroke();
  }

  // Small coloured flower dots.
  const flowers = state.flowers || defaultFlowers();
  for (const f of flowers) {
    ctx.fillStyle = f.c;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 2.5, 0, TAU);
    ctx.fill();
  }
}

function drawShadow(ctx, x, y, rx, ry = rx * 0.36) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ellipse(ctx, x, y, rx, ry);
  ctx.fill();
}

// ---- Resources ----
function drawResource(ctx, state, r, time) {
  const kind = r.kind;
  if (kind === 'tree') {
    const sway = Math.sin(time * 1.2 + (r.sway || 0)) * 3;
    drawShadow(ctx, r.x, r.y + 26, 26);
    ctx.fillStyle = PALETTE.treeTrunk;
    ctx.fillRect(r.x - 5 + sway * 0.3, r.y - 6, 10, 32);
    const leaf = (r.tint || 1) > 1 ? PALETTE.treeLeafLight : PALETTE.treeLeaf;
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.arc(r.x + sway, r.y - 30, 26, 0, TAU);
    ctx.arc(r.x - 18 + sway, r.y - 12, 20, 0, TAU);
    ctx.arc(r.x + 18 + sway, r.y - 12, 20, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.beginPath();
    ctx.arc(r.x - 10 + sway, r.y - 38, 12, 0, TAU);
    ctx.fill();
  } else if (kind === 'rock') {
    const h = hash(r.x, r.y);
    const rad = r.size || 26;
    drawShadow(ctx, r.x, r.y + 12, rad);
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      const rr2 = rad * (0.85 + 0.25 * hash(r.x + i * 13, r.y + i * 7));
      pts.push([r.x + Math.cos(a) * rr2, r.y - 6 + Math.sin(a) * rr2 * 0.8]);
    }
    ctx.fillStyle = h > 0.5 ? PALETTE.rock : PALETTE.rockDark;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(r.x, r.y - 6);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'bush') {
    drawShadow(ctx, r.x, r.y + 10, 22);
    ctx.fillStyle = PALETTE.bush;
    ctx.beginPath();
    ctx.arc(r.x - 13, r.y - 4, 13, 0, TAU);
    ctx.arc(r.x + 13, r.y - 4, 13, 0, TAU);
    ctx.arc(r.x, r.y - 14, 15, 0, TAU);
    ctx.fill();
    // Red berries; the count scales with remaining hits.
    const maxHits = r.maxHits || 3;
    const left = r.hits ?? maxHits;
    const count = Math.max(0, Math.round((left / maxHits) * 5));
    ctx.fillStyle = PALETTE.berry;
    for (let i = 0; i < count; i++) {
      const bx = r.x - 14 + hash(i * 3 + r.x, r.y) * 28;
      const by = r.y - 20 + hash(i * 5 + r.y, r.x) * 18;
      ctx.beginPath();
      ctx.arc(bx, by, 3.5, 0, TAU);
      ctx.fill();
    }
  } else if (kind === 'grass') {
    ctx.strokeStyle = PALETTE.fibre;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(r.x + i * 6, r.y + 4);
      ctx.quadraticCurveTo(r.x + i * 8, r.y - 8, r.x + i * 11, r.y - 16);
      ctx.stroke();
    }
  } else if (kind === 'stump') {
    drawShadow(ctx, r.x, r.y + 8, 18);
    ctx.fillStyle = PALETTE.treeTrunk;
    ctx.fillRect(r.x - 13, r.y - 8, 26, 16);
    ctx.fillStyle = PALETTE.dirt;
    ellipse(ctx, r.x, r.y - 8, 13, 5);
    ctx.fill();
  }
}

// ---- Buildings ----
function drawBuilding(ctx, state, b, time) {
  if (b.kind === 'fire') {
    drawShadow(ctx, b.x, b.y + 10, 24);
    // Ring of 7 dark stones.
    ctx.fillStyle = PALETTE.rockDark;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * 20, b.y + Math.sin(a) * 8, 4.5, 0, TAU);
      ctx.fill();
    }
    // Two crossed brown logs.
    ctx.strokeStyle = PALETTE.treeTrunk;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x - 12, b.y + 4);
    ctx.lineTo(b.x + 12, b.y - 4);
    ctx.moveTo(b.x + 12, b.y + 4);
    ctx.lineTo(b.x - 12, b.y - 4);
    ctx.stroke();
    // Flickering two-tone flame.
    const flick = 1 + Math.sin(time * 9 + b.x * 0.13) * 0.16 + Math.sin(time * 17 + b.y) * 0.08;
    ctx.fillStyle = PALETTE.fire;
    ellipse(ctx, b.x, b.y - 14, 10 * flick, 18 * flick);
    ctx.fill();
    ctx.fillStyle = PALETTE.fireCore;
    ellipse(ctx, b.x, b.y - 10, 5.5 * flick, 10 * flick);
    ctx.fill();
  } else if (b.kind === 'shelter') {
    drawShadow(ctx, b.x, b.y + 12, 38);
    // Brown trapezoid body.
    ctx.fillStyle = PALETTE.shelter;
    ctx.beginPath();
    ctx.moveTo(b.x - 34, b.y + 10);
    ctx.lineTo(b.x + 34, b.y + 10);
    ctx.lineTo(b.x + 24, b.y - 26);
    ctx.lineTo(b.x - 24, b.y - 26);
    ctx.closePath();
    ctx.fill();
    // Darker roof triangle.
    ctx.fillStyle = PALETTE.shelterRoof;
    ctx.beginPath();
    ctx.moveTo(b.x - 38, b.y - 22);
    ctx.lineTo(b.x + 38, b.y - 22);
    ctx.lineTo(b.x, b.y - 48);
    ctx.closePath();
    ctx.fill();
    // Dark doorway.
    ctx.fillStyle = '#241a12';
    ctx.fillRect(b.x - 7, b.y - 8, 14, 18);
    // Green bedroll rectangle.
    ctx.fillStyle = PALETTE.treeLeaf;
    ctx.fillRect(b.x - 30, b.y + 2, 20, 8);
  }
}

// ---- Wolves ----
function drawWolf(ctx, state, w, time) {
  const p = state.player || { x: WW / 2, y: WH / 2 };
  const ang = Math.atan2(p.y - w.y, p.x - w.x);
  const maxHp = w.maxHp ?? WOLF.hp ?? 40;
  drawShadow(ctx, w.x, w.y + 12, 24);
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(ang);
  // Tail with wag.
  const wag = Math.sin(time * 6 + (w.phase || 0)) * 6;
  ctx.strokeStyle = PALETTE.wolfDark;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.quadraticCurveTo(-32, wag, -38, wag * 1.4);
  ctx.stroke();
  // Four legs with walk swing.
  const swing = Math.sin(time * 10 + (w.phase || 0)) * 5;
  ctx.strokeStyle = PALETTE.wolfDark;
  ctx.lineWidth = 4;
  const legs = [[12, -8, swing], [12, 8, -swing], [-12, -8, -swing], [-12, 8, swing]];
  for (const [lx, ly, sw] of legs) {
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + sw, ly + 12);
    ctx.stroke();
  }
  // Grey elliptical body.
  ctx.fillStyle = PALETTE.wolf;
  ellipse(ctx, 0, 0, 24, 12);
  ctx.fill();
  // Head circle, dark ear triangle, dark snout ellipse, glowing red eye.
  ctx.fillStyle = PALETTE.wolf;
  ctx.beginPath();
  ctx.arc(20, -2, 11, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.wolfDark;
  ctx.beginPath();
  ctx.moveTo(14, -10);
  ctx.lineTo(18, -19);
  ctx.lineTo(22, -10);
  ctx.closePath();
  ctx.fill();
  ellipse(ctx, 30, 0, 7, 5);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = PALETTE.wolfEye;
  ctx.shadowBlur = 6;
  ctx.fillStyle = PALETTE.wolfEye;
  ctx.beginPath();
  ctx.arc(24, -5, 2.5, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  // Small HP bar when hurt.
  if (w.hp < maxHp) {
    const frac = clamp(w.hp / maxHp, 0, 1);
    ctx.fillStyle = PALETTE.hpBack;
    ctx.fillRect(w.x - 18, w.y - 34, 36, 5);
    ctx.fillStyle = PALETTE.hp;
    ctx.fillRect(w.x - 18, w.y - 34, 36 * frac, 5);
  }
}

// ---- Player ----
function drawPlayer(ctx, state, p, time) {
  const fa = p.facing ?? (p.facingX != null
    ? Math.atan2(p.facingY || 0, p.facingX || 0)
    : -Math.PI / 2);
  const fx = Math.cos(fa);
  const fy = Math.sin(fa);
  const walkPhase = p.walkPhase ?? (p.moving ? time * 10 : 0);
  const swing = Math.sin(walkPhase) * 5;
  const px = -fy;
  const py = fx;

  // Blink semi-transparent on alternate frames while invulnerable.
  ctx.save();
  if ((p.invuln || 0) > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.45;

  drawShadow(ctx, p.x, p.y + 14, 18);
  // Legs with walk swing.
  ctx.fillStyle = '#3a2f26';
  ellipse(ctx, p.x + px * 6 + fx * swing, p.y + py * 6 + fy * swing, 5, 7);
  ctx.fill();
  ellipse(ctx, p.x - px * 6 - fx * swing, p.y - py * 6 - fy * swing, 5, 7);
  ctx.fill();
  // Brown backpack, behind the facing direction.
  ctx.fillStyle = PALETTE.treeTrunk;
  rr(ctx, p.x - fx * 15 - 8, p.y - fy * 15 - 10, 16, 20, 5);
  ctx.fill();
  // Blue cloak (curved shape).
  ctx.fillStyle = PALETTE.playerCloak;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 16, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(p.x - 4, p.y - 5, 10, 0, TAU);
  ctx.fill();
  // Brown belt with gold buckle, rotated to the facing.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(fa);
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(-14, -3, 28, 6);
  ctx.fillStyle = PALETTE.day;
  ctx.fillRect(-3, -4, 6, 8);
  ctx.restore();
  // Hood circle, then face offset by facing with two dark eyes.
  ctx.fillStyle = PALETTE.playerHood;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 2, 11, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath();
  ctx.arc(p.x + fx * 6, p.y - 2 + fy * 6, 7.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#241a12';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(p.x + fx * 8 + px * s * 2.8, p.y - 2 + fy * 8 + py * s * 2.8, 1.4, 0, TAU);
    ctx.fill();
  }
  // Axe swing: white arc plus grey axe head at the swing angle.
  if (p.swingT > 0) {
    const sa = p.swingAngle ?? fa;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 30, sa - 0.9, sa + 0.9);
    ctx.stroke();
    const ax = p.x + Math.cos(sa) * 30;
    const ay = p.y + Math.sin(sa) * 30;
    ctx.fillStyle = '#b9bec7';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + Math.cos(sa + 2.2) * 12, ay + Math.sin(sa + 2.2) * 12);
    ctx.lineTo(ax + Math.cos(sa - 2.2) * 12, ay + Math.sin(sa - 2.2) * 12);
    ctx.closePath();
    ctx.fill();
  }
  // Lit torch in the facing hand: small stick, flickering yellow flame.
  if (p.torch) {
    const hx = p.x + px * 14 + fx * 8;
    const hy = p.y + py * 14 + fy * 8;
    const fl = 1 + Math.sin(time * 13 + p.x) * 0.2;
    ctx.strokeStyle = PALETTE.treeTrunk;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy + 6);
    ctx.lineTo(hx, hy - 6);
    ctx.stroke();
    ctx.fillStyle = PALETTE.fire;
    ctx.beginPath();
    ctx.arc(hx, hy - 10, 7 * fl, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.arc(hx, hy - 10, 4 * fl, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ---- Particles & floating texts (world space) ----
function drawParticles(ctx, state) {
  for (const pt of state.particles || []) {
    const a = clamp((pt.life ?? 0) / (pt.maxLife || 1), 0, 1);
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color || '#ffffff';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size || 3, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state) {
  for (const f of state.floaters || []) {
    const life = f.life ?? 0;
    const max = f.maxLife || 1;
    if (life <= 0) continue;
    const prog = 1 - life / max;
    const y = f.y - prog * 28;
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = f.color || PALETTE.text;
    ctx.fillText(f.text, f.x, y);
  }
}

// Gather progress ring above the gather target.
function drawGatherRing(ctx, state) {
  const t = state.gatherTarget;
  const prog = state.gatherProgress;
  if (!t || prog == null) return;
  const x = t.x;
  const y = t.y - 42;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, 16, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.day;
  ctx.beginPath();
  ctx.arc(x, y, 16, -Math.PI / 2, -Math.PI / 2 + clamp(prog, 0, 1) * TAU);
  ctx.stroke();
}

// ---- HUD (logical 1280x720 space) ----
function drawPanel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Labelled bar: panel behind, dark track, coloured fill by fraction,
// label left and value right below.
function labelledBar(ctx, x, y, w, label, valueText, frac, color) {
  drawPanel(ctx, x, y, w, 46);
  ctx.fillStyle = PALETTE.hpBack;
  rr(ctx, x + 8, y + 8, w - 16, 14, 7);
  ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0) {
    rr(ctx, x + 8, y + 8, Math.max(14, (w - 16) * clamp(frac, 0, 1)), 14, 7);
    ctx.fill();
  }
  drawText(ctx, label, x + 10, y + 36, `12px ${FONT}`, PALETTE.muted, 'left');
  drawText(ctx, valueText, x + w - 10, y + 36, `bold 12px ${FONT}`, PALETTE.text, 'right');
}

function drawHeart(ctx, x, y, s) {
  ctx.fillStyle = PALETTE.hp;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.7);
  ctx.bezierCurveTo(x - s, y, x - s * 0.45, y - s * 0.8, x, y - s * 0.2);
  ctx.bezierCurveTo(x + s * 0.45, y - s * 0.8, x + s, y, x, y + s * 0.7);
  ctx.fill();
}

function drawDrumstick(ctx, x, y, s) {
  ctx.fillStyle = '#9c6644';
  ellipse(ctx, x, y, s * 0.8, s * 0.55);
  ctx.fill();
  ctx.strokeStyle = '#f2ede2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.5, y + s * 0.3);
  ctx.lineTo(x + s, y + s * 0.7);
  ctx.stroke();
  ctx.fillStyle = '#f2ede2';
  ctx.beginPath();
  ctx.arc(x + s * 1.05, y + s * 0.75, s * 0.16, 0, TAU);
  ctx.fill();
}

function canAfford(inv, cost) {
  if (!cost) return false;
  for (const k of Object.keys(cost)) {
    if ((inv[k] || 0) < cost[k]) return false;
  }
  return true;
}

function resourceLabel(kind) {
  if (kind === 'tree') return 'wood';
  if (kind === 'rock') return 'stone';
  if (kind === 'bush') return 'berries';
  if (kind === 'grass') return 'fiber';
  return kind;
}

function bestText(best) {
  if (best == null) return null;
  if (typeof best === 'number') return `Best score: ${best}`;
  if (typeof best === 'object') {
    const s = best.score ?? best.best ?? 0;
    const d = best.day ? ` · Day ${best.day}` : '';
    return `Best: Score ${s}${d}`;
  }
  return null;
}

function drawHUD(ctx, state) {
  const p = state.player || {};
  const inv = state.inv || state.inventory || {};
  const clock = clockOf(state);
  const phase = clock.phase || 'Day';
  const day = state.day ?? 1;
  const hp = Math.max(0, Math.ceil(p.hp ?? 100));
  const hpMax = p.maxHp ?? PLAYER.maxHp ?? 100;
  const hunger = Math.max(0, Math.ceil(p.hunger ?? 100));

  // Top-left: health bar with heart, hunger bar with drumstick.
  drawHeart(ctx, 34, 36, 11);
  labelledBar(ctx, 52, 14, 216, 'Health', `${hp} / ${hpMax}`, hp / hpMax, PALETTE.hp);
  drawDrumstick(ctx, 34, 84, 10);
  labelledBar(ctx, 52, 62, 216, 'Hunger', `${hunger} / 100`, hunger / 100, PALETTE.hunger);

  // Top-centre day dial.
  const dialX = (VW - 320) / 2;
  drawPanel(ctx, dialX, 14, 320, 56);
  const dotX = dialX + 30;
  const dotY = 42;
  if (phase === 'Night' || phase === 'Dusk') {
    // Moon: blue disc with a panel-coloured offset circle for the crescent.
    ctx.fillStyle = PALETTE.night;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.arc(dotX + 5, dotY - 3, 9, 0, TAU);
    ctx.fill();
  } else {
    ctx.fillStyle = PALETTE.day;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 11, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = PALETTE.day;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(dotX + Math.cos(a) * 14, dotY + Math.sin(a) * 14);
      ctx.lineTo(dotX + Math.cos(a) * 18, dotY + Math.sin(a) * 18);
      ctx.stroke();
    }
  }
  drawText(ctx, `Day ${day} · ${phase}`, VW / 2 + 12, 34, `bold 17px ${FONT}`, PALETTE.text);
  drawText(ctx, 'Survive 3 nights — dawn of Day 4 wins', VW / 2 + 12, 56, `12px ${FONT}`, PALETTE.muted);

  // Top-right inventory panel: five slots with icon and count, dimmed when zero.
  const invX = VW - 16 - 260;
  drawPanel(ctx, invX, 14, 260, 56);
  const kinds = ['wood', 'stone', 'berry', 'fiber', 'meat'];
  kinds.forEach((k, i) => {
    const cx = invX + 28 + i * 52;
    const n = inv[k] || 0;
    ctx.save();
    if (n === 0) ctx.globalAlpha = 0.35;
    drawIcon(ctx, k, cx, 34, 22);
    drawText(ctx, String(n), cx, 56, `bold 13px ${FONT}`, PALETTE.text);
    ctx.restore();
  });

  // Score box under the inventory.
  drawPanel(ctx, invX, 78, 260, 34);
  drawText(ctx, `Score ${state.score ?? 0}`, invX + 130, 96, `bold 16px ${FONT}`, PALETTE.day);

  // Night banner: wolves hunting.
  const wolves = state.wolves || [];
  if ((phase === 'Night' || (clock.darkness || 0) >= 0.4) && wolves.length > 0) {
    const n = wolves.length;
    const label = `${n} ${n === 1 ? 'wolf' : 'wolves'} hunting`;
    ctx.font = `bold 15px ${FONT}`;
    const w = ctx.measureText(label).width + 64;
    const bx = (VW - w) / 2;
    ctx.fillStyle = 'rgba(229, 72, 77, 0.92)';
    rr(ctx, bx, 78, w, 32, 16);
    ctx.fill();
    // Warning sign: yellow triangle with "!".
    const tx = bx + 20;
    ctx.fillStyle = PALETTE.day;
    ctx.beginPath();
    ctx.moveTo(tx, 86);
    ctx.lineTo(tx + 9, 102);
    ctx.lineTo(tx - 9, 102);
    ctx.closePath();
    ctx.fill();
    drawText(ctx, '!', tx, 97, `bold 12px ${FONT}`, '#7a1d1d');
    drawText(ctx, label, bx + 34, 95, `bold 15px ${FONT}`, '#ffffff', 'left');
  }

  // Bottom-centre context prompt pill.
  let prompt = null;
  if (state.gatherTarget) {
    prompt = 'Gathering…';
  } else {
    const near = nearestResource ? nearestResource(state, p.x ?? WW / 2, p.y ?? WH / 2, 90) : null;
    if (near) {
      const left = near.hits ?? near.left ?? 0;
      prompt = `E — Gather ${resourceLabel(near.kind)} (${left} left)`;
    } else if (hunger < 55 && (inv.berry || 0) > 0) {
      prompt = `Q — Eat a berry (+${BERRY_FOOD} hunger)`;
    } else if (hunger < 55 && (inv.meat || 0) > 0) {
      prompt = `Q — Eat meat (+${MEAT_FOOD} hunger)`;
    } else if (inFirelight && inFirelight(state, p.x ?? WW / 2, p.y ?? WH / 2)) {
      prompt = 'By the fire — wolves keep their distance';
    } else if (canAfford(inv, COSTS.fire)) {
      const c = COSTS.fire;
      prompt = `1 — Build a campfire (${c.wood} wood · ${c.stone} stone)`;
    } else if (canAfford(inv, COSTS.shelter)) {
      const c = COSTS.shelter;
      prompt = `2 — Build a shelter (${c.wood} wood · ${c.fiber} fiber)`;
    } else {
      prompt = 'Gather wood, stone and berries to survive the night';
    }
  }
  if (prompt) {
    ctx.font = `15px ${FONT}`;
    const w = ctx.measureText(prompt).width + 36;
    const px = (VW - w) / 2;
    drawPanel(ctx, px, VH - 62, w, 34, 17);
    drawText(ctx, prompt, VW / 2, VH - 44, `15px ${FONT}`, PALETTE.text);
  }

  // Bottom-left controls pill.
  const controls = 'WASD move · E gather · Space attack · Q eat · 1/2/3 build · P pause';
  ctx.font = `13px ${FONT}`;
  const cw = ctx.measureText(controls).width + 28;
  drawPanel(ctx, 16, VH - 50, cw, 34, 17);
  drawText(ctx, controls, 30, VH - 32, `13px ${FONT}`, PALETTE.muted, 'left');
}

// ---- Screens ----
function drawTitle(ctx, state, best) {
  ctx.fillStyle = 'rgba(6, 10, 14, 0.82)';
  ctx.fillRect(0, 0, VW, VH);
  drawText(ctx, 'EMBERWOOD', VW / 2, 168, `bold 84px ${FONT}`, PALETTE.day);
  drawText(ctx, 'Survive the Wild', VW / 2, 226, `28px ${FONT}`, PALETTE.muted);
  drawText(ctx, 'Gather by day. Build a fire. Eat. Survive 3 nights — the wolves hunt after dark.',
    VW / 2, 272, `17px ${FONT}`, PALETTE.text);

  // Controls panel.
  const pw = 600;
  const px = (VW - pw) / 2;
  drawPanel(ctx, px, 306, pw, 218);
  const lines = [
    ['WASD / Arrows', 'Move'],
    ['E', 'Gather wood, stone, berries, fiber'],
    ['Space', 'Swing your axe'],
    ['Q', 'Eat a berry or meat'],
    ['1 / 2 / 3', 'Build campfire · shelter · light torch'],
    ['P', 'Pause'],
  ];
  lines.forEach(([key, desc], i) => {
    const y = 336 + i * 26;
    drawText(ctx, key, px + 24, y, `bold 15px ${FONT}`, PALETTE.day, 'left');
    drawText(ctx, desc, px + 190, y, `15px ${FONT}`, PALETTE.text, 'left');
  });
  drawText(ctx, 'Campfire light keeps wolves away · Shelter heals you · Hunger kills',
    VW / 2, 500, `13px ${FONT}`, PALETTE.muted);

  const bt = bestText(best);
  if (bt) drawText(ctx, bt, VW / 2, 556, `15px ${FONT}`, PALETTE.muted);
  if (Math.floor((state.time || 0) * 2) % 2 === 0) {
    drawText(ctx, 'Press SPACE or click to start', VW / 2, 612, `bold 20px ${FONT}`, PALETTE.text);
  }
}

function drawEnd(ctx, state, best, won) {
  ctx.fillStyle = 'rgba(6, 10, 14, 0.85)';
  ctx.fillRect(0, 0, VW, VH);
  const title = won ? 'You survived Emberwood!' : "You didn't make it…";
  drawText(ctx, title, VW / 2, 208, `bold 52px ${FONT}`, won ? PALETTE.day : PALETTE.hp);
  let cause;
  if (won) cause = 'Three nights behind you — dawn breaks over Emberwood.';
  else if (state.cause === 'starved' || state.cause === 'hunger') cause = 'Hunger got you.';
  else cause = 'The wolves got you.';
  drawText(ctx, cause, VW / 2, 262, `19px ${FONT}`, PALETTE.text);

  const nights = state.nightsSurvived ?? Math.max(0, (state.day ?? 1) - 1);
  const kills = state.wolvesDefeated ?? state.kills ?? 0;
  const gathered = state.gathered ?? 0;
  const built = state.built ?? (state.buildings ? state.buildings.length : 0);
  drawText(ctx, `Nights survived: ${nights} · Wolves defeated: ${kills} · Gathered: ${gathered} · Built: ${built}`,
    VW / 2, 316, `16px ${FONT}`, PALETTE.muted);
  drawText(ctx, `Score ${state.score ?? 0}`, VW / 2, 392, `bold 46px ${FONT}`, PALETTE.day);
  const bt = bestText(best);
  if (bt) drawText(ctx, bt, VW / 2, 440, `15px ${FONT}`, PALETTE.muted);
  if (Math.floor((state.time || 0) * 2) % 2 === 0) {
    drawText(ctx, 'Press R to play again', VW / 2, 512, `bold 20px ${FONT}`, PALETTE.text);
  }
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6, 10, 14, 0.6)';
  ctx.fillRect(0, 0, VW, VH);
  drawText(ctx, 'Paused', VW / 2, 330, `bold 48px ${FONT}`, PALETTE.text);
  drawText(ctx, 'Press P or Space to keep playing', VW / 2, 384, `17px ${FONT}`, PALETTE.muted);
}

// ---- Renderer ----
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let ox = 0;
  let oy = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth || VW;
    const ch = canvas.clientHeight || VH;
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    scale = Math.min(canvas.width / VW, canvas.height / VH);
    ox = (canvas.width - VW * scale) / 2;
    oy = (canvas.height - VH * scale) / 2;
  }

  window.addEventListener('resize', resize);
  resize();

  function draw(state, screen, best) {
    resize();
    const time = state.time || 0;
    const p = state.player || { x: WW / 2, y: WH / 2 };

    // Dark background in device pixels.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0f14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Camera follows the player, clamped to the world, plus shake offset.
    let camX = clamp(p.x - VW / 2, 0, WW - VW);
    let camY = clamp(p.y - VH / 2, 0, WH - VH);
    const shake = state.shake || 0;
    if (shake > 0) {
      camX += (Math.random() - 0.5) * shake;
      camY += (Math.random() - 0.5) * shake;
    }

    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VW, VH);
    ctx.clip();
    ctx.translate(-camX, -camY);

    drawGround(ctx, state);

    // Collect drawables (resources, buildings, wolves, player), sorted by y.
    const drawables = [];
    for (const r of state.resources || []) drawables.push({ y: r.y, fn: () => drawResource(ctx, state, r, time) });
    for (const b of state.buildings || []) drawables.push({ y: b.y, fn: () => drawBuilding(ctx, state, b, time) });
    for (const w of state.wolves || []) drawables.push({ y: w.y, fn: () => drawWolf(ctx, state, w, time) });
    drawables.push({ y: p.y, fn: () => drawPlayer(ctx, state, p, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();

    drawGatherRing(ctx, state);

    // Night darkness overlay, then additive glows.
    const clock = clockOf(state);
    const darkness = clock.darkness || 0;
    if (darkness > 0.01) {
      ctx.fillStyle = `rgba(10, 16, 40, ${darkness})`;
      ctx.fillRect(camX, camY, VW, VH);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of state.buildings || []) {
        if (b.kind !== 'fire') continue;
        const flick = 185 * (1 + Math.sin(time * 9 + b.x * 0.13) * 0.08);
        const g = ctx.createRadialGradient(b.x, b.y - 10, 0, b.x, b.y - 10, flick);
        g.addColorStop(0, 'rgba(255, 157, 46, 0.55)');
        g.addColorStop(0.5, 'rgba(255, 157, 46, 0.18)');
        g.addColorStop(1, 'rgba(255, 157, 46, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y - 10, flick, 0, TAU);
        ctx.fill();
      }
      if (p.torch) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 120);
        g.addColorStop(0, 'rgba(255, 210, 62, 0.35)');
        g.addColorStop(1, 'rgba(255, 210, 62, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 120, 0, TAU);
        ctx.fill();
      }
      const pg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 150);
      pg.addColorStop(0, 'rgba(125, 155, 214, 0.10)');
      pg.addColorStop(1, 'rgba(125, 155, 214, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 150, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawParticles(ctx, state);
    drawFloaters(ctx, state);
    ctx.restore();

    // Screens and HUD in logical space.
    if (screen === SCREEN_TITLE) {
      drawTitle(ctx, state, best);
    } else {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHUD(ctx, state);
      if (screen === SCREEN_PAUSED) drawPaused(ctx);
      if (screen === SCREEN_OVER) drawEnd(ctx, state, best, false);
      if (screen === SCREEN_WIN) drawEnd(ctx, state, best, true);
    }
  }

  return { draw, resize };
}
