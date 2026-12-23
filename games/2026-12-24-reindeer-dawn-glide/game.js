'use strict';
/* よるがあけちゃう!みならいトナカイ大ジャンプ
 * 前半: 物理(DOM に依存しない) / 後半: 描画・音・画面
 * 世界座標は x=右, y=上 が正 */

const PHY = {
  G: 750, HOLD: 2700,        // ふつうの重力 / おしている間の重力
  DRAG: 0.0003, FRIC: 20,    // 雪の上のていこう
  AIR: 0.05, MIN: 300, MAX: 2700,
  SMOOTH: 0.5,               // これ以下の角度(sin)なら「ツルッ」
  TOWN: 15000,                 // 1つの町の長さ
  CLOUD: 600, STAR: 1000      // ×2 / ×5 になる高さ
};
const DAWN = { start: -1500, v0: 450, acc: 7, max: 1900, lead: 3000 };

function makeTerrain(rand) {
  const nodes = [{ x: -4000, y: 300 }, { x: -200, y: 330 }];  // 出発地点は高台
  let low = true;
  function extend(toX) {
    while (nodes[nodes.length - 1].x < toX) {
      const n = nodes[nodes.length - 1], i = nodes.length;
      const k = Math.min(1, n.x / 45000);                     // すすむほど大きな山
      const len = i < 9 ? 520 : 430 + rand() * 230 + k * 120;
      const y = low ? rand() * 40 : (i < 9 ? 300 : 260 + rand() * 110 + k * 130);
      nodes.push({ x: n.x + len, y }); low = !low;
    }
  }
  let cur = 0;
  function seg(x) {
    extend(x + 10);
    if (cur >= nodes.length - 1 || nodes[cur].x > x) cur = 0;
    while (nodes[cur + 1].x < x) cur++;
    return cur;
  }
  return {
    nodes, extend,
    at(x) {                                                   // [高さ, 傾き, 2階微分]
      const i = seg(x), a = nodes[i], b = nodes[i + 1];
      const L = b.x - a.x, w = Math.PI / L, t = (x - a.x) * w, h = (a.y - b.y) / 2;
      return [(a.y + b.y) / 2 + h * Math.cos(t), -h * w * Math.sin(t), -h * w * w * Math.cos(t)];
    }
  };
}

function createWorld(rand) {
  const terrain = makeTerrain(rand);
  return {
    terrain, t: 0, x: 0, y: terrain.at(0)[0], vx: 320, vy: 0, ground: true, airT: 0,
    dawnX: DAWN.start, score: 0, dropT: 0, streak: 0, bestStreak: 0, maxY: 0, town: 1, over: false, events: []
  };
}
const heightMul = y => y >= PHY.STAR ? 5 : y >= PHY.CLOUD ? 2 : 1;

function stepWorld(w, hold, dt) {
  if (w.over) return;
  const g = hold ? PHY.HOLD : PHY.G;
  w.t += dt;
  if (w.ground) {
    const [, s, c] = w.terrain.at(w.x), q = Math.sqrt(1 + s * s);
    let v = Math.hypot(w.vx, w.vy);
    v += (-g * s / q - PHY.DRAG * v * v - PHY.FRIC) * dt;
    v = Math.min(PHY.MAX, Math.max(PHY.MIN, v));
    w.vx = v / q; w.vy = v * s / q;
    if (c < 0 && v * v * -c / (q * q * q) > g / q) {          // 遠心力が重力に勝ったら空へ
      w.ground = false; w.airT = 0;
      w.x += w.vx * dt; w.y += w.vy * dt;
    } else {
      w.x += w.vx * dt; w.y = w.terrain.at(w.x)[0];
    }
  } else {
    w.airT += dt;
    w.vy -= g * dt; w.vx -= w.vx * PHY.AIR * dt;
    w.x += w.vx * dt; w.y += w.vy * dt;
    const [ty, s] = w.terrain.at(w.x);
    if (w.y <= ty) land(w, ty, s);
    else {
      // 空にいる間、じどうでプレゼントをくばる
      if (w.airT > 0.12 && w.y - ty > 40) {
        w.dropT -= dt;
        if (w.dropT <= 0) {
          w.dropT = 0.09;
          const n = heightMul(w.y);
          w.score += n; w.events.push({ k: 'drop', n });
        }
      }
      if (w.y > w.maxY) w.maxY = w.y;
    }
  }
  const dv = Math.min(DAWN.max, DAWN.v0 + DAWN.acc * w.t);
  w.dawnX = Math.max(w.dawnX + dv * dt, w.x - DAWN.lead);
  const town = Math.floor(w.x / PHY.TOWN) + 1;
  if (town > w.town) { w.town = town; w.events.push({ k: 'town', n: town }); }
  if (w.dawnX >= w.x) { w.over = true; w.events.push({ k: 'over' }); }
}

