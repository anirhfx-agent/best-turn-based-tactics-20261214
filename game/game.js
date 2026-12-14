'use strict';
/* Bannerfall Tactics — a turn-based tactics game.
   Grid, terrain, unit classes, enemy AI, three missions. No external assets. */

// ---------- constants ----------
const COLS = 12, ROWS = 9, TILE = 64;
const W = COLS * TILE, H = ROWS * TILE;

// terrain: move cost (Infinity = impassable), cover = hit-chance penalty for a target standing here
const TERRAIN = {
  '.': { name: 'Plain',  cost: 1, cover: 0,  blocksSight: false },
  'r': { name: 'Road',   cost: 1, cover: 0,  blocksSight: false },
  'f': { name: 'Forest', cost: 2, cover: 20, blocksSight: false },
  'h': { name: 'Hill',   cost: 2, cover: 10, blocksSight: false },
  'w': { name: 'Water',  cost: Infinity, cover: 0, blocksSight: false },
  '#': { name: 'Ruin',   cost: Infinity, cover: 0, blocksSight: true },
};

const CLASSES = {
  knight: { label: 'Knight', glyph: '♞', hp: 30, move: 4, minRange: 1, maxRange: 1, dmg: [8, 12], hit: 88, armor: 2,
            desc: 'Armoured front line. Heavy sword, shrugs off blows.' },
  archer: { label: 'Archer', glyph: '➶', hp: 18, move: 5, minRange: 2, maxRange: 4, dmg: [6, 10], hit: 78, armor: 0,
            desc: 'Longbow. Deadly from a hill, fragile up close.' },
  mage:   { label: 'Mage',   glyph: '✦', hp: 16, move: 4, minRange: 1, maxRange: 3, dmg: [7, 11], hit: 82, armor: 0, splash: true,
            desc: 'Fireball splashes onto neighbours of the target.' },
  cleric: { label: 'Cleric', glyph: '✚', hp: 20, move: 5, minRange: 1, maxRange: 3, dmg: [4, 7], hit: 80, armor: 0, heal: [9, 14],
            desc: 'Mends allies at range; smites when she must.' },
  grunt:  { label: 'Grunt',  glyph: '♟', hp: 16, move: 4, minRange: 1, maxRange: 1, dmg: [5, 9],  hit: 80, armor: 0 },
  skirm:  { label: 'Skirmisher', glyph: '♟', hp: 13, move: 6, minRange: 1, maxRange: 1, dmg: [4, 8], hit: 84, armor: 0 },
  xbow:   { label: 'Crossbowman', glyph: '♟', hp: 14, move: 4, minRange: 2, maxRange: 4, dmg: [5, 9], hit: 76, armor: 0 },
  brute:  { label: 'Brute',  glyph: '♜', hp: 38, move: 3, minRange: 1, maxRange: 1, dmg: [9, 14], hit: 78, armor: 1 },
  shaman: { label: 'Shaman', glyph: '♝', hp: 15, move: 4, minRange: 1, maxRange: 3, dmg: [5, 8],  hit: 80, armor: 0, heal: [7, 11] },
};

const HERO_NAMES = { knight: 'Ser Aldric', archer: 'Wren', mage: 'Maelis', cleric: 'Sister Odile' };

// maps: 12x9 strings. Player deploys left, enemies right.
const MISSIONS = [
  {
    name: 'Mission I — The Ford', objective: 'Defeat the raiders holding the ford.',
    map: [
      '....f..w....',
      '..f....w..f.',
      '.....rrw....',
      '.f...rr.....',
      '....frr..#..',
      '..h..rr.....',
      '.....rrw.f..',
      '.f....w.....',
      '....f.w...h.',
    ],
    heroes: [['knight',1,4],['archer',0,2],['mage',0,6],['cleric',1,6]],
    enemies: [['grunt',9,3],['grunt',10,5],['skirm',8,4],['xbow',11,2],['grunt',9,6]],
  },
  {
    name: 'Mission II — Ruins of Kel', objective: 'Clear the ruins. Mind the crossbows on the hills.',
    map: [
      '.f..#....h..',
      '....#..f....',
      '..f....##.f.',
      '....h.......',
      '.#....f...#.',
      '......h.....',
      '..f..##...f.',
      '....f....h..',
      '.h......#...',
    ],
    heroes: [['knight',1,4],['archer',0,3],['mage',0,5],['cleric',1,6]],
    enemies: [['grunt',8,2],['skirm',7,4],['skirm',8,6],['xbow',11,1],['xbow',10,7],['brute',9,4],['grunt',10,3]],
  },
  {
    name: 'Mission III — The Banner Falls', objective: 'Break the warband and its shaman. Hold the vale.',
    map: [
      'f....w....f.',
      '...f.w..h...',
      '..#..w......',
      '....rrr..f..',
      '.h..rrr...#.',
      '....rrr.....',
      '..f..w...f..',
      '.....w..h...',
      '.f...w......',
    ],
    heroes: [['knight',1,4],['archer',0,2],['mage',0,6],['cleric',1,6]],
    enemies: [['brute',9,4],['shaman',11,4],['grunt',8,2],['grunt',8,6],['skirm',7,3],['skirm',7,5],['xbow',11,1],['xbow',11,7],['grunt',10,4]],
  },
];

// ---------- state ----------
let G = null;          // game state
let nextId = 1;
let anim = null;       // {unit, path, t, onDone} movement animation
let floaters = [];     // floating combat text
let projectiles = [];  // {x0,y0,x1,y1,t,dur,color}
let shake = 0;
let soundOn = true;
let audioCtx = null;
let audioUnlocked = false;
document.addEventListener('pointerdown', () => { audioUnlocked = true; }, { once: true });
document.addEventListener('keydown', () => { audioUnlocked = true; }, { once: true });

