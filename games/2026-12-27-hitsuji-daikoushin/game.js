'use strict';
/* ふえすぎ!ひつじの大こうしん
 * おす = ゆびの所に細い列で「ぎゅっ」 / はなす = 横いっぱいに「もこーっ」。
 * 鳥居は「くぐったひつじ1とうずつ」が増えるので、群れの形そのものが作戦になる。
 * 絵はすべて Canvas、音はすべて Web Audio で自前生成。 */

const $ = id => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d');
const W = 720, H = 1200, TAU = Math.PI * 2;
const L = 46, R = 674;            // 道の左右のさく
const CY = 800;                   // 群れの中心(画面上のy)
const MAX = 300;                  // 画面にいるひつじの上限。こえた分は雲にのって先にゴールへ
const C = { night: '#2b2d6e', red: '#e8452f', cream: '#fff8e8', gold: '#ffc93c', green: '#4fb58f', ink: '#2b2d5e', river: '#3f7fd0' };
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const BEST_KEY = 'hitsuji-daikoushin-best';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- 音 ---------- */
let ac = null, master = null, muted = false, noiseBuf = null;
function initAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.5;
      const comp = ac.createDynamicsCompressor();
      master.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  } catch (e) { ac = null; }
}
function tone(f, dur, type, vol, f2, delay) {
  if (!ac) return;
  const t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, freq) {
  if (!ac) return;
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur);
}
function baa(p, vol) {            // 「メェ〜」: のこぎり波をふるわせて鼻にかける
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), v = ac.createOscillator(), vg = ac.createGain(),
    f = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(p * 1.1, t); o.frequency.linearRampToValueAtTime(p * 0.88, t + 0.42);
  v.frequency.value = 17; vg.gain.value = p * 0.07; v.connect(vg); vg.connect(o.frequency);
  f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 1.4;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  o.connect(f); f.connect(g); g.connect(master);
  o.start(t); v.start(t); o.stop(t + 0.47); v.stop(t + 0.47);
}
const PENTA = [0, 2, 4, 7, 9];
const note = i => 392 * Math.pow(2, (PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);
const MEL = [0, -1, 2, 2, 3, -1, 2, -1, 4, 3, 2, -1, 1, -1, 2, -1, 0, -1, 2, 2, 3, -1, 5, -1, 4, 3, 2, 1, 0, -1, -1, -1];
let bgmT = 0, bgmI = 0;
function bgm(dt) {
  bgmT -= dt;
  if (bgmT > 0) return;
  bgmT += lerp(0.2, 0.145, prog()); if (bgmT < 0) bgmT = 0;
  const n = MEL[bgmI % 32];
  if (n >= 0) tone(note(n), 0.16, 'triangle', 0.09);
  if (bgmI % 4 === 0) tone(bgmI % 8 ? 147 : 98, 0.18, 'sine', 0.2, 60);
  if (bgmI % 2 === 1) noise(0.035, 0.035, 6000);
  bgmI++;
}

/* ---------- 状態 ---------- */
let state = 'intro';              // intro | play | tower | result
let sheep = [], rows = [], parts = [], pops = [], flyers = [];
let dist = 0, len = 1, time = 0, bank = 0, shown = 0, peak = 0, lost = 0;
let cx = W / 2, tx = W / 2, pack = 0, pressed = false, shake = 0, rankT = 0;
let popN = 0, popT = 0, baaT = 0, punch = 0, deadT = 0, newBest = false, rescued = false;
let tw = null;
let sndDup = 0, sndLost = 0;
const keys = {};
let best = 0;
try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { /* 保存できなくても遊べる */ }

const prog = () => clamp(dist / len, 0, 1);
const speed = () => lerp(255, 385, prog());
const total = () => sheep.length + bank;
const wy = s => dist + H - s.y;             // 画面y → コース上の位置
const sy = y => H - (y - dist);             // コース上の位置 → 画面y

function newSheep(x, y, g) {
  return { x, y, g, u: rand(-1, 1), v: rand(-1, 1), ph: rand(0, TAU), born: 0, kind: Math.random() < 0.06 ? 1 : 0, jx: rand(-6, 6), jy: rand(-9, 9) };
}

/* ---------- コース ---------- */
let gid = 0;
const gate = (y, x, w, m) => ({ t: 'gate', y, x, w, m, hit: 0, n: 0 });
function buildCourse() {
  rows = []; gid = 0;
  let y = 1150;
  const gates = (...gs) => { const id = ++gid; gs.forEach(g => { g.id = id; rows.push(g); }); };
  const stray = (y0, n, wide) => {
    for (let i = 0; i < n; i++)
      rows.push({ t: 'stray', y: y0 + (i % 2) * 60, x: W / 2 + (n > 1 ? (i / (n - 1) - 0.5) : 0) * wide, ph: rand(0, 6) });
  };
  const wolf = (y0, x, move) => rows.push({ t: 'wolf', y: y0, x, bx: x, move: move || 0, belly: -1, max: 1, full: 0, ph: rand(0, 6), chomp: 0 });
  const bridge = (y0, l, x, w) => rows.push({ t: 'bridge', y: y0, y1: y0 + l, x, w });
  const tip = (y0, s) => rows.push({ t: 'tip', y: y0, s });

  // さいしょの30秒は、あそびながら操作をおぼえる区間
  tip(y - 100, 'はなして もこーっ!'); stray(y, 9, 520); y += 620;
  gates(gate(y, W / 2, 560, 2)); y += 640;
  tip(y - 100, 'とりいの まえで おして ぎゅっ!'); gates(gate(y, 210, 150, 5)); y += 760;
  tip(y - 100, 'おしたまま はしを わたれ!'); bridge(y, 420, W / 2 + 60, 290); y += 1000;
  stray(y, 10, 540); y += 460;
  gates(gate(y, 190, 250, 2), gate(y, 530, 250, 2)); y += 700;
  wolf(y, W / 2); y += 620;

  const KINDS = ['jackpot', 'bridge', 'wolves', 'greedy', 'twin', 'bridgeGate'];
  let bag = [], lastK = '';
  for (let i = 0; i < 25; i++) {
    const d = i / 24;             // 0→1 でむずかしく
    if (!bag.length) bag = KINDS.slice().sort(() => Math.random() - 0.5);
    let k = bag.pop();
    if (k === lastK && bag.length) { const z = bag.pop(); bag.push(k); k = z; }
    lastK = k;
    const gap = lerp(640, 760, d);
    if (k === 'jackpot') {        // 細い×5 か、広い×2 か
      const left = Math.random() < 0.5, nx = left ? rand(110, 150) : rand(570, 610);
      gates(gate(y, nx, lerp(140, 112, d), 5), gate(y, left ? 460 : 260, 330, 2));
      y += gap;
    } else if (k === 'bridge') {
      const l = lerp(420, 640, d);
      bridge(y, l, rand(200, 520), lerp(280, 215, d)); y += l + gap - 60;
    } else if (k === 'wolves') {  // オオカミのあいだをぬける
      const g = rand(190, 530), hw = lerp(175, 140, d);
      if (g - hw > 80) wolf(y, g - hw); if (g + hw < 640) wolf(y, g + hw);
      if (g - hw * 2 > 110) wolf(y + 40, g - hw * 1.9); if (g + hw * 2 < 610) wolf(y + 40, g + hw * 1.9);
      y += 420; stray(y, 7, 540); y += gap - 160;
    } else if (k === 'greedy') {  // オオカミをぎゅっとよけて、すぐもこーっと広がる
      wolf(y, rand(230, 490), lerp(60, 170, d)); y += lerp(430, 480, d);
      gates(gate(y, W / 2, 580, 2)); y += gap;
    } else if (k === 'twin') {    // まんなかがオオカミ
      gates(gate(y, 170, 220, 3), gate(y, 550, 220, 3)); wolf(y - 30, W / 2, 0); y += gap;
    } else {                      // はしの上の鳥居
      const x = rand(200, 520), l = lerp(430, 560, d);
      bridge(y, l, x, lerp(290, 235, d)); gates(gate(y + l * 0.55, x, 130, 3)); y += l + gap - 60;
    }
  }
  rows.push({ t: 'goal', y });
  len = y;
  rows.sort((a, b) => a.y - b.y);
}

/* ---------- 進行 ---------- */
function start() {
  initAudio();
  buildCourse();
  sheep = []; parts = []; pops = []; flyers = [];
  dist = 0; time = 0; bank = 0; shown = 5; peak = 5; lost = 0;
  cx = tx = W / 2; pack = 0; pressed = false; shake = 0; rankT = 0; deadT = 0; punch = 0;
  popN = 0; popT = 0; bgmT = 0; bgmI = 0; tw = null; newBest = false; rescued = false;
  for (let i = 0; i < 5; i++) sheep.push(newSheep(W / 2 + (i - 2) * 40, CY + (i % 2) * 30, 0));
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  state = 'play';
  baa(420, 0.4);
}

function addSheep(s) {
  if (sheep.length < MAX) { sheep.push(s); return; }
  bank++;
  if (flyers.length < 40) flyers.push({ x: s.x, y: s.y, t: 0, vx: rand(-60, 60) });
}
function pop(x, y, txt, col, size) { pops.push({ x, y, txt, col, size: size || 40, t: 0 }); if (pops.length > 14) pops.shift(); }
function puff(x, y, col, n, sp) {
  for (let i = 0; i < n && parts.length < 220; i++) {
    const a = rand(0, TAU), v = rand(0.3, 1) * sp;
    parts.push({ k: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, r: rand(4, 10), col, t: 0, life: rand(0.35, 0.7) });
  }
}

function loseSheep(s, how) {
  lost++; sndLost++;
  if (how === 'fall') {
    if (parts.length < 260) parts.push({ k: 1, x: s.x, y: s.y, vx: (s.x - cx) * 0.6, vy: -60, r: 1, t: 0, life: 0.75 });
  } else puff(s.x, s.y, C.cream, 3, 120);
}

function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 30); punch = Math.max(0, punch - dt * 4);
  for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.k ? 520 : 160) * dt; }
  parts = parts.filter(p => p.t < p.life);
  for (const p of pops) p.t += dt;
  pops = pops.filter(p => p.t < 0.95);
  for (const f of flyers) { f.t += dt; f.x += f.vx * dt; f.y -= (200 + f.t * 900) * dt; }
  flyers = flyers.filter(f => f.y > -60);
  if (state === 'tower') { updateTower(dt); return; }
  if (state !== 'play') return;
  bgm(dt);

  // 操作: おしている間は指の所へ。はなすとその場で広がる
  const kb = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
  if (kb) tx = clamp(tx + kb * 620 * dt, L + 20, R - 20);
  const hold = pressed || keys[' '];
  pack = clamp(pack + (hold ? dt / 0.16 : -dt / 0.26), 0, 1);
  cx += clamp((tx - cx) * 14 * dt, -1500 * dt, 1500 * dt);
  const v = speed();
  dist += v * dt;

  // 群れの形: 並び順(ランク)で目標位置をくばると、何とうでもきれいに広がる
  const n = sheep.length;
  rankT -= dt;
  if (rankT <= 0 && n) {
    rankT = 0.12;
    const o = sheep.slice().sort((a, b) => a.x - b.x);
    o.forEach((s, i) => { s.u = n > 1 ? i / (n - 1) * 2 - 1 : 0; });
    // 同じ列の中で前後にくばる
    const col = Math.max(1, Math.round(Math.sqrt(n) * lerp(1.7, 0.75, pack)));
    const per = Math.ceil(n / col);
    for (let c = 0; c < n; c += per) {
      const seg = o.slice(c, c + per).sort((a, b) => a.y - b.y);
      seg.forEach((s, i) => { s.v = seg.length > 1 ? i / (seg.length - 1) * 2 - 1 : ((c / per) % 2 ? 0.4 : -0.4); });
    }
  }
  const q = Math.sqrt(n);
  const wPack = 8 + 5.0 * q, wWide = Math.min(300, 46 + 34 * q);
  const hw = lerp(wWide, wPack, pack), hh = lerp(14 + 7 * q, 18 + 14.5 * q, pack);
  const lo = Math.max(L + 14, cx - hw), hi = Math.min(R - 14, cx + hw);
  for (const s of sheep) {
    const gx = lerp((lo + hi) / 2, s.u < 0 ? lo : hi, Math.abs(s.u) * (1 - pack * 0.45 * s.v * s.v)) + s.jx * (1 - pack * 0.4), gy = CY + s.v * hh + s.jy;
    s.x += clamp((gx - s.x) * 9 * dt, -1300 * dt, 1300 * dt);
    s.y += (gy - s.y) * 6 * dt;
    s.born += dt; s.ph += dt * 15;
  }

  collide(dt);
  sounds(dt);

  shown += (total() - shown) * Math.min(1, dt * 9);
  peak = Math.max(peak, total());
  if (sheep.length === 0) {
    deadT += dt;
    if (rescued) { if (deadT > 1.1) endPlay(false); } else if (deadT > 0.6) rescue();
  } else if (dist + H - CY >= len) endPlay(true);
}
// 1回だけ、ぜんめつしても隊長が5とう つれてくる(橋の上では待つ)
function rescue() {
  const pos = dist + H - CY;
  if (rows.some(o => o.t === 'bridge' && pos > o.y - 200 && pos < o.y1 + 90)) return;
  rescued = true; deadT = 0;
  const g = rows.reduce((m, o) => o.t === 'gate' && o.y <= pos + 60 ? Math.max(m, o.id) : m, 0);
  for (let i = 0; i < 5; i++) sheep.push(newSheep(cx + (i - 2) * 12, CY - 90, g));
  pop(W / 2, 520, 'たいちょうの たすけ!', C.gold, 54); baa(420, 0.4);
  [0, 2, 4].forEach((k, i) => tone(note(k + 3), 0.2, 'triangle', 0.18, 0, i * 0.08));
}

