(() => {
'use strict';
// ===== 定数 =====
const W = 720, H = 1200, M = 30;            // 30px = 1m
const INK = '#3a2118', CREAM = '#fff6e3', YUZU = '#ffc93c', WATER = '#5fd8d2', ORANGE = '#ff7a45';
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const CAM_Y = 400;                          // カピバラが 画面の上から何pxに いるか
const SPEED = 285, STAMINA = 12, R = 34;    // ほる速さ・げんき(びょう)・体の半径
const WASH = 112;                           // みちから この距離までの おたからが いっしょに ながれる
const MULTS = [2, 3, 5, 10, 20, 50, 100, 200], GAP = 740;
const KINDS = {                             // おたからの しゅるい
  yuzu: { v: 10, r: 19 }, koban: { v: 30, r: 23 }, gem: { v: 100, r: 25 },
};
const SOILS = [                             // ほるばしょごとの 土の色(あさい→ふかい)
  ['#a8693f', '#7a4431', '#54293a', '#7d2a2f'],
  ['#8d7a4c', '#5d6147', '#33505a', '#2b2f5e'],
  ['#a5637a', '#74477a', '#453472', '#7a2a5c'],
  ['#5f8390', '#41607f', '#343f6e', '#5a2b52'],
];
const RANKS = [
  [0, 'みならい ほりし'], [1000, 'あしゆ めいじん'], [4000, 'ろてんぶろ めいじん'], [12000, 'おんせんやどの しゃちょう'],
  [30000, 'おんせんまちの おう'], [80000, 'ちきゅうが おんせんに!'], [200000, 'でんせつの おんせんカピバラ'],
];

const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d'), dcv = $('demo'), dx = dcv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toLocaleString('ja-JP');
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const mix = (c1, c2, t) => {
  const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), a = p(c1), b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join()})`;
};

// ===== 音(Web Audio で自作。外部音源なし) =====
let ac = null, out = null, muted = false, noiseBuf = null;
function initAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor();
      out = ac.createGain(); out.gain.value = muted ? 0 : 0.8;
      out.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state !== 'running') ac.resume();
  } catch (e) { ac = null; }
}
function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function noise(f0, dur, vol, f1 = f0) {
  if (!ac || muted) return;
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur);
}
const SCALE = [0, 2, 4, 7, 9];
const note = i => 293.66 * Math.pow(2, (SCALE[i % 5] + 12 * Math.floor(i / 5)) / 12);
const sfx = {
  dig(k) { noise(320 + k * 240, 0.07, 0.3); tone(110 + k * 30, 70, 0.06, 0.2); },
  lit(i, v) { const f = note(Math.min(i, 14)); tone(f, f, 0.16, 0.2, 'triangle'); if (v >= 100) tone(f * 2, f * 2, 0.35, 0.12, 'square', 0.05); },
  rock() { tone(190, 70, 0.14, 0.6, 'square'); noise(1500, 0.08, 0.5); },
  imo() { [5, 7, 9].forEach((n, i) => tone(note(n), note(n), 0.12, 0.2, 'square', i * 0.06)); },
  heart() { tone(80, 45, 0.12, 0.8); tone(75, 42, 0.12, 0.6, 'sine', 0.16); },
  hit() { tone(90, 30, 0.6, 1); noise(200, 0.6, 0.8, 900); tone(300, 1200, 0.45, 0.18, 'triangle'); },
  rush(d) { noise(500, d, 0.45, 2600); },
  wash(i) { const f = note(Math.min(i, 19) + 2); tone(f, f, 0.1, 0.15, 'square'); },
  boom(k) { tone(130, 28, 0.8, 1); noise(1200, 1.3, 0.8, 300); [0, 2, 3, 5, 7, 8, 10].slice(0, 3 + k).forEach((n, i) => tone(note(n), note(n), 0.4, 0.2, 'triangle', 0.1 + i * 0.07)); },
  tired() { tone(500, 160, 0.6, 0.25, 'triangle'); },
  end() { [7, 5, 3, 0].forEach((n, i) => tone(note(n) / 2, note(n) / 2, 0.35, 0.3, 'triangle', i * 0.18)); },
  bgm(i) { const p = [0, 3, 5, 3, 1, 3, 6, 3, 0, 3, 7, 5, 4, 3, 2, 1][i % 16]; tone(note(p), note(p), 0.2, 0.05, 'triangle'); if (i % 4 === 0) { const b = [0, 0, 4, 3][(i >> 2) % 4]; tone(note(b) / 4, note(b) / 4, 0.3, 0.2, 'triangle'); } },
};

// ===== ステージづくり =====
let S = null, best = 0;
const KEY = 'capybara-onsen-best';
try { best = Number(localStorage.getItem(KEY)) || 0; } catch (e) { /* 保存なしでも遊べる */ }

function makeDig(n) {                       // n = なんかいめの 穴ほりか(0はじまり)
  const spas = [], rocks = [], items = [];
  const first = n === 0 ? 900 : 780 + n * 250 + n * n * 16;   // まいかい ♨️が ふかくなる = かならず いつか おわる
  let side = Math.random() < 0.5 ? 1 : -1;
  MULTS.forEach((m, i) => {
    const big = i === MULTS.length - 1;
    const x = big || (n === 0 && i === 0) ? W / 2 : W / 2 + side * rnd(150, 230);
    side = -side;
    spas.push({ x, y: first + i * GAP, r: big ? 330 : 88, m });
  });
  const free = (x, y, r) => spas.every(o => Math.hypot(o.x - x, o.y - y) > o.r + r + 45) &&
    rocks.every(o => Math.hypot(o.x - x, o.y - y) > o.r + r + 14) && items.every(o => Math.hypot(o.x - x, o.y - y) > o.r + r + 8);
  const end = first + GAP * MULTS.length;
  // いわ:ふかいほど・かいを かさねるほど ふえる
  for (let y = 560; y < end; y += clamp(330 - n * 22 - y * 0.02, 150, 330)) {
    const r = rnd(38, 58 + Math.min(20, n * 4)), x = rnd(60, W - 60), yy = y + rnd(-50, 50);
    // 体が とおれる すきまを かならず のこす
    if (free(x, yy, r) && rocks.every(o => Math.hypot(o.x - x, o.y - yy) > o.r + r + R * 2 + 26)) rocks.push({ x, y: yy, r, seed: Math.random() * 99, hit: 0 });
  }
  // おいも:げんき かいふく
  for (let y = 1050 + rnd(0, 250); y < end; y += rnd(950, 1250)) {
    for (let k = 0; k < 8; k++) { const x = rnd(70, W - 70), yy = y + rnd(-80, 80); if (free(x, yy, 28)) { items.push({ kind: 'imo', x, y: yy, r: 28 }); break; } }
  }
  // おたから:ゆるい カーブで ならべて、よりみちに さそう
  for (let y = 210; y < end; y += rnd(185, 250)) {
    const deep = clamp(y / 3600, 0, 1), q = Math.random();
    const kind = q < 0.03 + deep * 0.3 ? 'gem' : q < 0.25 + deep * 0.55 ? 'koban' : 'yuzu';
    const cnt = kind === 'gem' ? 1 + (Math.random() < deep * 0.6 ? 1 : 0) : 3 + Math.floor(rnd(0, 3));
    const dir = Math.random() < 0.5 ? 1 : -1, x0 = rnd(90, W - 90);
    for (let k = 0; k < cnt; k++) {
      const x = x0 + dir * k * 48, yy = y + k * 36;
      if (x > 40 && x < W - 40 && free(x, yy, KINDS[kind].r)) items.push({ kind, x, y: yy, r: KINDS[kind].r, lit: -1, washed: false, t: 0 });
    }
  }
  return {
    n, spas, rocks, items, mode: 'drop', mt: 0, x: W / 2, y: -46, ang: 0, st: STAMINA, sp: 1,
    path: [{ x: W / 2, y: -46, d: 0 }], len: 0, val: 0, lits: 0, washN: 0, washVal: 0, target: null, front: 0, head: 0, rideT: 1,
    digT: 0, heartT: 0, hitT: 9, fly: 0, gained: false, flyH: 0, soil: SOILS[n % SOILS.length],
  };
}
function newGame() {
  return { score: 0, shown: 0, t: 0, bgmT: 0, bgmI: 0, digs: 0, maxM: 0, maxD: 0, one: 0, D: makeDig(0), parts: [], pops: [], shake: 0, flash: 0, wipe: 1, camY: -500, over: 0, near: null };
}

// ===== 入力 =====
const ptr = { x: W / 2, y: H, on: false };
const keys = { l: false, r: false };
let screen = 'intro';
function setPtr(e) {
  const b = cv.getBoundingClientRect();
  ptr.x = (e.clientX - b.left) / b.width * W; ptr.y = (e.clientY - b.top) / b.height * H; ptr.on = true;
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); setPtr(e); if (screen !== 'play') return;
  initAudio(); skip();
  try { cv.setPointerCapture(e.pointerId); } catch (_) { /* なくても遊べる */ }
});
cv.addEventListener('pointermove', setPtr);
for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, e => { if (e.pointerType !== 'mouse') ptr.on = false; });
addEventListener('blur', () => { keys.l = keys.r = false; });
function skip() { const D = S.D; if (D.mode === 'fly' && D.mt > 1.5 && D.mt < 9) D.mt = 9; }

// ===== こうか =====
function pop(x, y, text, size, color, life = 0.9) { S.pops.push({ x, y, text, size, color, t: 0, life }); if (S.pops.length > 12) S.pops.shift(); }
function burst(x, y, n, colors, pow, up = 0, r0 = 5, r1 = 13) {
  for (let i = 0; i < n && S.parts.length < 260; i++) {
    const a = rnd(0, Math.PI * 2), v = rnd(0.2, 1) * pow;
    S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, r: rnd(r0, r1), c: colors[i % colors.length], t: 0, life: rnd(0.4, 0.95) });
  }
}

// ===== 進行 =====
function setMode(D, m) { D.mode = m; D.mt = 0; }
const nextSpa = D => D.spas.find(o => o.y + o.r > D.y - 10);

function step(dt) {
  const D = S.D; S.t += dt; D.mt += dt; D.hitT += dt;
  S.shake = Math.max(0, S.shake - dt * 40); S.flash = Math.max(0, S.flash - dt * 2.5);
  if (D.mode === 'drop') {                     // じめんに とびこむ
    S.wipe = Math.max(0, S.wipe - dt * 3);
    const k = clamp(D.mt / 0.75, 0, 1);
    D.y = -46 - Math.sin(k * Math.PI) * 130 + k * 66;
    if (k >= 1) { D.path = [{ x: D.x, y: D.y, d: 0 }]; setMode(D, 'dig'); burst(D.x, 0, 24, ['#fff', CREAM, D.soil[0]], 420, 200); noise(400, 0.25, 0.7); S.shake = 10; }
  } else if (D.mode === 'dig' || D.mode === 'tired') dig(D, dt);
  else if (D.mode === 'hit') {                 // ほりあてた しゅんかんの ため
    S.shake = 8 + D.mt * 26;
    if (D.mt > 0.55) { setMode(D, 'ride'); sfx.rush(D.rideT + 0.2); }
  } else if (D.mode === 'ride') ride(D, dt);
  else if (D.mode === 'fly') fly(D, dt);
  else if (D.mode === 'dead' && D.mt > 1.5 && screen === 'play') showResult();
  S.shown += (S.score - S.shown) * Math.min(1, dt * 7); if (Math.abs(S.score - S.shown) < 1) S.shown = S.score;
  for (const p of S.parts) { p.t += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  S.parts = S.parts.filter(p => p.t < p.life);
  for (const p of S.pops) p.t += dt;
  S.pops = S.pops.filter(p => p.t < p.life);
  for (const i of D.items) if (i.lit >= 0) i.t += dt;
  // カメラ
  let ty = D.y - CAM_Y, k = 9;
  if (D.mode === 'drop') { ty = -520; k = 12; }
  if (D.mode === 'ride') { ty = D.y - 520; k = 14; }
  if (D.mode === 'fly') { ty = D.y - 560; k = 14; }
  S.camY += (ty - S.camY) * Math.min(1, dt * k);
}

function steer(D, dt) {
  let want = 0;
  if (keys.l !== keys.r) want = keys.l ? 1.2 : -1.2;
  else if (ptr.on) {
    const px = ptr.x - D.x, py = Math.max(90, ptr.y - (D.y - S.camY));   // 上は ほれない
    want = clamp(-Math.atan2(px, py), -1.3, 1.3);
  }
  D.ang += (want - D.ang) * Math.min(1, dt * 9);                         // 0=ました、+ が左
}

function dig(D, dt) {
  if (D.mode === 'dig') {
    D.st -= dt;
    if (D.st <= 0) { D.st = 0; setMode(D, 'tired'); sfx.tired(); }
  } else if (D.mt >= 0.9) return fail(D);
  steer(D, dt);
  const slow = D.mode === 'tired' ? 1 - D.mt / 0.9 : 1;                   // さいごの ひとかき:とまるまでは とどくかも
  D.sp += (slow - D.sp) * Math.min(1, dt * 6);
  const v = SPEED * (D.mode === 'tired' ? slow : D.sp);
  D.x += -Math.sin(D.ang) * v * dt; D.y += Math.cos(D.ang) * v * dt;
  for (const o of D.rocks) {
    const ex = D.x - o.x, ey = D.y - o.y, d = Math.hypot(ex, ey) || 1, m = o.r + R;
    if (d < m) {
      const s = ex >= 0 ? 1 : -1;
      D.x = o.x + ex / d * m; D.y = o.y + ey / d * m;
      if (ey < 0) { D.x += s * 150 * dt * Math.abs(ey / d); }             // まんなかでも よこへ すべる
      if (S.t - o.hit > 0.7) {
        o.hit = S.t; D.hitT = 0; D.sp = 0.25; S.shake = 14; sfx.rock();
        if (D.mode === 'dig') D.st = Math.max(0.05, D.st - 0.6);
        pop(D.x, D.y - 60, 'ゴチン!', 44, '#fff'); burst(D.x, D.y + 20, 10, ['#cfd3dc', '#8e95a8'], 340, 80);
      }
    }
  }
  D.x = clamp(D.x, R + 4, W - R - 4);
  const L = D.path[D.path.length - 1], dd = Math.hypot(D.x - L.x, D.y - L.y);
  if (dd > 9) { D.len += dd; D.path.push({ x: D.x, y: D.y, d: D.len }); }
  // ザクザク
  D.digT -= dt;
  if (D.digT <= 0) {
    D.digT = 0.13; sfx.dig(Math.random());
    burst(D.x - Math.sin(D.ang) * 26, D.y + Math.cos(D.ang) * 26, 3, [soilAt(D, D.y - 200), soilAt(D, D.y + 500)], 230, 60, 4, 10);
  }
  // げんきが ないと ドキドキ
  if (D.st < 3.5 && D.mode === 'dig') { D.heartT -= dt; if (D.heartT <= 0) { D.heartT = 0.35 + D.st * 0.13; sfx.heart(); } }
  S.bgmT -= dt; if (S.bgmT <= 0) { S.bgmT += 0.19 - clamp(D.y / 60000, 0, 0.06); if (S.bgmT < 0) S.bgmT = 0; sfx.bgm(S.bgmI++); }
  // おたから・おいも
  for (const i of D.items) {
    if (i.lit >= 0 || Math.abs(i.y - D.y) > WASH) continue;
    const d = Math.hypot(i.x - D.x, i.y - D.y);
    if (i.kind === 'imo') {
      if (d < R + i.r + 12) { i.lit = 0; D.st = Math.min(STAMINA, D.st + 2); if (D.mode === 'tired') setMode(D, 'dig'); sfx.imo(); pop(i.x, i.y - 40, 'げんき アップ!', 42, YUZU); burst(i.x, i.y, 10, [YUZU, '#b0488c'], 260); }
    } else if (d < WASH) { i.lit = D.len; D.val += KINDS[i.kind].v; sfx.lit(D.lits++, KINDS[i.kind].v); }
  }
  for (const o of D.spas) if (Math.hypot(o.x - D.x, o.y - D.y) < o.r + R * 0.6) return strike(D, o);
}

function strike(D, o) {
  D.target = o; D.path.push({ x: D.x, y: D.y, d: D.len += 1 }); D.path.push({ x: o.x, y: o.y, d: D.len += Math.hypot(o.x - D.x, o.y - D.y) + 1 });
  D.front = D.len; D.head = D.len; D.rideT = clamp(D.len / 1350, 1.2, 3.4);
  setMode(D, 'hit'); sfx.hit(); S.flash = 0.7;
  pop(D.x, D.y - 90, 'ほりあてた!', 60, '#fff', 0.8); burst(D.x, D.y, 34, [WATER, '#fff', '#b8f3ee'], 620, 120);
}

function at(D, d) {                             // みちの 上の d の いち
  const p = D.path; let lo = 0, hi = p.length - 1;
  if (d <= 0) return p[0];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].d <= d) lo = m; else hi = m; }
  const a = p[lo], b = p[hi], k = clamp((d - a.d) / (b.d - a.d || 1), 0, 1);
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
}

function ride(D) {
  const k = clamp(D.mt / D.rideT, 0, 1);
  D.front = D.len * (1 - Math.pow(k, 1.7));
  const p = at(D, D.front); D.x = p.x; D.y = p.y; S.shake = Math.max(S.shake, 5 + k * 6);
  for (const i of D.items) if (i.kind !== 'imo' && i.lit >= 0 && !i.washed && i.lit >= D.front) {
    i.washed = true; i.wx = i.x; i.wy = i.y; i.wt = S.t; D.washVal += KINDS[i.kind].v; sfx.wash(D.washN++);
    burst(i.x, i.y, 4, [WATER, '#fff'], 260, 100);
  }
  if (Math.random() < 0.7) burst(D.x + rnd(-40, 40), D.y, 2, [WATER, '#fff', '#b8f3ee'], 380, 160);
  if (k >= 1) {
    setMode(D, 'fly'); D.x = W / 2; const m = D.target.m, idx = MULTS.indexOf(m);
    const got = Math.max(10, D.val) * m;
    D.got = got; S.score += got; S.digs++; S.maxM = Math.max(S.maxM, m); S.maxD = Math.max(S.maxD, D.target.y / M); S.one = Math.max(S.one, got);
    D.flyH = 430 + 300 * Math.log2(m); S.shake = 26 + idx * 4; S.flash = 0.9; sfx.boom(idx);
    burst(W / 2, 0, 70, [WATER, '#fff', '#b8f3ee', CREAM], 1000, 500, 8, 22);
  }
}

function fly(D, dt) {                           // 空へ ドッカーン
  const up = clamp(D.mt / 1.15, 0, 1), e = 1 - Math.pow(1 - up, 3);
  D.y = -30 - D.flyH * e + Math.sin(S.t * 5) * 10 * up;
  if (D.mt < 2.4 && Math.random() < 0.8) {
    const kind = ['yuzu', 'koban', 'gem'][Math.floor(rnd(0, 3))];
    S.parts.push({ x: W / 2 + rnd(-60, 60), y: D.y + rnd(0, 120), vx: rnd(-420, 420), vy: rnd(-700, -100), r: rnd(11, 19), kind, t: 0, life: 1.3 });
  }
  if (D.mt > 2.7) {
    S.wipe = Math.min(1, S.wipe + dt * 4);
    if (S.wipe >= 1) { S.D = makeDig(D.n + 1); S.camY = -520; S.parts = []; S.pops = []; }
  }
}

function fail(D) {
  // いちばん ちかい おんせんまでの きょり(おしい!を つたえる)
  let m = 1e9, w = null;
  for (const o of D.spas) { const d = Math.hypot(o.x - D.x, o.y - D.y) - o.r - R * 0.6; if (d < m) { m = d; w = o; } }
  S.near = { d: Math.max(0.1, m / M), m: w.m, val: D.val, lost: Math.max(10, D.val) * w.m };
  D.sp = 0; setMode(D, 'dead'); sfx.end();
  pop(D.x, D.y - 90, 'へとへと…', 60, '#fff', 1.6);
}

// ===== 絵:キャラと もの =====
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function ell(c, x, y, a, b, rot = 0) { c.beginPath(); c.ellipse(x, y, a, b, rot, 0, 7); }
function text(c, s, x, y, size, fill, stroke = INK, lw = size * 0.2, align = 'center') {
  c.font = `900 ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(s, x, y); }
  c.fillStyle = fill; c.fillText(s, x, y);
}
// pose: dig(ほる) / joy(ばんざい) / tired(へとへと)。ang は すすむ むき
function drawCapy(c, x, y, s, pose, t, ang = 0, hurt = false) {
  c.save(); c.translate(x, y); c.scale(s, s);
  const digp = pose === 'dig', joy = pose === 'joy', tired = pose === 'tired';
  const w = Math.sin(t * (digp ? 26 : 8));
  c.rotate(digp ? ang * 0.45 + w * 0.05 : joy ? Math.sin(t * 7) * 0.12 : 0.25);
  c.scale(1 + w * 0.03, 1 - w * 0.03);
  c.lineWidth = 5; c.strokeStyle = INK; c.lineJoin = c.lineCap = 'round';
  const fur = tired ? '#a98263' : '#c98d55', dark = '#8d5a38';
  // あし・うで
  c.fillStyle = dark;
  for (const q of [-1, 1]) {
    c.save();
    if (joy) { c.translate(q * 34, -18); c.rotate(q * (0.7 + w * 0.25)); }
    else if (digp) { c.translate(q * 27, 26 + q * w * 12); c.rotate(q * -0.25); }
    else { c.translate(q * 36, 24); c.rotate(q * 1.2); }
    ell(c, 0, joy ? -14 : 8, 11, 20); c.fill(); c.stroke();
    if (digp) { c.fillStyle = CREAM; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(k * 7 - 4, 24); c.lineTo(k * 7, 38); c.lineTo(k * 7 + 4, 24); c.fill(); } }
    c.restore(); c.fillStyle = dark;
  }
  // からだ(四角い かお が トレードマーク)
  for (const q of [-1, 1]) { c.fillStyle = dark; ell(c, q * 29, -34, 9, 10); c.fill(); c.stroke(); }
  c.fillStyle = fur; rr(c, -40, -38, 80, 76, 30); c.fill(); c.stroke();
  c.fillStyle = '#e3b37c'; rr(c, -26, 0, 52, 32, 15); c.fill();
  c.fillStyle = dark; ell(c, -9, 10, 4, 5); c.fill(); ell(c, 9, 10, 4, 5); c.fill();
  c.lineWidth = 4; c.beginPath();
  if (joy) { c.fillStyle = '#d8432f'; c.arc(0, 18, 9, 0, Math.PI); c.closePath(); c.fill(); } else if (tired) c.arc(0, 27, 6, Math.PI, 0); else { c.moveTo(-6, 22); c.quadraticCurveTo(0, 27, 6, 22); }
  c.stroke();
  // め
  for (const q of [-1, 1]) {
    if (joy) { c.beginPath(); c.arc(q * 21, -6, 7, Math.PI, 0); c.stroke(); }
    else if (tired || hurt) { c.beginPath(); c.moveTo(q * 21 - 6, -12); c.lineTo(q * 21 + 6, -3); c.moveTo(q * 21 + 6, -12); c.lineTo(q * 21 - 6, -3); c.stroke(); }
    else { c.fillStyle = '#fff'; ell(c, q * 21, -7, 9, 10); c.fill(); c.fillStyle = INK; ell(c, q * 21 - Math.sin(ang) * 3, -5, 5, 6); c.fill(); }
  }
  c.fillStyle = 'rgba(255,110,90,.55)'; ell(c, -31, 7, 6, 4); c.fill(); ell(c, 31, 7, 6, 4); c.fill();
  // ほるとき:ヘルメット / うかれたとき:ゆずと てぬぐい
  c.lineWidth = 5;
  if (joy) {
    c.fillStyle = '#fff'; rr(c, -27, -50, 54, 15, 6); c.fill(); c.stroke();
    c.fillStyle = YUZU; ell(c, 0, -61, 13, 12); c.fill(); c.stroke(); c.fillStyle = '#4c9a4a'; ell(c, 5, -73, 7, 3, -0.4); c.fill();
  } else {
    c.fillStyle = YUZU; c.beginPath(); c.arc(0, -29, 31, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fffbe0'; ell(c, 0, -43, 9, 9); c.fill(); c.stroke();
  }
  c.restore();
}
function drawItem(c, i, x, y, t, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = 4; c.strokeStyle = INK; c.lineJoin = 'round';
  if (i.kind === 'yuzu') {
    c.fillStyle = YUZU; ell(c, 0, 1, 18, 17); c.fill(); c.stroke();
    c.fillStyle = '#4c9a4a'; ell(c, 6, -17, 9, 4, -0.4); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; ell(c, -7, -5, 4, 6, 0.5); c.fill();
  } else if (i.kind === 'koban') {
    c.rotate(0.25); c.fillStyle = '#ffd95a'; ell(c, 0, 0, 17, 24); c.fill(); c.stroke();
    c.strokeStyle = '#c98a1c'; c.lineWidth = 3; for (const k of [-10, 0, 10]) { c.beginPath(); c.moveTo(-8, k); c.lineTo(8, k); c.stroke(); }
  } else if (i.kind === 'gem') {
    c.fillStyle = '#ff6fa5'; c.beginPath(); c.moveTo(-24, -6); c.lineTo(-13, -21); c.lineTo(13, -21); c.lineTo(24, -6); c.lineTo(0, 24); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ffd0e2'; c.beginPath(); c.moveTo(-9, -6); c.lineTo(0, -19); c.lineTo(9, -6); c.lineTo(0, 17); c.closePath(); c.fill();
    const k = (t * 0.7 + x * 0.01) % 1; c.fillStyle = `rgba(255,255,255,${Math.sin(k * Math.PI)})`; star(c, 17, -17, 11 * Math.sin(k * Math.PI));
  } else {
    c.rotate(-0.5 + Math.sin(t * 4) * 0.08); c.fillStyle = '#b0488c'; c.beginPath(); c.moveTo(-32, 0); c.quadraticCurveTo(-8, -28, 30, -4); c.quadraticCurveTo(6, 26, -32, 0); c.fill(); c.stroke();
    c.fillStyle = '#ffe08a'; ell(c, 22, -3, 8, 11, 0.4); c.fill(); c.stroke();
  }
  c.restore();
}
function star(c, x, y, r) { if (r <= 0) return; c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = k % 2 ? r * 0.3 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }
function drawSpa(c, o, x, y, t, r = o.r) {
  const g = c.createRadialGradient(x, y, r * 0.5, x, y, r * 1.7);
  g.addColorStop(0, 'rgba(120,240,230,.6)'); g.addColorStop(1, 'rgba(120,240,230,0)'); c.fillStyle = g; c.fillRect(x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4);
  const flat = r > 200 ? 0.5 : 1;
  c.lineWidth = 9; c.strokeStyle = '#e9d3a3'; c.fillStyle = '#35b5b4'; c.beginPath();
  for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, q = r * (1 + Math.sin(a * 5 + t * 3) * 0.035); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * flat); }
  c.closePath(); c.fill(); c.stroke();
  c.fillStyle = WATER; ell(c, x, y + r * 0.1, r * 0.78, r * 0.72 * flat); c.fill();
  c.fillStyle = 'rgba(255,255,255,.75)';
  for (let k = 0; k < 6; k++) { const p = (t * 0.6 + hash(k + o.m)) % 1; ell(c, x + (hash(k * 3 + o.m) - 0.5) * r * 1.2, y + r * 0.6 * flat - p * r * 1.2 * flat, 4 + hash(k) * 6, 4 + hash(k) * 6); c.fill(); }
  const b = 1 + Math.sin(t * 5) * 0.05; text(c, '×' + o.m, x, y + 4, clamp(r * 0.72, 40, 110) * b, '#fff', '#0d5560');
}
function drawRock(c, o) {
  c.lineWidth = 5; c.strokeStyle = INK; c.fillStyle = '#7d8398'; c.beginPath();
  for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, q = o.r * (0.93 + hash(k + o.seed) * 0.14); c.lineTo(o.x + Math.cos(a) * q, o.y + Math.sin(a) * q); }
  c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#a6acbf'; ell(c, o.x - o.r * 0.25, o.y - o.r * 0.35, o.r * 0.42, o.r * 0.24, -0.4); c.fill();
}