function newGame(missionIdx, carryHp) {
  const m = MISSIONS[missionIdx];
  const units = [];
  for (const [cls, x, y] of m.heroes) units.push(makeUnit(cls, 'player', x, y, carryHp && carryHp[cls]));
  for (const [cls, x, y] of m.enemies) units.push(makeUnit(cls, 'enemy', x, y));
  G = {
    missionIdx, map: m.map.map(r => r.split('')), units,
    phase: 'player', round: 1, selected: null, cursor: { x: 1, y: 4 },
    mode: 'idle', // idle | move | attack | heal  (what a click means for the selected unit)
    busy: false, over: null, log: [],
    unlocked: Math.max(missionIdx, (G && G.unlocked) || 0),
    stats: { kills: 0, losses: 0, shots: 0, hits: 0 },
  };
  for (const u of units) if (u.side === 'player') resetTurn(u);
  logLine('sys', m.name + ' — ' + m.objective);
  logLine('', 'Your move. Select a unit, then a blue tile to move, a red foe to strike.');
  selectUnit(units.find(u => u.side === 'player'));
  hideOverlay();
  refreshPanel();
}

function makeUnit(cls, side, x, y, carryHp) {
  const c = CLASSES[cls];
  const hp = carryHp ? Math.max(6, Math.min(c.hp, carryHp)) : c.hp;
  return {
    id: nextId++, cls, side, x, y, px: x, py: y, // px/py = render position (tiles, float)
    hp, maxHp: c.hp, ap: 2, moved: false, acted: false, alive: true,
    name: side === 'player' ? HERO_NAMES[cls] : c.label,
  };
}
function resetTurn(u) { u.ap = 2; u.moved = false; u.acted = false; }
function unitAt(x, y) { return G.units.find(u => u.alive && u.x === x && u.y === y) || null; }
function terrainAt(x, y) { return TERRAIN[G.map[y][x]]; }
function inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }

// Dijkstra over terrain costs; occupied tiles block (allies may be passed, not stopped on).
function reachable(u) {
  const budget = CLASSES[u.cls].move;
  const cost = new Map(), prev = new Map();
  const key = (x, y) => y * COLS + x;
  cost.set(key(u.x, u.y), 0);
  const pq = [[0, u.x, u.y]];
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [c, x, y] = pq.shift();
    if (c > cost.get(key(x, y))) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (!isFinite(t.cost)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.side !== u.side) continue; // cannot pass through enemies
      const nc = c + t.cost;
      if (nc > budget) continue;
      if (nc < (cost.get(key(nx, ny)) ?? Infinity)) {
        cost.set(key(nx, ny), nc);
        prev.set(key(nx, ny), [x, y]);
        pq.push([nc, nx, ny]);
      }
    }
  }
  const out = new Map(); // "x,y" -> path array (excluding start, including dest)
  for (const [k, c] of cost) {
    if (c === 0) continue;
    const x = k % COLS, y = Math.floor(k / COLS);
    if (unitAt(x, y)) continue; // cannot stop on anyone
    const path = [];
    let cur = [x, y];
    while (!(cur[0] === u.x && cur[1] === u.y)) { path.unshift(cur); cur = prev.get(key(cur[0], cur[1])); }
    out.set(x + ',' + y, path);
  }
  return out;
}

// line of sight: sampled along the segment; ruins block
function hasLos(a, b) {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(a.x + (b.x - a.x) * i / steps);
    const y = Math.round(a.y + (b.y - a.y) * i / steps);
    if ((x === a.x && y === a.y) || (x === b.x && y === b.y)) continue;
    if (terrainAt(x, y).blocksSight) return false;
  }
  return true;
}

function hitChance(att, def) {
  const c = CLASSES[att.cls];
  let hit = c.hit;
  hit -= terrainAt(def.x, def.y).cover;
  if (G.map[att.y][att.x] === 'h' && c.maxRange > 1) hit += 10; // high ground
  if (G.map[def.y][def.x] === 'h' && G.map[att.y][att.x] !== 'h') hit -= 10;
  const d = dist(att, def);
  if (c.maxRange > 1 && d > 3) hit -= (d - 3) * 8; // long shots
  return Math.max(20, Math.min(97, hit));
}
function canAttack(att, def) {
  const c = CLASSES[att.cls], d = dist(att, def);
  return d >= c.minRange && d <= c.maxRange && (d === 1 || hasLos(att, def));
}
function attackableFrom(u, x, y) {
  const ghost = { ...u, x, y };
  return G.units.filter(v => v.alive && v.side !== u.side && canAttack(ghost, v));
}

// ---------- combat ----------
function logLine(cls, text) {
  G.log.push({ cls, text });
  if (G.log.length > 80) G.log.shift();
  const el = document.getElementById('log');
  if (el) {
    el.innerHTML = G.log.map(l => '<div class="' + l.cls + '">' + l.text + '</div>').join('');
    el.scrollTop = el.scrollHeight;
  }
}
function floater(x, y, text, color) {
  floaters.push({ x: x * TILE + TILE / 2, y: y * TILE + 14, text, color, t: 0 });
}
function beep(freq, dur, type, gain) {
  if (!soundOn || !audioUnlocked) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.05, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio unavailable */ }
}

function dealDamage(att, def, baseDmg, isSplash) {
  const armor = CLASSES[def.cls].armor;
  const dmg = Math.max(1, baseDmg - armor);
  def.hp -= dmg;
  floater(def.x, def.y, '-' + dmg, def.side === 'player' ? '#f0937f' : '#ffd97a');
  logLine(def.side === 'player' ? 'bad' : 'good',
    att.name + ' hits ' + def.name + ' for ' + dmg + (isSplash ? ' (splash)' : '') +
    (def.hp <= 0 ? ' — slain!' : ' (' + def.hp + '/' + def.maxHp + ' HP)'));
  if (def.hp <= 0 && def.alive) {
    def.alive = false; def.hp = 0;
    if (def.side === 'enemy') G.stats.kills++; else G.stats.losses++;
    beep(140, 0.35, 'sawtooth', 0.06);
  }
  return dmg;
}

