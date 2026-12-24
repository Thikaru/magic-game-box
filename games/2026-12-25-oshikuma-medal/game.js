'use strict';
/* ドッサリ!おしくまメダルおとし
 * 前半: 物理(DOM に依存しない) / 後半: 描画・音・画面
 * 台を上から見た図。y が大きいほど手前。メダルはすべて「円」で、重なったぶんだけ押しあう */

const TB = { L: 90, R: 630, EDGE: 960, LAND: 430, PMIN: 335, PMAX: 475, T: 2.4, GIANT_Y: 610 };
const RULE = { MEDALS: 25, COOL: 0.2, CHAIN: 1.0, NEED: 15, NEED_UP: 5, HOLE0: 850, HOLE_MIN: 540, HOLE_STEP: 35, HOLE_EVERY: 20, SIDE: 0.4 };
const KIND = {
  c: { R: 30, pts: 10, back: 1 },     // メダル
  p: { R: 50, pts: 200, back: 5 },    // プレゼント
  g: { R: 108, pts: 500, back: 10 }   // きょだいメダル
};

function createWorld(rand) {
  const w = {
    rand, t: 0, P: TB.PMIN, bodies: [], medals: RULE.MEDALS, score: 0, chain: 0, chainT: 0, best: 0,
    gauge: 0, need: RULE.NEED, giant: false, giants: 0, dropped: 0, hole: RULE.HOLE0, cool: 0, idle: 0,
    lost: 0, won: 0, presents: 0, over: false, events: [], nid: 1
  };
  [[330, 885], [500, 770], [230, 640]].forEach(([x, y], i) => add(w, 'p', x, y, i));
  // はじめから台いっぱいにならべておく(さいしょの数まいですぐ落ちる)
  let row = 0;
  for (let y = 940; y > 470; y -= 53, row++) {
    for (let x = TB.L + 32 + (row % 2) * 30; x < TB.R - 28; x += 61) {
      const px = x + rand() * 6 - 3, py = y + rand() * 8 - 4;
      if (rand() < 0.03) continue;
      if (w.bodies.some(b => b.k === 'p' && Math.hypot(b.x - px, b.y - py) < b.R + 12)) continue;
      add(w, 'c', px, py);
    }
  }
  for (let i = 0; i < 40; i++) solve(w);
  w.bodies = w.bodies.filter(b => b.y < TB.EDGE - 4 && b.x > TB.L && b.x < TB.R);
  return w;
}

function add(w, k, x, y, v) {
  const b = { id: w.nid++, k, R: KIND[k].R, r: KIND[k].R, x, y, v: v || 0, rot: w.rand() * 6.28, ride: false, age: 9 };
  w.bodies.push(b);
  return b;
}

function dropMedal(w, x) {
  if (w.over || w.cool > 0 || (w.medals <= 0 && !w.giant)) return null;
  w.cool = RULE.COOL; w.idle = 0;
  let b;
  if (w.giant) {
    w.giant = false; w.giants++; w.cool = 0.6;
    b = add(w, 'g', clampN(x, TB.L + 110, TB.R - 110), TB.GIANT_Y);
    b.r = b.R * 0.25; b.age = 0;                       // ひろがりながら まわりを おしのける
  } else {
    w.medals--; w.dropped++;
    b = add(w, 'c', clampN(x, TB.L + 31, TB.R - 31) + w.rand() * 4 - 2, TB.LAND);
    b.ride = true; b.age = 0;
    if (w.dropped % RULE.HOLE_EVERY === 0 && w.hole > RULE.HOLE_MIN) {
      w.hole = Math.max(RULE.HOLE_MIN, w.hole - RULE.HOLE_STEP);
      w.events.push({ k: 'hole' });
    }
  }
  w.events.push({ k: 'drop', b });
  return b;
}
function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }

function solve(w) {
  const B = w.bodies, n = B.length;
  for (let i = 0; i < n; i++) {
    const a = B[i];
    if (a.ride) continue;
    for (let j = i + 1; j < n; j++) {
      const b = B[j];
      if (b.ride) continue;
      const m = a.r + b.r;
      let dx = b.x - a.x, dy = b.y - a.y;
      if (dy > m || dy < -m || dx > m || dx < -m) continue;
      let d2 = dx * dx + dy * dy;
      if (d2 >= m * m) continue;
      if (d2 < 0.01) { dx = (a.id % 2 ? 0.3 : -0.3); dy = 0.3; d2 = dx * dx + dy * dy; }
      const d = Math.sqrt(d2), ov = (m - d) * 0.5, ma = a.R * a.R, mb = b.R * b.R, s = ma + mb;
      const ux = dx / d * RULE.SIDE, uy = dy / d;   // よこへは 広がりにくい(まさつ)
      a.x -= ux * ov * mb / s; a.y -= uy * ov * mb / s;
      b.x += ux * ov * ma / s; b.y += uy * ov * ma / s;
    }
  }
  for (const b of B) {
    if (b.ride) continue;
    if (b.y < w.P + b.r) b.y = w.P + b.r;
    if (b.y < w.hole) b.x = clampN(b.x, TB.L + b.r, TB.R - b.r);
  }
}