function collide(dt) {
  let dead = null;
  const kill = (s, how) => { if (s.dead) return; s.dead = true; dead = true; loseSheep(s, how); };
  for (const o of rows) {
    const y = sy(o.y);
    if (y < -120) break;          // まだ画面の外(rowsは手前から順)
    if (o.done) continue;
    if (o.t === 'gate') {
      for (let i = 0, n = sheep.length; i < n; i++) {
        const s = sheep[i];
        if (s.g >= o.id || wy(s) < o.y) continue;
        if (Math.abs(s.x - o.x) > o.w / 2) continue;
        s.g = o.id;               // 1つの列では1回だけ
        for (let k = 1; k < o.m; k++) addSheep(newSheep(s.x + rand(-16, 16), s.y + rand(-2, 26), o.id));
        o.n += o.m - 1; o.hit = 1; sndDup += o.m - 1; punch = 1;
      }
      o.hit = Math.max(0, o.hit - dt * 5);
      if (y > H + 60) {
        o.done = true;
      } else if (o.n && !o.told && y > CY + 40 + Math.sqrt(sheep.length) * 8) {
        o.told = true;
        pop(clamp(o.x, 130, 590), 470, '+' + o.n + 'とう!', o.m >= 5 ? C.gold : '#fff', o.m >= 5 ? 72 : 54);
        if (o.m >= 5) { shake = 9; tone(784, 0.3, 'triangle', 0.2); tone(1175, 0.4, 'triangle', 0.2, 0, 0.09); }
      }
    } else if (o.t === 'stray') {
      for (const s of sheep) {
        if (Math.abs(s.x - o.x) < 40 && Math.abs(s.y - y) < 40) {
          o.done = true; addSheep(newSheep(o.x, y, s.g)); sndDup++; punch = 1;
          puff(o.x, y, '#fff', 5, 110); break;
        }
      }
      if (y > H + 60) o.done = true;
    } else if (o.t === 'wolf') {
      if (o.belly < 0) o.belly = o.max = Math.max(3, Math.round(sheep.length * 0.3));
      o.x = o.bx + (o.belly > 0 ? Math.sin(time * 1.5 + o.ph) * o.move : 0);
      o.chomp = Math.max(0, o.chomp - dt * 5);
      if (o.belly === 0) o.full += dt;
      for (const s of sheep) {
        if (o.belly <= 0) break;
        if (!s.dead && Math.hypot(s.x - o.x, (s.y - y) * 0.9) < 47) {
          o.belly--; if (!o.chomp) { noise(0.08, 0.35, 900); tone(190, 0.1, 'square', 0.1, 90); }
          o.chomp = 1; shake = Math.max(shake, 5); kill(s, 'eat');
          if (o.belly === 0) { pop(o.x, y - 70, 'おなか いっぱい…', '#fff', 32); tone(120, 0.35, 'sawtooth', 0.12, 70); }
        }
      }
      if (y > H + 100) o.done = true;
    } else if (o.t === 'bridge') {
      for (const s of sheep) {
        const p = wy(s);
        if (p > o.y && p < o.y1 && Math.abs(s.x - o.x) > o.w / 2 + 7) kill(s, 'fall');
      }
      if (sy(o.y1) > H + 60) {
        o.done = true;
      }
    }
  }
  if (dead) sheep = sheep.filter(s => !s.dead);
}

