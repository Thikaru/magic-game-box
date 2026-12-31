(() => {
'use strict';
// ===== 定数 =====
const W = 720, H = 1200;
const INK = '#26222f', PAPER = '#fbf4e2', RED = '#d8382b', GOLD = '#e9b23c', SKY = '#8fcbdc';
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const GROUND = 392;                   // 原っぱの 地面
const U = 5.4, GX = 90, GY = 560;     // 字の1目もり(100×100)→ 画面
const MOCHI_X = 84, HOME_X = 215;     // かがみもち / 字たちの まちあわせ場所
const BOSS_T = 65;                    // おおおにが くる びょう
const HANAMARU = 0.8, MAX_MULT = 5;
const RANKS = [
  [0, 'すみすり みならい'], [5000, 'ふでづかい じょうず'], [20000, 'まちの しょどうか'],
  [50000, 'もじつかい めいじん'], [90000, 'でんせつの 大せんせい'], [140000, '字の かみさま'],
];
// 字の かたち。「~」は まがった線
const KANJI = {
  '一': ['いち', 'ニョロ!', '8,50 92,50'],
  '二': ['に', 'ニコッ!', '24,30 76,30', '8,74 92,74'],
  '人': ['ひと', 'ヤァ!', '~52,12 47,45 32,70 10,90', '~49,38 60,62 74,78 92,90'],
  '川': ['かわ', 'ザブーン!', '~24,14 24,50 20,72 10,90', '50,18 50,78', '78,10 78,92'],
  '大': ['おおきい', 'デーン!', '10,36 90,36', '~50,8 48,45 34,70 10,92', '~51,40 62,65 76,80 92,92'],
  '山': ['やま', 'ズシーン!', '50,10 50,84', '16,40 16,86 84,86', '84,40 84,92'],
  '木': ['き', 'ワサワサ!', '8,34 92,34', '50,8 50,94', '~48,36 38,58 24,72 8,82', '~52,36 62,58 76,72 92,82'],
  '火': ['ひ', 'メラメラ!', '~18,32 21,43 15,56', '~84,28 79,41 69,53', '~50,8 49,45 36,70 12,92', '~51,44 62,66 74,80 92,92'],
  '犬': ['いぬ', 'ワン!', '10,36 90,36', '~50,8 48,45 34,70 10,92', '~51,40 62,65 76,80 92,92', '~68,8 76,14 83,23'],
  '月': ['つき', 'ピカーン!', '~28,10 28,50 24,74 12,92', '28,10 78,10 78,90 66,85', '28,36 78,36', '28,60 78,60'],
  '牛': ['うし', 'モ〜ッ!', '~28,12 24,24 14,40', '24,30 84,30', '8,60 92,60', '50,6 50,96'],
  '虫': ['むし', 'ブーン!', '20,26 20,58', '20,26 80,26 80,56', '20,56 80,56', '50,6 50,86', '12,90 84,84', '~68,68 80,79 90,94'],
  '竹': ['たけ', 'シャキーン!', '~24,8 20,24 8,40', '18,26 46,26', '32,26 32,92', '~66,8 62,24 52,40', '60,26 94,26', '78,26 78,90 66,85'],
  '羊': ['ひつじ', 'メェ〜!', '~28,6 35,13 39,23', '~72,6 65,13 61,23', '16,28 84,28', '22,48 78,48', '8,68 92,68', '50,28 50,96'],
  '花': ['はな', 'パァッ!', '8,20 92,20', '34,6 34,33', '66,6 66,33', '~38,38 28,56 10,72', '25,56 25,96', '~86,48 74,58 56,66', '~54,38 54,82 62,92 90,91 91,76'],
  '馬': ['うま', 'ヒヒ〜ン!', '26,8 26,64', '26,8 82,8', '54,8 54,64', '26,26 78,26', '26,45 78,45', '26,64 90,64 85,95 72,91', '~14,74 12,84 8,94', '30,76 33,90', '47,75 51,88', '62,74 67,85'],
  '鳥': ['とり', 'チュン!', '~50,2 45,8 38,14', '24,16 24,70', '24,16 76,16 76,44', '24,30 76,30', '24,44 76,44', '24,57 92,57', '24,70 88,70 84,96 72,92', '~12,79 10,88 6,96', '28,80 31,92', '44,80 48,91', '59,79 64,89'],
};
const TIER = [['二', '人', '川', '大', '山'], ['木', '火', '犬', '月', '牛'], ['虫', '竹', '花', '羊'], ['馬', '犬', '鳥', '山', '花', '火']];
const ONI = { s: { hp: 2, r: 38, v: 36, c: '#e5604d' }, m: { hp: 6, r: 52, v: 30, c: '#4c93c9' }, l: { hp: 11, r: 68, v: 25, c: '#5aa860' }, boss: { hp: 70, r: 118, v: 16, c: '#8b5fb8' } };

const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d'), dcv = $('demo'), dx = dcv.getContext('2d'), pcv = $('parade'), px = pcv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toLocaleString('ja-JP');
const hyp = Math.hypot;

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
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 1;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
}
const SCALE = [0, 1, 5, 7, 8];        // 琴の 5音
const deg = i => 329.63 * Math.pow(2, (SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);
const koto = (i, vol, delay = 0) => { tone(deg(i) * 1.012, deg(i), 0.42, vol, 'triangle', delay); tone(deg(i + 5), deg(i + 5), 0.09, vol * 0.35, 'square', delay); };
const taiko = (vol, delay = 0) => tone(140, 46, 0.22, vol, 'sine', delay);
const _ = -9, TUNE = [5, _, 4, 3, 2, _, 3, _, 5, 7, 5, 4, 3, _, _, _, 2, _, 3, 4, 5, _, 3, _, 2, 1, 0, 1, 2, _, _, _];
const sfx = {
  brush(v) { noise(900 + v * 900, 500, 0.09, 0.1 + v * 0.12); },
  stroke(i, a) { koto(i + 3, 0.2 + a * 0.14); if (a > 0.85) koto(i + 8, 0.1, 0.05); taiko(0.35); },
  birth(q, m) { if (q >= HANAMARU) for (let i = 0; i < 4 + m; i++) koto(3 + i, 0.2, i * 0.045); else { tone(300, 520, 0.12, 0.2, 'square'); tone(420, 210, 0.2, 0.16, 'square', 0.12); } },
  leap() { tone(260, 900, 0.22, 0.16, 'sine'); },
  hit(p) { taiko(clamp(0.5 + p * 0.06, 0.5, 1)); noise(1600, 200, 0.16, clamp(0.3 + p * 0.03, 0.3, 0.7)); },
  ko(n) { koto(Math.min(5 + n * 2, 17), 0.22); tone(500 + n * 90, 1500, 0.25, 0.1, 'sine'); },
  bite() { noise(900, 200, 0.25, 0.7); tone(420, 80, 0.45, 0.3, 'sawtooth'); },
  boss() { [0, 0.28, 0.56].forEach(d => taiko(1, d)); tone(90, 60, 0.9, 0.35, 'sawtooth', 0.5); },
  win() { for (let i = 0; i < 11; i++) koto(i, 0.22, i * 0.06); taiko(1, 0.7); taiko(1, 0.9); },
  lose() { [5, 3, 2, 0].forEach((d, i) => koto(d - 5, 0.3, i * 0.2)); },
};
const snd = (S, k, ...a) => { if (!S.demo) sfx[k](...a); };
function music(S) {
  if (!ac || muted || S.over) return;
  const t = ac.currentTime;
  if (beatAt < t - 0.3) beatAt = t + 0.05;
  if (t + 0.06 < beatAt) return;
  const n = TUNE[beatI % TUNE.length], d = Math.max(0, beatAt - t);
  if (n > _) koto(n - 5, 0.08, d);
  if (beatI % 8 === 0 || (S.boss && beatI % 2 === 0)) taiko(0.25, d);
  beatI++; beatAt += S.boss ? 0.17 : lerp(0.24, 0.19, clamp(S.t / BOSS_T, 0, 1));
}

// ===== 線の計算 =====
function resample(p, n) {
  let L = 0; for (let i = 1; i < p.length; i++) L += hyp(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  const o = []; let i = 1, acc = 0;
  for (let k = 0; k < n; k++) {
    const want = L * k / (n - 1);
    let seg = 0;
    while (i < p.length) { seg = hyp(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); if (acc + seg >= want || i === p.length - 1) break; acc += seg; i++; }
    const a = p[i - 1], b = p[i] || a, t = seg ? clamp((want - acc) / seg, 0, 1) : 0;
    o.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w || 0, b.w || 0, t) });
  }
  o.len = L; return o;
}
function parse(s) {
  const curve = s[0] === '~', p = s.replace('~', '').split(' ').map(q => { const [x, y] = q.split(',').map(Number); return { x: GX + x * U, y: GY + y * U }; });
  if (!curve) return resample(p, 24);
  const o = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let k = 0; k < 8; k++) {
      const t = k / 8, t2 = t * t, t3 = t2 * t, f = q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      o.push({ x: f('x'), y: f('y') });
    }
  }
  o.push(p[p.length - 1]);
  return resample(o, 24);
}
const GUIDE = {};
for (const k in KANJI) GUIDE[k] = KANJI[k].slice(2).map(parse);
// 書いた線と お手本の ずれ(平均px)。書く向きは どちらでもOK
function gap(a, b) {
  let f = 0, r = 0; const n = a.length;
  for (let i = 0; i < n; i++) { f += hyp(a[i].x - b[i].x, a[i].y - b[i].y); r += hyp(a[i].x - b[n - 1 - i].x, a[i].y - b[n - 1 - i].y); }
  return Math.min(f, r) / n;
}

