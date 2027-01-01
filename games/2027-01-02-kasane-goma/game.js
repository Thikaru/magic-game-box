(() => {
'use strict';
// ===== 定数 =====
const W = 720, H = 1200;
const INK = '#231b3a', RED = '#e23d3d', GOLD = '#ffc845', PAPER = '#fff6e0', BLUE = '#2f9fe0';
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const CX = 360, CY = 815, R = 322, SQ = 0.84;      // おぼん(上から見た円を つぶして描く)
const PR = 36;                                      // ひつじゴマの 半径
const BOSS_EVERY = 42, MAX_COMBO = 10;
// s: つよさ  v: はやさ
const KIND = {
  hitsuji: { c: '#fff6e0', d: '#e8c9a8', s: 0, r: PR, v: 0 },
  nezu:    { c: '#9fb3c8', d: '#6d83a0', s: 22, r: 29, v: 62 },
  kaeru:   { c: '#7ccf6a', d: '#3f9a4d', s: 45, r: 32, v: 80 },
  tora:    { c: '#ffb13d', d: '#d9771c', s: 70, r: 36, v: 98 },
  oni:     { c: '#b07be0', d: '#7443ab', s: 98, r: 41, v: 112 },
  daruma:  { c: '#e23d3d', d: '#a31f30', s: 78, r: 78, v: 70 },
};
const MILE = [[10, 'かどまつ'], [20, 'とりい'], [35, 'おしろ'], [50, 'ふじさん'], [75, 'くも'], [100, 'おつきさま']];

const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d'), dcv = $('demo'), dx = dcv.getContext('2d'), tcv = $('tower'), tx = tcv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toLocaleString('ja-JP');
const hyp = Math.hypot, TAU = Math.PI * 2;

// ===== 音(Web Audio で自作) =====
let ac = null, out = null, muted = false, noiseBuf = null, hum = null, humG = null, beatAt = 0, beatI = 0;
function initAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor();
      out = ac.createGain(); out.gain.value = muted ? 0 : 0.8;
      out.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      hum = ac.createOscillator(); humG = ac.createGain();   // コマの うなり
      hum.type = 'triangle'; humG.gain.value = 0;
      hum.connect(humG); humG.connect(out); hum.start();
    }
    if (ac.state !== 'running') ac.resume();
  } catch (e) { ac = null; }
}
function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function noise(f0, f1, dur, vol) {
  if (!ac || muted) return;
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 1;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
}
const SCALE = [0, 2, 4, 7, 9];
const deg = i => 293.66 * Math.pow(2, (SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);
const koto = (i, vol, delay = 0) => tone(deg(i) * 1.01, deg(i), 0.35, vol, 'triangle', delay);
const taiko = (vol, delay = 0) => tone(150, 46, 0.2, vol, 'sine', delay);
const TUNE = [5, 7, 8, 7, 5, null, 4, 5, 3, null, 4, 5, 2, null, null, null, 3, 4, 5, 7, 8, null, 10, 8, 7, 5, 4, 3, 5, null, null, null];
const sfx = {
  lap(p) { noise(500 + p * 1800, 1100 + p * 2600, 0.16, 0.12 + p * 0.16); tone(260 + p * 420, 340 + p * 620, 0.1, 0.07, 'square'); },
  full() { for (let i = 0; i < 5; i++) koto(5 + i, 0.2, i * 0.04); },
  hit(n) { taiko(1); noise(2400, 240, 0.17, 0.6); tone(900 + n * 60, 1500 + n * 90, 0.09, 0.1, 'square'); },
  stack(n) { koto(4 + n, 0.24); tone(1700, 1100, 0.05, 0.1, 'square'); },
  ouch() { noise(1400, 120, 0.35, 0.8); [0, 0.07, 0.15, 0.24, 0.35].forEach((d, i) => tone(700 - i * 90, 420 - i * 60, 0.08, 0.15, 'square', d)); },
  pick() { koto(11, 0.18); },
  boss() { [0, 0.22, 0.44].forEach(d => taiko(1, d)); tone(95, 60, 0.8, 0.3, 'sawtooth', 0.4); },
  mile() { [5, 7, 8, 10, 12].forEach((d, i) => koto(d, 0.24, i * 0.07)); taiko(0.9); },
  lose() { [6, 4, 3, 1, 0].forEach((d, i) => koto(d - 2, 0.3, i * 0.17)); noise(700, 100, 0.4, 0.5); },
};
const snd = (S, k, ...a) => { if (!S.demo) sfx[k](...a); };
function music(S) {
  if (!ac || !humG) return;
  const on = S && !S.demo && !S.over;
  humG.gain.setTargetAtTime(on ? S.spin / 100 * 0.05 : 0, ac.currentTime, 0.05);
  if (!on) return;
  hum.frequency.setTargetAtTime(70 + S.spin * 2.4, ac.currentTime, 0.05);
  const t = ac.currentTime;
  if (beatAt < t - 0.3) beatAt = t + 0.05;
  if (t + 0.06 < beatAt) return;
  const n = TUNE[beatI % TUNE.length], d = Math.max(0, beatAt - t);
  if (n !== null) koto(n - 3, 0.07, d);
  if (beatI % 4 === 0) taiko(0.24, d); else if (beatI % 4 === 3 && S.boss) taiko(0.16, d);
  beatI++; beatAt += S.boss ? 0.14 : lerp(0.2, 0.15, clamp(S.t / 90, 0, 1));
}

// ===== ゲームの しんこう =====
function newGame(demo) {
  return {
    demo: !!demo, t: 0, over: false, overT: 0,
    x: 0, y: 90, vx: 0, vy: 0, tx: 0, ty: 90, spin: 14, phase: 0, inv: 0,
    path: { x: 0, y: 0, a: null, dir: 0, lap: 0 }, hist: [], stack: ['nezu', 'kaeru'], best: ['nezu', 'kaeru'], mile: 0,
    en: [], fly: [], drop: [], fx: [], pop: [], score: 0, shown: 0, wins: 0, combo: 0, comboT: 0, maxCombo: 0, maxHit: 0,
    spawnT: 0, bossT: BOSS_EVERY, boss: null, bosses: 0, shake: 0, stop: 0, full: false, squash: 0, kx: 0, ky: 0,
  };
}
const power = S => S.spin * (1 + Math.min(S.stack.length, 60) * 0.014);
const weak = (S, e) => power(S) >= e.s;
const layerH = n => Math.min(19, 430 / Math.max(1, n));
const sx = x => CX + x, sy = y => CY + y * SQ;

function keepIn(o, r) {
  const d = hyp(o.x, o.y), m = R - r;
  if (d > m) { const nx = o.x / d, ny = o.y / d; o.x = nx * m; o.y = ny * m; return [nx, ny]; }
  return null;
}
// ゆびの うごき(ぐるぐるの 角度を はかって 回転力に)
function move(S, mx, my) {
  if (S.over) return;
  S.tx += mx; S.ty += my;
  const d = hyp(S.tx, S.ty), m = R - PR;
  if (d > m) { S.tx *= m / d; S.ty *= m / d; }
  const p = S.path; p.x += mx; p.y += my;
  if (hyp(p.x, p.y) < 13) return;
  const a = Math.atan2(p.y, p.x); p.x = p.y = 0;
  if (p.a !== null) {
    let t = a - p.a; if (t > Math.PI) t -= TAU; if (t < -Math.PI) t += TAU;
    p.dir = clamp(p.dir * 0.8 + Math.sign(t) * 0.3, -1, 1);
    if (Math.abs(t) < 1.9 && t * p.dir > 0) charge(S, Math.abs(t) * Math.abs(p.dir));
  }
  p.a = a;
}
function charge(S, ang) {
  S.spin = Math.min(100, S.spin + ang / TAU * 25);
  S.path.lap += ang;
  if (S.path.lap > TAU) {
    S.path.lap -= TAU; snd(S, 'lap', S.spin / 100);
    S.fx.push({ k: 'ring', x: sx(S.x), y: sy(S.y), r: 40, t: 0, d: 0.35, c: GOLD });
  }
  if (S.spin >= 99 && !S.full) { S.full = true; snd(S, 'full'); popup(S, S.x, S.y - 90, 'まんたん!', GOLD, 46); }
}
function popup(S, x, y, s, c, size) { const m = Math.min(W / 2, [...s].length * size * 0.5 + 20); S.pop.push({ x: clamp(sx(x), m, W - m), y: clamp(sy(y), 190, H - 80), s, c, size, t: 0 }); }
function burst(S, x, y, n, c, v) {
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), q = rnd(0.3, 1) * v; S.fx.push({ k: 'p', x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - v * 0.3, r: rnd(4, 11), t: 0, d: rnd(0.3, 0.65), c }); }
}
function spawn(S, kind) {
  let x = 0, y = 0;
  for (let i = 0; i < 12; i++) {                       // ひつじの ちかくには おとさない
    const a = rnd(0, TAU), q = Math.sqrt(Math.random()) * (R - 60);
    x = Math.cos(a) * q; y = Math.sin(a) * q;
    if (hyp(x - S.x, y - S.y) > 190) break;
  }
  const K = KIND[kind], grow = 1 + Math.max(0, S.t - 45) / 75;
  const e = { kind, x, y, vx: 0, vy: 0, r: K.r, s: K.s * grow * rnd(0.9, 1.1), v: K.v * Math.min(1.7, 1 + S.t / 150), z: 640, vz: 0, phase: rnd(0, 6), hp: 1, cd: 0, wob: rnd(0, 6) };
  if (kind === 'daruma') { e.hp = e.max = 4 + Math.min(4, S.bosses); S.boss = e; }
  S.en.push(e);
  return e;
}
function pickKind(S) {
  const t = S.t, w = { nezu: 5, kaeru: t > 9 ? 4 : 0, tora: clamp((t - 14) / 7, 0, 5), oni: clamp((t - 32) / 9, 0, 6) };
  let q = Math.random() * (w.nezu + w.kaeru + w.tora + w.oni);
  for (const k in w) { q -= w[k]; if (q < 0) return k; }
  return 'nezu';
}
function step(S, dt) {
  for (const f of S.fx) { f.t += dt; if (f.k === 'p') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 700 * dt; } }
  S.fx = S.fx.filter(f => f.t < f.d);
  for (const p of S.pop) { p.t += dt; p.y -= 45 * dt; }
  S.pop = S.pop.filter(p => p.t < 0.95);
  S.shake *= Math.pow(0.002, dt); S.squash *= Math.pow(0.001, dt);
  S.shown += (S.score - S.shown) * Math.min(1, dt * 9); if (S.score - S.shown < 1) S.shown = S.score;
  if (S.stop > 0) { S.stop -= dt; return; }
  if (S.over) { S.overT += dt; S.spin = Math.max(0, S.spin - 120 * dt); S.phase += S.spin * 0.2 * dt; moveDrops(S, dt); return; }
  if (S.wins) S.t += dt;                              // さいしょの 1しょうまでは むずかしく ならない

  // ひつじ
  S.spin = Math.max(0, S.spin - (4 + S.spin * 0.02) * dt);
  if (S.spin < 85) S.full = false;
  S.inv = Math.max(0, S.inv - dt);
  S.vx += ((S.tx - S.x) * 190 - S.vx * 24) * dt; S.vy += ((S.ty - S.y) * 190 - S.vy * 24) * dt;
  S.x += (S.vx + S.kx) * dt; S.y += (S.vy + S.ky) * dt;
  S.kx *= Math.pow(0.004, dt); S.ky *= Math.pow(0.004, dt);
  keepIn(S, PR);
  S.phase += (2 + S.spin * 0.22) * dt;
  S.hist.unshift([S.x, S.y]); if (S.hist.length > 40) S.hist.pop();
  if (S.comboT > 0 && (S.comboT -= dt) <= 0) S.combo = 0;

  // てきの とうじょう
  S.spawnT -= dt;
  const want = S.wins < 1 ? 1 : S.wins < 3 ? 2 : Math.min(9, 3 + S.t / 14);
  if (S.spawnT <= 0 && S.en.length < want) { spawn(S, pickKind(S)); S.spawnT = S.wins < 3 ? 0.5 : Math.max(0.28, 0.9 - S.t / 120); }
  if (S.t > S.bossT && !S.boss && !S.demo) {
    S.bossT = S.t + BOSS_EVERY; spawn(S, 'daruma'); snd(S, 'boss'); popup(S, 0, -150, 'よこづなダルマ!', RED, 58); S.shake = 14;
  }
  for (const e of S.en) {
    e.cd = Math.max(0, e.cd - dt); e.phase += 9 * dt;
    if (e.z > 0) { e.vz += 2200 * dt; e.z -= e.vz * dt; if (e.z <= 0) { e.z = 0; S.shake = Math.max(S.shake, e.hp > 1 ? 16 : 2); } continue; }
    const ddx = S.x - e.x, ddy = S.y - e.y, d = hyp(ddx, ddy) || 1, w = weak(S, e);
    e.wob += dt * 1.7;
    let ax = Math.cos(e.wob * 1.3 + e.r), ay = Math.sin(e.wob), k = e.v * 0.6;
    if (w && S.wins < 3) { ax = ddx / d; ay = ddy / d; k = e.v; }                                           // れんしゅう: むこうから くる
    else if (!w && S.wins > 0 && !S.inv) { ax = ddx / d + ax * 0.45; ay = ddy / d + ay * 0.45; k = e.v; }      // 赤: おいかける
    else if (w && d < 190) { ax = -ddx / d + ax * 0.5; ay = -ddy / d + ay * 0.5; k = e.v * 0.55; }          // 青: にげる
    e.vx += (ax * k - e.vx) * 3.2 * dt; e.vy += (ay * k - e.vy) * 3.2 * dt;
    e.x += e.vx * dt; e.y += e.vy * dt;
    const n = keepIn(e, e.r);
    if (n) { const q = e.vx * n[0] + e.vy * n[1]; if (q > 0) { e.vx -= 1.6 * q * n[0]; e.vy -= 1.6 * q * n[1]; } }
  }
  for (let i = 0; i < S.en.length; i++) for (let j = i + 1; j < S.en.length; j++) {
    const a = S.en[i], b = S.en[j]; if (a.z > 0 || b.z > 0) continue;
    const ex = b.x - a.x, ey = b.y - a.y, d = hyp(ex, ey) || 1, o = a.r + b.r - d;
    if (o > 0) { const u = ex / d * o / 2, v = ey / d * o / 2; a.x -= u; a.y -= v; b.x += u; b.y += v; }
  }
  for (const e of S.en.slice()) {
    if (S.over) break;
    if (e.z > 0 || e.cd > 0) continue;
    const d = hyp(S.x - e.x, S.y - e.y);
    if (d < PR + e.r + 2) { if (weak(S, e)) win(S, e, d); else if (S.inv <= 0) ouch(S, e, d); }
  }
  // とんでいる コマ → あたまの うえへ
  for (const f of S.fly) {
    f.t += dt;
    if (f.t >= f.d) {
      S.stack.push(f.kind); S.squash = 1; snd(S, 'stack', Math.min(S.combo, 9));
      if (S.stack.length > S.best.length) S.best = S.stack.slice();
      const m = MILE[S.mile];
      if (m && S.stack.length >= m[0]) { S.mile++; snd(S, 'mile'); popup(S, 0, -190, m[1] + 'より たかい!', GOLD, 52); for (let i = 0; i < 4; i++) burst(S, rnd(120, 600), rnd(250, 480), 12, [GOLD, RED, PAPER, BLUE][i], 420); }
    }
  }
  S.fly = S.fly.filter(f => f.t < f.d);
  moveDrops(S, dt);
  for (const g of S.drop) if (g.t > 0.45 && hyp(g.x - S.x, g.y - S.y) < PR + 34) { g.t = 99; S.fly.push({ kind: g.kind, x: g.x, y: g.y, t: 0, d: 0.25 }); snd(S, 'pick'); }
  S.drop = S.drop.filter(g => g.t < 5);
}
function moveDrops(S, dt) {
  for (const g of S.drop) {
    g.t += dt; g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= Math.pow(0.15, dt); g.vy *= Math.pow(0.15, dt);
    g.vz -= 1500 * dt; g.z += g.vz * dt; if (g.z < 0) { g.z = 0; g.vz *= -0.5; }
    keepIn(g, 24);
  }
}
function win(S, e, d) {
  const nx = (e.x - S.x) / (d || 1), ny = (e.y - S.y) / (d || 1), big = e.hp > 1 || e.max;
  S.combo++; S.comboT = 2.4; S.maxCombo = Math.max(S.maxCombo, S.combo); S.wins++;
  const mult = Math.min(S.combo, MAX_COMBO), pts = 100 * (S.stack.length + 1) * mult * (big ? 2 : 1);
  S.score += pts; S.maxHit = Math.max(S.maxHit, pts);
  S.spin = Math.max(0, S.spin - (6 + 14 * clamp(e.s / (power(S) || 1), 0, 1)));
  const mx = sx((S.x + e.x) / 2), my = sy((S.y + e.y) / 2) - 20;
  burst(S, mx, my, 14, GOLD, 480); burst(S, mx, my, 8, KIND[e.kind].c, 380);
  S.fx.push({ k: 'bang', x: mx, y: my, r: 60 + mult * 7, t: 0, d: 0.16, c: PAPER });
  S.shake = Math.max(S.shake, 6 + mult); S.stop = big ? 0.09 : 0.045; snd(S, 'hit', mult);
  popup(S, e.x, e.y - 60, '+' + fmt(pts), mult > 1 ? GOLD : PAPER, 34 + mult * 3);
  e.hp--;
  if (e.hp > 0) {                                     // ボス: 1だんずつ うばう
    e.vx = nx * 620; e.vy = ny * 620; e.cd = 0.35; S.kx = -nx * 300; S.ky = -ny * 300;
    S.fly.push({ kind: 'daruma', x: e.x, y: e.y, t: 0, d: 0.5 });
    return;
  }
  S.en.splice(S.en.indexOf(e), 1);
  const gift = e.max ? 5 : 1;
  for (let i = 0; i < gift; i++) S.fly.push({ kind: e.kind, x: e.x + nx * 60, y: e.y + ny * 60, t: -i * 0.09, d: 0.5 });
  if (e.max) { S.boss = null; S.bosses++; S.bossT = S.t + BOSS_EVERY * 0.75; popup(S, 0, -150, 'ダルマを たおした!', GOLD, 52); snd(S, 'mile'); S.shake = 24; }
}
function ouch(S, e, d) {
  const nx = (S.x - e.x) / (d || 1), ny = (S.y - e.y) / (d || 1);
  S.kx = nx * 620; S.ky = ny * 620; S.tx = clamp(S.x + nx * 130, -R, R); S.ty = clamp(S.y + ny * 130, -R, R);
  const q = hyp(S.tx, S.ty), m = R - PR; if (q > m) { S.tx *= m / q; S.ty *= m / q; }
  e.vx = -nx * 260; e.vy = -ny * 260;
  S.combo = 0; S.comboT = 0; S.shake = 22; S.stop = 0.1;
  burst(S, sx(S.x), sy(S.y) - 30, 18, RED, 460);
  if (!S.stack.length) { S.over = true; S.shake = 30; snd(S, 'lose'); return; }
  S.inv = 1.7; S.spin *= 0.6;
  const lost = Math.min(S.stack.length, 2 + Math.floor(S.stack.length * 0.3));
  const fell = S.stack.splice(S.stack.length - lost, lost);
  fell.forEach((kind, i) => { if (i < 14) { const a = rnd(0, TAU), v = rnd(140, 430); S.drop.push({ kind, x: S.x, y: S.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 60 + i * 12, vz: rnd(100, 380), t: 0 }); } });
  snd(S, 'ouch'); popup(S, S.x, S.y - 80, 'ガラガラ〜! -' + lost, RED, 44);
}