// ===== 絵:けしき =====
function soilAt(D, y) { const k = clamp(y / 1500, 0, 2.999), i = Math.floor(k); return mix(D.soil[i], D.soil[i + 1], k - i); }
function drawSky(c, D, cam) {
  const g = c.createLinearGradient(0, 0, 0, H), sk = y => { const k = clamp(-y / 2300, 0, 1); return k < 0.35 ? mix('#f2a65a', '#4a5fa8', k / 0.35) : mix('#4a5fa8', '#120f33', (k - 0.35) / 0.65); };
  for (let i = 0; i <= 5; i++) g.addColorStop(i / 5, sk(cam + i / 5 * H)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.save(); c.translate(0, -cam);
  c.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { const y = -900 - hash(i) * 2700; if (y > cam - 20 && y < cam + H) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(S.t * 2 + i)); star(c, hash(i + 200) * W, y, 5 + hash(i + 400) * 8); } }
  c.globalAlpha = 1;
  if (cam < -1300) { c.fillStyle = '#ffe9a8'; ell(c, 560, -1800, 110, 110); c.fill(); c.fillStyle = '#f0cf7c'; ell(c, 525, -1830, 22, 20); c.fill(); ell(c, 595, -1775, 30, 26); c.fill(); }
  c.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 9; i++) { const y = -560 - i * 130, x = (hash(i + 9) * 900 + S.t * (8 + i * 3)) % 900 - 90; for (const [q, w, r] of [[-46, 8, 30], [0, 0, 44], [46, 8, 32]]) { ell(c, x + q, y + w, r * 1.25, r); c.fill(); } }
  if (cam > -1500) {
    c.fillStyle = '#8b6fa8'; c.beginPath(); c.moveTo(-20, 0); c.lineTo(190, -330); c.lineTo(420, 0); c.moveTo(300, 0); c.lineTo(560, -260); c.lineTo(800, 0); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(190, -330); c.lineTo(126, -230); c.lineTo(160, -250); c.lineTo(190, -222); c.lineTo(222, -250); c.lineTo(260, -230); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(560, -260); c.lineTo(506, -202); c.lineTo(540, -214); c.lineTo(566, -192); c.lineTo(590, -212); c.lineTo(618, -200); c.closePath(); c.fill();
    // おんせんやど
    c.lineWidth = 5; c.strokeStyle = INK; c.fillStyle = '#f6dfb4'; c.fillRect(515, -125, 170, 125); c.strokeRect(515, -125, 170, 125);
    c.fillStyle = '#b8442f'; c.beginPath(); c.moveTo(490, -120); c.lineTo(530, -180); c.lineTo(670, -180); c.lineTo(710, -120); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fff'; rr(c, 528, -194, 144, 20, 10); c.fill();
    c.fillStyle = '#ffdf7a'; c.fillRect(532, -92, 38, 38); c.strokeRect(532, -92, 38, 38); c.fillStyle = '#28577d'; c.fillRect(592, -96, 74, 40); text(c, 'ゆ', 629, -75, 32, '#fff', null);
    // ゆきの木
    for (const [x, s] of [[60, 1], [130, 0.7]]) { c.fillStyle = '#5b3a29'; c.fillRect(x - 7, -30, 14, 30); c.fillStyle = '#2f6b5c'; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x, -170 * s + k * 38 * s); c.lineTo(x - (32 + k * 12) * s, -100 * s + k * 38 * s); c.lineTo(x + (32 + k * 12) * s, -100 * s + k * 38 * s); c.fill(); } c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x, -174 * s); c.lineTo(x - 20 * s, -128 * s); c.lineTo(x + 20 * s, -128 * s); c.fill(); }
  }
  c.restore();
}
function drawGround(c, D, cam) {
  const top = Math.max(0, -cam); if (top >= H) return;
  const g = c.createLinearGradient(0, top, 0, H); for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, soilAt(D, cam + lerp(top, H, i / 4)));
  c.fillStyle = g; c.fillRect(0, top, W, H - top);
  c.save(); c.translate(0, -cam);
  // 地層と つぶつぶ
  for (let y = Math.max(1, Math.floor(cam / 190)); y * 190 < cam + H + 40; y++) {
    c.strokeStyle = y % 2 ? 'rgba(255,240,210,.09)' : 'rgba(20,5,20,.13)'; c.lineWidth = 16 + hash(y) * 22; c.beginPath();
    for (let x = -20; x <= W + 40; x += 60) c.lineTo(x, y * 190 + Math.sin(x * 0.009 + y * 2) * 26); c.stroke();
  }
  for (let k = Math.max(0, Math.floor(cam / 46)); k * 46 < cam + H + 20; k++) {
    c.fillStyle = k % 2 ? 'rgba(255,235,200,.16)' : 'rgba(30,8,20,.2)'; ell(c, hash(k + D.n * 77) * W, k * 46 + 30, 5 + hash(k * 2) * 8, 4 + hash(k * 3) * 5, hash(k)); c.fill();
  }
  // ゆきの じめん
  if (cam < 80) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -14); for (let x = 0; x <= W; x += 20) c.lineTo(x, -14 + Math.sin(x * 0.02) * 6); c.lineTo(W, 34); for (let x = W; x >= 0; x -= 20) c.lineTo(x, 26 + Math.sin(x * 0.05) * 9); c.fill(); }
  // 10mごとの めもり
  for (let m = Math.max(10, Math.ceil(cam / M / 10) * 10); m * M < cam + H; m += 10) { c.fillStyle = 'rgba(255,246,227,.35)'; c.fillRect(0, m * M - 2, 22, 4); text(c, m + 'm', 30, m * M, 24, 'rgba(255,246,227,.6)', null, 0, 'left'); }
  c.restore();
}
function strokePath(c, D, from, to, w, col) {  // from〜to(みちのりの はんい)を ぬる
  c.lineJoin = c.lineCap = 'round'; c.lineWidth = w; c.strokeStyle = col; c.beginPath();
  const a = at(D, from); c.moveTo(a.x, a.y);
  for (const p of D.path) if (p.d > from && p.d < to) c.lineTo(p.x, p.y);
  const b = at(D, to); c.lineTo(b.x, b.y); c.stroke();
}

