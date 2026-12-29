(() => {
'use strict';
// ===== 定数 =====
const W = 720, H = 1200;
const INK = '#1a1f45', PAPER = '#fff6e0', RED = '#e23b2e', GOLD = '#f6b93b', NIN = '#7b5cc4';
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const STEP = 1 / 240;                 // 物理の1コマ
const TIME = 90;                      // 初日の出までの びょう数
const HAND = { x: 372, y: 1074 };     // たぬきの手(糸のねもと)
const KY0 = 120, KY1 = 1000;          // 凧が うごける高さ
const SHARP_V = 850;                  // これより はやいと 糸が「刀」になる
const COMBO_GAP = 0.42;               // つぎの糸を きるまでの ゆうよ
const TAIL_MAX = 30, TAIL_GAP = 24, TAIL_PT = 500;
const COLORS = ['#e23b2e', '#f6b93b', '#3fa7d6', '#59b36a', '#f08bb0'];
const RANKS = [
  [0, 'みならい たこあげ'], [8000, 'いとさばき じょうず'], [20000, 'まちいちばんの けんか凧'],
  [45000, 'おおぞらの さむらい'], [90000, 'でんせつの たぬき'], [150000, 'ふじさんも きれそう!'],
];
const SKY = [                         // 夕やけ → 夜 → 初日の出
  [0, [58, 74, 154], [255, 154, 90]], [0.3, [24, 30, 82], [92, 72, 150]],
  [0.72, [18, 24, 72], [70, 66, 146]], [1, [92, 128, 206], [255, 206, 120]],
];

const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d'), dcv = $('demo'), dx = dcv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toLocaleString('ja-JP');

// ===== 音(Web Audio で自作) =====
let ac = null, out = null, muted = false, noiseBuf = null, beatAt = 0, beatI = 0;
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
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
}
const SCALE = [0, 2, 5, 7, 9];         // 和風の5音
const deg = i => 293.66 * Math.pow(2, (SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);
const pluck = (i, vol, delay = 0) => { tone(deg(i), deg(i) * 0.995, 0.24, vol, 'triangle', delay); tone(deg(i + 5), deg(i + 5), 0.07, vol * 0.4, 'square', delay); };
const taiko = (vol, delay = 0) => tone(150, 48, 0.2, vol, 'sine', delay);
const TUNE = [0, -9, 2, 3, 4, -9, 3, 2, 0, -9, -1, 0, 2, -9, -9, -9, 4, -9, 5, 4, 3, -9, 2, 3, 2, 0, -1, -9, 0, -9, -9, -9];
const sfx = {
  whoosh() { noise(700, 2600, 0.16, 0.22); },
  cut(n) { noise(5200, 2400, 0.07, 0.4); pluck(Math.min(n, 16), 0.3); },
  bank(n) { taiko(0.9); if (n >= 5) { taiko(0.8, 0.12); [0, 2, 4, 5, 7].forEach((d, i) => pluck(d + 3, 0.22, i * 0.05)); } },
  crow() { tone(620, 380, 0.16, 0.16, 'sawtooth'); tone(600, 350, 0.2, 0.16, 'sawtooth', 0.2); },
  hit() { tone(700, 90, 0.4, 0.35, 'sawtooth'); noise(1800, 300, 0.25, 0.6); },
  snip() { noise(6500, 4000, 0.05, 0.4); tone(900, 300, 0.2, 0.15, 'square'); },
  join() { pluck(9, 0.07); },
  big() { taiko(1); taiko(1, 0.2); taiko(1, 0.4); },
  win() { [0, 2, 3, 5, 7, 8, 10].forEach((d, i) => pluck(d, 0.3, i * 0.1)); taiko(1, 0.7); },
  lose() { [5, 3, 2, 0].forEach((d, i) => pluck(d, 0.26, i * 0.17)); },
};
const snd = (S, k, ...a) => { if (!S.demo) sfx[k](...a); };
function music(S) {
  if (!ac || muted || S.over) return;
  const t = ac.currentTime;
  if (beatAt < t - 0.3) beatAt = t + 0.05;
  if (t + 0.06 < beatAt) return;
  const n = TUNE[beatI % TUNE.length], d = Math.max(0, beatAt - t);
  if (n > -9) pluck(n - 5, 0.1, d);
  if (beatI % 4 === 0) taiko(0.32, d);
  if (beatI % 8 === 6) taiko(0.2, d);
  beatI++; beatAt += lerp(0.21, 0.15, clamp(S.t / TIME, 0, 1));
}

// ===== ゲームの状態(説明画面のデモも同じしくみで動く) =====
function newState(demo) {
  const S = {
    demo, t: 0, time: 0, kx: 360, ky: 560, tx: 360, ty: 560, vx: 0, vy: 0, spd: 0, sharp: 0, bow: 0,
    line: [], tail: [], foes: [], crows: [], fly: [], fall: [], parts: [], pops: [], cuts: [],
    nextWave: 0.5, wave: 0, nextCrow: demo ? 6 : 12, crowN: 0, nextBig: 34,
    score: 0, shown: 0, combo: 0, comboT: 0, comboX: 360, comboY: 500, best: 0, total: 0, escaped: 0, snipped: 0,
    life: 3, inv: 0, shake: 0, flash: 0, slow: 0, over: false, win: false, overT: 0, slowHint: 0, bonus: 0,
  };
  for (let i = 0; i < 3; i++) addTail(S, COLORS[i]);
  buildLine(S);
  return S;
}
function addTail(S, c) {
  if (S.tail.length >= TAIL_MAX) return;
  const p = S.tail[S.tail.length - 1] || { x: S.kx, y: S.ky + 30 };
  S.tail.push({ x: p.x, y: p.y + 6, px: p.x, py: p.y + 6, c, pop: 0 });
}
function pop(S, x, y, text, size, color, life = 0.9) {
  S.pops.push({ x: clamp(x, 130, W - 130), y, text, size, color, life, t: 0 });
  if (S.pops.length > 8) S.pops.shift();
}
function burst(S, x, y, n, color, pow) {
  for (let i = 0; i < n && S.parts.length < 170; i++) {
    const a = rnd(0, 6.28), v = rnd(0.2, 1) * pow;
    S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(4, 9), c: color, t: 0, life: rnd(0.35, 0.8), a: rnd(0, 6) });
  }
}
// 手から凧までの糸(うごきと はんたいに たわむ)
function buildLine(S) {
  const N = 10, mx = (HAND.x + S.kx) / 2 - S.bow, my = (HAND.y + S.ky) / 2 + 18;
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t, p = S.line[i] || (S.line[i] = { x: 0, y: 0 });
    p.x = u * u * HAND.x + 2 * u * t * mx + t * t * S.kx;
    p.y = u * u * HAND.y + 2 * u * t * my + t * t * S.ky;
  }
}
// 点と線分のきょり^2
function ptSeg(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - a.x) * dx + (py - a.y) * dy) / l, 0, 1) : 0;
  const x = a.x + dx * t - px, y = a.y + dy * t - py;
  return x * x + y * y;
}
function segHit(a, b, c, d, r2) {
  const s = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) return true;
  return ptSeg(a.x, a.y, c, d) < r2 || ptSeg(b.x, b.y, c, d) < r2 || ptSeg(c.x, c.y, a, b) < r2 || ptSeg(d.x, d.y, a, b) < r2;
}
function touches(S, f) {
  const a = f.top, b = f.bot, L = S.line, T = S.tail, r2 = 150;
  for (let i = 1; i < L.length; i++) if (segHit(L[i - 1], L[i], a, b, r2)) return true;
  let p = { x: S.kx, y: S.ky };
  for (const q of T) { if (segHit(p, q, a, b, r2)) return true; p = q; }
  return false;
}