function sounds(dt) {
  popT -= dt; baaT -= dt;
  if (sndDup && popT <= 0) {      // ふえるほど音が上がっていく
    popN = Math.min(popN + 1, 14); popT = 0.05;
    tone(note(popN), 0.09, 'sine', 0.2, note(popN) * 1.25);
    if (baaT <= 0) { baa(rand(380, 560), 0.22); baaT = 0.35; }
    sndDup = 0;
  } else if (popT < -0.7) popN = 0;
  if (sndLost && baaT <= 0) { baa(rand(620, 760), 0.28); tone(700, 0.35, 'sine', 0.1, 180); baaT = 0.16; }
  sndLost = 0;
}

/* ---------- さいごの ひつじタワー(1とう=1m) ---------- */
const MARKS = [[2, 'かがみもち'], [10, 'おおとりい'], [40, 'おしろ'], [150, 'だいかんらんしゃ'], [333, 'でんぱとう'], [828, 'せかいいちの ビル'], [1700, 'くものうえ'], [3776, 'ふじさん'], [8849, 'エベレスト'], [20000, 'うちゅう']];
function endPlay(goal) {
  const m = total();
  tw = { m, goal, h: 1, t: 0, dur: clamp(2.2 + Math.log10(m + 1) * 0.9, 2.2, 6), passed: 0, step: 0, end: 0 };
  pressed = false;
  if (m > best) { best = m; newBest = true; try { localStorage.setItem(BEST_KEY, String(m)); } catch (e) { /* noop */ } }
  if (m === 0) { showResult(); return; }
  state = 'tower'; pops = []; parts = []; flyers = [];
  [0, 2, 4, 5].forEach((k, i) => tone(note(k), 0.3, 'triangle', 0.2, 0, i * 0.1));
}
function updateTower(dt) {
  tw.t += dt;
  const p = clamp(tw.t / tw.dur, 0, 1);
  tw.h = Math.max(1, Math.pow(tw.m, 1 - Math.pow(1 - p, 2)));   // 指数でぐんぐんのびる
  if (p >= 1) tw.h = tw.m;
  tw.step -= dt;
  if (p < 1 && tw.step <= 0) { tw.step = 0.09; tone(300 + p * 900, 0.08, 'triangle', 0.13, 380 + p * 1100); }
  while (tw.passed < MARKS.length && tw.h >= MARKS[tw.passed][0]) {
    pops.length = 0; pop(W / 2, 300, MARKS[tw.passed][1] + ' ごえ!', C.gold, 50); tw.passed++;
    tone(1046, 0.25, 'triangle', 0.16); shake = 6;
  }
  if (p >= 1) {
    if (!tw.end) { baa(430, 0.5); baa(560, 0.35); shake = 12; for (let i = 0; i < 6; i++) puff(rand(200, 520), 420, pick([C.gold, C.red, '#fff']), 10, 380); }
    tw.end += dt;
    if (tw.end > 1.3) showResult();
  }
}
function showResult() {
  if (state === 'result') return;
  state = 'result';
  const m = tw.m, next = MARKS.find(k => k[0] > m), over = MARKS.filter(k => k[0] <= m).pop();
  $('resTitle').textContent = tw.goal ? 'ひつじタワー かんせい!' : m ? 'さきに いった ひつじで タワー!' : 'ひつじが いなくなっちゃった…';
  $('resScore').textContent = m.toLocaleString() + 'm';
  $('resInfo').textContent = (over ? '「' + over[1] + '」より たかい!\n' : '') + '🐑 ' + m.toLocaleString() + 'とう とうちゃく / ' + lost.toLocaleString() + 'とう まいご';
  $('resOshii').textContent = next ? '「' + next[1] + '」まで あと ' + (next[0] - m).toLocaleString() + 'm!' : 'うちゅうまで とどいた!!';
  $('resBest').textContent = (newBest ? '🎉 しんきろく! ' : '') + 'ベスト: ' + best.toLocaleString() + 'm';
  $('shareBtn').textContent = 'けっかを コピー';
  $('result').classList.remove('hidden');
}