// ===== え =====
function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); }
function face(c, x, y, r, mood, look = 0) {
  const e = r * 0.34;
  c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = Math.max(1.5, r * 0.06);
  for (const s of [-1, 1]) {
    ell(c, x + s * e, y, r * 0.2, mood === 'scared' ? r * 0.26 : r * 0.22); c.fillStyle = '#fff'; c.fill(); c.stroke();
    ell(c, x + s * e + look * r * 0.07, y + r * 0.03, r * (mood === 'scared' ? 0.06 : 0.11), r * (mood === 'scared' ? 0.06 : 0.13)); c.fillStyle = INK; c.fill();
  }
  c.beginPath(); c.lineWidth = Math.max(2, r * 0.09); c.lineCap = 'round';
  if (mood === 'angry') { c.moveTo(x - e * 1.7, y - r * 0.36); c.lineTo(x - e * 0.4, y - r * 0.18); c.moveTo(x + e * 1.7, y - r * 0.36); c.lineTo(x + e * 0.4, y - r * 0.18); }
  if (mood === 'scared') ell2(c, x, y + r * 0.36, r * 0.1, r * 0.09);
  else if (mood === 'happy') c.arc(x, y + r * 0.2, r * 0.17, 0.2, Math.PI - 0.2);
  else { c.moveTo(x - r * 0.13, y + r * 0.34); c.lineTo(x + r * 0.13, y + r * 0.34); }
  c.stroke();
}
function ell2(c, x, y, rx, ry) { c.moveTo(x + rx, y); c.ellipse(x, y, rx, ry, 0, 0, TAU); }
function ears(c, kind, r, col, dark) {
  c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = r * 0.08; c.lineJoin = 'round';
  const both = f => { for (const s of [-1, 1]) { c.save(); c.scale(s, 1); f(); c.restore(); } };
  if (kind === 'nezu') both(() => { ell(c, r * 0.62, -r * 1.02, r * 0.36, r * 0.36); c.fill(); c.stroke(); ell(c, r * 0.62, -r * 1.02, r * 0.17, r * 0.17); c.fillStyle = '#ffb3c0'; c.fill(); c.fillStyle = col; });
  if (kind === 'kaeru') both(() => { ell(c, r * 0.5, -r * 0.92, r * 0.27, r * 0.27); c.fill(); c.stroke(); });
  if (kind === 'tora') both(() => { c.beginPath(); c.moveTo(r * 0.28, -r * 0.8); c.lineTo(r * 0.68, -r * 1.35); c.lineTo(r * 0.92, -r * 0.6); c.fill(); c.stroke(); });
  if (kind === 'oni') both(() => { c.fillStyle = GOLD; c.beginPath(); c.moveTo(r * 0.24, -r * 0.8); c.lineTo(r * 0.5, -r * 1.5); c.lineTo(r * 0.76, -r * 0.7); c.fill(); c.stroke(); });
  if (kind === 'hitsuji') both(() => { c.fillStyle = GOLD; c.beginPath(); c.arc(r * 0.98, -r * 0.55, r * 0.36, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.arc(r * 0.98, -r * 0.55, r * 0.15, 0.5, 5); c.stroke(); });
}
// コマ本体(x,y = じくの さき)
function drawKoma(c, x, y, r, kind, phase, mood, lean = 0, look = 0) {
  const K = KIND[kind];
  c.save(); c.translate(x, y); c.rotate(lean); c.translate(0, -r * 0.95);
  c.strokeStyle = INK; c.lineWidth = r * 0.1; c.lineJoin = 'round';
  c.fillStyle = GOLD; c.beginPath(); c.moveTo(-r * 0.2, r * 0.5); c.lineTo(0, r * 0.98); c.lineTo(r * 0.2, r * 0.5); c.closePath(); c.fill(); c.stroke();
  ears(c, kind, r, K.c, K.d);
  const body = () => { c.beginPath(); c.moveTo(-r, -r * 0.3); c.bezierCurveTo(-r, -r * 1.02, r, -r * 1.02, r, -r * 0.3); c.bezierCurveTo(r, r * 0.3, r * 0.4, r * 0.66, 0, r * 0.68); c.bezierCurveTo(-r * 0.4, r * 0.66, -r, r * 0.3, -r, -r * 0.3); c.closePath(); };
  body(); c.fillStyle = K.c; c.fill();
  c.save(); body(); c.clip();                         // まわる もよう
  c.fillStyle = kind === 'hitsuji' ? RED : K.d;
  for (let i = 0; i < 6; i++) {
    const a = phase + i * TAU / 6; if (Math.cos(a) < 0) continue;
    const px = Math.sin(a) * r, w = Math.cos(a) * r * 0.24 + 1.5;
    c.fillRect(px - w / 2, r * 0.22, w, r * 0.6);
  }
  c.fillStyle = kind === 'daruma' ? GOLD : 'rgba(255,255,255,.55)'; c.fillRect(-r, r * 0.16, r * 2, r * 0.09);
  c.fillStyle = 'rgba(35,27,58,.16)'; c.fillRect(r * 0.55, -r, r, r * 2);
  if (kind === 'tora') { c.fillStyle = INK; for (const s of [-1, 0, 1]) c.fillRect(s * r * 0.24 - r * 0.05, -r, r * 0.1, r * (s ? 0.4 : 0.48)); }
  c.restore();
  if (kind === 'hitsuji') { c.fillStyle = '#fff'; for (let i = -2; i <= 2; i++) { ell(c, i * r * 0.36, -r * 0.74 + Math.abs(i) * r * 0.08, r * 0.25, r * 0.22); c.fill(); c.lineWidth = r * 0.05; c.stroke(); } c.lineWidth = r * 0.1; }
  if (kind === 'daruma') { ell(c, 0, -r * 0.24, r * 0.66, r * 0.4); c.fillStyle = PAPER; c.fill(); c.lineWidth = r * 0.04; c.stroke(); c.lineWidth = r * 0.07; }
  body(); c.stroke();
  face(c, 0, -r * 0.24, r, mood, look);
  c.restore();
}
// つみかさなった 1だん
function drawLayer(c, x, y, r, h, kind, phase) {
  const K = KIND[kind], hh = h * 1.16;
  c.save(); c.translate(x, y);
  c.beginPath(); c.roundRect(-r, -hh, r * 2, hh, Math.min(hh / 2, 9)); c.fillStyle = K.c; c.fill();
  if (h > 7) {
    c.fillStyle = K.d;
    for (let i = 0; i < 5; i++) { const a = phase + i * TAU / 5, q = Math.cos(a); if (q > 0.1) { const w = q * r * 0.3; c.fillRect(Math.sin(a) * r * 0.9 - w / 2, -hh * 0.36, w, hh * 0.32); } }
  }
  c.strokeStyle = INK; c.lineWidth = clamp(h * 0.16, 1, 3); c.stroke();
  if (h > 6) { c.fillStyle = INK; const e = Math.min(3.2, h * 0.17); ell(c, -r * 0.25, -hh * 0.62, e, e * 1.2); c.fill(); ell(c, r * 0.25, -hh * 0.62, e, e * 1.2); c.fill(); }
  c.restore();
}
let bg = null;
function makeBg() {                                   // はいけいは 1かいだけ かく
  bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const c = bg.getContext('2d');
  let g = c.createLinearGradient(0, 0, 0, 640);
  g.addColorStop(0, '#27356b'); g.addColorStop(0.5, '#c9698a'); g.addColorStop(1, '#ffd58a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,246,224,.28)'; for (let i = 0; i < 12; i++) { c.save(); c.translate(548, 330); c.rotate(i * TAU / 12); c.beginPath(); c.moveTo(0, 0); c.lineTo(900, -95); c.lineTo(900, 95); c.fill(); c.restore(); }
  ell(c, 548, 330, 62, 62); c.fillStyle = RED; c.fill();
  c.beginPath(); c.moveTo(-60, 640); c.quadraticCurveTo(170, 500, 250, 290); c.lineTo(350, 290); c.quadraticCurveTo(430, 500, 720, 640); c.fillStyle = '#4b5a9c'; c.fill();
  c.beginPath(); c.moveTo(250, 290); c.lineTo(350, 290); c.quadraticCurveTo(375, 355, 402, 402); c.lineTo(362, 378); c.lineTo(330, 412); c.lineTo(298, 380); c.lineTo(262, 410); c.lineTo(236, 376); c.lineTo(202, 400); c.quadraticCurveTo(228, 350, 250, 290); c.fillStyle = PAPER; c.fill();
  c.fillStyle = 'rgba(255,246,224,.6)'; for (const [x, y, s] of [[90, 470, 1], [620, 480, 1.1], [440, 195, 0.7], [110, 220, 0.8]]) for (const q of [-1, 0, 1]) { ell(c, x + q * 44 * s, y + Math.abs(q) * 9, 46 * s, 20 * s); c.fill(); }
  g = c.createLinearGradient(0, 560, 0, H); g.addColorStop(0, '#8fae5b'); g.addColorStop(1, '#5f8a4a'); c.fillStyle = g; c.fillRect(0, 575, W, H);
  c.strokeStyle = 'rgba(35,27,58,.16)'; c.lineWidth = 3; for (let y = 600; y < H; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // おぼん
  ell(c, CX, CY + 30, R + 20, R * SQ + 20); c.fillStyle = 'rgba(35,27,58,.4)'; c.fill();
  ell(c, CX, CY + 16, R + 18, R * SQ + 18); c.fillStyle = '#7a1626'; c.fill();
  ell(c, CX, CY, R + 18, R * SQ + 18); c.fillStyle = GOLD; c.fill(); c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
  ell(c, CX, CY, R + 4, R * SQ + 4); g = c.createRadialGradient(CX, CY, 20, CX, CY, R); g.addColorStop(0, '#5c3a63'); g.addColorStop(1, '#33264f'); c.fillStyle = g; c.fill(); c.stroke();
  c.save(); ell(c, CX, CY, R, R * SQ); c.clip(); c.strokeStyle = 'rgba(255,200,69,.16)'; c.lineWidth = 3;
  for (let j = 0; j < 15; j++) for (let i = -1; i < 12; i++) for (const q of [30, 19, 8]) { c.beginPath(); c.arc(i * 64 + (j % 2) * 32, CY - 290 + j * 42, q, Math.PI, 0); c.stroke(); }
  c.restore();
}
function text(c, s, x, y, size, col, al = 'center') {
  c.font = `900 ${size}px ${FONT}`; c.textAlign = al; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.strokeStyle = INK; c.lineWidth = Math.max(6, size * 0.2); c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y);
}
function towerAt(S, i) {                              // うえほど おくれて ついてくる → しなる
  const q = Math.min(i * 0.55, 20), k = Math.floor(q), a = S.hist[Math.min(k, S.hist.length - 1)] || [S.x, S.y], b = S.hist[Math.min(k + 1, S.hist.length - 1)] || a;
  return [lerp(a[0], b[0], q - k), lerp(a[1], b[1], q - k)];
}
function towerTop(S) { const n = S.stack.length, p = towerAt(S, n); return [sx(p[0]), sy(p[1]) - PR * 1.62 - n * layerH(n)]; }
function render(c, S, time) {
  if (!bg) makeBg();
  c.save();
  if (S.shake > 0.5) c.translate(rnd(-1, 1) * S.shake, rnd(-1, 1) * S.shake);
  c.drawImage(bg, 0, 0);
  // かげ と わっか(青 = かてる / 赤 = まける)
  for (const e of S.en) {
    const x = sx(e.x), y = sy(e.y), w = weak(S, e), q = e.z > 0 ? clamp(1 - e.z / 640, 0.2, 1) : 1;
    ell(c, x, y, e.r * 1.35 * q, e.r * 1.05 * q); c.fillStyle = w ? 'rgba(47,159,224,.5)' : 'rgba(226,61,61,.5)'; c.fill();
    c.strokeStyle = w ? '#7fd4ff' : '#ff6b5e'; c.lineWidth = 6; c.stroke();
  }
  ell(c, sx(S.x), sy(S.y) + 3, PR * 0.8, PR * 0.36); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
  const P = S.spin / 100;                             // 回転力の かぜ
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) { if (P < 0.12 + i * 0.25) break; const q = PR * (1.45 + i * 0.36), a = S.phase * (1 - i * 0.16) + i * 2; c.strokeStyle = S.full ? GOLD : `rgba(255,246,224,${0.4 + P * 0.5})`; c.lineWidth = 7 - i; for (const o of [0, Math.PI]) { c.beginPath(); c.ellipse(sx(S.x), sy(S.y) - 10, q, q * 0.6, 0, a + o, a + o + 0.5 + P * 1.5); c.stroke(); } }

  const list = [];
  for (const e of S.en) list.push([e.y, () => {
    const w = weak(S, e), j = w && e.z <= 0 ? Math.sin(time * 40 + e.wob) * 2 : 0, x = sx(e.x) + j, y = sy(e.y) + 6 - Math.max(0, e.z);
    const look = clamp((S.x - e.x) / 100, -1, 1) * (w ? -1 : 1);
    if (e.max) for (let i = 0; i < e.hp - 1; i++) drawLayer(c, x + Math.sin(time * 4 + i) * 2, y - e.r * 1.6 - i * 20, 50, 20, 'daruma', e.phase + i);
    drawKoma(c, x, y, e.r, e.kind, e.phase, w ? 'scared' : 'angry', Math.sin(time * 7 + e.wob) * 0.07, look);
  }]);
  for (const g of S.drop) list.push([g.y, () => { if (g.t > 3.4 && Math.floor(time * 12) % 2) return; drawLayer(c, sx(g.x), sy(g.y) - g.z, 25, 19, g.kind, g.t * 9); }]);
  list.push([S.y, () => {
    if (S.inv > 0 && Math.floor(time * 16) % 2) return;
    const x = sx(S.x), y = sy(S.y) + 6, wob = (1 - P) * Math.sin(time * 9) * 0.16 + (S.over ? Math.min(1.35, S.overT * 3.2) : 0);
    drawKoma(c, x, y, PR, 'hitsuji', S.phase, S.over ? 'scared' : S.spin < 20 ? 'flat' : 'happy', wob + clamp(S.vx * 0.0002, -0.15, 0.15), clamp(S.vx / 300, -1, 1));
    const n = S.stack.length, h = layerH(n);
    for (let i = 0; i < n; i++) { const p = towerAt(S, i + 1), b = S.squash * Math.sin(i * 0.9 + time * 30) * 2; drawLayer(c, sx(p[0]), sy(p[1]) + 6 - PR * 1.62 - i * h, 27 + b, h, S.stack[i], S.phase * 0.7 + i); }
  }]);
  list.sort((a, b) => a[0] - b[0]).forEach(q => q[1]());

  for (const f of S.fly) {
    if (f.t < 0) continue;
    const k = f.t / f.d, [ex, ey] = towerTop(S), x = lerp(sx(f.x), ex, k * k), y = lerp(sy(f.y), ey, k * k) - Math.sin(k * Math.PI) * 210;
    c.save(); c.translate(x, y); c.rotate(k * TAU * 2); drawLayer(c, 0, 11, 27, 20, f.kind, k * 20); c.restore();
  }
  for (const f of S.fx) {
    const k = f.t / f.d; c.globalAlpha = 1 - k;
    if (f.k === 'p') { ell(c, f.x, f.y, f.r * (1 - k * 0.6), f.r * (1 - k * 0.6)); c.fillStyle = f.c; c.fill(); }
    else if (f.k === 'ring') { ell(c, f.x, f.y, f.r + k * 70, (f.r + k * 70) * 0.7); c.strokeStyle = f.c; c.lineWidth = 7 * (1 - k); c.stroke(); }
    else { c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, q = f.r * (i % 2 ? 0.5 : 1.25) * (0.7 + k * 0.6); c.lineTo(f.x + Math.cos(a) * q, f.y + Math.sin(a) * q); } c.closePath(); c.fillStyle = f.c; c.fill(); }
    c.globalAlpha = 1;
  }
  c.restore();
  for (const p of S.pop) { const k = Math.min(1, p.t * 9); c.globalAlpha = clamp((0.95 - p.t) * 4, 0, 1); text(c, p.s, p.x, p.y, p.size * (1.5 - k * 0.5), p.c); c.globalAlpha = 1; }
  if (!S.demo) hud(c, S, time);
}
function hud(c, S, time) {
  text(c, fmt(S.shown), 28, 56, 54, PAPER, 'left');
  text(c, S.stack.length + 'だん', W - 28, 56, 54, GOLD, 'right');
  const m = MILE[S.mile];
  if (m) text(c, `${m[1]}まで あと${Math.max(1, m[0] - S.stack.length)}`, W - 28, 108, 25, PAPER, 'right');
  if (S.combo > 1) text(c, `×${Math.min(S.combo, MAX_COMBO)} れんさ`, 28, 118, 36 + Math.min(S.combo, 10) * 2, GOLD, 'left');
  // まわる力ゲージ
  const x = 130, y = 1142, w = 560;
  text(c, 'パワー', 70, y + 16, 28, PAPER);
  c.beginPath(); c.roundRect(x, y, w, 32, 16); c.fillStyle = INK; c.fill();
  c.save(); c.clip(); c.fillStyle = S.full ? (Math.floor(time * 14) % 2 ? PAPER : GOLD) : S.spin < 20 ? RED : GOLD; c.fillRect(x, y, w * S.spin / 100, 32); c.restore();
  c.strokeStyle = PAPER; c.lineWidth = 4; c.beginPath(); c.roundRect(x, y, w, 32, 16); c.stroke();
  if (S.over) return;
  const bob = Math.sin(time * 6) * 5, near = S.en.some(e => e.z <= 0 && weak(S, e));
  if (S.wins < 1) text(c, near ? '青い わっかに ドーン!' : 'ゆびを ぐるぐる まわそう!', CX, 470 + bob, 46, near ? '#9be0ff' : GOLD);
  else if (S.spin < 15 && S.t > 6) text(c, 'ぐるぐる して!', CX, 470 + bob, 44, '#ff9d8f');
  else if (!S.stack.length) text(c, 'ピンチ! つぎで おしまい', CX, 470 + bob, 42, '#ff9d8f');
}