// ===== 出現 =====
function addFoe(S, x, y, delay, big) {
  const side = Math.random() < 0.5 ? -1 : 1;
  S.foes.push({ hx: x, hy: y, x, y: -300, sx: x + side * 380, sy: y - 260, len: big ? 330 : rnd(150, 200), t: -delay, stay: big ? 12 : lerp(8, 6, clamp(S.t / 60, 0, 1)),
    ph: rnd(0, 6), hp: big ? 8 : 1, hp0: big ? 8 : 1, big: !!big, lock: false, top: { x, y: -300 }, bot: { x, y: -200 }, hitT: 9 });
}
function spawnWave(S) {
  const k = S.wave++, room = 15 - S.foes.length;
  const n = Math.min(room, k < 2 ? 3 : Math.floor(clamp(3 + S.t / 22 + rnd(-0.6, 1.4), 2, 7)));
  if (n <= 0) return;
  const type = k === 0 ? 0 : Math.floor(rnd(0, 4)), y0 = k === 0 ? 470 : rnd(170, 520), dir = Math.random() < 0.5 ? -1 : 1;
  const gap = Math.min(110, 540 / n), x0 = k === 0 ? 360 : rnd(80 + gap * (n - 1) / 2, 640 - gap * (n - 1) / 2);
  for (let i = 0; i < n; i++) {
    const u = i - (n - 1) / 2;
    let x = x0 + u * gap, y = y0;
    if (type === 1) y += u * dir * 45;                  // ななめ
    else if (type === 2) y += Math.abs(u) * 45;         // やまがた
    else if (type === 3) { x = rnd(70, 650); y = rnd(160, 490); }
    addFoe(S, x, clamp(y, 150, 500), i * 0.1);
  }
}
function spawnCrow(S) {
  S.crowN++;                                             // いまの 凧の高さより すこし下(=糸)を ねらってくる
  const first = S.crowN === 1, dir = Math.random() < 0.5 ? 1 : -1, p = clamp(S.t / TIME, 0, 1);
  S.crows.push({ dir, x: dir > 0 ? -60 : W + 60, y: first ? 430 : clamp(S.ky + rnd(50, 230), 260, 790), v: first ? 210 : lerp(230, 430, p) * rnd(0.85, 1.15), warn: first ? 1.8 : 1.25, t: rnd(0, 5), done: false });
  snd(S, 'crow');
  if (first && !S.demo) pop(S, 360, 800, 'カラスだ!下へ にげろ!', 46, '#fff', 2.4);
}