function doAttack(att, def, done) {
  att.acted = true; att.ap = Math.max(0, att.ap - 1);
  const c = CLASSES[att.cls];
  const finish = () => { checkEnd(); refreshPanel(); if (done) done(); };
  const strike = () => {
    const chance = hitChance(att, def);
    if (att.side === 'player') G.stats.shots++;
    if (Math.random() * 100 < chance) {
      if (att.side === 'player') G.stats.hits++;
      let dmg = randInt(c.dmg[0], c.dmg[1]);
      const crit = Math.random() < 0.10;
      if (crit) { dmg = Math.round(dmg * 1.5); shake = 6; floater(def.x, def.y, 'CRIT!', '#f4b04a'); }
      beep(crit ? 520 : 300, 0.12, 'square', 0.04);
      dealDamage(att, def, dmg, false);
      if (c.splash) {
        for (const v of G.units) {
          if (v.alive && v.side !== att.side && v !== def && dist(v, def) === 1) {
            dealDamage(att, v, Math.ceil(dmg / 2), true);
          }
        }
      }
    } else {
      floater(def.x, def.y, 'MISS', '#9aa3b8');
      logLine('', att.name + ' misses ' + def.name + ' (' + chance + '% to hit).');
      beep(180, 0.1, 'sine', 0.03);
    }
    finish();
  };
  if (c.maxRange > 1) {
    projectiles.push({
      x0: att.x * TILE + 32, y0: att.y * TILE + 26,
      x1: def.x * TILE + 32, y1: def.y * TILE + 26,
      t: 0, dur: 0.32, color: att.cls === 'mage' || att.cls === 'shaman' ? '#f4884a' : '#e8e4d8',
      onDone: strike,
    });
    beep(700, 0.15, 'sine', 0.025);
  } else {
    att.lunge = { dx: Math.sign(def.x - att.x) * 0.35, dy: Math.sign(def.y - att.y) * 0.35, t: 0 };
    setTimeout(strike, 160);
  }
}

function doHeal(att, def, done) {
  att.acted = true; att.ap = Math.max(0, att.ap - 1);
  const amount = Math.min(def.maxHp - def.hp, randInt(CLASSES[att.cls].heal[0], CLASSES[att.cls].heal[1]));
  def.hp += amount;
  floater(def.x, def.y, '+' + amount, '#8fd79c');
  logLine('good', att.name + ' mends ' + def.name + ' for ' + amount + ' (' + def.hp + '/' + def.maxHp + ' HP).');
  beep(660, 0.2, 'sine', 0.04);
  refreshPanel();
  if (done) done();
}

function moveUnit(u, path, done) {
  u.moved = true; u.ap = Math.max(0, u.ap - 1);
  const dest = path[path.length - 1];
  u.x = dest[0]; u.y = dest[1];
  anim = { unit: u, path: [[u.px, u.py], ...path], t: 0, onDone: done };
  beep(240, 0.06, 'sine', 0.02);
}

// ---------- enemy AI ----------
function enemyTurn(done) {
  const foes = G.units.filter(u => u.alive && u.side === 'enemy');
  let i = 0;
  const step = () => {
    if (G.over || i >= foes.length) { done(); return; }
    const u = foes[i++];
    if (!u.alive) { step(); return; }
    G.selected = u; refreshPanel();
    setTimeout(() => actEnemy(u, () => setTimeout(step, 220)), 260);
  };
  step();
}

function actEnemy(u, done) {
  const c = CLASSES[u.cls];
  const heroes = G.units.filter(v => v.alive && v.side === 'player');
  if (!heroes.length) { done(); return; }
  // shaman: heal a badly wounded ally in range first
  if (c.heal) {
    const wounded = G.units.filter(v => v.alive && v.side === 'enemy' && v !== u &&
      v.hp <= v.maxHp * 0.55 && dist(u, v) >= 1 && dist(u, v) <= 3 && hasLos(u, v))
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (wounded) { doHeal(u, wounded, done); return; }
  }
  // score every reachable tile (plus staying) by best attack from there
  const reach = reachable(u);
  const spots = [[u.x, u.y], ...[...reach.keys()].map(k => k.split(',').map(Number))];
  let best = null;
  for (const [x, y] of spots) {
    const ghost = { ...u, x, y };
    for (const h of heroes) {
      if (!canAttack(ghost, h)) continue;
      const exp = hitChance(ghost, h) / 100 * (c.dmg[0] + c.dmg[1]) / 2;
      let score = exp + (exp >= h.hp ? 14 : 0) + (h.cls === 'cleric' || h.cls === 'mage' ? 2.5 : 0);
      score += terrainAt(x, y).cover / 12;                       // prefer cover
      if (c.maxRange > 1) score -= Math.max(0, 3 - dist(ghost, h)) * 1.6; // ranged keep distance
      if (x === u.x && y === u.y) score += 0.4;                  // slight stay bias
      if (!best || score > best.score) best = { x, y, target: h, score };
    }
  }
  if (best) {
    const path = (best.x === u.x && best.y === u.y) ? null : reach.get(best.x + ',' + best.y);
    const attack = () => { if (best.target.alive) doAttack(u, best.target, done); else done(); };
    if (path) moveUnit(u, path, () => setTimeout(attack, 140));
    else attack();
    return;
  }
  // no attack available: advance toward the nearest hero (ranged stop at range)
  let bestSpot = null, bestScore = -Infinity;
  for (const [x, y] of spots) {
    const nearest = Math.min(...heroes.map(h => Math.abs(h.x - x) + Math.abs(h.y - y)));
    let score = -nearest * 2 + terrainAt(x, y).cover / 10;
    if (c.maxRange > 1 && nearest < 2) score -= 6;
    if (score > bestScore) { bestScore = score; bestSpot = [x, y]; }
  }
  if (bestSpot && !(bestSpot[0] === u.x && bestSpot[1] === u.y)) {
    moveUnit(u, reach.get(bestSpot[0] + ',' + bestSpot[1]), done);
  } else done();
}