function stepWorld(w, dt) {
  if (w.over) return;
  w.t += dt; w.cool = Math.max(0, w.cool - dt);
  w.P = (TB.PMIN + TB.PMAX) / 2 - (TB.PMAX - TB.PMIN) / 2 * Math.cos(w.t * 2 * Math.PI / TB.T);
  if (w.chainT > 0 && (w.chainT -= dt) <= 0) {
    if (w.chain >= 5) w.events.push({ k: 'chainEnd', n: w.chain });
    w.chain = 0;
  }
  for (const b of w.bodies) {
    b.age += dt;
    if (b.ride && w.P < b.y - 4) { b.ride = false; b.r = b.R * 0.4; w.events.push({ k: 'land', b }); }
    if (!b.ride && b.r < b.R) b.r = Math.min(b.R, b.r + b.R * dt * (b.k === 'g' ? 2 : 5));
  }
  for (let i = 0; i < 8; i++) solve(w);
  for (let i = w.bodies.length - 1; i >= 0; i--) {
    const b = w.bodies[i];
    if (b.ride) continue;
    const front = b.y > TB.EDGE, side = b.x < TB.L || b.x > TB.R;
    if (!front && !side) continue;
    w.bodies.splice(i, 1);
    if (front) score(w, b);
    else { w.lost++; w.events.push({ k: 'lost', b }); }
    if (b.k === 'p') {                                 // つぎのプレゼントを うしろに おく
      const p = add(w, 'p', TB.L + 80 + w.rand() * (TB.R - TB.L - 160), TB.LAND - 10, Math.floor(w.rand() * 3));
      p.ride = true; p.age = 0;
    }
  }
  if (w.medals <= 0 && !w.giant) {
    w.idle += dt;
    if (w.idle > TB.T * 1.6) { w.over = true; w.events.push({ k: 'over' }); }
  } else w.idle = 0;
}

function score(w, b) {
  const K = KIND[b.k];
  w.chain++; w.chainT = RULE.CHAIN; w.best = Math.max(w.best, w.chain); w.won++;
  if (b.k === 'p') w.presents++;
  const pts = K.pts * w.chain;
  w.score += pts; w.medals += K.back;
  w.events.push({ k: 'win', b, pts, n: w.chain });
  w.gauge++;
  if (w.gauge >= w.need && !w.giant) {
    w.gauge = 0; w.need += RULE.NEED_UP; w.giant = true;
    w.events.push({ k: 'giant' });
  }
}

if (typeof module !== 'undefined') module.exports = { TB, RULE, KIND, createWorld, stepWorld, dropMedal };