// ===== ゲームの状態(説明画面のデモも同じしくみで動く) =====
function newState(demo) {
  const S = {
    demo, t: 0, cur: null, bag: [], count: 0, slide: 0, pen: null, auto: null, dots: [],
    moji: [], oni: [], fly: [], parts: [], pops: [], all: [], lastRun: 0,
    next: demo ? 1.2 : 3, boss: null, bossDone: false, goldNext: false,
    score: 0, shown: 0, mult: 1, best: 1, kills: 0, hana: 0, life: 3, bite: 0, shake: 0, freeze: 0,
    over: false, win: false, overT: 0, mark: null,
  };
  nextKanji(S);
  return S;
}
function nextKanji(S) {
  let k;
  if (S.goldNext) k = '羊';
  else if (S.count === 0) k = S.demo ? '犬' : '一';
  else {
    if (!S.bag.length) {
      const c = S.count, tier = S.demo ? 1 : c < 4 ? 0 : c < 9 ? 1 : c < 13 ? 2 : 3;
      S.bag = TIER[tier].slice().sort(() => Math.random() - 0.5);
      if (tier === 0) S.bag.length = 3;
      if (S.cur && S.bag[S.bag.length - 1] === S.cur.k && S.bag.length > 1) S.bag.reverse();
    }
    k = S.bag.pop();
  }
  S.cur = { k, g: GUIDE[k], done: GUIDE[k].map(() => null), gold: S.goldNext, n: 0, born: S.t };
  S.goldNext = false; S.count++; S.slide = 1;
}
function pop(S, x, y, text, size, color, life = 0.9) {
  S.pops.push({ x: clamp(x, 110, W - 110), y, text, size, color, life, t: 0 });
  if (S.pops.length > 9) S.pops.shift();
}
function burst(S, x, y, n, color, pow) {
  for (let i = 0; i < n && S.parts.length < 160; i++) {
    const a = rnd(0, 6.28), v = rnd(0.2, 1) * pow;
    S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - pow * 0.3, r: rnd(4, 11), c: color, t: 0, life: rnd(0.35, 0.8) });
  }
}