// ===== 見本の じどうプレイ =====
function autoPlay(S, dt, b) {
  const P = power(S), blue = S.en.filter(e => e.z <= 0 && e.s < P * 0.93), red = S.en.filter(e => e.z <= 0 && e.s >= P * 0.93);
  if (S.spin < b.lo) b.charge = true; if (S.spin > b.hi) b.charge = false;
  let vx = 0, vy = 0;
  for (const e of red) { const d = hyp(S.x - e.x, S.y - e.y) - e.r; if (d < 170) { const q = (170 - d) / 170 * b.fear; vx += (S.x - e.x) / (d + e.r) * q; vy += (S.y - e.y) / (d + e.r) * q; } }
  if (b.charge || !blue.length) { vx -= S.x / R * 0.35; vy -= S.y / R * 0.35; b.a += TAU * b.rps * dt; const q = 42 * TAU * b.rps; move(S, (vx * 260 + Math.cos(b.a) * q) * dt, (vy * 260 + Math.sin(b.a) * q) * dt); return; }
  const near = blue.reduce((m, e) => hyp(e.x - S.x, e.y - S.y) < hyp(m.x - S.x, m.y - S.y) ? e : m), d = hyp(near.x - S.tx, near.y - S.ty) || 1;
  vx += (near.x - S.tx) / d; vy += (near.y - S.ty) / d; const n = Math.max(1, hyp(vx, vy)); move(S, vx / n * b.speed * dt, vy / n * b.speed * dt);
}
const demoBot = () => ({ lo: 45, hi: 88, fear: 1, rps: 1.7, speed: 420, a: 0, charge: true });