// ===== きる! =====
function cutFoe(S, f) {
  f.hp--; f.hitT = 0; f.lock = true;
  const cxp = lerp(f.top.x, f.bot.x, 0.5), cyp = lerp(f.top.y, f.bot.y, 0.5);
  S.combo++; S.comboT = COMBO_GAP; S.comboX = cxp; S.comboY = cyp; S.total++;
  S.cutAt = S.time; snd(S, 'cut', S.combo);
  S.cuts.push({ x: cxp, y: cyp, t: 0, a: rnd(-0.5, 0.5) });
  burst(S, cxp, cyp, 6, '#fffbe0', 330);
  S.shake = Math.max(S.shake, 4 + Math.min(S.combo, 10));
  if (S.combo === 6 || S.combo === 12) S.slow = 0.28;
  if (f.hp > 0) return;
  const c = COLORS[Math.floor(rnd(0, COLORS.length))];
  for (let i = 0; i < (f.big ? 5 : 1); i++) S.fly.push({ x: f.top.x, y: f.top.y, sx: f.top.x + rnd(-60, 60), sy: f.top.y - rnd(60, 130), t: -i * 0.08, c: f.big ? COLORS[i] : c });
  S.fall.push({ kind: 'mouse', x: f.bot.x, y: f.bot.y, vx: rnd(-60, 60), vy: -260, a: 0, va: rnd(-5, 5), t: 0, big: f.big });
  if (f.big) { burst(S, f.top.x, f.top.y, 40, GOLD, 700); S.flash = 0.5; S.shake = 24; pop(S, 360, 330, 'おお凧 げきは!', 66, GOLD, 1.4); }
  f.dead = true;
}
function bank(S) {
  const n = S.combo, p = 100 * n * n;
  S.score += p; S.combo = 0; S.best = Math.max(S.best, n);
  if (n >= 3) {
    const word = n >= 12 ? 'てんか むてき!!' : n >= 8 ? 'ズバババッ!!' : n >= 5 ? 'ズババッ!' : 'ズバッ!';
    pop(S, S.comboX, S.comboY - 60, word, clamp(54 + n * 4, 0, 92), n >= 8 ? GOLD : '#fff', 1.2);
    pop(S, S.comboX, S.comboY + 26, n + 'れんぎり +' + fmt(p), clamp(38 + n * 1.5, 0, 56), '#ffe08a', 1.2);
    S.flash = Math.max(S.flash, Math.min(0.5, n * 0.035)); S.shake = Math.max(S.shake, Math.min(26, n * 2.2));
    snd(S, 'bank', n);
  } else pop(S, S.comboX, S.comboY, '+' + fmt(p), 36, '#fff', 0.7);
}
function crowHits(S, c) {
  const T = S.tail, L = S.line;
  for (let i = 0; i < T.length; i++) {                   // しっぽの凧は そこから先を もっていかれる
    const dx = T[i].x - c.x, dy = T[i].y - c.y;
    if (dx * dx + dy * dy < 40 * 40) {
      const lost = T.splice(i);
      S.snipped += lost.length;
      lost.forEach(k => S.fall.push({ kind: 'kite', x: k.x, y: k.y, vx: rnd(-120, 120) + c.dir * 80, vy: rnd(-260, -60), a: 0, va: rnd(-6, 6), t: 0, c: k.c }));
      pop(S, c.x, c.y - 50, 'チョキン! -' + lost.length + 'まい', 42, '#bcd3ff'); snd(S, 'snip');
      break;
    }
  }
  if (S.inv > 0) return;
  let hit = (S.kx - c.x) ** 2 + (S.ky - c.y) ** 2 < 52 * 52;
  for (let i = 1; i < L.length && !hit; i++) hit = ptSeg(c.x, c.y, L[i - 1], L[i]) < 24 * 24;
  if (!hit) return;
  S.life--; S.inv = 1.8; S.shake = 26; S.flash = 0.4; S.slow = 0.2; c.done = true;
  burst(S, c.x, c.y, 18, '#2b2f55', 420); snd(S, 'hit');
  pop(S, c.x, c.y - 40, 'いとが きれそう!', 54, '#ff9d8a', 1.2);
  if (S.life <= 0) finish(S, false);
}
function finish(S, win) {
  if (S.over) return;
  if (S.combo) bank(S);
  S.over = true; S.win = win; S.overT = 0;
  if (win) {
    S.bonus = S.tail.length * TAIL_PT; S.score += S.bonus; S.flash = 0.8;
    pop(S, 360, 420, 'はつひので!', 96, '#fff', 2.6); pop(S, 360, 520, 'れんだこ ' + S.tail.length + 'まい +' + fmt(S.bonus), 44, '#fff', 2.6);
  } else pop(S, 360, 480, 'ぷっつん!', 100, '#fff', 2.2);
  snd(S, win ? 'win' : 'lose');
}