/* ---------- 絵: ひつじ ---------- */
function outlined(g, fill, lw) { g.fillStyle = fill; g.fill(); g.lineWidth = lw; g.strokeStyle = C.ink; g.stroke(); }
function fluffPath(g, x, y, rx, ry, n, rot) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + (rot || 0), b = (i + 1) / n * TAU + (rot || 0), m = (a + b) / 2;
    if (!i) g.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
    g.quadraticCurveTo(x + Math.cos(m) * rx * 1.42, y + Math.sin(m) * ry * 1.42, x + Math.cos(b) * rx, y + Math.sin(b) * ry);
  }
  g.closePath();
}
// おくへ走るひつじ(ふりむき顔)。frame:0-3 の足ばたばた、kind:1=ピンクの毛
function drawSheep(g, x, y, s, frame, kind) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const k = Math.sin(frame / 4 * TAU) * 3;
  g.strokeStyle = C.ink; g.lineWidth = 4.5;
  g.beginPath(); g.moveTo(-6, 10); g.lineTo(-7, 17 + k); g.moveTo(6, 10); g.lineTo(7, 17 - k); g.stroke();
  fluffPath(g, 0, 3, 12, 9.5, 8, 0.2); outlined(g, kind ? '#ffc9d6' : '#fffdf6', 2.4);
  g.beginPath(); g.ellipse(-9, -7, 5, 2.8, 0.5, 0, TAU); outlined(g, '#6a5a8c', 1.8);
  g.beginPath(); g.ellipse(9, -7, 5, 2.8, -0.5, 0, TAU); outlined(g, '#6a5a8c', 1.8);
  g.beginPath(); g.ellipse(0, -5, 7.5, 7.5, 0, 0, TAU); outlined(g, '#6a5a8c', 1.8);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(-3, -5, 2.4, 0, TAU); g.arc(3, -5, 2.4, 0, TAU); g.fill();
  g.fillStyle = C.ink; g.beginPath(); g.arc(-3, -5.3, 1.2, 0, TAU); g.arc(3, -5.3, 1.2, 0, TAU); g.fill();
  fluffPath(g, 0, -12, 5, 3, 5, 0); g.fillStyle = kind ? '#ffc9d6' : '#fffdf6'; g.fill();
  g.restore();
}
const SPR = [];
for (let kind = 0; kind < 2; kind++) {
  SPR[kind] = [];
  for (let f = 0; f < 4; f++) {
    const c = document.createElement('canvas'); c.width = c.height = 60;
    drawSheep(c.getContext('2d'), 30, 30, 1.35, f, kind); SPR[kind].push(c);
  }
}
// 雲にのった先頭のひつじ「もこ隊長」
function drawLeader(g, x, y, s, t) {
  g.save(); g.translate(x, y + Math.sin(t * 5) * 4); g.scale(s, s); g.lineJoin = 'round'; g.lineCap = 'round';
  fluffPath(g, 0, 26, 36, 9, 8, t * 0.5); outlined(g, '#ffe9a8', 3);
  g.save(); g.translate(22, 6); g.rotate(Math.sin(t * 6) * 0.08);
  g.strokeStyle = C.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 14); g.lineTo(4, -50); g.stroke();
  g.beginPath(); g.moveTo(4, -50); g.quadraticCurveTo(24, -58 + Math.sin(t * 9) * 4, 48, -48); g.lineTo(46, -24); g.quadraticCurveTo(24, -34 + Math.sin(t * 9) * 4, 3, -26); g.closePath(); outlined(g, C.red, 3);
  g.fillStyle = '#fff'; g.font = '900 17px ' + FONT; g.textAlign = 'center'; g.fillText('2027', 26, -34); g.restore();
  fluffPath(g, 0, 8, 22, 17, 9, 0.2); outlined(g, '#fffdf6', 3);
  g.fillStyle = C.red; g.beginPath(); g.ellipse(0, 7, 16, 6, 0, 0, TAU); g.fill();
  for (const d of [-1, 1]) {      // まきづの
    g.beginPath(); g.arc(d * 16, -13, 8, 0, TAU); outlined(g, C.gold, 2.6);
    g.beginPath(); g.arc(d * 16, -13, 3.4, 0, TAU); g.lineWidth = 2; g.stroke();
  }
  g.beginPath(); g.ellipse(0, -9, 14, 13.5, 0, 0, TAU); outlined(g, '#6a5a8c', 2.6);
  const bl = (t % 2.6) < 0.12 ? 0.15 : 1;
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-5, -10, 4.4, 4.8 * bl, 0, 0, TAU); g.ellipse(5, -10, 4.4, 4.8 * bl, 0, 0, TAU); g.fill();
  g.fillStyle = C.ink; g.beginPath(); g.ellipse(-4.6, -9.5, 2.2, 2.6 * bl, 0, 0, TAU); g.ellipse(4.6, -9.5, 2.2, 2.6 * bl, 0, 0, TAU); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 1.8; g.beginPath(); g.arc(0, -3.5, 3, 0.2, Math.PI - 0.2); g.stroke();
  fluffPath(g, 0, -22, 10, 5, 6, 0); outlined(g, '#fffdf6', 2.4);
  g.restore();
}
function drawWolf(g, o, x, y) {
  const fat = 1 + 0.45 * (o.belly < 0 ? 0 : 1 - o.belly / o.max), full = o.belly === 0;
  g.save(); g.translate(x, y); g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = 'rgba(30,30,80,.2)'; g.beginPath(); g.ellipse(0, 40, 44 * fat, 13, 0, 0, TAU); g.fill();
  const b = Math.sin(time * (full ? 2 : 8) + o.ph) * 2;
  g.beginPath(); g.ellipse(0, 18 + b * 0.4, 34 * fat, 26 * (fat * 0.5 + 0.5), 0, 0, TAU); outlined(g, '#5b6484', 4);
  g.beginPath(); g.ellipse(0, 23, 22 * fat, 17 * (fat * 0.5 + 0.5), 0, 0, TAU); g.fillStyle = '#cfd4e6'; g.fill();
  g.translate(0, b);
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * 9, -36); g.lineTo(d * 30, -60); g.lineTo(d * 34, -22); g.closePath(); outlined(g, '#5b6484', 4); }
  g.beginPath(); g.ellipse(0, -16, 35, 28, 0, 0, TAU); outlined(g, '#5b6484', 4);
  if (full) {
    g.strokeStyle = C.ink; g.lineWidth = 4;
    for (const d of [-1, 1]) { g.beginPath(); g.arc(d * 14, -23, 6, 0.1, Math.PI - 0.1); g.stroke(); }
    g.beginPath(); g.arc(0, -4, 6, 0, TAU); outlined(g, C.red, 3);
    g.fillStyle = '#fff'; g.font = '900 24px ' + FONT; g.textAlign = 'center';
    g.fillText('z', 34 + Math.sin(time * 3) * 4, -50 - (time * 16) % 20);
  } else {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-14, -24, 8, 9, 0, 0, TAU); g.ellipse(14, -24, 8, 9, 0, 0, TAU); g.fill();
    g.fillStyle = C.red; g.beginPath(); g.arc(-12, -26, 4, 0, TAU); g.arc(12, -26, 4, 0, TAU); g.fill();
    g.strokeStyle = C.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(-24, -38); g.lineTo(-7, -31); g.moveTo(24, -38); g.lineTo(7, -31); g.stroke();
    const m = 7 + o.chomp * 7 + Math.max(0, Math.sin(time * 7 + o.ph)) * 4;
    g.beginPath(); g.ellipse(0, -4, 17, m, 0, 0, TAU); outlined(g, '#8c1f2c', 3.5);
    g.fillStyle = '#fff'; g.beginPath();
    for (const d of [-9, 0, 9]) { g.moveTo(d - 4, -3 - m * 0.8); g.lineTo(d + 4, -3 - m * 0.8); g.lineTo(d, 3 - m * 0.8); }
    g.fill();
  }
  g.restore();
}