// ===== そうさ =====
let S = null, D = newGame(true), bot = demoBot(), last = 0, acc = 0, clock = 0, shownResult = false, drag = null;
const keys = {};
const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
function keyMove(dt) {
  let x = 0, y = 0;
  for (const k in dirs) if (keys[k]) { x += dirs[k][0]; y += dirs[k][1]; }
  const sp = keys[' '], n = hyp(x, y);
  if (n) { const v = (sp ? 150 : 430) * dt / n; S.tx += x * v; S.ty += y * v; const d = hyp(S.tx, S.ty), m = R - PR; if (d > m) { S.tx *= m / d; S.ty *= m / d; } }
  if (sp && !S.over) { charge(S, TAU * 1.6 * dt); const a = clock * TAU * 1.6; S.tx += Math.cos(a) * 260 * dt; S.ty += Math.sin(a) * 260 * dt; }
}
cv.addEventListener('pointerdown', e => { if (!S || drag) return; e.preventDefault(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; S.path.a = null; S.path.x = S.path.y = 0; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* なくても あそべる */ } });
cv.addEventListener('pointermove', e => {
  if (!S || !drag || e.pointerId !== drag.id) return;
  e.preventDefault();
  const k = W / cv.getBoundingClientRect().width, evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const q of evs.length ? evs : [e]) { move(S, (q.clientX - drag.x) * k * 1.15, (q.clientY - drag.y) * k * 1.15); drag.x = q.clientX; drag.y = q.clientY; }
});
const endDrag = e => { if (drag && e.pointerId === drag.id) drag = null; };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag); cv.addEventListener('lostpointercapture', endDrag);
addEventListener('keydown', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!S || S.over) return;                           // 説明・結果では ボタンの ふつうの そうさ
  if (k === ' ' || dirs[k]) { e.preventDefault(); keys[k] = true; }
});
addEventListener('keyup', e => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; drag = null; });