// ===== 1コマ =====
function step(S, h) {
  S.time += h;
  if (!S.over) S.t += h; else S.overT += h;
  // 凧
  const lost = S.over && !S.win;
  if (S.over) { S.tx = S.win ? 360 + Math.sin(S.time * 2) * 120 : S.kx + 200; S.ty = S.win ? 300 : -400; }
  const k = 1 - Math.exp(-(S.over ? 2 : 17) * h), ox = S.kx, oy = S.ky;
  S.kx += (S.tx - S.kx) * k; S.ky += (S.ty - S.ky) * k;
  S.vx = (S.kx - ox) / h; S.vy = (S.ky - oy) / h;
  S.spd = lerp(S.spd, Math.hypot(S.vx, S.vy), 1 - Math.exp(-40 * h));
  S.bow = lerp(S.bow, clamp(S.vx * 0.05, -90, 90), 1 - Math.exp(-12 * h));
  S.sharp -= h;
  if (S.spd > SHARP_V && !S.over) { if (S.sharp <= 0) snd(S, 'whoosh'); S.sharp = 0.14; }
  if (!lost) buildLine(S);
  // しっぽ(れんだこ)
  let p = { x: S.kx, y: S.ky + 22 };
  const damp = Math.exp(-3.2 * h);
  for (let i = 0; i < S.tail.length; i++) {
    const q = S.tail[i], gx = Math.sin(S.time * 2.2 + i * 0.35) * 160, nx = q.x + (q.x - q.px) * damp + gx * h * h, ny = q.y + (q.y - q.py) * damp + 700 * h * h;
    q.px = q.x; q.py = q.y; q.x = nx; q.y = ny; q.pop += h;
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d > TAIL_GAP) { q.x = p.x + dx / d * TAIL_GAP; q.y = p.y + dy / d * TAIL_GAP; }
    if (q.y > 1130) q.y = 1130;
    p = q;
  }
  // あいて
  for (const f of S.foes) {
    f.t += h; f.hitT += h;
    if (f.t < 0) continue;
    const inn = ease(f.t / 0.9), leave = Math.max(0, f.t - 0.9 - f.stay);
    const sway = Math.sin(S.time * 1.7 + f.ph);
    f.x = lerp(f.sx, f.hx, inn) + sway * 12; f.y = lerp(f.sy, f.hy, inn) + Math.cos(S.time * 1.3 + f.ph) * 9 - leave * leave * 700;
    f.top.x = f.x; f.top.y = f.y; f.bot.x = f.x + Math.sin(S.time * 2.3 + f.ph) * 18; f.bot.y = f.y + f.len;
    if (f.bot.y < -60 && leave > 0) { f.dead = true; if (!S.over) S.escaped++; continue; }
    if (S.over || f.t < 0.45) continue;
    const hit = touches(S, f);
    if (!hit) f.lock = false;
    else if (S.sharp > 0) { if (!f.lock) cutFoe(S, f); }
    else if (S.t > 3 && S.slowHint < 3 && S.time > (S.hintAt || 0) && S.time - (S.cutAt || 0) > 1.5 && S.spd > 120) { S.hintAt = S.time + 5; S.slowHint++; if (!S.demo) pop(S, f.bot.x, f.bot.y, 'もっと はやく ふって!', 40, '#fff', 1.1); }
  }
  S.foes = S.foes.filter(f => !f.dead);
  if (S.combo && !S.over) { S.comboT -= h; if (S.comboT <= 0) bank(S); }
  // カラス
  for (const c of S.crows) {
    c.t += h;
    if (c.warn > 0) { c.warn -= h; continue; }
    c.x += c.dir * c.v * h * (c.done ? 1.7 : 1); if (c.done) c.y -= 330 * h;
    if (!c.done && !S.over) crowHits(S, c);
  }
  S.crows = S.crows.filter(c => c.x > -100 && c.x < W + 100);
  S.inv -= h;
  // とりこんだ凧
  for (const f of S.fly) {
    f.t += h * 1.9; if (f.t < 0) continue;
    const e = S.tail[S.tail.length - 1] || { x: S.kx, y: S.ky }, u = clamp(f.t, 0, 1), w = 1 - u;
    f.x = w * w * f.x + 2 * w * u * f.sx + u * u * e.x; f.y = w * w * f.y + 2 * w * u * f.sy + u * u * e.y;
    if (u >= 1 && !f.dead) { f.dead = true; if (!lost) { addTail(S, f.c); snd(S, 'join'); } }
  }
  S.fly = S.fly.filter(f => !f.dead);
  if (S.over) return;
  // 進行
  S.nextWave -= h;
  if (S.nextWave <= 0 || (!S.foes.length && S.nextWave > 0.5 && S.wave > 0)) { if (S.nextWave > 0.5) S.nextWave = 0.5; else { spawnWave(S); S.nextWave = lerp(3.1, 2.1, clamp(S.t / 70, 0, 1)); } }
  S.nextCrow -= h;
  if (S.nextCrow <= 0 && S.t < TIME - 3) { spawnCrow(S); S.nextCrow = lerp(6.5, 2.3, clamp((S.t - 12) / 65, 0, 1)) * rnd(0.8, 1.2); }
  S.nextBig -= h;
  if (S.nextBig <= 0 && S.t < TIME - 10) { S.nextBig = 30; addFoe(S, rnd(220, 500), 230, 0, true); snd(S, 'big'); if (!S.demo) pop(S, 360, 330, 'おお凧 あらわる! ビュンビュン ふれ!', 36, GOLD, 2); }
  if (S.t >= TIME && !S.demo) finish(S, true);
}
// 見た目だけの うごき
function fx(S, dt) {
  S.shake *= Math.exp(-9 * dt); S.flash = Math.max(0, S.flash - dt * 1.6);
  S.shown = Math.abs(S.score - S.shown) < 3 ? S.score : lerp(S.shown, S.score, 1 - Math.exp(-7 * dt));
  for (const p of S.parts) { p.t += dt; p.vy += 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += dt * 6; }
  S.parts = S.parts.filter(p => p.t < p.life);
  for (const p of S.pops) p.t += dt; S.pops = S.pops.filter(p => p.t < p.life);
  for (const p of S.cuts) p.t += dt; S.cuts = S.cuts.filter(p => p.t < 0.22);
  for (const f of S.fall) {
    f.t += dt; f.vy += 700 * dt;
    if (f.kind === 'mouse' && f.t > 0.7) { f.vy = Math.min(f.vy, 150); f.a *= Math.exp(-6 * dt); } else { f.vy = Math.min(f.vy, 260); f.a += f.va * dt; }
    f.x += (f.vx + Math.sin(f.t * 4) * 40) * dt; f.y += f.vy * dt;
  }
  S.fall = S.fall.filter(f => f.y < H + 80);
}
function update(S, dt) {
  let sim = dt;
  if (S.slow > 0) { S.slow -= dt; sim *= 0.3; }
  S.acc = (S.acc || 0) + sim;
  while (S.acc >= STEP) { step(S, STEP); S.acc -= STEP; }
  fx(S, dt);
}