// ----- ふで -----
function penDown(S, x, y) { S.pen = { pts: [{ x, y, w: 36 }], x, y, d: 0, t: S.t }; }
function penMove(S, x, y) {
  const p = S.pen; if (!p) return;
  const l = p.pts[p.pts.length - 1], d = hyp(x - l.x, y - l.y);
  if (d < 5) return;
  const dt = Math.max(0.004, S.t - p.t); p.t = S.t;
  const v = clamp(d / dt / 1800, 0, 1), w = lerp(l.w, 44 - v * 22, 0.3);      // ゆっくり=ふとい、はやい=ほそい
  p.pts.push({ x, y, w }); p.x = x; p.y = y; p.d += d;
  if (p.d > 70) { p.d = 0; snd(S, 'brush', v); if (v > 0.35) burst(S, x, y, 1, INK, 160); }
}
function penUp(S) {
  const p = S.pen; S.pen = null; if (!p) return;
  const line = resample(p.pts, 24), C = S.cur;
  if (p.pts.length < 2 || line.len < 26) { S.dots.push({ x: p.x, y: p.y, t: 0 }); return; }   // さわっただけは ノーカウント
  let bi = -1, bd = 1e9;
  C.g.forEach((g, i) => { if (C.done[i]) return; const d = gap(line, g) - (i === hint(C) ? 6 : 0); if (d < bd) { bd = d; bi = i; } });
  const acc = clamp(1 - (bd - 15) / 95, 0.08, 1);
  C.done[bi] = { pts: line, acc }; C.n++;
  const e = line[23];
  pop(S, e.x, e.y - 40, acc > 0.85 ? '◎' : acc > 0.55 ? '○' : 'ぐにゃ', acc > 0.55 ? 54 : 40, acc > 0.55 ? RED : '#6c7fa0', 0.6);
  burst(S, e.x, e.y, acc > 0.85 ? 8 : 4, C.gold ? GOLD : INK, 260);
  snd(S, 'stroke', C.n, acc);
  if (C.n === C.g.length) finishKanji(S);
}
const hint = C => C.done.findIndex(d => !d);
function finishKanji(S) {
  const C = S.cur, n = C.g.length;
  let q = 0; C.done.forEach(d => { q += d.acc; }); q /= n;
  if (q >= HANAMARU) { S.hana++; if (S.count > 1) S.mult = Math.min(MAX_MULT, S.mult + 1); } else S.mult = q < 0.55 ? 1 : Math.max(1, S.mult - 1);
  S.best = Math.max(S.best, S.mult);
  const m = makeMoji(C, q);
  m.mult = S.mult; m.s = 1.12 * (1 + 0.2 * (S.mult - 1)) * (C.gold ? 1.3 : 1);
  m.pow = m.pow0 = (1 + n * 0.95) * Math.pow(q, 1.4) * (1 + 0.22 * (S.mult - 1)) * (C.gold ? 2.5 : 1);
  S.moji.push(m); S.all.push(m);
  const pts = n * 100 * q * S.mult; S.score += pts;
  S.mark = { q, t: 0, mult: S.mult, text: q >= HANAMARU ? 'はなまる!' : q >= 0.55 ? 'いいかんじ' : 'へんてこ!' };
  snd(S, 'birth', q, S.mult);
  nextKanji(S);
}
function makeMoji(C, q) {
  const st = C.done.map(d => resample(d.pts, 14).map(p => ({ x: (p.x - GX) / U - 50, y: (p.y - GY) / U - 50, w: p.w / U })));
  let bot = -99, fx = 0, fy = 0, bd = 1e9;
  st.forEach(s => s.forEach(p => { bot = Math.max(bot, p.y); const d = hyp(p.x, p.y + 14); if (d < bd) { bd = d; fx = p.x; fy = p.y; } }));
  return { k: C.k, st, q, gold: C.gold, bot, fx, fy, x: GX + 50 * U, y: GY + 50 * U + bot * U, z: U, mode: 'birth', t: 0, ph: rnd(0, 6), vx: 0, hits: 0, home: HOME_X, rot: 0 };
}

// ----- おに -----
function addOni(S, type) {
  const T = ONI[type], o = { type, hp: T.hp, max: T.hp, r: T.r, c: T.c, v: T.v * rnd(0.92, 1.08), x: W + T.r + 10, kb: 0, hurt: 0, t: rnd(0, 6), eat: 0 };
  S.oni.push(o); return o;
}
function spawn(S, h) {
  if (S.bossDone) return;
  if (!S.demo && !S.boss && S.t >= BOSS_T) {
    S.boss = addOni(S, 'boss'); S.goldNext = true; S.next = 9; S.shake = 18;
    snd(S, 'boss'); pop(S, W / 2, 230, 'おおおに とうじょう!', 56, '#8b5fb8', 1.8); return;
  }
  S.next -= h;
  if (!S.oni.length && S.next > 0.9) S.next = 0.9;
  if (S.next > 0 || S.oni.length > 9) return;
  const u = clamp(S.t / BOSS_T, 0, 1), r = Math.random();
  const type = S.demo ? 's' : S.boss ? 's' : S.t > 40 && r < 0.22 ? 'l' : S.t > 18 && r < 0.5 ? 'm' : 's';
  addOni(S, type);
  S.next = S.boss ? rnd(5, 7) : lerp(5.4, 2.3, u) * (type === 'l' ? 1.5 : type === 's' ? 0.8 : 1.1) * rnd(0.85, 1.15);
}
function hitOni(S, m, o) {
  const dmg = Math.min(m.pow, o.hp), hx = o.x - o.r * 0.6, hy = GROUND - Math.min(o.r, 90);
  o.hp -= dmg; m.pow -= dmg; o.hurt = 0.25;
  S.freeze = clamp(0.03 + dmg * 0.006, 0.03, 0.1); S.shake = Math.max(S.shake, clamp(5 + dmg, 5, 18));
  burst(S, hx, hy, 10, m.gold ? GOLD : INK, 480); snd(S, 'hit', dmg);
  if (o.hp <= 0.05) {
    m.hits++; S.kills++;
    const p = 200 * m.hits * m.mult * (o.type === 'boss' ? 15 : o.type === 'l' ? 4 : o.type === 'm' ? 2 : 1); S.score += p;
    pop(S, o.x, hy - 70, (m.hits > 1 ? m.hits + 'ひきめ! ' : '') + '+' + fmt(p), 34 + m.hits * 6, RED, 1);
    S.oni.splice(S.oni.indexOf(o), 1);
    S.fly.push({ o, x: o.x, y: GROUND, vx: rnd(380, 620), vy: -rnd(700, 1000), a: 0, va: rnd(6, 12) });
    snd(S, 'ko', m.hits);
    if (o === S.boss) { S.bossDone = true; S.oni.forEach(e => S.fly.push({ o: e, x: e.x, y: GROUND, vx: 500, vy: -800, a: 0, va: 9 })); S.oni = []; finish(S, true); }
  } else { o.kb = (o.type === 'boss' ? 130 : 420); m.pow = 0; }
  if (m.pow < 0.4) { m.mode = 'gone'; m.t = 0; m.vx = -160; m.vy = -520; }
}
function bite(S, o) {
  S.life--; S.bite = 0.5; S.shake = 22; snd(S, 'bite');
  burst(S, MOCHI_X, GROUND - 60, 16, '#fff', 420);
  pop(S, 190, 180, 'パクッ!', 60, RED, 1);
  S.oni.forEach(e => { e.kb = 620; });                          // たべたら みんな いったん さがる
  if (o !== S.boss) { S.oni.splice(S.oni.indexOf(o), 1); S.fly.push({ o, x: o.x, y: GROUND, vx: 420, vy: -620, a: 0, va: 0, full: true }); }
  if (S.life <= 0) finish(S, false);
}
function finish(S, win) {
  if (S.over) return;
  S.over = true; S.win = win; S.overT = 0; S.pen = null; S.auto = null;
  if (win) { S.score += 2000 * S.life; S.shake = 26; S.freeze = 0.25; S.moji = S.all.slice(-14); S.moji.forEach((m, i) => { m.mode = 'party'; m.x = 170 + (i % 7) * 82; m.y = GROUND - (i < 7 ? 70 : 0); m.z = 0.95; m.rot = 0; m.t = i * 0.13; }); }
  snd(S, win ? 'win' : 'lose');
}