/* ===================== ここから画面 ===================== */
if (typeof document !== 'undefined') (() => {
  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const COL = { ink: '#3b1420', wine: '#7a1f35', red: '#e2434b', gold: '#ffc93c', goldD: '#c98a12', pine: '#1f5a48', cream: '#fff4dc', bear: '#fffaf0' };
  const HI_KEY = 'dg-2026-12-25-oshikuma-medal';
  const loadHi = () => { try { return +localStorage.getItem(HI_KEY) || 0; } catch (e) { return 0; } };
  const saveHi = v => { try { localStorage.setItem(HI_KEY, v); } catch (e) { /* 保存できなくても遊べる */ } };
  const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
  const TAU = Math.PI * 2;

  /* ---------- 音(すべて Web Audio で生成。BGM は 1857年の「ジングルベル」=パブリックドメイン) ---------- */
  let AC = null, master, muted = false, bgmT = 0, bgmI = 0;
  function initAudio() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    if (!AC) { AC = new A(); master = AC.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(AC.destination); }
    if (AC.state === 'suspended') AC.resume();
  }
  function tone(f, t, len, vol, type, f2) {
    if (!AC) return;
    const o = AC.createOscillator(), g = AC.createGain(), s = AC.currentTime + t;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, s);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + len);
    g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(vol, s + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, s + len);
    o.connect(g); g.connect(master); o.start(s); o.stop(s + len + 0.02);
  }
  function noise(len, vol, freq) {
    if (!AC) return;
    const n = Math.floor(AC.sampleRate * len), buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol; s.buffer = buf;
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  const SCALE = [0, 2, 4, 7, 9];
  const pitch = n => 660 * Math.pow(2, (Math.floor(Math.min(n, 14) / 5) * 12 + SCALE[Math.min(n, 14) % 5]) / 12);
  const SFX = {
    drop() { tone(900, 0, 0.07, 0.12, 'triangle', 1300); },
    land() { tone(2300, 0, 0.09, 0.08); tone(3100, 0.01, 0.12, 0.05); },
    win(n) { const f = pitch(n - 1); tone(f, 0, 0.22, 0.2, 'triangle'); tone(f * 2.76, 0, 0.14, 0.07); },
    gift() { [0, 4, 7, 12].forEach((s, i) => tone(523 * Math.pow(2, s / 12), i * 0.07, 0.3, 0.2, 'triangle')); },
    lost() { tone(260, 0, 0.2, 0.1, 'sine', 120); },
    ready() { [7, 12, 16, 19].forEach((s, i) => tone(440 * Math.pow(2, s / 12), i * 0.08, 0.35, 0.16, 'square')); },
    boom() { noise(0.6, 0.9, 380); tone(130, 0, 0.6, 0.6, 'sine', 38); tone(1500, 0.03, 0.8, 0.08); },
    no() { tone(180, 0, 0.12, 0.12, 'square'); },
    over() { [7, 4, 2, 0].forEach((s, i) => tone(392 * Math.pow(2, s / 12), i * 0.2, 0.4, 0.2, 'triangle')); }
  };
  // [音(ドからの半音), 長さ(8分音符)]
  const TUNE = [[4, 2], [4, 2], [4, 4], [4, 2], [4, 2], [4, 4], [4, 2], [7, 2], [0, 3], [2, 1], [4, 8],
    [5, 2], [5, 2], [5, 3], [5, 1], [5, 2], [4, 2], [4, 2], [4, 1], [4, 1], [4, 2], [2, 2], [2, 2], [4, 2], [2, 4], [7, 4],
    [4, 2], [4, 2], [4, 4], [4, 2], [4, 2], [4, 4], [4, 2], [7, 2], [0, 3], [2, 1], [4, 8],
    [5, 2], [5, 2], [5, 3], [5, 1], [5, 2], [4, 2], [4, 2], [4, 1], [4, 1], [7, 2], [7, 2], [5, 2], [2, 2], [0, 8]];
  function bgm(dt) {
    if (!AC) return;
    if ((bgmT -= dt) > 0) return;
    const [s, l] = TUNE[bgmI++ % TUNE.length];
    const f = 523 * Math.pow(2, s / 12);
    tone(f, 0, 0.5, 0.045, 'triangle'); tone(f * 3, 0, 0.25, 0.014);
    if (l >= 2) tone(131 * (s === 5 ? 4 / 3 : s === 2 ? 3 / 2 : 1), 0, 0.3, 0.05);
    bgmT += l * 0.15;
    if (bgmT < 0) bgmT = 0;
  }

  /* ---------- スプライト ---------- */
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };
  function star(c, x, y, r, rot) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.48 : r;
      c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath();
  }
  function drawCoin(c, x, y, r, rot, hot) {
    const th = r * 0.2;
    c.fillStyle = 'rgba(40,8,18,.28)'; circ(c, x + 2, y + th + 4, r); c.fill();
    c.fillStyle = COL.goldD; circ(c, x, y + th, r - 1); c.fill();
    c.fillStyle = hot ? '#fff0a8' : COL.gold; circ(c, x, y, r - 1); c.fill();
    c.lineWidth = Math.max(2, r * 0.07); c.strokeStyle = '#8a5608'; c.stroke();
    c.strokeStyle = '#fff3b8'; circ(c, x, y, r * 0.76); c.stroke();
    if (r > 60) { drawBearFace(c, x, y, r * 0.5, 'happy', 0); return; }
    c.fillStyle = '#e09a16'; star(c, x, y, r * 0.52, rot); c.fill();
  }
  function drawGift(c, x, y, r, v, t) {
    const S = [[COL.red, COL.cream], ['#2f8f6b', COL.gold], ['#f08a5d', COL.wine]][v % 3], s = r * 0.8;
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 3 + v * 2) * 0.05);
    c.fillStyle = 'rgba(40,8,18,.3)'; circ(c, 2, 12, r); c.fill();
    c.fillStyle = COL.cream; circ(c, 0, 0, r - 1); c.fill();
    c.lineWidth = 3; c.strokeStyle = COL.ink; c.stroke();
    rr(c, -s * 0.75, -s * 0.55, s * 1.5, s * 1.35, 7); c.fillStyle = S[0]; c.fill(); c.stroke();
    c.fillStyle = S[1]; c.fillRect(-s * 0.16, -s * 0.5, s * 0.32, s * 1.25);
    rr(c, -s * 0.88, -s * 0.62, s * 1.76, s * 0.4, 5); c.fillStyle = S[0]; c.fill(); c.stroke();
    c.fillStyle = S[1]; c.fillRect(-s * 0.16, -s * 0.58, s * 0.32, s * 0.33);
    for (const d of [-1, 1]) {
      c.beginPath(); c.ellipse(d * s * 0.27, -s * 0.78, s * 0.3, s * 0.18, d * -0.5, 0, TAU); c.fill(); c.stroke();
    }
    c.restore();
  }
  function drawBearFace(c, x, y, r, mood, t) {
    c.save(); c.translate(x, y); c.scale(r / 50, r / 50);
    c.lineWidth = 4; c.strokeStyle = COL.ink; c.lineJoin = c.lineCap = 'round';
    for (const d of [-1, 1]) {
      c.fillStyle = COL.bear; circ(c, d * 36, -34, 15); c.fill(); c.stroke();
      c.fillStyle = '#ffc2b8'; circ(c, d * 36, -33, 7); c.fill();
    }
    c.fillStyle = COL.bear; c.beginPath(); c.ellipse(0, 0, 54, 46, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#ffb3a7'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(d * 35, 12, 9, 6, 0, 0, TAU); c.fill(); }
    c.fillStyle = c.strokeStyle = COL.ink;
    const blink = Math.sin(t * 1.7) > 0.985;
    for (const d of [-1, 1]) {
      if (mood === 'happy') { c.beginPath(); c.arc(d * 21, 0, 8, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
      else if (mood === 'push' || blink) { c.beginPath(); c.moveTo(d * 28, -8); c.lineTo(d * 15, -2); c.lineTo(d * 28, 4); c.stroke(); }
      else { circ(c, d * 21, -3, 6); c.fill(); c.fillStyle = '#fff'; circ(c, d * 21 + 2, -5, 2.2); c.fill(); c.fillStyle = COL.ink; }
    }
    c.beginPath(); c.ellipse(0, 8, 8, 6, 0, 0, TAU); c.fill();
    c.beginPath();
    if (mood === 'happy') { c.fillStyle = COL.red; c.arc(0, 17, 11, 0, Math.PI); c.closePath(); c.fill(); }
    else if (mood === 'sad') c.arc(0, 28, 9, Math.PI * 1.15, Math.PI * 1.85);
    else { c.arc(-6, 17, 6, 0.1, Math.PI * 0.95); c.moveTo(12, 17); c.arc(6, 17, 6, 0.1, Math.PI * 0.95); }
    c.stroke(); c.restore();
  }
  function drawHat(c, x, y, s, sway) {
    c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = 4; c.strokeStyle = COL.ink; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-32, 0); c.quadraticCurveTo(-14, -54, 26 + sway, -40); c.quadraticCurveTo(26, -22, 32, 0); c.closePath();
    c.fillStyle = COL.red; c.fill(); c.stroke();
    rr(c, -38, -7, 76, 16, 8); c.fillStyle = COL.cream; c.fill(); c.stroke();
    circ(c, 32 + sway, -36, 10); c.fill(); c.stroke(); c.restore();
  }
  // おしくまくん+おし板。P = 板の前のはし
  function drawPusher(c, P, t, mood, squash) {
    const top = P - 102, cx = 360, by = top - 34;
    c.fillStyle = COL.bear; c.strokeStyle = COL.ink; c.lineWidth = 5;
    c.beginPath(); c.ellipse(cx, top + 6, 104 + squash * 8, 74 - squash * 8, 0, Math.PI, TAU); c.fill(); c.stroke();
    // 板(上の面+前の面)
    c.fillStyle = 'rgba(40,8,18,.35)'; c.fillRect(TB.L, P, TB.R - TB.L, 16);
    const g = c.createLinearGradient(0, top, 0, P); g.addColorStop(0, '#2d7a62'); g.addColorStop(1, '#3f9c7e');
    rr(c, TB.L + 3, top, TB.R - TB.L - 6, 102, 12); c.fillStyle = g; c.fill(); c.stroke();
    c.fillStyle = '#17473a'; c.fillRect(TB.L + 5, P - 18, TB.R - TB.L - 10, 16);
    for (let i = 0; i < 9; i++) { c.fillStyle = (i + Math.floor(t * 3)) % 2 ? COL.gold : COL.red; circ(c, TB.L + 34 + i * 59, P - 10, 5); c.fill(); }
    // マフラー・顔・ぼうし・手
    const fy = by - 26 + squash * 7;
    rr(c, cx - 58, fy + 38, 116, 22, 11); c.fillStyle = COL.red; c.fill(); c.stroke();
    drawBearFace(c, cx, fy, 56, mood, t);
    drawHat(c, cx + 4, fy - 40, 0.95, Math.sin(t * 2.6) * 6);
    for (const d of [-1, 1]) {
      c.fillStyle = COL.bear; c.strokeStyle = COL.ink; c.lineWidth = 5;
      c.beginPath(); c.ellipse(cx + d * 92, top + 14 + squash * 4, 27, 22, d * 0.2, 0, TAU); c.fill(); c.stroke();
      c.lineWidth = 3; c.beginPath();
      for (const q of [-8, 4]) { c.moveTo(cx + d * 92 + q, top + 22); c.lineTo(cx + d * 92 + q, top + 32); } c.stroke();
    }
  }

  // メダルは数が多いので先に絵にしておく
  const SPR = 84, spr = [];
  for (let i = 0; i < 12; i++) {
    const s = document.createElement('canvas'); s.width = s.height = SPR;
    drawCoin(s.getContext('2d'), SPR / 2, SPR / 2 - 4, 30, i / 12 * TAU / 5, false); spr.push(s);
  }
  function drawBody(c, b, t, k) {
    const r = b.R * (k === undefined ? 1 : k);
    if (r < 3) return;                                       // あなに きえる直前(半径マイナスをふせぐ)
    if (b.k === 'c') { const s = spr[Math.floor(b.rot * 1.9) % 12], z = SPR * r / 30; c.drawImage(s, b.x - z / 2, b.y - z / 2 + 4 * r / 30, z, z); }
    else if (b.k === 'p') drawGift(c, b.x, b.y, r, b.v, t);
    else drawCoin(c, b.x, b.y, r, 0, true);
  }
  // うごかない背景(部屋・木・台のわく)
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  (() => {
    const c = bg.getContext('2d');
    let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#5a1730'); g.addColorStop(1, '#2d0c1c');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,220,170,.05)'; for (let x = 0; x < W; x += 72) c.fillRect(x, 0, 36, 420);
    for (const [x, s] of [[62, 1], [662, 0.9]]) {               // クリスマスツリー
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.moveTo(x, 118 + i * 48); c.lineTo(x + (48 + i * 14) * s, 200 + i * 52); c.lineTo(x - (48 + i * 14) * s, 200 + i * 52);
        c.closePath(); c.fillStyle = ['#2f7d62', '#28705a', COL.pine][i]; c.fill();
      }
      [[-14, 180], [16, 205], [-28, 240], [30, 262], [-4, 285]].forEach(([dx, y], i) => {
        c.fillStyle = [COL.gold, COL.red, COL.cream][i % 3]; circ(c, x + dx, y, 7); c.fill();
      });
      c.fillStyle = COL.gold; star(c, x, 116, 18, 0); c.fill();
    }
    g = c.createLinearGradient(0, 250, 0, TB.EDGE); g.addColorStop(0, '#5d1528'); g.addColorStop(1, '#a93049');
    c.fillStyle = g; c.fillRect(TB.L, 240, TB.R - TB.L, TB.EDGE - 240);
    c.strokeStyle = 'rgba(255,220,170,.09)'; c.lineWidth = 3;
    for (let y = 300; y < 960; y += 90) for (let x = 135; x < 630; x += 90) {   // 雪のもよう
      for (let a = 0; a < 3; a++) { const q = a * Math.PI / 3, X = Math.cos(q) * 18, Y = Math.sin(q) * 18; c.beginPath(); c.moveTo(x - X, y - Y); c.lineTo(x + X, y + Y); c.stroke(); }
    }
  })();

  /* ---------- ゲームの状態 ---------- */
  let w = null, mode = 'intro', aim = 360, holding = false, needRelease = false, keys = {}, repT = 0;
  let last = 0, acc = 0, clock = 0, shown = 0, shake = 0, happyT = 0, holeT = 0, medalPop = 0, chainShow = 0, chainN = 0, flash = 0, overT = 0, holeY = RULE.HOLE0;
  let falls = [], parts = [], texts = [], tray = [];

  function start() {
    initAudio();
    w = createWorld(Math.random); mode = 'play'; aim = 360; holding = false; needRelease = false; keys = {};
    acc = shown = shake = happyT = holeT = medalPop = chainShow = chainN = flash = overT = 0; holeY = RULE.HOLE0;
    falls = []; parts = []; texts = []; tray = []; bgmT = 0.2; bgmI = 0;
    $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  }
  function fire() {
    if (mode !== 'play' || w.over) return;
    if (w.medals <= 0 && !w.giant) { if (w.cool <= 0) { SFX.no(); medalPop = 1; w.cool = 0.3; } return; }
    const big = w.giant;
    if (dropMedal(w, aim)) { repT = 0.3; if (big) needRelease = true; }
  }
  function burst(x, y, n, col, sp) {
    for (let i = 0; i < n && parts.length < 260; i++) {
      const a = Math.random() * TAU, v = sp * (0.4 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.5, t: 0.7 + Math.random() * 0.4, c: col[i % col.length], r: 4 + Math.random() * 6 });
    }
  }
  function say(x, y, s, size, col, life) { texts.push({ x, y, s, size, col, t: life || 0.9, l: life || 0.9 }); if (texts.length > 14) texts.shift(); }

  function handle(e) {
    if (e.k === 'drop') {
      if (e.b.k === 'g') {
        SFX.boom(); shake = 26; flash = 0.5; burst(e.b.x, e.b.y, 40, [COL.gold, '#fff3b8', COL.cream], 420);
        say(360, 520, 'ドッスーン!!', 84, COL.gold, 1.1); if (navigator.vibrate) navigator.vibrate(60);
      } else SFX.drop();
    } else if (e.k === 'land') { SFX.land(); burst(e.b.x, e.b.y, 4, ['#fff3b8'], 110); }
    else if (e.k === 'win') {
      const b = e.b; falls.push({ b, vy: 60, t: 0, lost: false });
      medalPop = 1; happyT = 0.8; chainN = e.n; chainShow = 1;
      if (b.k === 'c') SFX.win(e.n); else { SFX.gift(); shake = Math.max(shake, 10); }
      burst(b.x, TB.EDGE, b.k === 'c' ? 5 : 26, [COL.gold, COL.cream, COL.red], b.k === 'c' ? 170 : 320);
      say(b.x, TB.EDGE - 14, '+' + e.pts, b.k === 'c' ? Math.min(34 + e.n * 2, 60) : 60, b.k === 'c' ? '#fff3b8' : COL.gold);
      if (b.k !== 'c') say(clampN(b.x, 170, 550), TB.EDGE - 80, 'メダル+' + KIND[b.k].back, 38, COL.cream, 1.2);
    } else if (e.k === 'lost') { falls.push({ b: e.b, vy: 0, t: 0, lost: true }); SFX.lost(); if (e.b.k !== 'c') say(e.b.x < 360 ? 130 : 590, e.b.y, 'あ〜っ', 44, '#ffc2b8', 1.1); }
    else if (e.k === 'giant') { SFX.ready(); needRelease = true; say(360, 800, 'きょだいメダル きた!', 56, COL.gold, 1.5); }
    else if (e.k === 'chainEnd') say(360, 730, e.n + ' れんさ!', Math.min(56 + e.n * 2, 100), COL.cream, 1.2);
    else if (e.k === 'hole') { holeT = 1.4; say(360, 600, 'あなが ひろがった!', 44, '#ffc2b8', 1.2); }
    else if (e.k === 'over') { mode = 'over'; overT = 0.9; holding = false; SFX.over(); say(360, 640, 'メダルぎれ!', 80, COL.cream, 1.2); }
  }

  function update(dt) {
    clock += dt;
    if (mode === 'play') {
      if (keys.left) aim -= 430 * dt;
      if (keys.right) aim += 430 * dt;
      aim = clampN(aim, TB.L + 31, TB.R - 31);
      repT -= dt;
      if ((holding || keys.fire) && !needRelease && repT <= 0 && w.medals > 0) fire();
      acc += dt;
      while (acc >= 1 / 60) { stepWorld(w, 1 / 60); acc -= 1 / 60; }
      bgm(dt);
      for (const e of w.events.splice(0)) handle(e);
    } else if (mode === 'over' && (overT -= dt) <= 0) showResult();
    const dec = (v, s) => Math.max(0, v - dt * s);
    shake = shake * Math.pow(0.004, dt); happyT = dec(happyT, 1); holeT = dec(holeT, 1); medalPop = dec(medalPop, 5); flash = dec(flash, 1.6);
    if (!w || w.chain === 0) chainShow = dec(chainShow, 3);
    if (w) { shown += (w.score - shown) * Math.min(1, dt * 9); if (w.score - shown < 1) shown = w.score; holeY += (w.hole - holeY) * Math.min(1, dt * 5); }
    for (const f of falls) {
      f.t += dt; f.vy += 1500 * dt;
      if (f.lost) f.b.x += (f.b.x < 360 ? -1 : 1) * 60 * dt; else f.b.y += f.vy * dt;
    }
    falls = falls.filter(f => {
      if (f.lost) return f.t < 0.45;
      if (f.b.y < 1150) return true;
      if (tray.length < 60) tray.push({ x: clampN(f.b.x, 130, 590), y: 1172 - Math.random() * Math.min(34, tray.length), rot: f.b.rot, k: 'c', R: 24 });
      return false;
    });
    for (const p of parts) { p.t -= dt; p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    parts = parts.filter(p => p.t > 0);
    for (const q of texts) { q.t -= dt; q.y -= 46 * dt; }
    texts = texts.filter(q => q.t > 0);
  }

  function label(s, x, y, size, col, align) {
    ctx.font = '900 ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, size * 0.2); ctx.strokeStyle = COL.ink; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
  }

  function draw() {
    if (!w) return;
    ctx.save();
    if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    ctx.drawImage(bg, 0, 0);
    // よこのあな
    for (const s of [0, 1]) {
      const x = s ? TB.R : 0;
      ctx.fillStyle = '#1a0610'; ctx.fillRect(x, holeY, 90, TB.EDGE - holeY);
      if (holeT > 0 && Math.sin(holeT * 22) > 0) { ctx.fillStyle = 'rgba(226,67,75,.7)'; ctx.fillRect(x, holeY, 90, TB.EDGE - holeY); }
      ctx.fillStyle = 'rgba(255,194,184,.55)'; ctx.font = '900 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('あな', x + 45, (holeY + TB.EDGE) / 2);
    }
    ctx.fillStyle = '#ff9aa2'; ctx.fillRect(TB.L, TB.EDGE - 10, TB.R - TB.L, 10);
    ctx.fillStyle = '#5a1326'; ctx.fillRect(TB.L, TB.EDGE, TB.R - TB.L, 34);
    ctx.fillStyle = '#1d0711'; ctx.fillRect(0, TB.EDGE + 34, W, H);

    const pushing = Math.sin(w.t * TAU / TB.T) > 0.25;
    const mood = mode === 'over' ? 'sad' : happyT > 0 ? 'happy' : pushing ? 'push' : 'normal';
    for (const f of falls) if (f.lost) drawBody(ctx, f.b, clock, Math.max(0, 1 - f.t / 0.45));
    const B = w.bodies.slice().sort((a, b) => a.y - b.y);
    for (const b of B) if (!b.ride) drawBody(ctx, b, clock, 1 + Math.max(0, (b.k === 'g' ? 0.35 : 0.2) - b.age) * 1.5);
    drawPusher(ctx, w.P, clock, mood, pushing ? 1 : 0);
    for (const b of B) if (b.ride) drawBody(ctx, b, clock, 1 + Math.max(0, 0.18 - b.age) * 4);

    // 横のてすり(あなの上まで)
    for (const x of [TB.L - 22, TB.R]) {
      rr(ctx, x, 262, 22, holeY - 262, 10); ctx.fillStyle = COL.cream; ctx.fill();
      ctx.save(); ctx.clip(); ctx.strokeStyle = COL.red; ctx.lineWidth = 13;
      for (let y = 250; y < holeY + 30; y += 38) { ctx.beginPath(); ctx.moveTo(x - 6, y + 16); ctx.lineTo(x + 28, y - 8); ctx.stroke(); }
      ctx.restore(); ctx.lineWidth = 4; ctx.strokeStyle = COL.ink; rr(ctx, x, 262, 22, holeY - 262, 10); ctx.stroke();
    }
    // うけ皿
    for (const m of tray) drawBody(ctx, m, clock);
    for (const f of falls) if (!f.lost) drawBody(ctx, f.b, clock);
    rr(ctx, 60, 1168, 600, 60, 20); ctx.fillStyle = COL.pine; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = COL.ink; ctx.stroke();

    if (mode === 'play') {                                     // ねらいの目じるし
      const g = w.giant, r = g ? 108 : 30, ax = g ? clampN(aim, TB.L + 110, TB.R - 110) : aim, ay = g ? TB.GIANT_Y : TB.LAND;
      if (w.medals > 0 || g) {
        ctx.setLineDash([10, 10]); ctx.lineWidth = 4; ctx.strokeStyle = g ? COL.gold : 'rgba(255,244,220,.8)';
        circ(ctx, ax, ay, r + Math.sin(clock * 8) * 3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax, 208); ctx.lineTo(ax, ay - r - 4); ctx.stroke(); ctx.setLineDash([]);
        if (g) drawCoin(ctx, ax, 200 + Math.sin(clock * 6) * 6, 62, 0, true); else drawCoin(ctx, ax, 188, 28, 0, false);
      }
    }
    for (const p of parts) { ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c; circ(ctx, p.x, p.y, p.r); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (chainShow > 0 && chainN >= 3) {
      ctx.globalAlpha = chainShow; label('×' + chainN, 360, 1085, Math.min(70 + chainN * 3, 120), chainN >= 10 ? COL.gold : COL.cream); ctx.globalAlpha = 1;
    }
    for (const q of texts) {
      const a = q.l - q.t, z = a < 0.12 ? 0.6 + a * 4 : 1.08 - Math.min(0.08, (a - 0.12) * 0.6);
      ctx.globalAlpha = Math.min(1, q.t * 3); label(q.s, clampN(q.x, 90, 630), q.y, q.size * z, q.col); ctx.globalAlpha = 1;
    }
    if (flash > 0) { ctx.fillStyle = 'rgba(255,243,184,' + flash + ')'; ctx.fillRect(-30, -30, W + 60, H + 60); }
    ctx.restore();

    // HUD
    ctx.fillStyle = 'rgba(45,12,28,.88)'; ctx.fillRect(0, 0, W, 114);
    const low = w.medals <= 5 && !w.giant;
    drawCoin(ctx, 44, 40, 26, 0, false);
    label('×' + w.medals, 80, 42, 46 + medalPop * 14, low && Math.sin(clock * 12) > 0 ? '#ff8a80' : COL.cream, 'left');
    label(Math.round(shown).toLocaleString() + ' てん', 696, 42, 46, COL.gold, 'right');
    rr(ctx, 24, 74, 672, 32, 16); ctx.fillStyle = COL.ink; ctx.fill();
    const k = w.giant ? 1 : w.gauge / w.need;
    if (k > 0) { rr(ctx, 24, 74, Math.max(32, 672 * k), 32, 16); ctx.fillStyle = w.giant && Math.sin(clock * 14) > 0 ? COL.cream : COL.gold; ctx.fill(); }
    ctx.font = '900 24px ' + FONT; ctx.textAlign = 'center'; ctx.fillStyle = COL.cream; ctx.lineWidth = 6; ctx.strokeStyle = COL.ink;
    const gt = w.giant ? 'タップで きょだいメダル!' : 'きょだいメダルまで あと ' + (w.need - w.gauge) + 'まい';
    ctx.strokeText(gt, 360, 91); ctx.fillText(gt, 360, 91);
  }

  let resultText = '';
  function showResult() {
    mode = 'result';
    const hi = loadHi(), s = w.score, isNew = s > hi;
    if (isNew) saveHi(s);
    const rank = s >= 20000 ? ['👑', 'メダルおう!'] : s >= 12000 ? ['🥇', 'おしくま めいじん!'] : s >= 6000 ? ['🥈', 'なかなかの うでまえ!'] : ['🥉', 'おしい!もう いっかい!'];
    $('resTitle').textContent = rank[0] + ' ' + rank[1];
    $('resScore').textContent = s.toLocaleString() + 'てん';
    $('resInfo').textContent = '🔗 さいだい ' + w.best + 'れんさ / 🎁 ' + w.presents + 'こ / 🪙 きょだい ' + w.giants + 'かい';
    $('resOshii').textContent = 'あと ' + (w.need - w.gauge) + 'まいで きょだいメダルだった!';
    $('resBest').textContent = isNew ? '🎉 じこベスト こうしん!' : 'じこベスト ' + hi.toLocaleString() + 'てん';
    resultText = '🐻‍❄️🪙 おしくまメダルおとし\n' + rank[0] + ' ' + s.toLocaleString() + 'てん\n🔗' + w.best + 'れんさ 🎁' + w.presents + ' きょだい🪙' + w.giants;
    $('shareBtn').textContent = 'けっかを コピー';
    $('result').classList.remove('hidden');
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    if (mode === 'intro') { clock += dt; drawDemo(); } else { update(dt); draw(); }
    requestAnimationFrame(loop);
  }

  /* 説明画面のデモ:ほんものの物理を小さくうつす */
  const dc = $('demo').getContext('2d');
  let demo = createWorld(Math.random), demoFire = 0.4, demoFalls = [];
  function drawDemo() {
    acc += 1 / 60;
    if (acc > 1 / 60) {
      acc = 0; stepWorld(demo, 1 / 60); demoFire -= 1 / 60;
      if (demoFire <= 0) { dropMedal(demo, 230 + Math.random() * 260); demoFire = 0.45; }
      for (const e of demo.events.splice(0)) if (e.k === 'win') demoFalls.push({ b: e.b, v: 60 });
      if (demo.medals < 8) demo.medals = 25;
      if (demo.giants > 3) demo = createWorld(Math.random);
    }
    const s = 0.62;
    dc.save(); dc.scale(s, s); dc.translate((640 / s - W) / 2, -90);
    dc.fillStyle = '#3a1022'; dc.fillRect(-300, 0, 1400, 1300);
    dc.drawImage(bg, 0, 0); dc.fillStyle = '#1d0711'; dc.fillRect(-300, TB.EDGE, 1400, 300);
    dc.fillStyle = '#ff9aa2'; dc.fillRect(TB.L, TB.EDGE - 8, TB.R - TB.L, 12);
    const B = demo.bodies.slice().sort((a, b) => a.y - b.y);
    for (const b of B) if (!b.ride) drawBody(dc, b, clock);
    drawPusher(dc, demo.P, clock, demoFalls.length ? 'happy' : 'normal', Math.sin(demo.t * TAU / TB.T) > 0.25 ? 1 : 0);
    for (const b of B) if (b.ride) drawBody(dc, b, clock);
    for (const f of demoFalls) { f.v += 25; f.b.y += f.v / 60; drawBody(dc, f.b, clock); }
    demoFalls = demoFalls.filter(f => f.b.y < 1200);
    dc.restore();
  }

  /* ---------- 入力 ---------- */
  const toX = e => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left - cv.clientLeft) / cv.clientWidth * W; };
  const setAim = e => { aim = clampN(toX(e), TB.L + 31, TB.R - 31); };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); if (mode !== 'play') return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* なくても遊べる */ }
    initAudio(); setAim(e); needRelease = false; holding = true; fire();
  });
  cv.addEventListener('pointermove', e => { if (mode === 'play' && (holding || e.pointerType === 'mouse')) setAim(e); });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { holding = false; });
  const KEY = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'fire', ArrowDown: 'fire' };
  addEventListener('keydown', e => {
    const k = KEY[e.key]; if (!k || mode !== 'play') return;
    e.preventDefault();
    if (k === 'fire' && !e.repeat) { needRelease = false; fire(); }
    keys[k] = true;
  });
  addEventListener('keyup', e => { const k = KEY[e.key]; if (k) keys[k] = false; });
  addEventListener('blur', () => { keys = {}; holding = false; });
  document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });

  $('startBtn').addEventListener('click', e => { e.currentTarget.blur(); start(); });
  $('retryBtn').addEventListener('click', e => { e.currentTarget.blur(); start(); });
  $('muteBtn').addEventListener('click', e => {
    muted = !muted; e.currentTarget.textContent = muted ? '🔇' : '🔊'; e.currentTarget.blur();
    e.currentTarget.setAttribute('aria-label', muted ? '音を出す' : '音を消す');
    if (AC) master.gain.value = muted ? 0 : 0.5;
  });
  $('shareBtn').addEventListener('click', () => {
    const ok = () => { $('shareBtn').textContent = 'コピーしたよ!'; }, ng = () => { $('shareBtn').textContent = 'コピーできなかった'; };
    if (navigator.clipboard) navigator.clipboard.writeText(resultText).then(ok, ng); else ng();
  });
  requestAnimationFrame(loop);
})();