// ---------- turn flow ----------
function endPlayerTurn() {
  if (G.phase !== 'player' || G.busy || G.over) return;
  G.phase = 'enemy'; G.busy = true; G.selected = null; G.mode = 'idle';
  banner('Enemy Turn');
  logLine('sys', '— Enemy turn, round ' + G.round + ' —');
  refreshPanel();
  setTimeout(() => enemyTurn(() => {
    if (G.over) { G.busy = false; refreshPanel(); return; }
    G.round++; G.phase = 'player'; G.busy = false;
    for (const u of G.units) if (u.alive && u.side === 'player') resetTurn(u);
    banner('Your Turn');
    logLine('sys', '— Round ' + G.round + ': your move —');
    const first = G.units.find(u => u.alive && u.side === 'player');
    if (first) selectUnit(first);
    refreshPanel();
  }), 650);
}

function checkEnd() {
  if (G.over) return;
  const heroesAlive = G.units.some(u => u.alive && u.side === 'player');
  const foesAlive = G.units.some(u => u.alive && u.side === 'enemy');
  if (!foesAlive) { G.over = 'victory'; showEnd(true); }
  else if (!heroesAlive) { G.over = 'defeat'; showEnd(false); }
}

// ---------- rendering ----------
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
let hover = null; // {x,y}