// ===== 絵 =====
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
function poly(c, pts, fill, stroke, lw) {
  c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.lineWidth = lw || 4; c.strokeStyle = stroke; c.stroke(); }
}
function dot(c, x, y, r, fill, ry) { c.beginPath(); c.ellipse(x, y, r, ry || r, 0, 0, 7); c.fillStyle = fill; c.fill(); }
function text(c, s, x, y, size, fill, line = INK, lw = 0.2) {
  c.font = `900 ${size}px ${FONT}`; c.lineJoin = 'round'; c.lineWidth = size * lw; c.strokeStyle = line; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
function drawSky(c, S) {
  const p = S.over && S.win ? 1 : clamp(S.t / TIME, 0, 1);
  let i = 0; while (i < SKY.length - 2 && p > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1], u = clamp((p - a[0]) / (b[0] - a[0]), 0, 1);
  const g = c.createLinearGradient(0, 0, 0, 1000);
  g.addColorStop(0, mix(a[1], b[1], u)); g.addColorStop(1, mix(a[2], b[2], u));
  c.fillStyle = g; c.fillRect(-40, -40, W + 80, H + 80);
  const night = clamp(Math.min(p / 0.25, (1 - p) / 0.2), 0, 1);
  if (night > 0) {
    for (let k = 0; k < 40; k++) { c.globalAlpha = night * (0.45 + 0.4 * Math.sin(S.time * 2 + k * 1.7)); dot(c, (k * 197) % 720, (k * 131) % 640, 1.5 + k % 3, '#fff'); }
    c.globalAlpha = night; dot(c, 590, 220, 44, '#ffeeb8'); c.globalAlpha = 1;
  }
  const rise = S.over && S.win ? 1 + ease(S.overT / 1.5) : clamp((p - 0.86) / 0.14, 0, 1);   // 初日の出
  if (rise > 0) {
    const sy = 880 - rise * 150;
    c.save(); c.translate(360, sy); c.rotate(S.time * 0.1); c.globalAlpha = 0.16 * Math.min(1, rise);
    for (let k = 0; k < 12; k++) { c.rotate(Math.PI / 6); poly(c, [[0, 0], [-90, -900], [90, -900]], '#fff3b0'); }
    c.restore(); dot(c, 360, sy, 78, '#ff6b3d'); dot(c, 360, sy, 64, '#ff8b4d');
  }
  for (let k = 0; k < 4; k++) {                          // くも
    const x = ((k * 260 + S.time * (10 + k * 5)) % 960) - 120, y = 260 + k * 135;
    c.globalAlpha = 0.17; dot(c, x, y, 80, '#fff', 20); dot(c, x + 45, y - 16, 50, '#fff', 22); c.globalAlpha = 1;
  }
  poly(c, [[40, 960], [270, 742], [300, 728], [420, 728], [450, 742], [680, 960]], mix([84, 92, 160], [120, 110, 170], p));
  poly(c, [[222, 788], [270, 742], [300, 728], [420, 728], [450, 742], [498, 788], [452, 776], [420, 812], [380, 780], [340, 816], [300, 780], [262, 802]], '#fff');
  c.fillStyle = '#3a4480'; c.beginPath(); c.moveTo(-40, 960); c.quadraticCurveTo(160, 860, 380, 945); c.quadraticCurveTo(560, 880, 760, 950); c.lineTo(760, 1240); c.lineTo(-40, 1240); c.fill();
  for (let k = 0; k < 6; k++) {                          // むらの家
    const x = 40 + k * 128 + (k % 2) * 16, y = 985 + (k % 3) * 14;
    c.fillStyle = '#2a3168'; c.fillRect(x - 28, y, 56, 44); c.fillStyle = '#ffd56b'; c.fillRect(x - 11, y + 13, 22, 17);
    poly(c, [[x - 44, y + 6], [x, y - 34], [x + 44, y + 6]], '#f3f6ff');
  }
  c.fillStyle = '#eef3ff'; c.beginPath(); c.moveTo(-40, 1100); c.quadraticCurveTo(360, 1050, 760, 1100); c.lineTo(760, 1240); c.lineTo(-40, 1240); c.fill();
  c.fillStyle = '#d2dcf7'; c.beginPath(); c.moveTo(-40, 1160); c.quadraticCurveTo(300, 1110, 760, 1170); c.lineTo(760, 1240); c.lineTo(-40, 1240); c.fill();
}
function drawTanuki(c, S) {
  const pull = clamp(S.vx * 0.0001, -0.09, 0.09), b = Math.sin(S.time * 4) * 2, hurt = S.inv > 0.9 || (S.over && !S.win), joy = S.combo >= 3 || S.win;
  c.save(); c.translate(330, 1168); c.rotate(pull); c.lineJoin = c.lineCap = 'round';
  c.save(); c.translate(-46, -26); c.rotate(-0.5 + Math.sin(S.time * 5) * 0.12); dot(c, -26, 0, 36, INK, 23); dot(c, -26, 0, 31, '#a06a3c', 18); dot(c, -46, 0, 12, '#5a3a22', 13); c.restore();
  dot(c, 0, -34, 49, INK, 45); dot(c, 0, -34, 44, '#a06a3c', 40);
  c.save(); c.beginPath(); c.ellipse(0, -34, 44, 40, 0, 0, 7); c.clip(); c.fillStyle = RED; c.fillRect(-60, -66, 34, 80); c.fillRect(26, -66, 34, 80); c.restore();
  dot(c, 0, -28, 25, PAPER, 27);
  c.strokeStyle = INK; c.lineWidth = 24; c.beginPath(); c.moveTo(24, -58); c.lineTo(42, -92); c.moveTo(-26, -56); c.lineTo(26, -84); c.stroke();
  c.strokeStyle = RED; c.lineWidth = 15; c.stroke();
  c.translate(0, -108 + b);                              // あたま
  for (const s of [-1, 1]) { dot(c, s * 38, -36, 18, INK); dot(c, s * 38, -36, 13, '#5a3a22'); }
  dot(c, 0, 0, 57, INK, 47); dot(c, 0, 0, 52, '#b87a48', 42);
  dot(c, 0, 16, 30, PAPER, 22);
  for (const s of [-1, 1]) { dot(c, s * 24, -2, 18, '#5a3a22', 14); }
  if (hurt || joy) {
    c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath();
    for (const s of [-1, 1]) { if (joy && !hurt) { c.moveTo(s * 24 - 9, 1); c.quadraticCurveTo(s * 24, -13, s * 24 + 9, 1); } else { c.moveTo(s * 24 - 7, -9); c.lineTo(s * 24 + 7, 5); c.moveTo(s * 24 + 7, -9); c.lineTo(s * 24 - 7, 5); } }
    c.stroke();
  } else { const lx = clamp((S.kx - 360) / 70, -4, 4); for (const s of [-1, 1]) { dot(c, s * 24, -3, 10, '#fff'); dot(c, s * 24 + lx, -7, 6, INK); } }
  dot(c, 0, 9, 8, INK, 6);
  c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(0, 17, 9, 0.2, 2.9); c.stroke();
  c.strokeStyle = PAPER; c.lineWidth = 11; c.beginPath(); c.moveTo(-46, -24); c.quadraticCurveTo(0, -42, 46, -24); c.stroke();   // はちまき
  dot(c, 0, -33, 7, RED);
  c.restore();
  dot(c, HAND.x, HAND.y, 15, INK); dot(c, HAND.x, HAND.y, 10, GOLD);
}
function drawKite(c, S) {                                // しゅやくの だるま凧
  const a = clamp(S.vx * 0.00035, -0.6, 0.6), hot = S.sharp > 0;
  c.save(); c.translate(S.kx, S.ky); c.rotate(a + Math.sin(S.time * 3) * 0.05);
  c.lineJoin = 'round';
  c.fillStyle = PAPER; c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.roundRect(-46, -56, 92, 108, 12); c.fill(); c.stroke();
  dot(c, 0, 0, 40, RED, 46); dot(c, 0, 0, 29, '#ffe3c2', 27);
  c.strokeStyle = INK; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); for (const s of [-1, 1]) { c.moveTo(s * 5, -13); c.lineTo(s * 22, hot ? -25 : -20); } c.stroke();
  for (const s of [-1, 1]) { dot(c, s * 12, -3, 9, '#fff'); dot(c, s * 12, -3, hot ? 6 : 4.5, INK); }
  c.lineWidth = 4; c.beginPath(); hot ? c.ellipse(0, 14, 7, 6, 0, 0, 7) : c.arc(0, 10, 7, 0.3, 2.8); c.stroke();
  c.strokeStyle = GOLD; c.lineWidth = 4; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(s * 10, 32); c.quadraticCurveTo(s * 18, 40, s * 26, 30); } c.stroke();
  c.restore();
}
function miniKite(c, x, y, a, col, s = 1) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
  poly(c, [[0, -19], [16, 0], [0, 19], [-16, 0]], col, INK, 4);
  dot(c, -5, -2, 3, '#fff'); dot(c, 5, -2, 3, '#fff'); dot(c, -5, -2, 1.6, INK); dot(c, 5, -2, 1.6, INK); c.restore();
}
function drawString(c, S) {
  const L = S.line, T = S.tail, hot = S.sharp > 0 && !S.over, gone = S.over && !S.win;
  const path = () => {
    c.beginPath();
    if (!gone) { L.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); } else c.moveTo(S.kx, S.ky);
    T.forEach(p => c.lineTo(p.x, p.y));
  };
  c.lineJoin = c.lineCap = 'round';
  if (hot) { path(); c.strokeStyle = 'rgba(255,214,90,.4)'; c.lineWidth = 26; c.stroke(); c.strokeStyle = '#ffd24a'; c.lineWidth = 12; c.stroke(); }
  path(); c.strokeStyle = INK; c.lineWidth = hot ? 0.1 : 7; c.stroke();
  c.strokeStyle = S.inv > 0 && Math.sin(S.time * 40) > 0 ? '#ff6a5a' : '#fff'; c.lineWidth = hot ? 6 : 3.5; c.stroke();
  for (let i = T.length - 1; i >= 0; i--) {
    const q = T[i], p = i ? T[i - 1] : { x: S.kx, y: S.ky };
    miniKite(c, q.x, q.y, Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2, q.c, 1 + 0.7 * Math.max(0, 1 - q.pop * 4));
  }
}
function drawMouse(c, x, y, s, t, para) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = 'round';
  if (para) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(-26, -46); c.lineTo(0, -8); c.lineTo(26, -46); c.stroke(); c.beginPath(); c.arc(0, -46, 32, Math.PI, 0); c.closePath(); c.fillStyle = PAPER; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke(); dot(c, 0, -60, 8, RED); }
  c.strokeStyle = '#f0a8b8'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 24); c.quadraticCurveTo(18, 34, 14 + Math.sin(t * 6) * 6, 46); c.stroke();
  dot(c, 0, 14, 15, INK, 17); dot(c, 0, 14, 11, '#4d4a86', 13);
  for (const k of [-1, 1]) { dot(c, k * 14, -13, 11, INK); dot(c, k * 14, -13, 7, '#f0a8b8'); }
  dot(c, 0, -2, 20, INK, 17); dot(c, 0, -2, 16, '#4d4a86', 13); dot(c, 0, -2, 14, '#ffe3c2', 6);
  dot(c, -6, -2, 3, INK); dot(c, 6, -2, 3, INK); c.restore();
}
function drawFoe(c, S, f) {
  if (f.t < 0) return;
  const s = f.big ? 2.3 : 1, going = f.t - 0.9 - f.stay + 1.6 > 0, jig = f.hitT < 0.2 ? Math.sin(f.hitT * 90) * 8 : 0;
  c.lineCap = 'round';
  const strands = f.big ? f.hp : 1;
  for (let i = 0; i < strands; i++) {
    const o = (i - (strands - 1) / 2) * 8;
    c.beginPath(); c.moveTo(f.top.x + o, f.top.y); c.quadraticCurveTo((f.top.x + f.bot.x) / 2 + 8 + o, (f.top.y + f.bot.y) / 2, f.bot.x + o * 0.5, f.bot.y);
    c.strokeStyle = INK; c.lineWidth = 8; c.stroke(); c.strokeStyle = f.big ? GOLD : '#ff9ee0'; c.lineWidth = 4; c.stroke();
  }
  drawMouse(c, f.bot.x, f.bot.y + 12 * s, f.big ? 1.7 : 1, S.time);
  c.save(); c.translate(f.top.x + jig, f.top.y); c.rotate(Math.sin(S.time * 1.7 + f.ph) * 0.12); c.scale(s, s);
  if (going && Math.sin(S.time * 22) > 0.2) c.globalAlpha = 0.5;
  poly(c, [[-14, 24], [-22, 50], [-8, 40]], '#5a3fa0', INK, 3); poly(c, [[14, 24], [22, 50], [8, 40]], '#5a3fa0', INK, 3);
  poly(c, [[-30, -32], [30, -32], [36, 4], [0, 34], [-36, 4]], f.big ? RED : NIN, INK, 5);
  c.fillStyle = '#ffe3c2'; c.beginPath(); c.roundRect(-25, -15, 50, 17, 8); c.fill();
  for (const k of [-1, 1]) { dot(c, k * 10, -7, 5, INK); c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(k * 4, -14); c.lineTo(k * 19, -21); c.stroke(); }
  if (f.big) for (const k of [-1, 1]) poly(c, [[k * 10, -32], [k * 20, -52], [k * 26, -32]], GOLD, INK, 3);
  c.restore();
}
function drawCrow(c, S, k) {
  if (k.warn > 0) {
    c.save(); c.globalAlpha = 0.45 + 0.3 * Math.sin(S.time * 18); c.setLineDash([22, 18]); c.lineDashOffset = -S.time * 160 * k.dir; c.strokeStyle = '#ff6a5a'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, k.y); c.lineTo(W, k.y); c.stroke(); c.restore();
    const x = k.dir > 0 ? 46 : W - 46; dot(c, x, k.y, 34, '#fff'); dot(c, x, k.y, 29, RED); text(c, '!', x, k.y + 2, 42, '#fff', RED, 0);
    return;
  }
  const w = Math.sin(k.t * 13) * 28, snip = 0.12 + Math.abs(Math.sin(k.t * 9)) * 0.35;
  c.save(); c.translate(k.x, k.y); c.scale(k.dir * 1.15, 1.15); c.lineJoin = 'round';
  c.shadowColor = '#fff'; c.shadowBlur = 0;
  poly(c, [[-30, 4], [-62, -8], [-58, 14]], '#23264a', '#fff', 5);
  poly(c, [[-16, -6], [-34, -28 - w], [14, -4]], '#383d70', '#fff', 5);
  dot(c, 0, 2, 37, '#fff', 25); dot(c, 0, 2, 33, '#23264a', 21); dot(c, 24, -10, 21, '#fff', 20); dot(c, 24, -10, 17, '#23264a', 16);
  poly(c, [[-14, 0], [-36, -22 - w * 0.9], [12, 2]], '#383d70');
  for (const s of [-1, 1]) { c.save(); c.translate(38, -6); c.rotate(s * snip); poly(c, [[0, -5], [38, 0], [0, 5]], '#dfe6f5', INK, 3); c.restore(); }   // はさみの くちばし
  dot(c, 28, -14, 7, '#fff'); dot(c, 30, -13, 4, RED);
  c.strokeStyle = '#23264a'; c.lineWidth = 4; c.beginPath(); c.moveTo(20, -23); c.lineTo(35, -18); c.stroke();
  c.restore();
}
function draw(c, S, hud) {
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.translate(rnd(-1, 1) * S.shake, rnd(-1, 1) * S.shake);
  drawSky(c, S);
  S.foes.forEach(f => drawFoe(c, S, f));
  for (const f of S.fall) f.kind === 'mouse' ? (c.save(), c.translate(f.x, f.y), c.rotate(f.a), drawMouse(c, 0, 0, f.big ? 1.7 : 1, S.time, f.t > 0.7), c.restore()) : miniKite(c, f.x, f.y, f.a, f.c);
  drawString(c, S); drawTanuki(c, S); drawKite(c, S);
  S.fly.forEach(f => miniKite(c, f.x, f.y, f.t * 9, f.c, 1.3));
  S.crows.forEach(k => drawCrow(c, S, k));
  for (const k of S.cuts) { const u = k.t / 0.22; c.save(); c.translate(k.x, k.y); c.rotate(k.a); c.globalAlpha = 1 - u; poly(c, [[-120 - u * 60, 0], [0, -11 * (1 - u)], [120 + u * 60, 0], [0, 11 * (1 - u)]], '#fff'); c.restore(); }
  for (const p of S.parts) { c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalAlpha = 1 - p.t / p.life; c.fillStyle = p.c; c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); c.restore(); }
  if (S.combo >= 2 && hud) text(c, S.combo + 'れん!', clamp(S.comboX, 150, 570), S.comboY - 70, Math.min(100, 50 + S.combo * 5), GOLD);
  for (const p of S.pops) {
    const u = p.t / p.life, z = 1 + 0.25 * Math.max(0, 1 - p.t * 9);
    c.save(); c.globalAlpha = clamp((1 - u) * 4, 0, 1); c.translate(p.x, p.y - p.t * 34); c.scale(z, z);
    c.font = `900 ${p.size}px ${FONT}`; const w = c.measureText(p.text).width, fit = Math.min(1, 640 / w); c.scale(fit, fit);
    const half = w * fit / 2 + 26; c.translate((clamp(p.x, Math.min(half, 360), Math.max(W - half, 360)) - p.x) / fit, 0);
    text(c, p.text, 0, 0, p.size, p.color); c.restore();
  }
  c.restore();
  if (S.flash > 0) { c.fillStyle = `rgba(255,250,225,${S.flash})`; c.fillRect(0, 0, W, H); }
  if (!hud) return;
  c.save(); c.textBaseline = 'middle';
  c.textAlign = 'left'; const g = S.score - S.shown > 50 ? 1.12 : 1; text(c, fmt(S.shown), 22, 48, 58 * g, '#fff');
  c.textAlign = 'center';
  for (let i = 0; i < 3; i++) { const x = W - 38 - i * 50; c.globalAlpha = i < S.life ? 1 : 0.28; c.lineWidth = 7; dot(c, x, 42, 21, INK); dot(c, x, 42, 17, i < S.life ? RED : '#888'); c.strokeStyle = PAPER; c.lineWidth = 3; c.beginPath(); for (let k = -1; k < 2; k++) { c.moveTo(x - 13, 42 + k * 8 + 3); c.lineTo(x + 13, 42 + k * 8 - 3); } c.stroke(); }
  c.globalAlpha = 1;
  const p = clamp(S.t / TIME, 0, 1);                     // 初日の出まで
  c.fillStyle = 'rgba(20,24,64,.55)'; c.beginPath(); c.roundRect(22, 92, W - 44, 16, 8); c.fill();
  c.fillStyle = GOLD; c.beginPath(); c.roundRect(22, 92, Math.max(16, (W - 44) * p), 16, 8); c.fill();
  dot(c, W - 34, 100, 17, '#fff'); dot(c, W - 34, 100, 13, '#ff6b3d');
  if (!S.over && S.total === 0) {                        // さいしょの お手本
    const x = 360 + Math.sin(S.time * 5) * 220;
    text(c, 'ゆびで ビュン!', 360, 800, 58, '#fff');
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(140, 880); c.lineTo(580, 880); c.stroke();
    dot(c, x, 880, 30, INK); dot(c, x, 880, 24, GOLD);
  }
  c.restore();
}