// ===== 1コマすすめる =====
function step(S, h) {
  S.t += h;
  if (!S.over) spawn(S, h); else S.overT += h;
  // キーボード: お手本の上を ふでが すすみ、はなすまで とまらない
  if (S.auto && S.pen) {
    const A = S.auto; A.d += 620 * h;
    const g = A.g, L = g.len, u = A.d / L * 23, i = Math.min(22, Math.floor(u)), a = g[i], b = g[i + 1], f = u - i;
    penMove(S, lerp(a.x, b.x, f), lerp(a.y, b.y, f));
    if (A.d > L + 230) { S.auto = null; penUp(S); }
  }
  // 字たち
  let hpOn = 0, runPow = 0, front = null;
  for (const o of S.oni) { if (o.x < W - 10) hpOn += o.hp; if (!front || o.x - o.r < front.x - front.r) front = o; }
  let slot = 0;
  for (let i = S.moji.length - 1; i >= 0; i--) {                 // まっている字は ならんで 小さく、つっこむとき でっかく
    const m = S.moji[i];
    if (m.mode === 'run') { runPow += m.pow; m.z += (m.s - m.z) * Math.min(1, h * 9); }
    else if (m.mode === 'guard' || m.mode === 'leap') { m.home = 188 + Math.min(slot++, 4) * 84; if (m.mode === 'guard') m.z += (Math.min(m.s, 0.85) - m.z) * Math.min(1, h * 7); }
  }
  for (const m of S.moji) {
    m.t += h;
    if (m.mode === 'birth') { if (m.t > 0.38) { m.mode = 'leap'; m.t = 0; m.x0 = m.x; m.y0 = m.y; m.z0 = m.z; snd(S, 'leap'); pop(S, 250, 170, KANJI[m.k][1], 44 + m.mult * 5, m.gold ? '#b57a10' : INK, 1); } }
    else if (m.mode === 'leap') {
      const u = clamp(m.t / 0.42, 0, 1);
      m.x = lerp(m.x0, m.home, u); m.y = lerp(m.y0, GROUND, u) - Math.sin(u * Math.PI) * 170; m.z = lerp(m.z0, m.s, u); m.rot = u * 6.283;
      if (u >= 1) { m.mode = 'guard'; m.t = 0; m.rot = 0; S.shake = Math.max(S.shake, m.s * 4); }
    } else if (m.mode === 'guard') {
      m.x += clamp(m.home - m.x, -260 * h, 260 * h); m.y = GROUND;
      if (front && !S.over && hpOn > runPow && S.t - S.lastRun > 0.22) { m.mode = 'run'; m.vx = 120; S.lastRun = S.t; runPow += m.pow; }
    } else if (m.mode === 'run') {
      m.vx = Math.min(900, m.vx + 1900 * h); m.x += m.vx * h; m.y = GROUND - Math.abs(Math.sin(m.t * 13)) * 16;
      if (front && !S.over && S.oni.includes(front) && m.x + 36 * m.s > front.x - front.r * 0.8) { hitOni(S, m, front); front = null; }
      else if (!S.oni.length || m.x > W - 30) { m.mode = 'guard'; m.t = 0; }
    } else if (m.mode === 'gone') { m.vy += 1500 * h; m.x += m.vx * h; m.y += m.vy * h; m.rot -= 7 * h; m.z *= 1 - 1.6 * h; }
    else if (m.mode === 'party') m.rot = Math.sin(m.t * 6) * 0.12;
    if (S.over) break;
  }
  if (S.over && S.win) for (const m of S.moji.slice(1)) m.t += h;
  S.moji = S.moji.filter(m => m.mode !== 'gone' || m.t < 0.55);
  // おに
  for (const o of S.oni.slice()) {
    o.t += h; o.hurt = Math.max(0, o.hurt - h);
    if (o.kb > 1) { o.x = Math.min(W + o.r, o.x + o.kb * h); o.kb *= Math.exp(-4.5 * h); }
    if (o.kb < 40 && !S.over) o.x -= o.v * (1 + (S.demo ? 1.2 : 0) + 0.35 * clamp(S.t / BOSS_T, 0, 1)) * h;
    if (!S.over && o.x - o.r * 0.7 < MOCHI_X + 40) { if (S.demo) { S.oni.splice(S.oni.indexOf(o), 1); continue; } bite(S, o); if (S.over) break; }
  }
}
function fx(S, dt) {
  S.shake = Math.max(0, S.shake - 50 * dt); S.bite = Math.max(0, S.bite - dt); S.slide = Math.max(0, S.slide - dt * 6);
  S.shown += (S.score - S.shown) * Math.min(1, dt * 9);
  for (const p of S.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; }
  S.parts = S.parts.filter(p => p.t < p.life);
  for (const p of S.pops) p.t += dt; S.pops = S.pops.filter(p => p.t < p.life);
  for (const p of S.dots) p.t += dt; S.dots = S.dots.filter(p => p.t < 0.6);
  for (const f of S.fly) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 1300 * dt; f.a += f.va * dt; }
  S.fly = S.fly.filter(f => f.x < W + 260 && f.y < GROUND + 300);
  if (S.mark) { S.mark.t += dt; if (S.mark.t > 1.1) S.mark = null; }
}
function update(S, dt) {
  fx(S, dt);
  if (S.freeze > 0) { S.freeze -= dt; return; }
  const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) step(S, dt / n);
}