const TILE_COLORS = {
  '.': ['#39415e', '#343c57'], 'r': ['#5a4a38', '#54432f'], 'f': ['#2c4a38', '#274231'],
  'h': ['#5c563e', '#544f38'], 'w': ['#274b6e', '#234463'], '#': ['#3a3f52', '#343949'],
};
function drawTile(x, y) {
  const t = G.map[y][x], px = x * TILE, py = y * TILE;
  ctx.fillStyle = TILE_COLORS[t][(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(10,12,20,.35)';
  ctx.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1);
  ctx.save();
  ctx.translate(px, py);
  if (t === 'f') { // pine trees
    ctx.fillStyle = '#1d3527';
    for (const [tx, ty, s] of [[16, 40, 15], [40, 30, 19], [30, 50, 12]]) {
      ctx.beginPath();
      ctx.moveTo(tx, ty - s); ctx.lineTo(tx - s * .55, ty); ctx.lineTo(tx + s * .55, ty);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,200,140,.5)';
    ctx.beginPath(); ctx.arc(40, 14, 3, 0, 7); ctx.fill();
  } else if (t === 'h') { // hill chevrons
    ctx.strokeStyle = 'rgba(232,196,120,.55)'; ctx.lineWidth = 3;
    for (const oy of [26, 40]) {
      ctx.beginPath(); ctx.moveTo(14, oy + 8); ctx.lineTo(32, oy - 6); ctx.lineTo(50, oy + 8); ctx.stroke();
    }
  } else if (t === 'w') { // waves
    ctx.strokeStyle = 'rgba(140,200,240,.5)'; ctx.lineWidth = 2.5;
    for (const oy of [20, 36, 50]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) ctx.lineTo(8 + i * 12, oy + (i % 2 ? -3 : 3));
      ctx.stroke();
    }
  } else if (t === '#') { // ruined wall
    ctx.fillStyle = '#4a5068';
    ctx.fillRect(6, 14, 52, 40);
    ctx.fillStyle = '#39405a';
    ctx.fillRect(6, 14, 52, 8); ctx.fillRect(12, 30, 16, 8); ctx.fillRect(36, 38, 14, 8);
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.strokeRect(6.5, 14.5, 51, 39);
  } else if (t === 'r') { // road stones
    ctx.fillStyle = 'rgba(230,210,170,.16)';
    for (const [sx, sy] of [[14, 16], [40, 26], [22, 44], [48, 50]]) {
      ctx.beginPath(); ctx.ellipse(sx, sy, 7, 4.5, .4, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

function drawUnit(u) {
  let ox = 0, oy = 0;
  if (u.lunge) { const k = Math.sin(Math.min(1, u.lunge.t / 0.28) * Math.PI); ox = u.lunge.dx * k; oy = u.lunge.dy * k; }
  const cx = (u.px + ox) * TILE + TILE / 2, cy = (u.py + oy) * TILE + TILE / 2;
  const player = u.side === 'player';
  const done = player && u.ap <= 0 && G.phase === 'player';
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;
  // shadow + base ring
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 20, 19, 6, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, 21, 0, 7);
  ctx.fillStyle = player ? '#2c4a7c' : '#6e2f2f';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = player ? '#7ab5e8' : '#e88a7a';
  ctx.stroke();
  // body: hooded figure
  ctx.fillStyle = player ? '#d9e6f5' : '#f0d5cf';
  ctx.beginPath(); ctx.arc(cx, cy - 6, 8.5, 0, 7); ctx.fill();           // head
  ctx.fillStyle = player ? '#3f6db3' : '#a04038';
  ctx.beginPath();                                                          // cloak
  ctx.moveTo(cx - 11, cy + 16); ctx.quadraticCurveTo(cx - 10, cy - 2, cx, cy - 3);
  ctx.quadraticCurveTo(cx + 10, cy - 2, cx + 11, cy + 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = player ? '#f4b04a' : '#2c2c38';
  ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(CLASSES[u.cls].glyph, cx, cy + 8);
  ctx.restore();
  // HP bar
  const bw = 40, bx = cx - bw / 2, by = cy - 33;
  ctx.fillStyle = 'rgba(8,10,16,.75)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
  ctx.fillStyle = u.hp / u.maxHp > 0.35 ? '#58b368' : '#d94f4f';
  ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 5);
  // AP pips for player units
  if (player && G.phase === 'player') {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath(); ctx.arc(cx - 7 + i * 14, cy + 27, 4, 0, 7);
      ctx.fillStyle = i < u.ap ? '#f4b04a' : 'rgba(255,255,255,.18)';
      ctx.fill();
    }
  }
}

function selectedReach() {
  const u = G.selected;
  if (!u || u.side !== 'player' || G.phase !== 'player' || G.busy || u.ap <= 0) return null;
  return reachable(u);
}

function draw() {
  ctx.save();
  if (shake > 0) { ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= 0.82; if (shake < .4) shake = 0; }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);

  const sel = G.selected;
  if (sel && sel.alive && G.phase === 'player' && !G.busy) {
    const reach = selectedReach();
    if (reach && !sel.moved) {
      ctx.fillStyle = 'rgba(74,158,221,.30)';
      for (const k of reach.keys()) {
        const [x, y] = k.split(',').map(Number);
        ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
      }
      if (hover && reach.has(hover.x + ',' + hover.y)) {
        const path = reach.get(hover.x + ',' + hover.y);
        ctx.strokeStyle = '#bfe0ff'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(sel.x * TILE + 32, sel.y * TILE + 32);
        for (const [x, y] of path) ctx.lineTo(x * TILE + 32, y * TILE + 32);
        ctx.stroke();
      }
    }
    if (sel.ap > 0 && !sel.acted) {
      // attackable foes from current tile: red ring + hit %
      for (const foe of attackableFrom(sel, sel.x, sel.y)) {
        ctx.strokeStyle = '#ff6a5a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(foe.x * TILE + 32, foe.y * TILE + 32, 27, 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(10,12,20,.8)';
        const label = hitChance(sel, foe) + '%';
        ctx.font = 'bold 13px Georgia, serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillRect(foe.x * TILE + 32 - tw / 2, foe.y * TILE - 2, tw, 17);
        ctx.fillStyle = '#ffd97a'; ctx.textAlign = 'center';
        ctx.fillText(label, foe.x * TILE + 32, foe.y * TILE + 11);
      }
      if (CLASSES[sel.cls].heal) {
        for (const ally of G.units) {
          if (!ally.alive || ally.side !== 'player' || ally === sel || ally.hp >= ally.maxHp) continue;
          if (dist(sel, ally) <= 3 && hasLos(sel, ally)) {
            ctx.strokeStyle = '#58b368'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(ally.x * TILE + 32, ally.y * TILE + 32, 27, 0, 7); ctx.stroke();
          }
        }
      }
    }
    // selection ring
    ctx.strokeStyle = '#f4b04a'; ctx.lineWidth = 3;
    ctx.strokeRect(sel.x * TILE + 2, sel.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (sel && sel.alive && G.phase === 'enemy') {
    ctx.strokeStyle = '#ff6a5a'; ctx.lineWidth = 3;
    ctx.strokeRect(sel.x * TILE + 2, sel.y * TILE + 2, TILE - 4, TILE - 4);
  }
  // keyboard cursor
  if (G.phase === 'player' && !G.busy) {
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.strokeRect(G.cursor.x * TILE + 5, G.cursor.y * TILE + 5, TILE - 10, TILE - 10);
    ctx.setLineDash([]);
  }
  // hover tile info
  if (hover && inBounds(hover.x, hover.y)) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
    ctx.strokeRect(hover.x * TILE + 1, hover.y * TILE + 1, TILE - 2, TILE - 2);
  }

  const sorted = [...G.units].filter(u => u.alive).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);

  for (const p of projectiles) {
    const t = Math.min(1, p.t / p.dur);
    const x = p.x0 + (p.x1 - p.x0) * t;
    const y = p.y0 + (p.y1 - p.y0) * t - Math.sin(t * Math.PI) * 26;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = p.color; ctx.globalAlpha = .45; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (p.x1 - p.x0) * .08, y - (p.y1 - p.y0) * .08 + 6); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.font = 'bold 19px Georgia, serif'; ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.15);
    ctx.fillStyle = '#10131f';
    ctx.fillText(f.text, f.x + 1.5, f.y - f.t * 34 + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - f.t * 34);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---------- panel / overlays ----------
const $ = id => document.getElementById(id);
function banner(text) {
  const b = $('phaseBanner');
  b.textContent = text; b.classList.remove('hidden'); b.style.opacity = 1;
  setTimeout(() => { b.style.opacity = 0; }, 750);
  setTimeout(() => b.classList.add('hidden'), 1100);
}
function selectUnit(u) {
  G.selected = u; G.mode = 'idle';
  if (u) G.cursor = { x: u.x, y: u.y };
  refreshPanel();
}
function refreshPanel() {
  if (!G) return;
  const m = MISSIONS[G.missionIdx];
  $('missionInfo').innerHTML = '<b>' + m.name + '</b> &nbsp;·&nbsp; Round ' + G.round +
    ' &nbsp;·&nbsp; ' + (G.over ? (G.over === 'victory' ? 'Victory' : 'Defeat') :
      G.phase === 'player' ? 'Your turn' : 'Enemy turn');
  const foes = G.units.filter(u => u.alive && u.side === 'enemy').length;
  const heroes = G.units.filter(u => u.alive && u.side === 'player').length;
  $('objective').innerHTML = '<b>Objective:</b> ' + m.objective +
    '<br>Squad standing: ' + heroes + ' &nbsp;·&nbsp; Foes remaining: ' + foes;
  const u = G.selected;
  if (u && u.alive) {
    const c = CLASSES[u.cls];
    $('unitCard').innerHTML =
      '<div class="uName">' + u.name + '</div>' +
      '<div class="uClass">' + c.label + (u.side === 'enemy' ? ' · foe' : '') + ' · on ' + terrainAt(u.x, u.y).name + '</div>' +
      '<div>HP ' + u.hp + ' / ' + u.maxHp + '</div>' +
      '<div class="hpBar"><div class="hpFill' + (u.side === 'enemy' ? ' enemy' : '') +
        '" style="width:' + (100 * u.hp / u.maxHp) + '%"></div></div>' +
      '<div class="stats">' +
      '<span>Move <b>' + c.move + '</b></span><span>Range <b>' + c.minRange + '–' + c.maxRange + '</b></span>' +
      '<span>Damage <b>' + c.dmg[0] + '–' + c.dmg[1] + '</b></span><span>Hit <b>' + c.hit + '%</b></span>' +
      '<span>Armour <b>' + c.armor + '</b></span>' +
      (u.side === 'player' ? '<span>Action pts <span class="apPips">' + '●'.repeat(u.ap) + '○'.repeat(2 - u.ap) + '</span></span>' : '<span></span>') +
      '</div>' +
      (c.desc ? '<div style="color:var(--dim);font-size:13px;margin-top:6px">' + c.desc + '</div>' : '');
  } else {
    $('unitCard').innerHTML = '<div style="color:var(--dim)">Select one of your units.<br><br>' +
      'Blue tiles: where it can move.<br>Red rings: foes it can strike, with hit chance.<br>' +
      'Forest and hills give cover; hills extend a bowman\u2019s aim.</div>';
  }
  // action buttons
  const acts = [];
  if (u && u.side === 'player' && G.phase === 'player' && !G.busy && !G.over) {
    if (u.ap > 0 && !u.acted) acts.push(['attack', '⚔ Attack']);
    if (CLASSES[u.cls].heal && u.ap > 0 && !u.acted) acts.push(['heal', '✚ Heal']);
    acts.push(['wait', '⧗ Wait']);
  }
  $('actions').innerHTML = acts.map(([id, label]) =>
    '<button class="actBtn' + (G.mode === id ? ' armed' : '') + '" data-act="' + id + '">' + label + '</button>').join('');
  for (const b of document.querySelectorAll('#actions .actBtn')) {
    b.onclick = () => onAction(b.dataset.act);
  }
  $('btnEndTurn').disabled = G.phase !== 'player' || G.busy || !!G.over;
  $('hintbar').innerHTML =
    '<kbd>Click</kbd> select / move / attack &nbsp; <kbd>Tab</kbd> next unit &nbsp; <kbd>1–4</kbd> select hero &nbsp; ' +
    '<kbd>Arrows</kbd> cursor, <kbd>Enter</kbd> confirm &nbsp; <kbd>E</kbd> end turn &nbsp; <kbd>H</kbd> help &nbsp; <kbd>R</kbd> restart';
}
function onAction(id) {
  const u = G.selected;
  if (!u) return;
  if (id === 'wait') { u.ap = 0; u.moved = true; u.acted = true; logLine('', u.name + ' holds position.'); advanceSelection(); refreshPanel(); return; }
  G.mode = (G.mode === id) ? 'idle' : id;
  refreshPanel();
}
function advanceSelection() {
  const next = G.units.find(v => v.alive && v.side === 'player' && v.ap > 0);
  if (next) selectUnit(next);
}
function hideOverlay() { $('overlay').classList.add('hidden'); }
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.classList.remove('hidden'); }