function render() {
  const c = cx, D = S.D, cam = S.camY, t = S.t;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.save(); if (S.shake > 0) c.translate(rnd(-1, 1) * S.shake * 0.5, rnd(-1, 1) * S.shake * 0.5);
  if (cam < 0) drawSky(c, D, cam);
  drawGround(c, D, cam);
  c.save(); c.translate(0, -cam);
  const vis = (y, r) => y > cam - r - 60 && y < cam + H + r + 60;
  const open = D.mode !== 'drop';
  const wet = D.mode === 'ride' || D.mode === 'fly';
  if (open) {
    strokePath(c, D, 0, D.len, 88, 'rgba(25,8,15,.35)');
    strokePath(c, D, 0, D.len, 74, '#2c1620');
  }
  for (const o of D.spas) if (vis(o.y, o.r * 1.7)) drawSpa(c, o, o.x, o.y, t, D.target === o && D.mode === 'hit' ? o.r * (1 + D.mt * 0.7) : o.r);
  for (const o of D.rocks) if (vis(o.y, o.r)) drawRock(c, o);
  if (wet) {                                     // ほった みちを おゆが かけあがる(すこし はみだす)
    const wob = Math.sin(t * 30) * 6;
    strokePath(c, D, D.front, D.len, 172 + wob, 'rgba(95,216,210,.45)');
    strokePath(c, D, D.front, D.len, 118 - wob, WATER);
    strokePath(c, D, D.front, D.len, 46 + wob, '#d6fbf7');
  }
  for (const i of D.items) {
    if (i.kind === 'imo') { if (i.lit < 0 && vis(i.y, 40)) drawItem(c, i, i.x, i.y, t); continue; }
    if (i.washed) {                              // おゆに のって カピバラを おいかける
      const k = clamp((t - i.wt) * 2.4, 0, 1);
      if (D.mode === 'ride') { const q = at(D, Math.min(D.len, D.front + 70 + (i.lit * 7) % 330)), sx = ((i.lit * 13) % 90) - 45; drawItem(c, i, lerp(i.wx, q.x + sx, k), lerp(i.wy, q.y, k), t, 1.05); }
      continue;
    }
    if (!vis(i.y, 40)) continue;
    if (i.lit >= 0) {                            // みちの ちかく = ながせる しるしに ひかる
      const k = clamp(i.t * 5, 0, 1); c.fillStyle = `rgba(255,240,150,${0.5 + 0.2 * Math.sin(t * 8)})`; ell(c, i.x, i.y, i.r + 13, i.r + 13); c.fill();
      drawItem(c, i, i.x, i.y, t, 1.12 + Math.sin(k * Math.PI) * 0.5);
    } else drawItem(c, i, i.x, i.y, t);
  }
  if (D.mode === 'fly') {                        // ふんすい
    const w = 74 + Math.sin(t * 24) * 8, topY = D.y + 50;
    c.fillStyle = 'rgba(95,216,210,.5)'; c.fillRect(W / 2 - w, topY, w * 2, 20 - topY); c.fillStyle = WATER; c.fillRect(W / 2 - w * 0.68, topY, w * 1.36, 20 - topY); c.fillStyle = '#d6fbf7'; c.fillRect(W / 2 - w * 0.25, topY, w * 0.5, 20 - topY);
    c.fillStyle = '#e8fffc'; for (let k = 0; k < 7; k++) { ell(c, W / 2 + (k - 3) * 34, topY + Math.abs(k - 3) * 12 + Math.sin(t * 15 + k) * 8, 32, 27); c.fill(); }
    for (let k = 0; k < 6; k++) { ell(c, W / 2 + (k - 2.5) * 62, 4 + Math.sin(t * 12 + k) * 8, 46, 34); c.fill(); }
  }
  for (const p of S.parts) { c.globalAlpha = 1 - (p.t / p.life) ** 2; if (p.kind) { drawItem(c, p, p.x, p.y, p.t * 3, p.r / 13); continue; } c.fillStyle = p.c; ell(c, p.x, p.y, p.r, p.r); c.fill(); } c.globalAlpha = 1;
  // カピバラ
  if (D.mode === 'dig' || D.mode === 'tired') { const gx = c.createRadialGradient(D.x, D.y, 20, D.x, D.y, WASH + 20); gx.addColorStop(0, 'rgba(255,240,180,.42)'); gx.addColorStop(1, 'rgba(255,240,180,0)'); c.fillStyle = gx; ell(c, D.x, D.y, WASH + 20, WASH + 20); c.fill(); }
  const pose = wet || D.mode === 'hit' ? 'joy' : D.mode === 'tired' || D.mode === 'dead' ? 'tired' : 'dig';
  drawCapy(c, D.x, D.y - (wet ? 20 : 0), wet ? 1.25 : 1, pose, D.mode === 'dead' ? 0 : t, D.ang, D.hitT < 0.35);
  if (D.mode === 'tired') { c.fillStyle = '#9fe7ff'; for (let k = 0; k < 3; k++) { ell(c, D.x + 52 + k * 12, D.y - 30 + ((t * 80 + k * 20) % 50), 5, 8); c.fill(); } }
  for (const p of S.pops) { const k = p.t / p.life; c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; const s = p.t < 0.12 ? lerp(1.7, 1, p.t / 0.12) : 1; text(c, p.text, clamp(p.x, 160, W - 160), p.y - k * 40, p.size * s, p.color); } c.globalAlpha = 1;
  c.restore(); c.restore();

  hud(c, D, t);
  if (S.flash > 0) { c.fillStyle = `rgba(255,255,255,${S.flash * 0.7})`; c.fillRect(0, 0, W, H); }
  if (S.wipe > 0) { c.fillStyle = '#e8fffc'; c.fillRect(0, H * (1 - ease(S.wipe)), W, H); }
}