// ===== デモ =====
function demoInput(S) {
  const danger = S.crows.find(k => !k.done);
  if (danger) { S.tx = 360 + Math.sin(S.time * 2) * 80; S.ty = Math.min(KY1, danger.y + 130); return; }
  const u = S.time % 3.2;
  if (u < 0.45 && S.time > 1.6) { S.tx = S.side > 0 ? 670 : 50; S.ty = 250; S.did = false; }
  else if (!S.did) { S.did = true; S.side = -(S.side || 1); }
  else S.ty = 330;
}

// ===== 進行・操作 =====
let G = newState(false), DM = newState(true), playing = false, shownResult = false, last = 0;
const keys = {};
const load = () => { try { return +localStorage.getItem('kenka-dako-best') || 0; } catch (e) { return 0; } };
const save = v => { try { localStorage.setItem('kenka-dako-best', v); } catch (e) { /* 保存できなくても遊べる */ } };
let best = load(), shareText = '';

function start() {
  initAudio(); G = newState(false); playing = true; shownResult = false; beatAt = 0; beatI = 0;
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
}
function showResult() {
  shownResult = true;
  const S = G, isBest = S.score > best; if (isBest) { best = S.score; save(best); }
  let r = 0; RANKS.forEach((x, i) => { if (S.score >= x[0]) r = i; });
  $('resTitle').textContent = S.win ? '🌅 はつひので!' : '糸が ぷっつん!';
  $('resInfo').textContent = `「${RANKS[r][1]}」\nさいこう ${S.best}れんぎり / きった糸 ${S.total}ほん` + (S.win ? `\nれんだこ ${S.tail.length}まい +${fmt(S.bonus)}` : '');
  const n = S.best, gain = 100 * ((n + 3) ** 2 - n * n), next = RANKS[r + 1];
  $('resOshii').textContent = !S.win && TIME - S.t < 25 ? `おしい!初日の出まで あと ${Math.ceil(TIME - S.t)}びょう!`
    : S.snipped >= 8 ? `カラスに ${S.snipped}まい とられた…\nしっぽも 下へ にがそう!`
    : next && next[0] - S.score < gain ? `あと ${fmt(next[0] - S.score)}てんで「${next[1]}」!`
    : `あと3本 まとめていたら +${fmt(gain)}!\nあつまるまで まって ビュン!`;
  $('resBest').textContent = isBest ? '🎉 じこベスト こうしん!' : `じこベスト ${fmt(best)}てん`;
  shareText = `🪁 たぬきのけんか凧\n${S.win ? '🌅 はつひので!' : '✂️ ぷっつん'} ${fmt(S.score)}てん\n⚔️ ${n}れんぎり ${'🪁'.repeat(Math.min(10, n))}`;
  $('shareBtn').textContent = 'けっかを コピー';
  $('result').classList.remove('hidden');
  const el = $('resScore'), t0 = performance.now();
  (function up(t) { const u = clamp((t - t0) / 900, 0, 1); el.textContent = fmt(S.score * (1 - (1 - u) ** 3)); if (u < 1 && G === S) requestAnimationFrame(up); })(t0);
}
function aim(e) {
  const r = cv.getBoundingClientRect(), touch = e.pointerType !== 'mouse';
  G.tx = clamp((e.clientX - r.left) / r.width * W, 36, W - 36);
  G.ty = clamp((e.clientY - r.top) / r.height * H - (touch ? 95 : 0), KY0, KY1);   // ゆびで 凧が かくれないように
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); if (playing && !G.over) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* なくても遊べる */ } aim(e); } });
cv.addEventListener('pointermove', e => { if (playing && !G.over && (e.pointerType === 'mouse' || e.pressure > 0 || e.buttons)) aim(e); });
const KEY = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd' };
addEventListener('keydown', e => {
  if (KEY[e.key] && !e.ctrlKey && !e.metaKey) { keys[KEY[e.key]] = true; if (playing && !shownResult) e.preventDefault(); }
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && (!playing || shownResult) && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); start(); }
});
addEventListener('keyup', e => { if (KEY[e.key]) keys[KEY[e.key]] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function keyMove(dt) {
  const x = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), y = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
  if (x) G.tx = clamp(G.tx + x * 1500 * dt, 36, W - 36);
  if (y) G.ty = clamp(G.ty + y * 1100 * dt, KY0, KY1);
}
$('startBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);
$('muteBtn').addEventListener('click', e => { muted = !muted; e.currentTarget.textContent = muted ? '🔇' : '🔊'; e.currentTarget.setAttribute('aria-label', muted ? '音を出す' : '音を消す'); if (out) out.gain.value = muted ? 0 : 0.8; e.currentTarget.blur(); });
$('shareBtn').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(shareText); b.textContent = 'コピーしたよ!'; }
  catch (_) {
    const ta = document.createElement('textarea'); ta.value = shareText; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_2) { ok = false; }
    ta.remove(); b.textContent = ok ? 'コピーしたよ!' : 'コピーできなかった';
  }
});

function frame(now) {
  const dt = Math.min(0.04, (now - last) / 1000 || 0); last = now;
  if (playing) {
    if (!G.over) { keyMove(dt); music(G); }
    update(G, dt);
    if (G.over && !shownResult && G.overT > (G.win ? 2.4 : 1.2)) showResult();
  } else {
    demoInput(DM); update(DM, dt);
    if (DM.life <= 0 || DM.t > 28) DM = newState(true);
    dx.setTransform(dcv.width / W, 0, 0, dcv.width / W, 0, -110); draw(dx, DM, false); dx.setTransform(1, 0, 0, 1, 0, 0);
  }
  draw(cx, G, playing);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