/* ---------- 絵: 鳥居・道・背景 ---------- */
function text(g, s, x, y, size, fill, line, lw) {
  g.font = '900 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (line) { g.strokeStyle = line; g.lineWidth = lw || size * 0.22; g.strokeText(s, x, y); }
  g.fillStyle = fill; g.fillText(s, x, y); g.textBaseline = 'alphabetic';
}
function drawGate(g, o, y) {      // y = くぐる線
  const gold = o.m >= 5, l = o.x - o.w / 2, r = o.x + o.w / 2, top = y - 92 - o.hit * 6;
  const col = gold ? C.gold : C.red;
  g.fillStyle = gold ? 'rgba(255,215,90,.6)' : 'rgba(255,255,255,.42)';
  if (o.hit) g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillRect(l, top + 10, o.w, y - top - 10);
  g.lineJoin = 'round';
  for (const x of [l, r]) { g.beginPath(); g.rect(x - 7, top, 14, y - top + 6); outlined(g, col, 3); g.fillStyle = C.ink; g.fillRect(x - 8, y - 6, 16, 12); }
  g.beginPath(); g.rect(l - 6, top + 14, o.w + 12, 11); outlined(g, col, 3);
  g.beginPath(); g.moveTo(l - 26, top - 24); g.quadraticCurveTo(o.x, top - 10, r + 26, top - 24); g.lineTo(r + 18, top - 1); g.quadraticCurveTo(o.x, top + 8, l - 18, top - 1); g.closePath(); outlined(g, col, 3.5);
  text(g, '×' + o.m, o.x, y - 32, (gold ? 56 : 50) + o.hit * 14, '#fff', C.ink, 11);
}
function mix(a, b, t) {
  const p = s => [1, 3, 5].map(i => parseInt(s.substr(i, 2), 16));
  const A = p(a), B = p(b); return 'rgb(' + A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',') + ')';
}
function drawPine(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#6b4a3a'; g.fillRect(-5, 20, 10, 16);
  for (let i = 0; i < 3; i++) {
    g.beginPath(); g.moveTo(0, -46 + i * 20); g.lineTo(-20 - i * 5, -10 + i * 17); g.lineTo(20 + i * 5, -10 + i * 17); g.closePath(); outlined(g, '#2f7d6d', 3);
    g.beginPath(); g.moveTo(0, -46 + i * 20); g.lineTo(-9, -30 + i * 20); g.lineTo(9, -30 + i * 20); g.closePath(); g.fillStyle = '#fff'; g.fill();
  }
  g.restore();
}
function drawWorld(g) {
  const p = prog();
  const ground = p < 0.5 ? mix('#8f9be0', '#e3b7d8', p * 2) : mix('#e3b7d8', '#ffe2b0', p * 2 - 1);
  const stripe = p < 0.5 ? mix('#98a4e6', '#e9c1de', p * 2) : mix('#e9c1de', '#ffe9c2', p * 2 - 1);
  const side = p < 0.5 ? mix('#5d6ac2', '#b685bd', p * 2) : mix('#b685bd', '#f3b06f', p * 2 - 1);
  g.fillStyle = ground; g.fillRect(0, 0, W, H);
  g.fillStyle = stripe;
  for (let y = -240 + (dist % 240); y < H; y += 240) g.fillRect(0, y, W, 120);
  g.fillStyle = 'rgba(255,255,255,.4)';
  for (let i = 0; i < 26; i++) {
    const yy = ((i * 173.3 + dist) % (H + 40)) - 20, xx = L + 30 + (i * 131.7) % (R - L - 60);
    g.beginPath(); g.ellipse(xx, yy, 9 + i % 4 * 3, 4, 0, 0, TAU); g.fill();
  }
  g.fillStyle = side; g.fillRect(0, 0, L - 8, H); g.fillRect(R + 8, 0, W - R, H);
  for (let y = -80 + (dist % 80); y < H + 40; y += 80) for (const x of [L - 8, R + 8]) {
    g.beginPath(); g.rect(x - 5, y - 26, 10, 34); outlined(g, C.red, 2.5);
  }
  g.fillStyle = C.red; g.fillRect(L - 11, 0, 5, H); g.fillRect(R + 6, 0, 5, H);
  for (const o of rows) if (o.t === 'bridge' && !o.done) {
    const b = sy(o.y), t = sy(o.y1); if (b < -60) break;
    drawRiver(g, o, t, b);
  }
  for (let y = -300 + (dist % 300); y < H + 80; y += 300) { drawPine(g, 13, y, 0.9); drawPine(g, W - 13, y + 150, 0.9); }
}
function drawRiver(g, o, t, b) {
  g.fillStyle = C.ink; g.fillRect(0, t - 6, W, b - t + 12);
  g.fillStyle = '#2f62ae'; g.fillRect(0, t, W, b - t);
  g.fillStyle = C.river; g.fillRect(0, t + 24, W, Math.max(0, b - t - 24));
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 4; g.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const y = t + 45 + (i * 97) % Math.max(1, b - t - 60), x = ((i * 211 + time * 50) % (W + 100)) - 50;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y - 9, x + 28, y); g.quadraticCurveTo(x + 42, y + 9, x + 56, y); g.stroke();
  }
  const l = o.x - o.w / 2;
  g.fillStyle = 'rgba(20,30,90,.35)'; g.fillRect(l + 8, t, o.w + 6, b - t);
  g.fillStyle = '#d9925b'; g.fillRect(l, t - 8, o.w, b - t + 16);
  g.strokeStyle = '#a8623a'; g.lineWidth = 3;
  for (let y = b - 26; y > t; y -= 34) { g.beginPath(); g.moveTo(l, y); g.lineTo(l + o.w, y); g.stroke(); }
  g.fillStyle = C.red; g.fillRect(l - 4, t - 8, 8, b - t + 16); g.fillRect(l + o.w - 4, t - 8, 8, b - t + 16);
}