function showTitle() {
  const cards = MISSIONS.map((m, i) =>
    '<div class="missionCard" data-mission="' + i + '"><h3>' + m.name + '</h3><p>' + m.objective +
    '<br><br>' + m.enemies.length + ' foes · your squad of four</p></div>').join('');
  showOverlay(
    '<h1>⚑ BANNERFALL</h1>' +
    '<p>Turn-based tactics in the vale. Lead Ser Aldric, Wren, Maelis and Sister Odile ' +
    'against the warbands: use forest and hill for cover, strike from high ground, ' +
    'and bring everyone home.</p>' +
    '<div class="missionRow">' + cards + '</div>' +
    '<p style="font-size:13.5px">Click a unit, then a blue tile to move or a red-ringed foe to attack. ' +
    'Each hero has 2 action points: move and strike, strike and move, or dash twice.</p>');
  for (const el of document.querySelectorAll('.missionCard')) {
    el.onclick = () => { beep(440, .12, 'sine', .04); newGame(Number(el.dataset.mission)); };
  }
}
function showHelp() {
  showOverlay(
    '<h2>How to play</h2>' +
    '<table><tr><th>Unit</th><th>Role</th></tr>' +
    Object.entries(CLASSES).filter(([k]) => HERO_NAMES[k]).map(([k, c]) =>
      '<tr><td>' + c.glyph + ' ' + HERO_NAMES[k] + ' (' + c.label + ')</td><td>' + c.desc + '</td></tr>').join('') +
    '</table>' +
    '<p>Each hero has <b>2 action points</b> per round: moving costs 1, attacking or healing costs 1. ' +
    'Forest gives a target 20% cover, hills 10% — and a bowman on a hill shoots straighter. ' +
    'Ruins block sight and movement; water cannot be crossed. Maelis\u2019 fireball splashes neighbours. ' +
    'Sister Odile mends allies within 3 tiles.</p>' +
    '<p><kbd>Tab</kbd> next unit · <kbd>1–4</kbd> select hero · <kbd>E</kbd> end turn · <kbd>Esc</kbd> deselect</p>' +
    '<button class="bigBtn" id="btnCloseHelp">Back to battle</button>');
  $('btnCloseHelp').onclick = hideOverlay;
}
function showEnd(victory) {
  const s = G.stats;
  const acc = s.shots ? Math.round(100 * s.hits / s.shots) : 0;
  const last = G.missionIdx >= MISSIONS.length - 1;
  showOverlay(
    '<h2>' + (victory ? '⚑ Victory' : 'The banner falls') + '</h2>' +
    '<p>' + (victory
      ? (last ? 'The vale is free. The banner of the Ashen Court flies again.'
              : 'The field is yours. The squad marches on, wounds bound.')
      : 'Your squad is scattered. Regroup and try the field again.') + '</p>' +
    '<p>Rounds: ' + G.round + ' · Foes slain: ' + s.kills + ' · Heroes down: ' + s.losses +
    ' · Accuracy: ' + acc + '%</p>' +
    (victory && !last ? '<button class="bigBtn" id="btnNext">Next mission →</button>' : '') +
    '<button class="bigBtn" id="btnRetry">' + (victory ? 'Replay mission' : 'Try again') + '</button>' +
    '<button class="bigBtn" id="btnTitle">Mission select</button>');
  beep(victory ? 660 : 160, .4, 'triangle', .06);
  if (victory && !last) $('btnNext').onclick = () => {
    const carry = {};
    for (const u of G.units) if (u.side === 'player') carry[u.cls] = u.alive ? Math.min(u.maxHp, u.hp + 8) : 12;
    newGame(G.missionIdx + 1, carry);
  };
  $('btnRetry').onclick = () => newGame(G.missionIdx);
  $('btnTitle').onclick = () => { newGame(G.missionIdx); showTitle(); };
  refreshPanel();
}