// ===== けっか =====
const KEY = 'kasane-goma-best';
function loadBest() { try { return Number(localStorage.getItem(KEY)) || 0; } catch (e) { return 0; } }
function showResult() {
  const n = S.best.length, done = MILE.filter(m => n >= m[0]).pop(), next = MILE.find(m => n < m[0]), old = loadBest();
  $('resTitle').textContent = done ? `${done[1]}より たかい!` : 'コマ、ころんじゃった〜!';
  $('resInfo').textContent = `いちばん たかい タワー ${n}だん\nさいだい ×${Math.min(S.maxCombo, MAX_COMBO)}れんさ ・ やっつけた ${S.wins}かい`;
  $('resOshii').textContent = next ? `${next[1]}まで あと ${next[0] - n}だん!` : 'そらの てっぺんまで とどいたよ!';
  $('resBest').textContent = S.score > old ? '🎉 じこベスト こうしん!' : `じこベスト ${fmt(old)} てん`;
  if (S.score > old) try { localStorage.setItem(KEY, String(S.score)); } catch (e) { /* ほぞん できなくても OK */ }
  tx.fillStyle = '#c9698a'; tx.fillRect(0, 0, 640, 300); tx.fillStyle = '#5f8a4a'; tx.fillRect(0, 262, 640, 40);
  const show = S.best.slice(0, 120), per = Math.max(10, Math.ceil(show.length / 7)), cols = Math.ceil(show.length / per), h = Math.min(20, 190 / per);
  for (let i = 0; i < cols; i++) {
    const x = 320 + (i - (cols - 1) / 2) * 84;
    if (i === 0) drawKoma(tx, x, 282, 34, 'hitsuji', 0.4, 'happy');
    show.slice(i * per, (i + 1) * per).forEach((k, j) => drawLayer(tx, x, (i === 0 ? 228 : 280) - j * h, 29, h, k, i + j));
  }
  $('shareBtn').textContent = 'けっかを コピー';
  $('result').classList.remove('hidden'); $('result').scrollTop = 0; $('retryBtn').focus({ preventScroll: true });
  const goal = S.score, t0 = performance.now(), me = S;
  (function count() { if (S !== me) return; const k = clamp((performance.now() - t0) / 700, 0, 1); $('resScore').textContent = fmt(goal * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(count); })();
}
function start() {
  initAudio(); S = newGame(false); shownResult = false; drag = null; acc = 0; beatI = 0; beatAt = 0;
  for (const k in keys) keys[k] = false;
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
}
$('startBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);
$('muteBtn').addEventListener('click', () => { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔊'; $('muteBtn').setAttribute('aria-label', muted ? '音を出す' : '音を消す'); if (out) out.gain.value = muted ? 0 : 0.8; $('muteBtn').blur(); });
$('shareBtn').addEventListener('click', async () => {
  const E = { nezu: '🐭', kaeru: '🐸', tora: '🐯', oni: '👹', daruma: '🔴' };
  const s = `ぐるぐるドーン!ひつじのかさねゴマ\n🐑${S.best.slice(0, 12).map(k => E[k]).join('')}${S.best.length > 12 ? '…' : ''}\n🗼${S.best.length}だん 💥×${Math.min(S.maxCombo, MAX_COMBO)}れんさ\n⭐${fmt(S.score)}てん`;
  let ok = false;
  try { await navigator.clipboard.writeText(s); ok = true; } catch (e) {
    const t = document.createElement('textarea'); t.value = s; document.body.appendChild(t); t.select();
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; } t.remove();
  }
  $('shareBtn').textContent = ok ? 'コピーしたよ!' : 'コピー できなかった';
});

// ===== ループ =====
const DT = 1 / 60;
function frame(ms) {
  const dt = Math.min(0.1, (ms - last) / 1000 || 0); last = ms; clock += dt; acc += dt;
  while (acc >= DT) {
    acc -= DT;
    if (S) { keyMove(DT); step(S, DT); }
    else { autoPlay(D, DT, bot); step(D, DT); if (D.t > 24 || D.overT > 1) { D = newGame(true); bot = demoBot(); } }
  }
  if (S) { render(cx, S, clock); if (S.over && S.overT > 0.9 && !shownResult) { shownResult = true; showResult(); } }
  else { render(cx, D, clock); dx.save(); dx.scale(0.75, 0.75); dx.translate(0, -400); render(dx, D, clock); dx.restore(); }
  music(S);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