let tipText = '';
function drawPlay(g) {
  drawWorld(g);
  // 手前(yが大きい)ほど後にかく
  const late = []; tipText = '';
  for (const o of rows) {
    const y = sy(o.y); if (y < -140) break;
    if (o.done || y > H + 150) continue;
    if (o.t === 'gate') late.push([y, () => drawGate(g, o, y)]);
    else if (o.t === 'wolf') late.push([y + 20, () => { drawWolf(g, o, o.x, y); if (o.belly > 0) text(g, '-' + o.belly, o.x, y - 80, 28, '#fff', C.red, 8); }]);
    else if (o.t === 'stray') late.push([y, () => drawSheep(g, o.x, y + Math.abs(Math.sin(time * 6 + o.ph)) * -12, 1.3, 0, 0)]);
    else if (o.t === 'tip') { if (y < 780) tipText = o.s; }
    else if (o.t === 'goal') late.push([y, () => {
      for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? C.ink : '#fff'; g.fillRect(L + i * (R - L) / 16, y - j * 22, (R - L) / 16, 22); }
      text(g, 'ゴール!', W / 2, y - 90, 84, C.gold, C.ink, 18);
    }]);
  }
  late.sort((a, b) => a[0] - b[0]);
  sheep.sort((a, b) => a.y - b.y);
  let li = 0;
  g.fillStyle = 'rgba(40,40,100,.18)';
  for (const s of sheep) { g.beginPath(); g.ellipse(s.x, s.y + 20, 17, 6, 0, 0, TAU); g.fill(); }
  for (const s of sheep) {
    while (li < late.length && late[li][0] < s.y + 14) late[li++][1]();
    const k = s.born < 0.25 ? 0.4 + Math.sin(s.born / 0.25 * 2.2) * 0.85 : 1;
    const hop = Math.abs(Math.sin(s.ph * 0.5)) * 7, z = 60 * k;
    g.drawImage(SPR[s.kind][Math.floor(s.ph / 1.57) % 4], s.x - z / 2, s.y - z / 2 - hop, z, z);
  }
  while (li < late.length) late[li++][1]();
  const front = sheep.length ? sheep[0].y : CY;
  drawLeader(g, cx, Math.min(front, CY - 20) - 66, 1.15, time);
}
function drawFx(g) {
  for (const p of parts) {
    const a = 1 - p.t / p.life;
    if (p.k === 1) {
      g.save(); g.globalAlpha = Math.min(1, a * 2); g.translate(p.x, p.y); g.rotate(p.t * 9 * Math.sign(p.vx || 1));
      const z = 56 * (0.35 + a * 0.65); g.drawImage(SPR[0][0], -z / 2, -z / 2, z, z); g.restore();
    } else { g.globalAlpha = a; g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill(); }
  }
  g.globalAlpha = 1;
  for (const f of flyers) {
    fluffPath(g, f.x, f.y + 20, 20, 6, 6, 0); g.fillStyle = '#ffe9a8'; g.fill();
    g.drawImage(SPR[0][1], f.x - 28, f.y - 28, 56, 56);
  }
  for (const p of pops) {
    const k = p.t < 0.14 ? 0.5 + p.t / 0.14 * 0.65 : 1; g.globalAlpha = clamp((0.95 - p.t) * 4, 0, 1);
    text(g, p.txt, p.x, p.y - p.t * 60, p.size * k, p.col, C.ink, p.size * 0.26);
  }
  g.globalAlpha = 1;
}
function drawHud(g) {
  const n = Math.round(shown);
  g.fillStyle = 'rgba(43,45,94,.88)'; g.beginPath(); g.roundRect(W / 2 - 170, 48, 340, 92, 46); g.fill();
  drawSheep(g, W / 2 - 122, 98, 1.7, 0, 0);
  text(g, n.toLocaleString(), W / 2 + 34, 97, 60 + punch * 12, C.gold);
  if (bank) text(g, '☁️ さきに ' + bank.toLocaleString() + 'とう ゴールへ!', W / 2, 166, 25, '#fff', C.ink, 7);
  const x0 = 60, w = W - 120, p = prog();   // ゴールまでの道のり
  g.fillStyle = 'rgba(43,45,94,.88)'; g.beginPath(); g.roundRect(x0 - 6, 14, w + 12, 24, 12); g.fill();
  g.fillStyle = C.gold; g.beginPath(); g.roundRect(x0, 19, Math.max(14, w * p), 14, 7); g.fill();
  drawSheep(g, x0 + w * p, 25, 1.1, 0, 0);
  g.beginPath(); g.arc(x0 + w, 26, 13, 0, TAU); outlined(g, C.red, 3);
}