// ===== 絵 =====
function dot(c, x, y, r, fill, ry) { c.beginPath(); c.ellipse(x, y, r, ry || r, 0, 0, 7); c.fillStyle = fill; c.fill(); }
function text(c, s, x, y, size, fill, line = PAPER, lw = 0.22) {
  c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  if (line) { c.strokeStyle = line; c.lineWidth = size * lw; c.strokeText(s, x, y); } c.fillStyle = fill; c.fillText(s, x, y);
}
function path(c, p) { c.beginPath(); c.moveTo(p[0].x, p[0].y); for (let i = 1; i < p.length; i++) c.lineTo(p[i].x, p[i].y); }
function inkLine(c, p, color, k = 1) {
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = color;
  if (p.length < 2) { dot(c, p[0].x, p[0].y, p[0].w / 2, color); return; }
  for (let i = 1; i < p.length; i++) {
    const taper = i === p.length - 1 ? 0.82 : i === 1 ? 1.1 : 1;
    c.lineWidth = (p[i].w + p[i - 1].w) / 2 * k * taper; c.beginPath(); c.moveTo(p[i - 1].x, p[i - 1].y); c.lineTo(p[i].x, p[i].y); c.stroke();
  }
}
// いきている字: 自分の書いた線そのものが からだ
function drawMoji(c, m, t, x, y, z, mode) {
  const run = mode === 'run', b = m.t, color = m.gold ? '#d99a1c' : INK;
  const sq = mode === 'birth' ? 1 + Math.sin(clamp(b / 0.38, 0, 1) * 9) * 0.12 : 1 + Math.sin(t * (run ? 26 : 8) + m.ph) * 0.05;
  c.save(); c.translate(x, y); c.scale(z / sq, z * sq);
  if (m.rot) { c.translate(0, -50); c.rotate(m.rot); c.translate(0, 50); }
  if (run) c.transform(1, 0, -0.18, 1, 0, 0);
  const lift = mode === 'birth' ? 0 : 13; c.translate(0, -m.bot - lift);
  if (lift) {                                                    // あし
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const a = Math.sin(t * (run ? 30 : 8) + m.ph + (s > 0 ? 3.14 : 0)), fx = s * 15 + a * (run ? 12 : 2), fy = m.bot + 12 - Math.max(0, a) * (run ? 8 : 2);
      c.strokeStyle = color; c.lineWidth = 5; c.beginPath(); c.moveTo(s * 13, m.bot - 6); c.lineTo(fx, fy); c.stroke(); dot(c, fx + 3, fy, 7, RED, 4.5);
    }
  }
  const off = m.st.map((s, i) => [Math.sin(t * 9 + i * 1.9 + m.ph) * 1.3, Math.cos(t * 7 + i * 2.3 + m.ph) * 1.3]);
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = PAPER;
  m.st.forEach((s, i) => { c.save(); c.translate(off[i][0], off[i][1]); path(c, s); c.lineWidth = s[7].w + 5; c.stroke(); c.restore(); });
  m.st.forEach((s, i) => { c.save(); c.translate(off[i][0], off[i][1]); inkLine(c, s, color, 1.05); c.restore(); });
  // かお(へたな字ほど まぬけがお)
  const open = mode === 'birth' ? clamp((b - 0.12) / 0.12, 0, 1) : (t * 0.7 + m.ph) % 3 < 0.1 ? 0.15 : 1, odd = m.q < 0.55;
  c.translate(m.fx, m.fy);
  for (const s of [-1, 1]) {
    const r = odd && s > 0 ? 13 : odd ? 7.5 : 10;
    dot(c, s * 11, 0, r + 1.8, color, (r + 1.8) * Math.max(0.2, open)); dot(c, s * 11, 0, r, '#fff', r * open);
    if (open > 0.4) { const lx = odd ? s * 3.5 : 2.5; dot(c, s * 11 + lx, odd ? s * 2 : 1, r * 0.48, '#1b1822'); dot(c, s * 11 + lx - 1.5, -2, r * 0.16, '#fff'); }
  }
  if (m.q >= HANAMARU) { dot(c, -23, 9, 5, '#f08a80', 3.4); dot(c, 23, 9, 5, '#f08a80', 3.4); }
  c.beginPath(); c.lineWidth = 3; c.strokeStyle = PAPER;
  if (run || mode === 'party') dot(c, 1, 17, 6, RED, 5); else if (odd) { c.moveTo(-6, 16); c.lineTo(-2, 19); c.lineTo(2, 15); c.lineTo(7, 18); c.stroke(); } else { c.arc(1, 12, 6, 0.4, 2.74); c.stroke(); }
  c.restore();
}
function drawOni(c, o, x, y, t, mood) {
  const r = o.r, h = r * 1.75, bob = Math.sin(t * 7) * r * 0.05, boss = o.type === 'boss';
  c.save(); c.translate(x, y); c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 5;
  const col = o.hurt > 0 && Math.floor(o.hurt * 30) % 2 ? '#fff' : o.c;
  for (const s of [-1, 1]) { const a = Math.sin(t * 7 + (s > 0 ? 3.14 : 0)); c.beginPath(); c.ellipse(s * r * 0.42 + a * r * 0.12, -r * 0.1 - Math.max(0, a) * r * 0.12, r * 0.28, r * 0.17, 0, 0, 7); c.fillStyle = col; c.fill(); c.stroke(); }
  // かなぼう
  c.save(); c.translate(r * 0.85, -r * 0.8 + bob); c.rotate(0.5 + Math.sin(t * 7) * 0.12); c.beginPath(); c.roundRect(-r * 0.15, -r * 1.05, r * 0.3, r * 1.1, r * 0.13); c.fillStyle = '#6b5a55'; c.fill(); c.stroke();
  for (let i = 0; i < 3; i++) dot(c, (i % 2 ? 1 : -1) * r * 0.05, -r * (0.85 - i * 0.26), r * 0.05, GOLD); c.restore();
  // つの
  for (const s of boss ? [-1, 1] : o.type === 's' ? [0] : [-1, 1]) { c.beginPath(); c.moveTo(s * r * 0.45 - r * 0.2, -h * 0.9 + bob); c.lineTo(s * r * 0.6, -h * 1.2 + bob); c.lineTo(s * r * 0.45 + r * 0.2, -h * 0.9 + bob); c.closePath(); c.fillStyle = GOLD; c.fill(); c.stroke(); }
  // からだ
  c.beginPath(); c.roundRect(-r * 0.85, -h + bob, r * 1.7, h * 0.94, r * 0.75); c.fillStyle = col; c.fill();
  c.save(); c.clip(); c.fillStyle = '#f3c84b'; c.fillRect(-r, -h * 0.34 + bob, r * 2, h * 0.4); c.strokeStyle = INK; c.lineWidth = r * 0.09;
  for (let i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * r * 0.4, -h * 0.3 + bob); c.lineTo(i * r * 0.4 + r * 0.12, -h * 0.16 + bob); c.stroke(); } c.restore();
  c.lineWidth = 5; c.strokeStyle = INK; c.beginPath(); c.roundRect(-r * 0.85, -h + bob, r * 1.7, h * 0.94, r * 0.75); c.stroke();
  // まえがみ
  for (let i = -1; i < 2; i++) dot(c, i * r * 0.32, -h * 0.96 + bob, r * 0.24, INK);
  // かお(左むき)
  const ey = -h * 0.66 + bob;
  for (const s of [-1, 1]) {
    const ex = -r * 0.15 + s * r * 0.32;
    if (mood === 'ko') { c.lineWidth = r * 0.09; c.beginPath(); c.moveTo(ex - r * 0.12, ey - r * 0.12); c.lineTo(ex + r * 0.12, ey + r * 0.12); c.moveTo(ex + r * 0.12, ey - r * 0.12); c.lineTo(ex - r * 0.12, ey + r * 0.12); c.stroke(); }
    else if (mood === 'full') { c.lineWidth = r * 0.08; c.beginPath(); c.arc(ex, ey + r * 0.05, r * 0.14, 3.4, 6); c.stroke(); }
    else { dot(c, ex, ey, r * 0.2, '#fff'); dot(c, ex - r * 0.07, ey + r * 0.02, r * 0.1, INK); c.lineWidth = r * 0.1; c.beginPath(); c.moveTo(ex - s * r * 0.17, ey - r * 0.12); c.lineTo(ex + s * r * 0.2, ey - r * 0.27); c.stroke(); }
  }
  dot(c, -r * 0.15, ey + r * 0.42, r * 0.24, '#5b1f22', r * (mood === 'ko' ? 0.18 : 0.1 + Math.abs(Math.sin(t * 3)) * 0.05));
  c.fillStyle = '#fff'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-r * 0.15 + s * r * 0.14 - r * 0.06, ey + r * 0.5); c.lineTo(-r * 0.15 + s * r * 0.14, ey + r * 0.3); c.lineTo(-r * 0.15 + s * r * 0.14 + r * 0.06, ey + r * 0.5); c.fill(); }
  c.restore();
}
function drawMochi(c, S) {
  const x = MOCHI_X, y = GROUND + 4, j = S.bite > 0 ? Math.sin(S.bite * 60) * 7 : 0;
  c.save(); c.translate(x + j, y); c.strokeStyle = INK; c.lineWidth = 5; c.lineJoin = 'round';
  c.fillStyle = '#c98a4b'; c.beginPath(); c.moveTo(-46, 0); c.lineTo(-36, -34); c.lineTo(36, -34); c.lineTo(46, 0); c.closePath(); c.fill(); c.stroke(); dot(c, 0, -15, 9, INK);
  c.fillStyle = '#e0a765'; c.beginPath(); c.roundRect(-64, -48, 128, 17, 4); c.fill(); c.stroke();
  const mo = (yy, rx, ry) => { c.beginPath(); c.ellipse(0, yy, rx, ry, 0, 0, 7); c.fillStyle = '#fffdf6'; c.fill(); c.stroke(); };
  if (S.life >= 1) { mo(-70, 56, 26); const e = S.oni.some(o => o.x < 330) ? 1 : 0; for (const s of [-1, 1]) dot(c, s * 14 + 6, -70, 5 + e * 2, INK); if (e) dot(c, 6, -57, 6, INK); else { c.lineWidth = 3; c.beginPath(); c.arc(6, -64, 6, 0.4, 2.7); c.stroke(); c.lineWidth = 5; } }
  if (S.life >= 2) mo(-108, 42, 21);
  if (S.life >= 3) { c.fillStyle = '#5aa860'; c.beginPath(); c.ellipse(17, -160, 17, 8, -0.4, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(0, -141, 20, 0, 7); c.fillStyle = '#f39a2d'; c.fill(); c.stroke(); }
  c.restore();
}
function drawField(c, S) {
  const u = S.demo ? 0.5 : S.win ? 1 : clamp(S.t / 110, 0, 1) * 0.6 + 0.15;
  const g = c.createLinearGradient(0, 0, 0, GROUND); g.addColorStop(0, '#74bcd6'); g.addColorStop(0.62, '#fbe6b8'); g.addColorStop(1, '#f7b98a');
  c.fillStyle = g; c.fillRect(0, 0, W, 460);
  // 初日
  const sy = lerp(300, 150, u), sx = 520;
  c.save(); c.translate(sx, sy); c.rotate(S.t * 0.08); c.fillStyle = 'rgba(255,255,255,.28)';
  for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(-38, -620); c.lineTo(38, -620); c.fill(); } c.restore();
  dot(c, sx, sy, 62, '#ef5a3c');
  // ふじさん
  c.beginPath(); c.moveTo(20, 350); c.quadraticCurveTo(210, 300, 285, 168); c.lineTo(375, 168); c.quadraticCurveTo(450, 300, 660, 350); c.fillStyle = '#5b83b5'; c.fill();
  c.beginPath(); c.moveTo(285, 168); c.lineTo(375, 168); c.quadraticCurveTo(396, 206, 420, 236); c.lineTo(388, 224); c.lineTo(362, 250); c.lineTo(332, 222); c.lineTo(300, 250); c.lineTo(272, 224); c.lineTo(240, 236); c.quadraticCurveTo(266, 204, 285, 168); c.fillStyle = '#fff'; c.fill();
  // くも(絵まきもの ふう)
  for (let i = 0; i < 3; i++) { const x = ((i * 310 + S.t * (9 + i * 3)) % 960) - 130, y = 128 + i * 62; c.fillStyle = 'rgba(255,250,232,.82)'; c.beginPath(); c.roundRect(x - 80, y, 170, 24, 12); c.roundRect(x - 40, y - 20, 130, 26, 13); c.fill(); }
  // 松の おか
  c.beginPath(); c.moveTo(0, 352); c.quadraticCurveTo(180, 318, 360, 350); c.quadraticCurveTo(560, 376, W, 330); c.lineTo(W, 460); c.lineTo(0, 460); c.fillStyle = '#86b883'; c.fill();
  for (const [x, y, s] of [[232, 338, 0.8], [610, 350, 1], [672, 342, 0.75]]) { c.fillStyle = '#7a5742'; c.fillRect(x - 4 * s, y - 34 * s, 8 * s, 38 * s); for (const [a, b, r] of [[-15, -32, 21], [13, -44, 21], [0, -62, 17]]) dot(c, x + a * s, y + b * s, r * s, '#3f7d5b', r * s * 0.55); }
  c.fillStyle = '#d9b877'; c.fillRect(0, GROUND - 14, W, 90); c.fillStyle = '#c7a262'; for (let i = 0; i < 9; i++) c.fillRect(i * 88 + 20, GROUND + 4 + (i % 3) * 7, 32, 4);
}
function drawPaper(c, S) {
  const C = S.cur, y0 = 440;
  c.fillStyle = '#b92f27'; c.fillRect(0, y0, W, H - y0);
  c.strokeStyle = 'rgba(255,220,160,.16)'; c.lineWidth = 3;            // 青海波
  for (let r = 0; r < 14; r++) for (let i = -1; i < 10; i++) { const x = i * 84 + (r % 2) * 42, y = y0 + 30 + r * 58; if (x > 70 && x < W - 70 && y > 520 && y < 1120) continue; for (const q of [40, 26]) { c.beginPath(); c.arc(x, y, q, Math.PI, 0); c.stroke(); } }
  c.fillStyle = INK; c.fillRect(0, y0, W, 8);
  c.save(); c.translate(0, S.slide * 60); c.globalAlpha = 1 - S.slide * 0.8;
  c.fillStyle = 'rgba(60,10,10,.35)'; c.fillRect(48, 478, 640, 702); c.fillStyle = PAPER; c.fillRect(40, 468, 640, 702);
  c.strokeStyle = C.gold ? GOLD : '#eadfc2'; c.lineWidth = C.gold ? 12 : 3; c.strokeRect(50, 478, 620, 682);
  text(c, C.gold ? 'きんの ひつじ!' : KANJI[C.k][0], W / 2, 513, 36, C.gold ? '#b57a10' : INK, null);
  // お手本
  c.lineCap = c.lineJoin = 'round';
  C.g.forEach((g, i) => { if (C.done[i]) return; path(c, g); c.strokeStyle = C.gold ? '#f4dfa4' : '#e3d9c3'; c.lineWidth = 40; c.stroke(); });
  const hi = hint(C);
  if (hi >= 0 && !S.over) {
    const g = C.g[hi]; path(c, g); c.strokeStyle = '#f3aa9a'; c.lineWidth = 40; c.stroke();
    c.setLineDash([2, 17]); c.strokeStyle = '#fff'; c.lineWidth = 6; c.stroke(); c.setLineDash([]);
  }
  C.done.forEach(d => { if (d) inkLine(c, d.pts, C.gold ? '#d99a1c' : INK); });
  if (hi >= 0 && !S.pen && !S.over) {
    const g = C.g[hi], u = ((S.t - C.born) * 0.9 % 1.25), i = clamp(u, 0, 1) * 23, a = g[Math.floor(i)];
    dot(c, g[0].x, g[0].y, 24 + Math.sin(S.t * 8) * 3, RED); text(c, String(C.n + 1), g[0].x, g[0].y + 1, 28, '#fff', null);
    if (u < 1.05) brush(c, a.x, a.y, 0.45);
  }
  c.restore();
  // ぶんちん
  c.fillStyle = INK; c.beginPath(); c.roundRect(W / 2 - 170, 452, 340, 20, 9); c.fill(); c.fillStyle = GOLD; c.fillRect(W / 2 - 150, 459, 300, 4);
  for (const d of S.dots) { c.globalAlpha = 1 - d.t / 0.6; dot(c, d.x, d.y, 14, INK); c.globalAlpha = 1; }
  if (S.pen) { inkLine(c, S.pen.pts, C.gold ? '#d99a1c' : INK); brush(c, S.pen.x, S.pen.y, 1); }
}
function brush(c, x, y, a) {
  c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(0.5);
  c.fillStyle = INK; c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(-26, -30, -14, -62); c.lineTo(14, -62); c.quadraticCurveTo(26, -30, 0, 6); c.fill();
  c.fillStyle = RED; c.fillRect(-15, -78, 30, 18); c.fillStyle = '#c98a4b'; c.beginPath(); c.roundRect(-12, -240, 24, 164, 8); c.fill(); c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); c.restore();
}
function hanamaru(c, x, y, r, u) {                              // 赤ペンの はなまる
  c.save(); c.translate(x, y); c.rotate(-0.2); c.strokeStyle = RED; c.lineWidth = r * 0.09; c.lineCap = 'round'; c.beginPath();
  const N = Math.floor(120 * u);
  for (let i = 0; i <= N; i++) { const k = i / 120; let a, q; if (k < 0.45) { a = k / 0.45 * 12.5; q = r * 0.62 * k / 0.45; } else { a = 12.5 + (k - 0.45) / 0.55 * 6.4; q = r * (0.8 + 0.2 * Math.abs(Math.sin((a - 12.5) * 2.5))); } c.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
  c.stroke(); c.restore();
}
function draw(c, S, hud) {
  c.save();
  if (S.shake > 0) c.translate(rnd(-1, 1) * S.shake * 0.5, rnd(-1, 1) * S.shake * 0.5);
  drawField(c, S); drawMochi(c, S);
  for (const o of S.oni.slice().sort((a, b) => b.r - a.r)) {
    dot(c, o.x, GROUND + 4, o.r * 0.8, 'rgba(60,40,30,.25)', 9); drawOni(c, o, o.x, GROUND + 4, o.t, o.kb > 60 ? 'ko' : '');
    if (o.hp < o.max || o === S.boss) { const w = o === S.boss ? 200 : o.r * 1.6, y = GROUND - o.r * 2.3; const bx = clamp(o.x, w / 2 + 8, W - w / 2 - 8); c.fillStyle = INK; c.fillRect(bx - w / 2 - 3, y - 3, w + 6, 16); c.fillStyle = RED; c.fillRect(bx - w / 2, y, w * o.hp / o.max, 10); }
  }
  for (const m of S.moji) if (m.mode === 'guard' || m.mode === 'run' || m.mode === 'party') { dot(c, m.x, GROUND + 5, 34 * m.z, 'rgba(60,40,30,.25)', 8); drawMoji(c, m, S.t, m.x, m.y + 4, m.z, m.mode); }
  for (const f of S.fly) { c.save(); c.translate(f.x, f.y - f.o.r); c.rotate(f.a); drawOni(c, f.o, 0, f.o.r, f.o.t, f.full ? 'full' : 'ko'); c.restore(); }
  drawPaper(c, S);
  for (const m of S.moji) if (m.mode === 'birth' || m.mode === 'leap' || m.mode === 'gone') drawMoji(c, m, S.t, m.x, m.y, m.z, m.mode);
  if (S.mark && S.mark.t < 1.1) {
    const k = S.mark, a = clamp((1.1 - k.t) * 4, 0, 1), good = k.q >= HANAMARU; c.globalAlpha = a;
    if (good) hanamaru(c, 590, 560, 72, clamp(k.t / 0.25, 0, 1));
    text(c, k.text, 590, 650, 34, good ? RED : k.q >= 0.55 ? '#3f7d5b' : '#6c5fa0');
    c.globalAlpha = 1;
  }
  for (const p of S.parts) { c.globalAlpha = clamp((p.life - p.t) * 4, 0, 1); dot(c, p.x, p.y, p.r, p.c); } c.globalAlpha = 1;
  for (const p of S.pops) { const u = p.t / p.life, k = u < 0.15 ? 0.6 + u / 0.15 * 0.55 : 1; c.globalAlpha = clamp((1 - u) * 4, 0, 1); text(c, p.text, p.x, p.y - u * 34, p.size * k, p.color); } c.globalAlpha = 1;
  c.restore();
  if (S.bite > 0) { c.fillStyle = `rgba(216,56,43,${S.bite * 0.5})`; c.fillRect(0, 0, W, H); }
  if (!hud) return;
  // HUD
  c.fillStyle = 'rgba(251,244,226,.9)'; c.beginPath(); c.roundRect(14, 12, 290, 58, 29); c.fill(); text(c, fmt(S.shown) + ' てん', 159, 42, 34, INK, null);
  if (S.mult > 1) { const s = S.mark ? 1 + Math.max(0, 0.3 - S.mark.t) : 1; c.fillStyle = RED; c.beginPath(); c.roundRect(516 - 12, 10, 202, 64, 32); c.fill(); text(c, `💮×${S.mult}`, 605, 43, 40 * s, '#fff', null); }
  if (!S.boss && !S.over) { c.fillStyle = 'rgba(38,34,47,.35)'; c.beginPath(); c.roundRect(322, 34, 138, 14, 7); c.fill(); c.fillStyle = '#8b5fb8'; c.beginPath(); c.roundRect(322, 34, Math.max(14, 138 * clamp(S.t / BOSS_T, 0, 1)), 14, 7); c.fill(); text(c, '👹', 466, 41, 30, INK, null); }
  if (S.over) text(c, S.win ? 'あっぱれ!' : 'もちが なくなった…', W / 2, 800, S.win ? 100 : 60, RED);
}

// ===== デモ(せつめい画面で じどうで書く) =====
function demoInput(S, dt) {
  const D = S.dm || (S.dm = { w: 0.5, i: 0 });
  if (!S.pen) { D.w -= dt; if (D.w > 0) return; const g = S.cur.g[hint(S.cur)]; D.g = g; D.i = 0; D.a = rnd(-10, 10); penDown(S, g[0].x, g[0].y); return; }
  D.i += 700 * dt / D.g.len * 23;
  const p = D.g[Math.min(23, Math.floor(D.i))]; penMove(S, p.x + Math.sin(D.i * 0.4) * D.a, p.y + Math.cos(D.i * 0.4) * D.a);
  if (D.i >= 24) { penUp(S); D.w = S.cur.n ? 0.12 : 0.7; }
}

// ===== すすめる・そうさ =====
let G = newState(false), DM = newState(true), playing = false, shownResult = false, last = 0, best = 0, shareText = '', pid = null, show = [];
try { best = Number(localStorage.getItem('kakizome-alive-best')) || 0; } catch (e) { best = 0; }
function start() {
  initAudio(); G = newState(false); playing = true; shownResult = false; beatI = 0; beatAt = 0; pid = null;
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
}
function showResult() {
  shownResult = true;
  const S = G, isBest = S.score > best; let r = 0;
  RANKS.forEach(([v], i) => { if (S.score >= v) r = i; });
  if (isBest) { best = S.score; try { localStorage.setItem('kakizome-alive-best', String(Math.round(best))); } catch (e) { /* 保存できなくても遊べる */ } }
  const byQ = S.all.slice().sort((a, b) => b.q - a.q), next = RANKS[r + 1];
  show = byQ.length > 5 ? [...byQ.slice(0, 4), byQ[byQ.length - 1]] : byQ;
  $('resTitle').textContent = `${S.win ? '🎍 あっぱれ!' : ''}${RANKS[r][1]}`;
  $('resInfo').textContent = `かいた字 ${S.all.length}こ ・ 💮 ${S.hana}こ ・ 👹 ${S.kills}ひき`;
  $('resOshii').textContent = !S.win && S.boss ? `おしい!おおおに のこり ${Math.max(1, Math.ceil(S.boss.hp / S.boss.max * 100))}%!`
    : S.best < MAX_MULT ? `はなまるを つづけると 字が でっかく!\n(こんかい さいこう ×${S.best})`
    : next ? `あと ${fmt(next[0] - S.score)}てんで「${next[1]}」!` : 'これいじょうの 字は ない!';
  $('resBest').textContent = isBest ? '🎉 じこベスト こうしん!' : `じこベスト ${fmt(best)}てん`;
  shareText = `🖌️ いきてる書き初め\n${S.win ? '🎍 おおおに たいじ!' : '👹 もちを たべられた…'} ${fmt(S.score)}てん\n${S.all.slice(0, 24).map(m => m.q >= HANAMARU ? '💮' : m.q >= 0.55 ? '⭕' : '🌀').join('')}`;
  $('shareBtn').textContent = 'けっかを コピー';
  $('result').classList.remove('hidden');
  const el = $('resScore'), t0 = performance.now();
  (function up(t) { const u = clamp((t - t0) / 900, 0, 1); el.textContent = fmt(S.score * (1 - (1 - u) ** 3)); if (u < 1 && G === S) requestAnimationFrame(up); })(t0);
}
function drawParade(c, t) {
  const g = c.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#fbe6b8'); g.addColorStop(1, '#f7b98a'); c.fillStyle = g; c.fillRect(0, 0, 640, 300);
  dot(c, 320, 150, 120, '#f0745a'); c.fillStyle = '#d9b877'; c.fillRect(0, 236, 640, 64);
  const n = show.length; if (!n) { text(c, 'まだ 1こも かけてない!', 320, 150, 40, INK); return; }
  show.forEach((m, i) => {
    const x = 640 * (i + 0.5) / n, y = 244 - Math.abs(Math.sin(t * 4 + i * 0.8)) * 22; m.rot = 0;
    dot(c, x, 246, 44, 'rgba(60,40,30,.25)', 8); drawMoji(c, m, t, x, y, 1.12, 'party');
    if (n > 1 && (i === 0 || i === n - 1)) text(c, i ? 'へんてこ賞' : 'いちばん!', x, 276, 23, i ? '#6c5fa0' : RED);
  });
}
function pos(e) { const r = cv.getBoundingClientRect(), b = cv.clientLeft, s = W / cv.clientWidth; return [(e.clientX - r.left - b) * s, (e.clientY - r.top - b) * s]; }
const canPlay = () => playing && !G.over;
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); if (!canPlay() || pid !== null || G.auto || (e.pointerType === 'mouse' && e.button)) return;
  const [x, y] = pos(e); if (y < 440) return;
  pid = e.pointerId; try { cv.setPointerCapture(pid); } catch (_e) { /* なくても遊べる */ } penDown(G, x, y);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId !== pid || !canPlay() || !G.pen) return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const q of list.length ? list : [e]) penMove(G, ...pos(q));
});
const lift = e => { if (e.pointerId !== pid) return; pid = null; if (canPlay()) penUp(G); };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
const isKey = e => e.key === ' ' || e.key === 'Enter';
addEventListener('keydown', e => {
  if (!isKey(e) || e.target.tagName === 'BUTTON' || e.target.tagName === 'A') return;
  e.preventDefault(); if (e.repeat) return;
  if (!playing || shownResult) { start(); return; }
  if (canPlay() && !G.pen) { const g = G.cur.g[hint(G.cur)]; penDown(G, g[0].x, g[0].y); G.auto = { g, d: 0 }; }
});
const keyOff = () => { if (G.auto) { G.auto = null; penUp(G); } };
addEventListener('keyup', e => { if (isKey(e)) keyOff(); });
addEventListener('blur', keyOff);
$('startBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);
$('muteBtn').addEventListener('click', e => { muted = !muted; const b = e.currentTarget; b.textContent = muted ? '🔇' : '🔊'; b.setAttribute('aria-label', muted ? '音を出す' : '音を消す'); if (out) out.gain.value = muted ? 0 : 0.8; b.blur(); });
$('shareBtn').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(shareText); b.textContent = 'コピーしたよ!'; }
  catch (_e) {
    const ta = document.createElement('textarea'); ta.value = shareText; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_f) { ok = false; }
    ta.remove(); b.textContent = ok ? 'コピーしたよ!' : 'コピーできなかった';
  }
});
function frame(now) {
  const dt = Math.min(0.04, (now - last) / 1000 || 0); last = now;
  if (playing) {
    if (!G.over) music(G);
    if (!shownResult) update(G, dt);
    if (G.over && !shownResult && G.overT > (G.win ? 2.6 : 1.4)) showResult();
    if (shownResult) drawParade(px, now / 1000);
  } else {
    demoInput(DM, dt); update(DM, dt); if (DM.t > 40) DM = newState(true);
    dx.setTransform(0.75, 0, 0, 0.75, 0, -165); draw(dx, DM, false);
  }
  if (!shownResult) draw(cx, G, playing);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