function land(w, ty, s) {
  const q = Math.sqrt(1 + s * s), sp = Math.hypot(w.vx, w.vy);
  const vt = (w.vx + w.vy * s) / q, vn = Math.abs((w.vy - w.vx * s) / q) / sp;
  let v = vt;
  w.y = ty; w.ground = true;
  if (w.airT > 0.3) {
    if (vn < PHY.SMOOTH && s < -0.08) {
      w.streak++; w.bestStreak = Math.max(w.bestStreak, w.streak);
      v = Math.min(PHY.MAX, sp + 40 + 25 * Math.min(w.streak, 6));   // ツルッ!: 勢いそのまま+かそく
      w.events.push({ k: 'smooth', n: w.streak });
    } else if (vn > 0.6) {
      v = vt * 0.85; w.events.push({ k: 'bump', n: w.streak }); w.streak = 0;
    } else w.events.push({ k: 'land' });
  }
  v = Math.max(PHY.MIN, v);
  w.vx = v / q; w.vy = v * s / q;
}

if (typeof module !== 'undefined') module.exports = { PHY, DAWN, createWorld, stepWorld, heightMul };

/* ===================== ここから画面 ===================== */
if (typeof document !== 'undefined') (() => {
  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const COL = { ink: '#1b2350', red: '#e8434f', gold: '#ffcf5a', snow: '#e6f0ff', deer: '#b9784a', dawn: '#ff9a5c' };
  const TOWNS = [
    { top: '#e6f0ff', mid: '#8fb0ee', low: '#3b56a8', back: '#2b3a82' },
    { top: '#f1e8ff', mid: '#b59be8', low: '#5a3f9c', back: '#3d2f7d' },
    { top: '#e2fff6', mid: '#7fcfc4', low: '#2a6f86', back: '#1f4a72' },
    { top: '#ffeaf1', mid: '#e79bb8', low: '#8a3f74', back: '#4d2d6c' }
  ];
  const HI_KEY = 'dg-2026-12-24-reindeer-dawn-glide';
  const loadHi = () => { try { return +localStorage.getItem(HI_KEY) || 0; } catch (e) { return 0; } };
  const saveHi = v => { try { localStorage.setItem(HI_KEY, v); } catch (e) { /* 保存できなくても遊べる */ } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => {
    const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b);
    return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
  };
  const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

  /* ---------- 音(すべて Web Audio で生成) ---------- */
  let AC = null, master, windGain, windFilter, muted = false, nextNote = 0, noteIx = 0, dropIx = 0;
  function initAudio() {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AC = new C();
      master = AC.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(AC.destination);
      const buf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
      windFilter = AC.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 400;
      windGain = AC.createGain(); windGain.gain.value = 0;
      src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master); src.start();
    }
    if (AC.state === 'suspended') AC.resume();
  }
  function tone(f, dur, type, vol, when = 0, to) {
    if (!AC || muted) return;
    const t = Math.max(AC.currentTime, AC.currentTime + when), o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const note = (n, base = 523.25) => base * Math.pow(2, n / 12);
  // オリジナルの すずの アルペジオ(4小節)
  const TUNE = [0, 7, 12, 7, 4, 7, 12, 16, 9, 12, 16, 12, 4, 9, 12, 9, 5, 9, 12, 17, 9, 12, 17, 12, 7, 11, 14, 11, 7, 14, 19, 14];
  function music() {
    if (!AC || muted) return;
    if (nextNote < AC.currentTime) nextNote = AC.currentTime + 0.05;
    while (nextNote < AC.currentTime + 0.12) {
      const n = TUNE[noteIx % TUNE.length], w = nextNote - AC.currentTime;
      tone(note(n, 392), 0.28, 'triangle', 0.07, w);
      if (noteIx % 4 === 0) tone(note(TUNE[noteIx % TUNE.length - noteIx % 8] - 12, 196), 0.4, 'sine', 0.16, w);
      if (noteIx % 2 === 1) tone(5200, 0.05, 'square', 0.012, w);
      noteIx++; nextNote += 0.17 - Math.min(world ? world.streak : 0, 8) * 0.006;
    }
  }

  /* ---------- 状態 ---------- */
  let mode = 'intro', world = null, hold = false, last = 0, acc = 0, shown = 0, hi = loadHi(), hiPassed = false;
  let cam, gifts, parts, floats, lit, banner, shake, squash, overT, frame = 0, pop = 0, beat = 0, resultAt = 0;

  function reset() {
    world = createWorld(Math.random);
    cam = { s: 0.62, y: 0 };
    gifts = []; parts = []; floats = []; lit = new Map();
    banner = { text: 'よるの うちに くばろう!', t: 1.8 };
    shake = 0; squash = 0; overT = 0; shown = 0; acc = 0; pop = 0; beat = 0; hiPassed = false; hold = false; dropIx = 0;
  }
  function start() {
    initAudio(); reset(); mode = 'play'; last = 0;
    $('intro').classList.add('hidden'); $('result').classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    tone(784, 0.15, 'triangle', 0.2); tone(1175, 0.3, 'triangle', 0.2, 0.1);
  }

  /* ---------- 入力: どこでも おす / はなす ---------- */
  const setHold = v => { if (mode === 'play') hold = v; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); initAudio(); setHold(true);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 合成イベントなど */ }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => cv.addEventListener(n, () => setHold(false)));
  cv.addEventListener('contextmenu', e => e.preventDefault());
  const KEYS = [' ', 'ArrowDown', 's', 'S'];
  addEventListener('keydown', e => {
    if (mode === 'play' && KEYS.includes(e.key)) { e.preventDefault(); if (!e.repeat) setHold(true); }
  });
  addEventListener('keyup', e => { if (KEYS.includes(e.key)) setHold(false); });
  addEventListener('blur', () => setHold(false));
  document.addEventListener('visibilitychange', () => {
    setHold(false); last = 0;
    if (AC) { if (document.hidden) AC.suspend(); else AC.resume(); }
  });
  $('startBtn').addEventListener('click', start);
  $('retryBtn').addEventListener('click', start);
  $('muteBtn').addEventListener('click', () => {
    muted = !muted; if (AC) master.gain.value = muted ? 0 : 0.5;
    $('muteBtn').textContent = muted ? '🔇' : '🔊';
    $('muteBtn').setAttribute('aria-label', muted ? '音を出す' : '音を消す');
    $('muteBtn').blur();
  });

  /* ---------- 更新 ---------- */
  const px = () => W * 0.27;
  const sx = x => px() + (x - world.x) * cam.s;
  const sy = y => H * 0.80 - (y - cam.y) * cam.s;

  function puff(x, y, n, col, pow) {
    for (let i = 0; i < n; i++) parts.push({
      x, y, vx: world.vx * 0.35 + (Math.random() - 0.5) * pow, vy: Math.random() * pow,
      r: 4 + Math.random() * 9, t: 0, life: 0.4 + Math.random() * 0.4, col
    });
  }
  function onEvent(e) {
    const w = world;
    if (e.k === 'drop') {
      gifts.push({ x: w.x - 60, y: w.y + 10, vx: w.vx * 0.55, vy: -60, r: Math.random() * 6, n: e.n, c: dropIx % 3 });
      tone(note(PENTA[dropIx % PENTA.length], e.n === 5 ? 1046 : e.n === 2 ? 784 : 523), 0.13, 'sine', 0.11);
      dropIx++; pop = 1;
    } else if (e.k === 'smooth') {
      squash = 0.6; puff(w.x, w.y, 16, COL.gold, 420);
      floats.push({ text: e.n > 1 ? 'ツルッ! ×' + e.n : 'ツルッ!', t: 0, big: Math.min(e.n, 8), col: COL.gold });
      const b = PENTA[Math.min(e.n, 8)];
      [0, 4, 7].forEach((k, i) => tone(note(b + k), 0.25, 'triangle', 0.14, i * 0.04));
    } else if (e.k === 'bump') {
      squash = 1; shake = 14; puff(w.x, w.y, 22, '#ffffff', 520);
      floats.push({ text: 'ズボッ', t: 0, big: 0, col: '#bcd0ff' });
      tone(150, 0.25, 'sine', 0.4, 0, 50);
    } else if (e.k === 'land') {
      squash = 0.5; puff(w.x, w.y, 8, '#ffffff', 300); tone(240, 0.12, 'sine', 0.2, 0, 90);
    } else if (e.k === 'town') {
      banner = { text: e.n + 'ばんめの まち!', t: 1.8 };
      [0, 4, 7, 12].forEach((k, i) => tone(note(k), 0.3, 'triangle', 0.16, i * 0.09));
    } else if (e.k === 'over') {
      mode = 'dawn'; overT = 0; hold = false;
      [7, 4, 0, -5].forEach((k, i) => tone(note(k), 0.45, 'triangle', 0.18, i * 0.16));
    }
  }
  function update(dt) {
    if (mode === 'play') {
      acc += dt;
      while (acc >= 1 / 120 && !world.over) { acc -= 1 / 120; stepWorld(world, hold, 1 / 120); }
      const ev = world.events; world.events = []; ev.forEach(onEvent);
      if (world.ground && Math.random() < 0.6) puff(world.x - 40, world.y, 1, '#ffffff', 160);
      if (hi > 0 && !hiPassed && world.score > hi) {
        hiPassed = true; banner = { text: 'じこベスト こうしん!', t: 1.8 };
        [0, 7, 12, 16].forEach((k, i) => tone(note(k), 0.3, 'square', 0.06, i * 0.08));
      }
      const lead = world.x - world.dawnX;
      if (lead < 700) {
        beat -= dt; if (beat <= 0) { beat = 0.25 + lead / 1400; tone(70, 0.14, 'sine', 0.5, 0, 45); }
      }
      music();
    } else if (mode === 'dawn') {
      overT += dt;
      world.vx *= Math.pow(0.05, dt); world.x += world.vx * dt;
      const g = world.terrain.at(world.x)[0];
      world.vy -= 2200 * dt; world.y += world.vy * dt;
      if (world.y <= g) { world.y = g; world.vy = 0; world.ground = true; }
      if (overT > 1.1) showResult();
    }
    if (AC && windGain) {
      const sp = mode === 'play' ? Math.hypot(world.vx, world.vy) : 0;
      windGain.gain.setTargetAtTime(clamp(sp / 2600, 0, 1) * (world.ground ? 0.22 : 0.12), AC.currentTime, 0.08);
      windFilter.frequency.setTargetAtTime((world.ground ? 300 : 700) + sp * 0.7, AC.currentTime, 0.08);
    }
    const w = world, wantS = clamp((H * 0.60) / Math.max(1, w.y + 60), 0.33, 0.62);
    cam.s += (wantS - cam.s) * Math.min(1, dt * 5);
    const topY = w.y - (H * 0.60) / cam.s;                       // 画面の上に出そうなら カメラも上へ
    cam.y += (Math.max(0, topY) - cam.y) * Math.min(1, dt * 9);
    shown += (w.score - shown) * Math.min(1, dt * 12); if (w.score - shown < 0.6) shown = w.score;
    pop = Math.max(0, pop - dt * 6); squash = Math.max(0, squash - dt * 4); shake = Math.max(0, shake - dt * 40);
    if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
    for (const g of gifts) {
      g.vy = Math.max(-620, g.vy - 900 * dt); g.x += g.vx * dt; g.y += g.vy * dt; g.r += dt * 5;
      const ty = w.terrain.at(g.x)[0];
      if (g.y <= ty) {
        g.dead = true; lit.set(Math.round(g.x / 300), 1);        // 近くの家に あかりが ともる
        for (let i = 0; i < 4; i++) parts.push({ x: g.x, y: ty, vx: (Math.random() - 0.5) * 300, vy: 150 + Math.random() * 250, r: 5 + Math.random() * 5, t: 0, life: 0.5, col: COL.gold });
      }
    }
    gifts = gifts.filter(g => !g.dead && sx(g.x) > -200);
    for (const p of parts) { p.t += dt; p.vy -= 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    parts = parts.filter(p => p.t < p.life); if (parts.length > 260) parts.splice(0, parts.length - 260);
    for (const f of floats) f.t += dt; floats = floats.filter(f => f.t < 0.9);
  }

  /* ---------- 絵 ---------- */
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function drawGift(c, x, y, s, rot, k) {
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); c.lineWidth = 3; c.strokeStyle = COL.ink;
    c.fillStyle = [COL.red, '#4fb99a', '#7d6be0'][k]; rr(c, -13, -12, 26, 24, 4); c.fill(); c.stroke();
    c.fillStyle = COL.gold; c.fillRect(-3.5, -11, 7, 22); c.fillRect(-12, -3, 24, 6);
    c.beginPath(); c.ellipse(-6, -15, 6, 4, 0.5, 0, 7); c.ellipse(6, -15, 6, 4, -0.5, 0, 7); c.fill();
    c.restore();
  }
  // 見ならいトナカイ「ポポ」: そり+ふくろつき。原点=そりの底のまん中
  function drawDeer(c, x, y, ang, s, o) {
    c.save(); c.translate(x, y); c.rotate(ang); c.scale(s * (1 + o.sq * 0.18), s * (1 - o.sq * 0.22));
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = COL.ink; c.lineWidth = 5;
    const wob = Math.sin(o.t * 14) * (o.air ? 5 : 2);
    // ふくろ
    c.fillStyle = '#fff3d8'; c.beginPath(); c.moveTo(-70, -20); c.quadraticCurveTo(-92, -72 - wob, -52, -76);
    c.quadraticCurveTo(-14, -70, -22, -20); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = COL.gold; c.beginPath(); c.arc(-50, -48, 9, 0, 7); c.fill();
    // からだ
    c.fillStyle = COL.deer; c.beginPath(); c.ellipse(4, -38, 32, 26, -0.15, 0, 7); c.fill(); c.stroke();
    // うしろへ なびく マフラー
    c.fillStyle = COL.red; c.beginPath(); c.moveTo(18, -62);
    c.quadraticCurveTo(-14, -84 + wob, -44 - o.v * 26, -78 - wob * 2); c.lineTo(-40 - o.v * 26, -64 - wob * 2);
    c.quadraticCurveTo(-10, -64 + wob, 16, -48); c.closePath(); c.fill(); c.stroke();
    // あたま
    c.save(); c.translate(34, -76); c.rotate(-ang * 0.35 + (o.hold ? 0.25 : 0));
    c.lineWidth = 7; c.strokeStyle = COL.ink;
    const horn = (dx) => { c.beginPath(); c.moveTo(dx, -22); c.lineTo(dx - 6, -44); c.moveTo(dx - 4, -34); c.lineTo(dx + 8, -44); c.stroke(); };
    horn(-10); horn(8);
    c.lineWidth = 3; c.strokeStyle = '#ffe2ae'; horn(-10); horn(8);
    c.lineWidth = 5; c.strokeStyle = COL.ink; c.fillStyle = COL.deer;
    c.beginPath(); c.ellipse(-24, -10, 13, 8, o.air ? 0.5 + wob * 0.05 : -0.4, 0, 7); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#f3d3ac'; c.beginPath(); c.ellipse(15, 9, 17, 13, 0, 0, 7); c.fill();
    c.fillStyle = COL.red; c.beginPath(); c.arc(28, 3, 8, 0, 7); c.fill(); c.lineWidth = 3; c.stroke();
    if (o.sad) {
      c.lineWidth = 4; c.beginPath(); c.moveTo(-6, -6); c.lineTo(4, -2); c.moveTo(12, -4); c.lineTo(20, -8); c.stroke();
    } else {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(1, -5, 8, 0, 7); c.arc(16, -7, 7, 0, 7); c.fill();
      c.fillStyle = COL.ink; c.beginPath(); c.arc(4, -5, 4.5, 0, 7); c.arc(18, -7, 4, 0, 7); c.fill();
    }
    c.fillStyle = COL.ink; c.beginPath();
    if (o.air && !o.sad) c.arc(14, 13, 5.5, 0, Math.PI); else c.ellipse(14, 14, 5, 2, 0, 0, 7);
    c.fill();
    c.restore();
    // そり
    c.strokeStyle = COL.ink; c.lineWidth = 5; c.fillStyle = COL.red;
    c.beginPath(); c.moveTo(-76, -32); c.lineTo(48, -30); c.quadraticCurveTo(66, -34, 66, -52);
    c.quadraticCurveTo(84, -34, 62, -12); c.lineTo(-68, -11); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = COL.gold; c.lineWidth = 6; c.beginPath(); c.moveTo(-76, -1); c.lineTo(60, -1); c.quadraticCurveTo(82, -2, 82, -18); c.stroke();
    c.restore();
  }
  function drawHouse(c, x, y, s, on, k) {
    c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = 4; c.strokeStyle = COL.ink;
    if (k > 0.72) {                                              // もみの木
      c.fillStyle = on ? '#3f9c7c' : '#28527a';
      for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-34 + i * 7, -14 - i * 26); c.lineTo(0, -62 - i * 24); c.lineTo(34 - i * 7, -14 - i * 26); c.closePath(); c.fill(); c.stroke(); }
      if (on) { c.fillStyle = COL.gold; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-16 + (i * 13) % 34, -22 - i * 12, 4, 0, 7); c.fill(); } }
    } else {
      if (on) { c.fillStyle = 'rgba(255,207,90,.28)'; c.beginPath(); c.arc(0, -30, 78, 0, 7); c.fill(); }
      c.fillStyle = on ? '#a8586a' : '#39457f'; c.fillRect(-32, -46, 64, 60); c.strokeRect(-32, -46, 64, 60);
      c.fillStyle = '#eef4ff'; c.beginPath(); c.moveTo(-44, -44); c.lineTo(0, -84); c.lineTo(44, -44); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = on ? COL.gold : '#1b2350'; c.fillRect(-20, -34, 15, 16); c.fillRect(6, -34, 15, 16);
    }
    c.restore();
  }
  function cloud(c, x, y, s) {
    c.beginPath(); c.arc(x, y, 26 * s, 0, 7); c.arc(x + 32 * s, y - 14 * s, 32 * s, 0, 7);
    c.arc(x + 70 * s, y, 26 * s, 0, 7); c.rect(x, y, 70 * s, 26 * s); c.fill();
  }

  function draw() {
    frame++;
    const w = world, T = w.t, i0 = Math.floor(Math.max(0, w.x) / PHY.TOWN), f = clamp((w.x % PHY.TOWN) / 900, 0, 1);
    const A = TOWNS[Math.max(0, i0 - 1) % 4], B = TOWNS[i0 % 4], pal = k => mix(A[k], B[k], f);
    const lead = w.x - w.dawnX, near = mode === 'play' ? clamp(1 - lead / 1500, 0, 1) : clamp(0.8 + overT, 0, 1);
    const high = clamp((w.y - 300) / 1100, 0, 1);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    // 空
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mix(mix('#17205a', '#0a0d30', high), '#5b6fd0', near * 0.6));
    g.addColorStop(0.75, mix(mix('#4557b5', '#27307e', high), '#ffb27a', near * 0.8));
    g.addColorStop(1, mix('#6d7fd6', '#ffd29a', near));
    ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) {
      const x = ((hash(i) * W * 1.2 - w.x * 0.012) % (W * 1.1) + W * 1.1) % (W * 1.1), y = hash(i + 99) * H * 0.7;
      ctx.globalAlpha = (0.35 + 0.5 * Math.abs(Math.sin(frame * 0.02 + i))) * (1 - near * 0.85);
      const r = 1.4 + hash(i + 7) * 2.4; ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1 - near * 0.6; ctx.fillStyle = '#fff3c9';
    ctx.beginPath(); ctx.arc(W * 0.8, 250, 54, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    // 遠くの山(2層)
    [[0.08, 0.62, 120, 0.0035, 0.45], [0.2, 0.71, 90, 0.0052, 0.8]].forEach(([par, base, amp, fr, a], k) => {
      ctx.globalAlpha = a; ctx.fillStyle = mix(pal('back'), '#ff9a7a', near * 0.4);
      const oy = base * H + cam.y * cam.s * par;
      ctx.beginPath(); ctx.moveTo(-20, H + 20);
      for (let x = -20; x <= W + 20; x += 20) { const u = (x + w.x * par) * fr; ctx.lineTo(x, oy - Math.abs(Math.sin(u)) * amp - Math.sin(u * 2.3 + k) * amp * 0.3); }
      ctx.lineTo(W + 20, H + 20); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // ×2(くも)・×5(ほし)のライン
    [[PHY.CLOUD, '×2', '#ffffff'], [PHY.STAR, '×5', COL.gold]].forEach(([yy, lab, col], k) => {
      const Y = sy(yy); if (Y < -80 || Y > H) return;
      const on = w.y >= yy && !w.ground;
      ctx.globalAlpha = on ? 0.95 : 0.55; ctx.fillStyle = col;
      for (let i = Math.floor((w.x - 1200) / 520); i < (w.x + 2400) / 520; i++) {
        const X = sx(i * 520 + hash(i) * 200);
        if (k === 0) cloud(ctx, X, Y, 0.7 + hash(i + 3) * 0.5);
        else star(X, Y + Math.sin(frame * 0.05 + i) * 6, 13 + hash(i) * 8);
      }
      ctx.globalAlpha = 1; label(lab, W - 58, Y - 26, on ? 60 : 44, on ? COL.gold : '#fff');
    });
    // 家と木 → 地面
    for (let i = Math.floor((w.x - 1000) / 300); i <= (w.x + (W * 0.8) / cam.s) / 300; i++) {
      if (i < 1) continue;
      const hx = i * 300, on = lit.has(i);
      drawHouse(ctx, sx(hx), sy(w.terrain.at(hx)[0]) + 4, cam.s * 1.15, on, hash(i + 50));
    }
    g = ctx.createLinearGradient(0, sy(420), 0, sy(-420));
    g.addColorStop(0, mix(pal('top'), '#ffe0c2', near * 0.6)); g.addColorStop(0.4, mix(pal('mid'), '#ffab8a', near * 0.5)); g.addColorStop(1, pal('low'));
    const path = off => { ctx.beginPath(); for (let x = -30; x <= W + 30; x += 10) { const Y = sy(w.terrain.at(w.x + (x - px()) / cam.s)[0]) + off; x === -30 ? ctx.moveTo(x, Y) : ctx.lineTo(x, Y); } };
    path(0); ctx.lineTo(W + 30, H + 30); ctx.lineTo(-30, H + 30); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 9; path(3); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 12; path(46 * cam.s * 1.6); ctx.stroke(); path(105 * cam.s * 1.6); ctx.stroke();
    // さいしょの山だけ「おす/はなす」のかんばん
    const N = w.terrain.nodes;
    for (let i = 1; i < 9; i++) {
      const a = N[i], b = N[i + 1]; if (!b) break;
      const mx = (a.x + b.x) / 2, X = sx(mx); if (X < -160 || X > W + 160) continue;
      const down = b.y < a.y; signs(X, sy(w.terrain.at(mx)[0]) + 92, down);
    }
    // プレゼント・つぶ
    for (const q of gifts) drawGift(ctx, sx(q.x), sy(q.y), cam.s * (1.3 + q.n * 0.13), q.r, q.c);
    for (const p of parts) { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), p.r * cam.s * 1.6, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    // ポポ
    const sp = Math.hypot(w.vx, w.vy), ang = w.ground ? -Math.atan(w.terrain.at(w.x)[1]) : -Math.atan2(w.vy, Math.max(200, w.vx)) * 0.85;
    const X = sx(w.x), Y = sy(w.y), ds = Math.max(cam.s, 0.44) * 1.12;
    if (w.streak >= 2 && mode === 'play') {
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = i % 2 ? COL.gold : '#fff'; ctx.globalAlpha = 0.6; ctx.lineWidth = 6;
        const o = (i - 2) * 16, l = 60 + Math.min(w.streak, 8) * 14 + Math.random() * 40;
        ctx.beginPath(); ctx.moveTo(X - 50 * Math.cos(ang), Y - 34 + o - 50 * Math.sin(ang)); ctx.lineTo(X - l * Math.cos(ang) - 50, Y - 34 + o - l * Math.sin(ang)); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    drawDeer(ctx, X, Y + 2, ang, ds, { t: mode === 'play' ? T : overT * 0.2, air: !w.ground, sq: squash, v: clamp(sp / 1800, 0, 1), hold, sad: mode === 'dawn' });
    for (const q of floats) label(q.text, X + 90, Y - 130 - q.t * 90, 40 + q.big * 4, q.col, clamp((0.9 - q.t) * 3, 0, 1));
    // おいかけてくる あさひ
    const dx = mode === 'play' ? sx(w.dawnX) : lerp(sx(w.dawnX), W * 1.4, clamp(overT, 0, 1));
    if (dx > -420) {
      g = ctx.createLinearGradient(dx - 260, 0, dx + 380, 0);
      g.addColorStop(0, 'rgba(255,226,150,.96)'); g.addColorStop(0.4, 'rgba(255,154,92,.7)'); g.addColorStop(1, 'rgba(255,154,92,0)');
      ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);
      sun(Math.min(dx - 60, W * 0.5), H * 0.52, 120);
    }
    ctx.restore();
    hud(lead);
  }
  function star(x, y, r) {
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); ctx.fill();
  }
  function sun(x, y, r) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = COL.gold; ctx.strokeStyle = '#d9603a'; ctx.lineWidth = r * 0.06;
    ctx.rotate(frame * 0.01);
    for (let i = 0; i < 10; i++) { ctx.rotate(Math.PI / 5); ctx.beginPath(); ctx.moveTo(r * 0.98, -r * 0.2); ctx.lineTo(r * 1.35, 0); ctx.lineTo(r * 0.98, r * 0.2); ctx.fill(); }
    ctx.rotate(-frame * 0.01);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(-r * 0.05, -r * 0.1, r * 0.1, 0, 7); ctx.arc(r * 0.5, -r * 0.1, r * 0.1, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.22, r * 0.12, r * 0.24, 0, Math.PI); ctx.fill();
    ctx.restore();
  }
  function label(t, x, y, size, col, a = 1, align = 'center') {
    ctx.save(); ctx.globalAlpha *= a; ctx.font = `900 ${size}px system-ui,"Hiragino Maru Gothic ProN","Yu Gothic",sans-serif`;
    ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.22; ctx.strokeStyle = COL.ink; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); ctx.restore();
  }
  function signs(x, y, down) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = down ? COL.red : '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 5;
    rr(ctx, -82, -32, 164, 64, 32); ctx.fill(); ctx.stroke(); ctx.fillStyle = down ? '#fff' : COL.ink;
    ctx.font = '900 34px system-ui,"Hiragino Maru Gothic ProN",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(down ? 'おす!' : 'はなす', 0, 2); ctx.restore();
  }
  function hud(lead) {
    // あさひ と ポポ の きょり
    const x0 = 60, x1 = W - 60, y = 40, k = clamp(lead / DAWN.lead, 0, 1), X = lerp(x0 + 44, x1, k), hot = lead < 700 && mode === 'play';
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(15,20,60,.6)'; ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.strokeStyle = hot && frame % 20 < 10 ? COL.red : COL.dawn; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(X, y); ctx.stroke();
    sun(x0, y, 20);
    ctx.fillStyle = COL.deer; ctx.strokeStyle = COL.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(X, y, 17, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.red; ctx.beginPath(); ctx.arc(X + 10, y + 2, 7, 0, 7); ctx.fill();
    // とくてん
    const txt = String(Math.round(shown)), s = 84 * (1 + pop * 0.12);
    drawGift(ctx, 62, 128, 1.9, Math.sin(frame * 0.05) * 0.1, 0);
    label(txt, 106, 128, s, '#fff', 1, 'left');
    if (hi > 0) label('ベスト ' + hi, 34, 194, 26, '#cfdcff', 1, 'left');
    if (world.streak > 1) label('れんぞく ツルッ ×' + world.streak, W - 28, 100, 32, COL.gold, 1, 'right');
    if (hot) label('あさひが くる!', W / 2, 250, 46, frame % 20 < 10 ? COL.gold : '#fff');
    else if (banner && mode === 'play') label(banner.text, W / 2, 270, 46, COL.gold, clamp(banner.t * 3, 0, 1));
    if (mode === 'dawn') label('あさだ〜!', W / 2, H * 0.3, 90, '#fff', clamp(overT * 4, 0, 1));
  }

  /* ---------- けっか ---------- */
  const RANKS = [[0, 'まだ ねむい トナカイ'], [60, '見ならい トナカイ'], [200, 'いちにんまえ トナカイ'], [700, 'スター トナカイ'], [2500, 'でんせつの あかはな']];
  let shareText = '';
  function showResult() {
    mode = 'result';
    const w = world, sc = w.score, old = hi, rank = RANKS.filter(r => sc >= r[0]).pop(), next = RANKS.find(r => sc < r[0]);
    if (sc > hi) { hi = sc; saveHi(hi); }
    $('resTitle').textContent = rank[1];
    $('resScore').textContent = sc + 'こ';
    $('resInfo').textContent = `${w.town}ばんめの まち ・ れんぞくツルッ ${w.bestStreak}かい`;
    $('resOshii').textContent = sc > old && old > 0 ? '🎉 じこベスト こうしん!'
      : old > sc && old - sc <= Math.max(20, old * 0.25) ? `おしい! ベストまで あと ${old - sc + 1}こ`
      : w.bestStreak === 0 ? 'コツ: くだりざかに おりると ツルッ!と かそく'
      : next ? `あと ${next[0] - sc}こで「${next[1]}」` : 'これいじょうは ない! すごすぎる!';
    $('resBest').textContent = 'じこベスト ' + hi + 'こ';
    const n = clamp(Math.round(w.maxY / 200), 0, 10);
    shareText = `🦌 みならいトナカイ大ジャンプ\n🎁 ${sc}こ くばった!(${rank[1]})\n🏔️${'⬜'.repeat(n)}${w.maxY >= PHY.STAR ? '🌟' : w.maxY >= PHY.CLOUD ? '☁️' : '🛷'}\nれんぞくツルッ ×${w.bestStreak}`;
    $('shareBtn').textContent = 'けっかを コピー';
    $('result').classList.remove('hidden'); resultAt = performance.now();
  }
  addEventListener('keydown', e => {                              // けっか画面は キーでも すぐ さいかい
    if (e.repeat || e.target.closest && e.target.closest('button,a')) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (mode === 'intro') { e.preventDefault(); start(); }
    else if (mode === 'result' && performance.now() - resultAt > 400) { e.preventDefault(); start(); }
  });
  $('shareBtn').addEventListener('click', () => {
    const ok = () => { $('shareBtn').textContent = 'コピーしたよ!'; };
    const old = () => {
      const a = document.createElement('textarea'); a.value = shareText; a.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(a); a.select();
      try { if (document.execCommand('copy')) ok(); } catch (e) { /* コピー不可 */ }
      a.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(shareText).then(ok, old); else old();
  });

  /* ---------- 説明画面のデモ ---------- */
  const demo = $('demo'), dc = demo.getContext('2d');
  function drawDemo(t) {
    const w = demo.width, h = demo.height;
    let g = dc.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#17205a'); g.addColorStop(1, '#6d7fd6'); dc.fillStyle = g; dc.fillRect(0, 0, w, h);
    dc.fillStyle = '#fff'; for (let i = 0; i < 30; i++) dc.fillRect(hash(i) * w, hash(i + 40) * h * 0.6, 3, 3);
    // 下り坂 → 谷(x=190) → ジャンプ台 → つぎの下り坂
    const Y = x => { const u = x < 190 ? (x + 20) / 210 : x < 380 ? 1 - (x - 190) / 190 : x < 600 ? (x - 380) / 220 : 1 - (x - 600) / 200; return 225 - 60 * Math.cos(clamp(u, 0, 1) * Math.PI); };
    dc.beginPath(); dc.moveTo(0, h); for (let x = 0; x <= w; x += 8) dc.lineTo(x, Y(x)); dc.lineTo(w, h); dc.closePath();
    g = dc.createLinearGradient(0, 150, 0, h); g.addColorStop(0, '#e6f0ff'); g.addColorStop(1, '#6f92e0'); dc.fillStyle = g; dc.fill();
    drawHouse(dc, 385, Y(385) + 3, 0.6, t > 1.7, 0.1);
    const p = clamp(t / 2.6, 0, 1), x = -30 + p * 560, x0 = 300, x1 = 500; let y, a, air = false;
    if (x > x0 && x < x1) { const u = (x - x0) / (x1 - x0); air = true; y = lerp(Y(x0), Y(x1), u) - 4 * 95 * u * (1 - u); a = lerp(-0.7, 0.6, u); }
    else { y = Y(x); a = Math.atan((Y(x + 4) - Y(x - 4)) / 8); }
    if (air) for (let i = 0; i < 4; i++) { const q = x - 24 - i * 24; if (q > x0) drawGift(dc, q, y + 26 + i * i * 9, 0.75, i + t, i % 3); }
    drawDeer(dc, x, y + 1, a, 0.62, { t, air, sq: 0, v: 0.6, hold: x > 20 && x < 190, sad: false });
    const down = x < 190 || x > 440;
    dc.fillStyle = down ? COL.red : '#fff'; dc.strokeStyle = COL.ink; dc.lineWidth = 4; rr(dc, 20, 16, 170, 56, 28); dc.fill(); dc.stroke();
    dc.fillStyle = down ? '#fff' : COL.ink; dc.font = '900 30px system-ui,sans-serif'; dc.textAlign = 'center'; dc.textBaseline = 'middle'; dc.fillText(down ? '👇 おす!' : '✋ はなす', 105, 46);
  }

  /* ---------- ループ ---------- */
  function loop(ts) {
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
    if (mode === 'intro') { drawDemo((ts / 1000) % 3); }
    else if (mode !== 'result') { update(dt); draw(); }
    requestAnimationFrame(loop);
  }
  reset(); banner = null; draw();
  requestAnimationFrame(loop);
})();