function hud(c, D, t) {
  // げんきが へると まわりが あかく
  if (D.mode === 'dig' && D.st < 3.5) { const g = c.createRadialGradient(W / 2, H / 2, 380, W / 2, H / 2, 760), a = (1 - D.st / 3.5) * (0.45 + 0.2 * Math.sin(t * 9)); g.addColorStop(0, 'rgba(226,52,60,0)'); g.addColorStop(1, `rgba(226,52,60,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  text(c, fmt(S.shown), 24, 44, 52, '#fff', INK, 10, 'left');
  text(c, `${D.n + 1}かいめ`, W - 24, 40, 32, CREAM, INK, 8, 'right');
  if (D.mode === 'dig' || D.mode === 'tired' || D.mode === 'drop') {
    const k = D.st / STAMINA; c.fillStyle = INK; rr(c, 20, 82, W - 40, 42, 21); c.fill();
    c.fillStyle = '#6b4a3c'; rr(c, 27, 89, W - 54, 28, 14); c.fill();
    if (k > 0) { c.fillStyle = k > 0.5 ? '#7bd66b' : k > 0.28 ? YUZU : Math.sin(t * 20) > 0 ? '#ff4d4d' : '#ffb0a0'; rr(c, 27, 89, Math.max(28, (W - 54) * k), 28, 14); c.fill(); }
    text(c, 'げんき', 44, 104, 24, '#fff', INK, 6, 'left');
    text(c, 'ながせる おたから', 24, 156, 26, CREAM, INK, 7, 'left'); text(c, fmt(D.val), 262, 155, 40, YUZU, INK, 9, 'left');
  }
  if (D.mode === 'dig' || D.mode === 'drop') {
    // 画面の下に かくれている つぎの おんせん(いくか いかないかの はんだん ざいりょう)
    const o = D.spas.find(q => q.y - q.r - S.camY > H - 60 && q.y > D.y);
    if (o && S.t > 0.3) {
      const need = Math.hypot(o.x - D.x, o.y - D.y) - o.r, left = D.st * SPEED, z = left / need, m = Math.round((o.y - o.r - Math.max(0, D.y)) / M);
      const [col, msg] = z > 1.35 ? ['#7bd66b', 'よゆう'] : z > 1 ? [YUZU, 'ギリギリ'] : ['#ff6b5e', 'とどかない?'], x = clamp(o.x, 190, W - 190), y = H - 74;
      c.fillStyle = INK; rr(c, x - 172, y - 38, 344, 76, 24); c.fill(); c.lineWidth = 5; c.strokeStyle = col; c.stroke();
      text(c, '×' + o.m, x - 152, y + 1, 46, '#fff', null, 0, 'left'); text(c, `あと${m}m`, x + 152, y - 14, 28, '#fff', null, 0, 'right'); text(c, msg, x + 152, y + 17, 26, col, null, 0, 'right');
      c.fillStyle = col; const by = y + 46 + Math.sin(t * 8) * 4; c.beginPath(); c.moveTo(x - 18, by); c.lineTo(x + 18, by); c.lineTo(x, by + 20); c.fill();
    }
    if (D.n === 0) {                             // 1かいめだけの ひとこと ガイド
      const a = D.y < 420 ? 'ゆびの ほうへ ほるよ!' : D.y < 800 ? '♨️に さわると ドッカーン!' : '';
      if (a) text(c, a, W / 2, 240, 42, '#fff', INK, 10);
    }
  }
  if (D.mode === 'ride' || D.mode === 'hit') { const s = 1 + Math.min(0.5, D.washN * 0.015); text(c, 'おたから', W / 2, 130, 34, CREAM); text(c, fmt(D.washVal), W / 2, 190, 84 * s, YUZU); }
  if (D.mode === 'fly') {
    const m = D.target.m, v = Math.max(10, D.val), z = k => D.mt < k ? 0 : lerp(2.4, 1, ease((D.mt - k) / 0.16));
    text(c, 'ドッカーン!', W / 2, 150, 92 * (z(0) || 1), ORANGE, '#fff', 18);
    text(c, `おたから ${fmt(v)}`, W / 2, 250, 42, '#fff');
    if (z(0.35)) text(c, '×' + m, W / 2, 350, 130 * z(0.35), YUZU, INK, 24);
    if (z(0.75)) text(c, '+' + fmt(D.got * ease((D.mt - 0.75) / 0.6)), W / 2, 960, 100, '#fff', '#0d5560', 22);
    if (z(1.2)) text(c, m >= 100 ? 'ぎんがまで とんだ!' : m >= 20 ? 'おつきさまに とどいた!' : m >= 5 ? 'くもを つきぬけた!' : 'ふかいほど もっと とぶよ!', W / 2, 1060, 40, CREAM);
  }
}

// ===== 説明画面の デモ(ほる→ドッカーン) =====
const DEMO = (() => {
  const path = [{ x: 170, y: 90, d: 0 }]; let d = 0;
  for (let i = 1; i <= 60; i++) { const k = i / 60, p = { x: 170 + k * 300 + Math.sin(k * 7) * 70, y: 90 + k * 290 }, q = path[path.length - 1]; d += Math.hypot(p.x - q.x, p.y - q.y); path.push({ ...p, d }); }
  const items = [['yuzu', 285, 135], ['yuzu', 325, 165], ['koban', 200, 210], ['koban', 330, 255], ['gem', 255, 290], ['yuzu', 415, 260]].map(([kind, x, y]) => {
    let b = 1e9, l = 0; for (const p of path) { const q = Math.hypot(p.x - x, p.y - y); if (q < b) { b = q; l = p.d; } } return { kind, x, y, lit: l };
  });
  return { path, len: d, items };
})();
function renderDemo(now) {
  const c = dx, t = now % 5, D = DEMO, w = 640, h = 500, dug = clamp(t / 2.3, 0, 1) * D.len, up = clamp((t - 2.6) / 0.7, 0, 1), f = clamp((t - 3.3) / 0.35, 0, 1);
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#f2a65a'; c.fillRect(0, 0, w, 90);
  const g = c.createLinearGradient(0, 90, 0, h); g.addColorStop(0, '#a8693f'); g.addColorStop(1, '#54293a'); c.fillStyle = g; c.fillRect(0, 90, w, h - 90); c.fillStyle = '#fff'; c.fillRect(0, 80, w, 20);
  strokePath(c, D, 0, dug, 70, '#2c1620');
  drawSpa(c, { m: 10 }, 490, 410, now, 66 + (t > 2.3 && t < 2.6 ? (t - 2.3) * 60 : 0));
  drawRock(c, { x: 110, y: 330, r: 48, seed: 3 });
  if (up > 0) { strokePath(c, D, D.len * (1 - up), D.len, 120, 'rgba(95,216,210,.5)'); strokePath(c, D, D.len * (1 - up), D.len, 78, WATER); strokePath(c, D, D.len * (1 - up), D.len, 30, '#d6fbf7'); }
  for (const i of D.items) {
    const fr = D.len * (1 - up); if (up > 0 && i.lit >= fr) continue;
    if (dug >= i.lit) { c.fillStyle = 'rgba(255,240,150,.55)'; ell(c, i.x, i.y, 34, 34); c.fill(); }
    drawItem(c, i, i.x, i.y, now, dug >= i.lit ? 1.15 : 1);
  }
  if (f > 0) {
    c.fillStyle = WATER; c.fillRect(125, 40, 90, 60); for (let k = 0; k < 14; k++) { const q = ((t - 3.3) * 1.1 + k / 14) % 1; drawItem(c, { kind: ['yuzu', 'koban', 'gem'][k % 3] }, 170 + (k - 5) * 46 * q, 70 - Math.sin(q * Math.PI) * 60 + q * 60, now, 0.8); }
    drawCapy(c, 170, 58, 0.95, 'joy', now); text(c, 'ドッカーン!', 400, 200, 62 * lerp(1.6, 1, f), ORANGE, '#fff', 14);
  } else { const p = at(D, up > 0 ? D.len * (1 - up) : dug), q = at(D, dug + 14); drawCapy(c, p.x, p.y, 0.95, up > 0 ? 'joy' : 'dig', now, clamp(-Math.atan2(q.x - p.x, q.y - p.y || 1), -1, 1)); }
}

// ===== 画面のきりかえ =====
let retryAt = 0, shareText = '';
const sec = () => performance.now() / 1000;
function start() {
  initAudio(); S = newGame(); S.camY = -520; ptr.on = false; keys.l = keys.r = false; screen = 'play';
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
}
function showResult() {
  screen = 'result'; let k = 0; RANKS.forEach((r, i) => { if (S.score >= r[0]) k = i; });
  const isBest = S.score > best, n = S.near, d = n.d < 10 ? n.d.toFixed(1) : Math.round(n.d);
  $('resTitle').textContent = RANKS[k][1]; $('resScore').textContent = fmt(S.score);
  $('resInfo').textContent = S.digs ? `ドッカーン ${S.digs}かい・さいこう ×${S.maxM}・ふかさ ${Math.round(S.maxD)}m` : 'おんせんに さわれば ドッカーン!';
  $('resOshii').textContent = n.d < 16 ? `おしい!×${n.m}の おんせんまで あと ${d}m!(+${fmt(n.lost)}だった…)` : RANKS[k + 1] ? `「${RANKS[k + 1][1]}」まで あと ${fmt(RANKS[k + 1][0] - S.score)}` : 'これいじょうは ない!';
  $('resBest').textContent = isBest ? '🎉 じこベスト こうしん!' : `じこベスト ${fmt(best)}`;
  if (isBest) { best = S.score; try { localStorage.setItem(KEY, best); } catch (e) { /* 同上 */ } }
  shareText = `♨️ カピバラおんせんほり\n${'🟧'.repeat(k + 1)}${'⬜'.repeat(RANKS.length - 1 - k)} ${RANKS[k][1]}\n${fmt(S.score)}てん(ドッカーン ${S.digs}かい・さいこう ×${S.maxM || 0})`;
  $('shareBtn').textContent = 'けっかを コピー'; retryAt = sec() + 0.3;
  $('result').classList.remove('hidden');
}
addEventListener('keydown', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.l = true; ptr.on = false; e.preventDefault(); return; }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.r = true; ptr.on = false; e.preventDefault(); return; }
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (e.target.closest && e.target.closest('a,button')) return;   // ボタンは ふつうに うごかす
  e.preventDefault(); if (e.repeat) return;
  if (screen === 'play') skip(); else if (screen === 'intro') start(); else if (sec() > retryAt) start();
});
addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.l = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.r = false;
});
$('startBtn').addEventListener('click', () => { $('startBtn').blur(); start(); });
$('retryBtn').addEventListener('click', () => { if (sec() < retryAt) return; $('retryBtn').blur(); start(); });
$('muteBtn').addEventListener('click', () => {
  muted = !muted; if (out) out.gain.value = muted ? 0 : 0.8;
  $('muteBtn').textContent = muted ? '🔇' : '🔊'; $('muteBtn').setAttribute('aria-label', muted ? '音を出す' : '音を消す'); $('muteBtn').blur();
});
$('shareBtn').addEventListener('click', async () => {
  let ok = false;
  try { await navigator.clipboard.writeText(shareText); ok = true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = shareText; ta.style.position = 'fixed'; document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove();
  }
  $('shareBtn').textContent = ok ? 'コピーしたよ!' : 'コピーできなかった';
});
let prev = sec();
function loop() {
  const n = sec(); let dt = clamp(n - prev, 0, 0.1); prev = n;
  if (screen === 'intro') renderDemo(n);
  else if (screen === 'play') while (dt > 0) { const q = Math.min(dt, 1 / 60); step(q); dt -= q; if (screen !== 'play') break; }
  if (screen !== 'intro') render();
  requestAnimationFrame(loop);
}
S = newGame(); S.wipe = 0; S.camY = -520; render(); loop();
})();