/* タワー画面: 高さは対数めもり。のびるほど空→宇宙へ */
function drawTower(g) {
  const h = tw.h, lg = Math.log10(h), S = 330, top = 430;
  const Y = m => top + (lg - Math.log10(m)) * S;
  const k = clamp(lg / 4.2, 0, 1), sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, k < 0.5 ? mix('#ff9f6b', '#6f6fd6', k * 2) : mix('#6f6fd6', '#1a1c52', k * 2 - 1)); sky.addColorStop(1, k < 0.5 ? mix('#ffe2a8', '#ffc2b8', k * 2) : mix('#ffc2b8', '#7a63b8', k * 2 - 1));
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, 700); g.rotate(time * 0.1); g.fillStyle = 'rgba(255,255,255,.12)';   // 初日の出の光
  for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(-90, -1200); g.lineTo(90, -1200); g.fill(); }
  g.restore();
  g.fillStyle = '#ff6a45'; g.beginPath(); g.arc(W / 2, 700, 210, 0, TAU); g.fill();
  if (k > 0.55) { g.fillStyle = 'rgba(255,255,255,' + (k - 0.55) * 2 + ')'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 197) % W, (i * 131 + lg * 60) % 800, 2 + i % 3, 0, TAU); g.fill(); } }
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 9; i++) { const y = ((i * 311 + lg * S * 0.8) % 1500) - 150; fluffPath(g, (i * 263) % W, y, 74, 20, 7, i); g.fill(); }
  const gy = Y(1) + 60;
  if (gy < H + 60) { g.fillStyle = C.green; g.fillRect(0, gy, W, H - gy + 60); }
  MARKS.forEach((m, i) => {
    const y = Y(m[0]); if (y < -80 || y > H + 60) return;
    const d = i % 2 ? 1 : -1, x = W / 2 + d * 220, ok = h >= m[0];
    g.strokeStyle = ok ? C.gold : '#fff'; g.lineWidth = 6; g.setLineDash([14, 10]);
    g.beginPath(); g.moveTo(W / 2 + d * 60, y); g.lineTo(d > 0 ? W - 20 : 20, y); g.stroke(); g.setLineDash([]);
    text(g, m[1], x, y - 24, 29, ok ? C.gold : '#fff', C.ink, 8);
    text(g, m[0].toLocaleString() + 'm', x, y + 24, 26, '#fff', C.ink, 7);
  });
  const base = Math.min(gy, H + 60), step = 34, scroll = (lg * S) % (step * 2), wob = Math.sin(time * 5);
  let i = 0;
  for (let y = base + (gy > H + 60 ? scroll : 0); y > top + 20; y -= step, i++) {
    const w = clamp((y - top) / 330, 0, 1), cols = Math.min(5, 1 + Math.floor(w * 5)), a = (y - base) / 700;
    for (let c = 0; c < cols; c++) {
      const x = W / 2 + (c - (cols - 1) / 2) * 42 + a * a * wob * 14, z = 72;
      g.drawImage(SPR[(i * 7 + c * 3) % 17 === 0 ? 1 : 0][(i + c) % 4], x - z / 2, y - z / 2, z, z);
    }
  }
  drawLeader(g, W / 2 + wob * 14, top - 22, 1.6, time);
  text(g, Math.floor(h).toLocaleString() + 'm', W / 2, 170, tw.end ? 118 : 98, C.gold, C.ink, 24);
  text(g, 'ひつじ 1とう = 1m', W / 2, 74, 30, '#fff', C.ink, 8);
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state === 'intro') { drawWorld(ctx); return; }
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  if (state === 'tower' || (state === 'result' && tw.m)) drawTower(ctx); else drawPlay(ctx);
  drawFx(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state === 'play') {
    drawHud(ctx);
    if (tipText) text(ctx, tipText, W / 2, 240, 40 + Math.sin(time * 8) * 1.5, C.gold, C.ink, 12);
    if (!sheep.length) text(ctx, rescued ? 'ひつじが いない〜!' : 'たすけに いくよ!', W / 2, 600, 60, '#fff', C.red, 16);
  }
}