// ---------- input ----------
function tileFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) * W / r.width / TILE);
  const y = Math.floor((e.clientY - r.top) * H / r.height / TILE);
  return { x, y };
}
function handleTileClick(x, y) {
  if (!G || G.phase !== 'player' || G.busy || G.over || anim) return;
  if (!inBounds(x, y)) return;
  G.cursor = { x, y };
  const clicked = unitAt(x, y);
  const sel = G.selected;
  // attack / heal a clicked unit with the selected hero
  if (sel && sel.side === 'player' && clicked && clicked !== sel && sel.ap > 0 && !sel.acted) {
    if (clicked.side === 'enemy' && G.mode !== 'heal' && canAttack(sel, clicked)) {
      G.mode = 'idle';
      doAttack(sel, clicked, () => { if (sel.ap <= 0) advanceSelection(); refreshPanel(); });
      refreshPanel();
      return;
    }
    if (clicked.side === 'player' && CLASSES[sel.cls].heal && clicked.hp < clicked.maxHp &&
        dist(sel, clicked) <= 3 && hasLos(sel, clicked)) {
      G.mode = 'idle';
      doHeal(sel, clicked, () => { if (sel.ap <= 0) advanceSelection(); refreshPanel(); });
      return;
    }
  }
  // move the selected hero
  if (sel && sel.side === 'player' && sel.ap > 0 && !clicked && G.mode !== 'attack' && G.mode !== 'heal') {
    const reach = reachable(sel);
    const path = reach.get(x + ',' + y);
    if (path) {
      G.busy = true;
      moveUnit(sel, path, () => {
        G.busy = false;
        if (sel.ap <= 0) advanceSelection();
        refreshPanel();
      });
      refreshPanel();
      return;
    }
  }
  // select a unit (own to command, foe to inspect)
  if (clicked) { selectUnit(clicked); return; }
  if (sel && sel.side === 'player') { /* clicked empty ground out of reach: keep selection */ }
  refreshPanel();
}
canvas.addEventListener('click', e => { const t = tileFromEvent(e); handleTileClick(t.x, t.y); });
canvas.addEventListener('mousemove', e => { hover = tileFromEvent(e); });
canvas.addEventListener('mouseleave', () => { hover = null; });

document.addEventListener('keydown', e => {
  if (!G) return;
  const k = e.key.toLowerCase();
  if (k === 'h') { showHelp(); return; }
  if (k === 'm') { soundOn = !soundOn; $('btnSound').textContent = soundOn ? '♪ Sound' : '♪ Muted'; return; }
  if (k === 'r') { newGame(G.missionIdx); return; }
  if (!$('overlay').classList.contains('hidden')) return;
  if (k === 'escape') { G.selected = null; G.mode = 'idle'; refreshPanel(); return; }
  if (k === 'e') { endPlayerTurn(); return; }
  if (k === 'tab') {
    e.preventDefault();
    const heroes = G.units.filter(u => u.alive && u.side === 'player');
    const idx = heroes.indexOf(G.selected);
    const ordered = [...heroes.slice(idx + 1), ...heroes.slice(0, idx + 1)];
    const next = ordered.find(u => u.ap > 0) || ordered[0];
    if (next) selectUnit(next);
    return;
  }
  if (['1','2','3','4'].includes(k)) {
    const heroes = G.units.filter(u => u.alive && u.side === 'player');
    const u = heroes[Number(k) - 1];
    if (u) selectUnit(u);
    return;
  }
  const moves = { arrowup: [0,-1], w: [0,-1], arrowdown: [0,1], s: [0,1], arrowleft: [-1,0], a: [-1,0], arrowright: [1,0], d: [1,0] };
  if (moves[k]) {
    e.preventDefault();
    G.cursor.x = Math.max(0, Math.min(COLS - 1, G.cursor.x + moves[k][0]));
    G.cursor.y = Math.max(0, Math.min(ROWS - 1, G.cursor.y + moves[k][1]));
    hover = { ...G.cursor };
    return;
  }
  if (k === 'enter' || k === ' ') { e.preventDefault(); handleTileClick(G.cursor.x, G.cursor.y); }
});
$('btnEndTurn').onclick = endPlayerTurn;
$('btnHelp').onclick = showHelp;
$('btnRestart').onclick = () => newGame(G.missionIdx);
$('btnSound').onclick = () => { soundOn = !soundOn; $('btnSound').textContent = soundOn ? '♪ Sound' : '♪ Muted'; };