/* ---------- 説明画面のデモ: 指の動きと群れの形だけで見せる ---------- */
const dc = $('demo'), dg = dc.getContext('2d');
let demo = { s: [], t: 0 };
for (let i = 0; i < 26; i++) demo.s.push({ x: 320, y: 380, i });
function drawDemo(dt) {
  demo.t = (demo.t + dt) % 4.4;
  const t = demo.t, hold = t < 2.2, g = dg;
  g.fillStyle = '#a5aeea'; g.fillRect(0, 0, 640, 520);
  g.fillStyle = '#b3bbf0'; for (let y = -160 + (time * 120) % 160; y < 520; y += 160) g.fillRect(0, y, 640, 80);
  const y = 40 + (t % 2.2) * 250;
  const o = hold ? { x: 170, w: 150, m: 5, hit: 0 } : { x: 320, w: 540, m: 2, hit: 0 };
  const n = 26, passed = y > 350;
  if (y < 350) drawGate(g, o, y);
  for (const s of demo.s) {
    const gx = hold ? 170 + ((s.i % 4) - 1.5) * 26 : 320 + ((s.i % 13) - 6) * 42;
    const gy = hold ? 375 + (Math.floor(s.i / 4) - 3) * 24 : 370 + (Math.floor(s.i / 13) - 0.5) * 42;
    s.x += (gx - s.x) * Math.min(1, dt * 8); s.y += (gy - s.y) * Math.min(1, dt * 8);
  }
  for (const s of demo.s.slice(0, n).sort((a, b) => a.y - b.y)) g.drawImage(SPR[0][Math.floor(time * 9 + s.i) % 4], s.x - 30, s.y - 30, 60, 60);
  if (y >= 350) drawGate(g, o, y);
  if (passed) text(g, hold ? '×5!!' : '×2!', hold ? 170 : 320, 235, 64, C.gold, C.ink, 15);
  text(g, hold ? 'おす → ぎゅっ!' : 'はなす → もこーっ!', hold ? 420 : 320, 60, 42, '#fff', C.ink, 11);
  const fx = hold ? 190 : 480, fy = hold ? 430 : 480;   // ゆび
  if (hold) { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(fx, fy, 24 + (time * 40) % 24, 0, TAU); g.stroke(); }
  g.beginPath(); g.roundRect(fx - 13, fy - 4, 26, 90, 13); outlined(g, '#ffd9b8', 4);
}

/* ---------- 入力 ---------- */
function setX(e) { const r = cv.getBoundingClientRect(); tx = clamp((e.clientX - r.left) / r.width * W, L + 20, R - 20); }
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (state === 'tower') { if (tw.t > 0.6 && !tw.end) tw.t = tw.dur; return; }
  if (state !== 'play') return;
  pressed = true; setX(e); tone(330, 0.09, 'sine', 0.14, 520);
  try { cv.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
});
cv.addEventListener('pointermove', e => { if (pressed) setX(e); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(ev, () => {
  if (pressed) { pressed = false; if (state === 'play') tone(520, 0.14, 'sine', 0.14, 300); }
});
cv.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) return;
  if (state === 'play') { e.preventDefault(); keys[e.key] = true; }
  else if (state === 'tower') { e.preventDefault(); if (e.key === ' ' && !e.repeat && tw.t > 0.6 && !tw.end) tw.t = tw.dur; }
});
window.addEventListener('keyup', e => { keys[e.key] = false; });
window.addEventListener('blur', () => { pressed = false; for (const k in keys) keys[k] = false; });
$('startBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);
$('muteBtn').addEventListener('click', () => {
  muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔊';
  $('muteBtn').setAttribute('aria-label', muted ? '音を出す' : '音を消す');
  if (master) master.gain.value = muted ? 0 : 0.5;
  $('muteBtn').blur();
});
$('shareBtn').addEventListener('click', () => {
  const m = tw.m, n = clamp(Math.round(Math.log10(m + 1) * 2), 1, 9);
  const s = 'ふえすぎ!ひつじの大こうしん\n' + '🐑'.repeat(n) + ' ' + m.toLocaleString() + 'm!\n' + location.href;
  const ok = () => { $('shareBtn').textContent = 'コピーしたよ!'; }, ng = () => { $('shareBtn').textContent = 'コピーできなかった…'; };
  try { navigator.clipboard.writeText(s).then(ok, ng); } catch (e) { ng(); }
});

/* ---------- ループ ---------- */
let last = 0;
function loop(t) {
  const dt = Math.min(0.034, (t - last) / 1000 || 0); last = t;
  if (state === 'intro') { time += dt; drawDemo(dt); }
  else update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