// ---------- main loop ----------
let lastTs = 0;
let lastUpdate = 0;
function update(now) {
  const dt = Math.min(0.25, (now - lastTs) / 1000 || 0.016);
  lastTs = now;
  lastUpdate = performance.now();
  if (anim) {
    anim.t += dt * 5.2; // tiles per second along path segments
    const path = anim.path;
    const seg = Math.floor(anim.t), frac = anim.t - seg;
    if (seg >= path.length - 1) {
      anim.unit.px = anim.unit.x; anim.unit.py = anim.unit.y;
      const done = anim.onDone; anim = null;
      if (done) done();
    } else {
      const [x0, y0] = path[seg], [x1, y1] = path[seg + 1];
      anim.unit.px = x0 + (x1 - x0) * frac;
      anim.unit.py = y0 + (y1 - y0) * frac;
    }
  }
  for (const u of G.units) if (u.lunge) { u.lunge.t += dt; if (u.lunge.t > 0.3) u.lunge = null; }
  for (const p of projectiles) {
    p.t += dt;
    if (p.t >= p.dur && !p.fired) { p.fired = true; if (p.onDone) p.onDone(); }
  }
  projectiles = projectiles.filter(p => p.t < p.dur);
  for (const f of floaters) f.t += dt;
  floaters = floaters.filter(f => f.t < 1.2);
}
function frame(ts) {
  update(ts);
  draw();
  requestAnimationFrame(frame);
}
// watchdog: keep animations (and thus turn flow) moving even if rAF is throttled
setInterval(() => {
  if (performance.now() - lastUpdate > 120) { update(performance.now()); draw(); }
}, 100);

// ---------- demo scenes (screenshots) + scripted self-test ----------
function demoScene(name) {
  if (name === 'title') { newGame(0); showTitle(); return; }
  if (name === 'victory') {
    newGame(0);
    for (const u of G.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    G.stats = { kills: 5, losses: 0, shots: 14, hits: 11 }; G.round = 6;
    G.over = 'victory'; showEnd(true); return;
  }
  // battle: mission II mid-fight, archer selected on a hill with foes in range
  newGame(1);
  G.round = 3;
  const byCls = cls => G.units.find(u => u.cls === cls && u.side === 'player');
  const place = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
  place(byCls('knight'), 5, 4, 24);
  place(byCls('archer'), 4, 3, 18);
  place(byCls('mage'), 3, 5, 13);
  place(byCls('cleric'), 4, 6, 20);
  const foes = G.units.filter(u => u.side === 'enemy');
  const spots = [[7,3,9],[6,5,16],[8,6,13],[10,2,14],[9,7,11],[8,4,31],[10,4,7]];
  foes.forEach((u, i) => place(u, spots[i][0], spots[i][1], spots[i][2]));
  logLine('', 'Wren looses from the hill — Crossbowman hit for 8.');
  logLine('bad', 'The Brute mauls Ser Aldric for 6 (armour turns 2).');
  logLine('good', 'Sister Odile mends Maelis for 9.');
  selectUnit(byCls('archer'));
  G.cursor = { x: 7, y: 3 }; hover = { x: 7, y: 3 };
  refreshPanel();
}
function selfTest() {
  const results = [];
  const ok = (name, cond) => results.push((cond ? 'PASS ' : 'FAIL ') + name);
  newGame(0); hideOverlay();
  const knight = G.units.find(u => u.cls === 'knight');
  const reach = reachable(knight);
  ok('knight has reachable tiles', reach.size > 8);
  ok('water impassable', ![...reach.keys()].some(k => { const [x,y] = k.split(',').map(Number); return G.map[y][x] === 'w'; }));
  // teleport knight next to a grunt and attack until resolved
  const grunt = G.units.find(u => u.cls === 'grunt');
  knight.x = grunt.x - 1; knight.y = grunt.y; knight.px = knight.x; knight.py = knight.y;
  ok('melee canAttack', canAttack(knight, grunt));
  const hpBefore = grunt.hp;
  const realRandom = Math.random;
  Math.random = () => 0.01; // force hits, no crit (strike resolves async; restore after)
  doAttack(knight, grunt);
  setTimeout(() => { Math.random = realRandom; }, 400);
  // archer range rules
  const archer = G.units.find(u => u.cls === 'archer');
  archer.x = grunt.x - 1; archer.y = grunt.y;
  ok('archer cannot shoot point-blank', !canAttack(archer, grunt));
  archer.x = grunt.x - 3;
  ok('archer can shoot at range 3', canAttack(archer, grunt) || !hasLos(archer, grunt));
  // enemy AI acts and returns control
  G.phase = 'enemy';
  const heroHp = G.units.filter(u => u.side === 'player').reduce((s, u) => s + u.hp, 0);
  let enemyDone = false;
  const foe = G.units.find(u => u.alive && u.side === 'enemy' && u.cls === 'skirm');
  actEnemy(foe, () => { enemyDone = true; });
  setTimeout(() => {
    ok('attack damages on hit', grunt.hp < hpBefore);
    ok('enemy AI completed its action', enemyDone);
    // full enemy turn via endPlayerTurn machinery
    newGame(0); hideOverlay();
    endPlayerTurn();
    let waited = 0;
    const poll = () => {
      waited += 500;
      if (!((G.phase === 'player' && G.round === 2) || waited > 30000)) { setTimeout(poll, 500); return; }
      ok('turn returns to player [phase=' + G.phase + ' busy=' + G.busy + ' anim=' + !!anim +
         ' proj=' + projectiles.length + ' round=' + G.round + ' sel=' + (G.selected && G.selected.cls) + ']',
         G.phase === 'player' && G.round === 2);
      // victory path
      for (const u of G.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
      checkEnd();
      ok('victory triggers', G.over === 'victory');
      const el = document.createElement('div');
      el.id = 'testResults';
      el.textContent = results.join(' | ');
      document.body.appendChild(el);
      document.title = 'TEST ' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length;
    };
    setTimeout(poll, 500);
  }, 2500);
}

// ---------- init ----------
newGame(0);
showTitle();
requestAnimationFrame(frame);
const hash = location.hash || '';
if (hash.startsWith('#shot=')) demoScene(hash.slice(6));
if (hash === '#test') { hideOverlay(); selfTest(); }
