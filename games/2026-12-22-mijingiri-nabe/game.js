// みじんぎり!とうじなべ
// テーマカラー: plum #3b2a3f / cream #fff3df / yuzu #ffb52e / red #e8552f / leaf #4f8a4b
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { plum: '#3b2a3f', cream: '#fff3df', yuzu: '#ffb52e', red: '#e8552f', leaf: '#4f8a4b', ink: '#2a1c30' };
  const SOUP_Y = 1010;                    // スープの水面
  const POT_RX = 338, POT_RY = 62;
  const MAX_LIFE = 3;
  const FEVER_TIME = 8;
  const MIN_SIDE = 420;                   // これより小さい かけらには きれない
  const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';

  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  const demo = $('demo'), dctx = demo.getContext('2d');
  const intro = $('intro'), result = $('result');
  const startBtn = $('startBtn'), retryBtn = $('retryBtn'), shareBtn = $('shareBtn');

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // ---------- サウンド(Web Audio で自前生成) ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type, vol, slideTo = 0, delay = 0) {
    if (!ac) return;
    const t0 = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq, type = 'lowpass') {
    if (!ac) return;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; s.buffer = buf; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
  }
  const SCALE = [0, 2, 4, 7, 9];
  const note = n => 392 * Math.pow(2, (SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);
  const sfx = {
    toss: () => tone(240, 0.16, 'sine', 0.07, 520),
    cut: n => { noise(0.07, 0.22, 2600, 'highpass'); tone(note(Math.min(n, 16)), 0.12, 'triangle', 0.13); },
    plop: () => { if (Math.random() < 0.75) tone(rnd(420, 620), 0.09, 'sine', 0.08, 180); },
    settle: n => { const c = n >= 12 ? 5 : n >= 6 ? 4 : 2; for (let i = 0; i < c; i++) tone(note(4 + i * 2), 0.14, 'triangle', 0.1, 0, i * 0.055); },
    clang: () => { [1900, 2730, 3510].forEach((f, i) => tone(f, 0.5 - i * 0.1, 'square', 0.05)); noise(0.1, 0.2, 3000, 'highpass'); },
    dobon: () => { tone(200, 0.45, 'sine', 0.3, 50); noise(0.45, 0.35, 600); },
    fever: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'square', 0.07, 0, i * 0.07)),
    over: () => [523, 440, 349, 262].forEach((f, i) => tone(f, 0.24, 'triangle', 0.14, 0, i * 0.15)),
  };

  // ---------- やさい(すべて とつ多角形。もようは さいしょに 1まいずつ かいておく) ----------
  function ellipsePoly(rx, ry, n = 20) {
    return Array.from({ length: n }, (_, i) => ({ x: Math.cos(i / n * Math.PI * 2) * rx, y: Math.sin(i / n * Math.PI * 2) * ry, cut: false }));
  }
  const P = pts => pts.map(([x, y]) => ({ x, y, cut: false }));
  const TEX = 280;
  function tex(draw) {
    const c = document.createElement('canvas'); c.width = c.height = TEX;
    const g = c.getContext('2d'); g.translate(TEX / 2, TEX / 2); draw(g); return c;
  }
  const fill = (g, col) => { g.fillStyle = col; g.fillRect(-TEX / 2, -TEX / 2, TEX, TEX); };
  const dot = (g, x, y, rx, ry, col, rot = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 7); g.fill(); };
  function stroke(g, col, w, pts) {
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath();
    pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
  }
  const VEG = {
    daikon: { name: 'だいこん', skin: '#b9c9a2', flesh: '#ffffff', juice: '#f4fbe8',
      poly: P([[-40, -118], [40, -118], [50, -92], [50, -20], [38, 62], [16, 118], [0, 128], [-16, 118], [-38, 62], [-50, -20], [-50, -92]]),
      out: g => { fill(g, '#fbfdf2'); g.fillStyle = '#9cc96b'; g.fillRect(-140, -140, 280, 52); g.fillStyle = '#d5e9b4'; g.fillRect(-140, -90, 280, 20);
        dot(g, 26, 0, 12, 110, '#e6edd6'); [[-30, -40], [-26, 20], [-14, 70]].forEach(([x, y]) => stroke(g, '#c6d3b2', 4, [[x, y], [x + 18, y + 2]])); },
      ins: g => { fill(g, '#fffef8'); g.fillStyle = '#b9dc8a'; g.fillRect(-140, -140, 280, 44); for (let i = -2; i < 3; i++) stroke(g, '#e8efd9', 4, [[i * 16, -80], [i * 7, 100]]); } },
    carrot: { name: 'にんじん', skin: '#c9541c', flesh: '#ffc27a', juice: '#ff9a3d',
      poly: P([[-34, -100], [0, -108], [34, -100], [46, -78], [40, -10], [22, 70], [6, 112], [-6, 112], [-22, 70], [-40, -10], [-46, -78]]),
      out: g => { fill(g, '#ff8a2b'); dot(g, -20, -20, 9, 70, '#ffab57', 0.1); dot(g, 0, -104, 24, 12, '#4f8a4b');
        [[10, -60], [-34, -30], [8, 0], [-18, 36], [0, 66]].forEach(([x, y]) => stroke(g, '#d9661a', 5, [[x, y], [x + 20, y + 2]])); },
      ins: g => { fill(g, '#ff9b3f'); dot(g, 0, -10, 17, 100, '#ffc268'); dot(g, 0, -104, 24, 12, '#4f8a4b'); } },
    pumpkin: { name: 'かぼちゃ', skin: '#2f5b3a', flesh: '#ffd873', juice: '#ffb52e',
      poly: ellipsePoly(96, 80, 22),
      out: g => { fill(g, '#3f7a4a'); [-62, -22, 22, 62].forEach(x => { g.strokeStyle = '#2f5b3a'; g.lineWidth = 7; g.beginPath(); g.ellipse(0, 0, Math.abs(x), 82, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2, x < 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); });
        [[-45, -30], [40, 10], [2, 36], [-6, -40], [72, -18], [-76, 14]].forEach(([x, y]) => dot(g, x, y, 6, 10, '#7fb36b')); dot(g, 0, -68, 17, 11, '#c49a5b'); },
      ins: g => { fill(g, '#ffb02a'); dot(g, 0, 4, 48, 36, '#f08a1c'); for (let i = 0; i < 9; i++) { const a = i * 0.7; dot(g, Math.cos(a) * 30, 4 + Math.sin(a) * 21, 10, 5.5, '#fff0c2', a); } } },
    tofu: { name: 'とうふ', skin: '#cfc4b2', flesh: '#ffffff', juice: '#ffffff',
      poly: P([[-74, -66], [-66, -74], [66, -74], [74, -66], [74, 66], [66, 74], [-66, 74], [-74, 66]]),
      out: g => { fill(g, '#fffdf6'); g.fillStyle = '#ece4d6'; g.fillRect(-140, 50, 280, 40); [[-40, -36], [30, -20], [-10, 18], [48, 30], [-52, 34]].forEach(([x, y]) => dot(g, x, y, 4, 3, '#ddd2c0')); dot(g, -40, -54, 24, 6, '#ffffff'); },
      ins: g => { fill(g, '#fffdf6'); g.fillStyle = '#efe8db'; g.fillRect(-140, 50, 280, 40); [[-40, -36], [30, -20], [-10, 18], [48, 30]].forEach(([x, y]) => dot(g, x, y, 4, 3, '#ddd2c0')); } },
    renkon: { name: 'れんこん', skin: '#b98a5a', flesh: '#fff3dc', juice: '#fff0cf',
      poly: ellipsePoly(80, 80, 20),
      out: g => { fill(g, '#f7e3bf'); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; dot(g, Math.cos(a) * 46, Math.sin(a) * 46, 16, 11, '#8a5f45', a); } dot(g, 0, 0, 10, 10, '#8a5f45'); } },
    shiitake: { name: 'しいたけ', skin: '#5e3b28', flesh: '#ffe9c9', juice: '#d9a878',
      poly: ellipsePoly(78, 74, 20),
      out: g => { fill(g, '#9a623c'); dot(g, -14, -18, 50, 40, '#ad754b'); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; stroke(g, '#ffe9c9', 13, [[Math.cos(a) * -40, Math.sin(a) * -40], [Math.cos(a) * 40, Math.sin(a) * 40]]); } } },
  };
  const KINDS = Object.keys(VEG);
  KINDS.forEach(k => { const v = VEG[k]; v.outT = tex(v.out); v.insT = v.ins ? tex(v.ins) : v.outT; });

  // ---------- 多角形 ----------
  function areaOf(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; } return Math.abs(a) / 2; }
  function centroid(p) {
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < p.length; i++) { const m = p[i], q = p[(i + 1) % p.length], c = m.x * q.y - q.x * m.y; a += c; x += (m.x + q.x) * c; y += (m.y + q.y) * c; }
    return { x: x / (3 * a), y: y / (3 * a) };
  }
  function inside(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i].y > y) !== (p[j].y > y) && x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c;
    }
    return c;
  }
  // 直線 a→b で 2つに わける。cut は「その点から つぎの点への へん」が きり口かどうか
  function split(p, a, b) {
    const nx = -(b.y - a.y), ny = b.x - a.x;
    const side = v => (v.x - a.x) * nx + (v.y - a.y) * ny;
    const L = [], R = [];
    for (let i = 0; i < p.length; i++) {
      const v = p[i], w = p[(i + 1) % p.length], sv = side(v), sw = side(w);
      (sv >= 0 ? L : R).push({ ...v });
      if ((sv >= 0) !== (sw >= 0)) {
        const t = sv / (sv - sw), x = v.x + (w.x - v.x) * t, y = v.y + (w.y - v.y) * t;
        (sv >= 0 ? L : R).push({ x, y, cut: true });
        (sv >= 0 ? R : L).push({ x, y, cut: v.cut });
      }
    }
    return L.length > 2 && R.length > 2 ? [L, R] : null;
  }

  // かけら: poly は やさいの座標、(cx,cy) が 重心。
  function makePiece(veg, poly, x, y, rot) {
    const c = centroid(poly);
    return { veg, poly, cx: c.x, cy: c.y, area: areaOf(poly), x, y, rot, vx: 0, vy: 0, vr: 0, whole: false, entered: false, blade: null, flash: 0 };
  }
  function toLocal(p, x, y) {
    const dx = x - p.x, dy = y - p.y, c = Math.cos(-p.rot), s = Math.sin(-p.rot);
    return { x: dx * c - dy * s + p.cx, y: dx * s + dy * c + p.cy };
  }
  function toWorld(p, lx, ly) {
    const dx = lx - p.cx, dy = ly - p.cy, c = Math.cos(p.rot), s = Math.sin(p.rot);
    return { x: p.x + dx * c - dy * s, y: p.y + dx * s + dy * c };
  }
  function divide(p, a, b, minSide) {
    const r = split(p.poly, a, b);
    if (!r || areaOf(r[0]) < minSide || areaOf(r[1]) < minSide) return null;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return r.map((poly, i) => {
      const c = centroid(poly), w = toWorld(p, c.x, c.y), q = makePiece(p.veg, poly, w.x, w.y, p.rot);
      const sg = i ? -1 : 1, nx = -(b.y - a.y) / len * sg, ny = (b.x - a.x) / len * sg;
      const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
      q.nx = nx * cs - ny * sn; q.ny = nx * sn + ny * cs;      // はなれる むき
      q.vr = p.vr * 0.5 + sg * rnd(0.5, 1.8);
      q.entered = p.entered; q.flash = 0.12;
      return q;
    });
  }
  function tracePoly(g, p) { g.beginPath(); p.poly.forEach((v, i) => i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y)); g.closePath(); }
  function drawPiece(g, p, scale = 1, squash = 1) {
    const v = VEG[p.veg.kind];
    g.save(); g.translate(p.x, p.y); g.scale(scale, scale * squash); g.rotate(p.rot); g.translate(-p.cx, -p.cy);
    g.lineJoin = 'round'; g.lineCap = 'round';
    tracePoly(g, p); g.strokeStyle = C.ink; g.lineWidth = 11; g.stroke();
    g.save(); g.clip(); g.drawImage(p.whole ? v.outT : v.insT, -TEX / 2, -TEX / 2); g.restore();
    [false, true].forEach(cut => {
      g.beginPath();
      p.poly.forEach((a, i) => { if (a.cut === cut) { const b = p.poly[(i + 1) % p.poly.length]; g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } });
      g.strokeStyle = cut ? v.flesh : v.skin; g.lineWidth = 5; g.stroke();
    });
    if (p.flash > 0) { tracePoly(g, p); g.globalAlpha = p.flash / 0.12 * 0.7; g.fillStyle = '#fff'; g.fill(); }
    g.restore();
  }
  function drawLid(g, l) {
    g.save(); g.translate(l.x, l.y); g.rotate(Math.sin(l.rot) * 0.5);
    g.strokeStyle = C.ink; g.lineWidth = 7;
    g.fillStyle = '#5b6270'; g.beginPath(); g.arc(0, 0, l.r, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#8d96a8'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, l.r - 13, 0, 7); g.stroke();
    g.strokeStyle = '#c8d0de'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, l.r - 26, 3.5, 4.6); g.stroke();
    dot(g, 0, 0, 20, 20, C.ink); dot(g, 0, 0, 15, 15, C.red); dot(g, -5, -5, 4, 4, '#ffd0bd');
    g.restore();
    // あぶない しるし
    g.save(); g.translate(l.x, l.y); g.globalAlpha = 0.5 + Math.sin(l.rot * 5) * 0.35; g.strokeStyle = '#ff4b3a'; g.lineWidth = 6;
    g.setLineDash([18, 14]); g.beginPath(); g.arc(0, 0, l.r + 13, 0, 7); g.stroke(); g.restore();
  }

  // ---------- シェフの くま ----------
  function drawBear(g, x, y, mood, t) {
    const bob = Math.sin(t * 2.4) * 4 + (mood === 'happy' ? Math.abs(Math.sin(t * 11)) * -16 : 0);
    g.save(); g.translate(x + (mood === 'ouch' ? Math.sin(t * 60) * 5 : 0), y + bob); g.lineWidth = 7; g.strokeStyle = C.ink;
    [-1, 1].forEach(s => { g.fillStyle = '#a8693f'; g.beginPath(); g.arc(s * 66, -48, 26, 0, 7); g.fill(); g.stroke(); dot(g, s * 66, -48, 12, 12, '#e5a877'); });
    g.fillStyle = '#b87748'; g.beginPath(); g.ellipse(0, 0, 92, 82, 0, 0, 7); g.fill(); g.stroke();
    // ずきん
    g.fillStyle = C.cream; g.beginPath(); g.moveTo(-84, -30); g.quadraticCurveTo(0, -132, 84, -30); g.quadraticCurveTo(0, -60, -84, -30); g.fill(); g.stroke();
    [[-34, -66], [0, -78], [34, -66]].forEach(([a, b]) => dot(g, a, b, 6, 6, C.red));
    dot(g, 0, 24, 40, 30, '#f0cda4'); dot(g, 0, 8, 12, 9, C.ink);
    if (mood === 'happy') [-1, 1].forEach(s => { g.beginPath(); g.arc(s * 38, 2, 11, Math.PI, 0); g.stroke(); });
    else if (mood === 'ouch') [-1, 1].forEach(s => stroke(g, C.ink, 7, [[s * 50, -12], [s * 32, 0], [s * 50, 10]]));
    else { const bl = (t % 3.4) < 0.12 ? 1 : 12; [-1, 1].forEach(s => { dot(g, s * 38, -4, 9, bl, C.ink); if (bl > 2) dot(g, s * 38 - 3, -9, 3, 3, '#fff'); }); }
    [-1, 1].forEach(s => dot(g, s * 62, 20, 13, 9, '#ee9a78'));
    if (mood === 'idle') { g.lineWidth = 5; g.beginPath(); g.arc(0, 24, 11, 0.2, Math.PI - 0.2); g.stroke(); }
    else dot(g, 0, 33, mood === 'happy' ? 17 : 10, 13, '#8e2f2a');
    g.restore();
  }

  // ---------- 背景(1まいに かいておく) ----------
  const puff = document.createElement('canvas'); puff.width = puff.height = 128;
  (() => { const g = puff.getContext('2d'), q = g.createRadialGradient(64, 64, 4, 64, 64, 64); q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); })();
  const steam = Array.from({ length: 7 }, (_, i) => ({ x: 110 + i * 84, p: i * 0.37 }));
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  (() => {
    const g = bg.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#6d4a66'); gr.addColorStop(1, '#4a3047');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // まど
    g.fillStyle = '#3a2538'; g.fillRect(130, 170, 460, 330);
    const sky = g.createLinearGradient(0, 180, 0, 490); sky.addColorStop(0, '#26315f'); sky.addColorStop(1, '#6c6fa5');
    g.fillStyle = sky; g.fillRect(146, 186, 428, 298);
    dot(g, 470, 260, 34, 34, '#ffe9b0'); dot(g, 456, 252, 30, 30, '#2f3a69');
    for (let i = 0; i < 26; i++) dot(g, 150 + (i * 97) % 420, 194 + (i * 61) % 200, 2 + i % 3, 2 + i % 3, 'rgba(255,255,255,.55)');
    g.save(); g.beginPath(); g.rect(146, 186, 428, 298); g.clip(); dot(g, 240, 500, 150, 70, '#c9cdea'); dot(g, 470, 510, 170, 80, '#e2e4f6'); g.restore();
    g.fillStyle = '#3a2538'; g.fillRect(352, 180, 14, 310); g.fillRect(140, 330, 440, 12); g.fillRect(112, 484, 496, 22);
    // のれん
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#c9472a' : '#d9573a'; g.beginPath(); g.moveTo(i * 144, 0); g.lineTo(i * 144 + 144, 0); g.lineTo(i * 144 + 138, 118); g.quadraticCurveTo(i * 144 + 72, 132, i * 144 + 6, 118); g.fill(); }
    // かべの 板と たな
    g.fillStyle = '#5d3d52'; g.fillRect(0, 700, W, H - 700); g.fillStyle = '#7d5a5c'; g.fillRect(0, 690, W, 16);
    g.strokeStyle = 'rgba(42,28,48,.35)'; g.lineWidth = 5; for (let x = 60; x < W; x += 120) { g.beginPath(); g.moveTo(x, 706); g.lineTo(x, H); g.stroke(); }
    g.fillStyle = '#2f1f30'; g.fillRect(0, 1150, W, 50);
  })();
  function drawPotBack(g, t, hot) {
    g.fillStyle = C.ink; g.beginPath(); g.ellipse(W / 2, SOUP_Y, POT_RX + 6, POT_RY + 6, 0, 0, 7); g.fill();
    g.fillStyle = '#9c4a34'; g.beginPath(); g.ellipse(W / 2, SOUP_Y, POT_RX, POT_RY, 0, 0, 7); g.fill();
    g.fillStyle = hot ? '#ffb044' : '#f0b862'; g.beginPath(); g.ellipse(W / 2, SOUP_Y + 8, POT_RX - 22, POT_RY - 15, 0, 0, 7); g.fill();
    const n = hot ? 14 : 6;
    for (let i = 0; i < n; i++) {
      const q = (t * (hot ? 2.2 : 0.9) + i * 0.37) % 1, a = i * 2.4;
      g.globalAlpha = 1 - q; g.strokeStyle = '#fff3d0'; g.lineWidth = 4; g.beginPath();
      g.ellipse(W / 2 + Math.cos(a) * 250 * ((i * 0.29) % 1), SOUP_Y + 8 + Math.sin(a) * 30, 6 + q * 18, 3 + q * 8, 0, 0, 7); g.stroke();
    }
    g.globalAlpha = 1;
  }
  function drawPotFront(g, t, gauge, hot) {
    for (let i = 0; i < 9; i++) {           // ひ
      const x = 130 + i * 58, h = (hot ? 62 : 34) + Math.sin(t * 11 + i * 1.7) * 10;
      g.fillStyle = C.red; g.beginPath(); g.moveTo(x - 24, 1194); g.quadraticCurveTo(x - 20, 1180 - h * 0.4, x, 1184 - h); g.quadraticCurveTo(x + 20, 1180 - h * 0.4, x + 24, 1194); g.fill();
      dot(g, x, 1186, 10, h * 0.3, C.yuzu);
    }
    g.fillStyle = '#b5563b'; g.strokeStyle = C.ink; g.lineWidth = 8;
    g.beginPath(); g.moveTo(W / 2 - POT_RX, SOUP_Y); g.bezierCurveTo(W / 2 - POT_RX, 1120, 180, 1160, W / 2, 1160);
    g.bezierCurveTo(540, 1160, W / 2 + POT_RX, 1120, W / 2 + POT_RX, SOUP_Y);
    g.ellipse(W / 2, SOUP_Y, POT_RX, POT_RY, 0, 0, Math.PI); g.fill(); g.stroke();
    // ぐつぐつゲージ
    g.fillStyle = C.ink; rr(g, 190, 1090, 340, 36, 18); g.fill();
    g.fillStyle = hot ? '#fff0a8' : C.yuzu; const w = 328 * clamp(gauge, 0, 1); if (w > 4) { rr(g, 196, 1096, w, 24, Math.min(12, w / 2)); g.fill(); }
    label(g, hot ? 'ぐつぐつ タイム!' : 'ぐつぐつ', W / 2, 1109, 22, hot ? C.red : '#fff', C.ink, 5);
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function label(g, s, x, y, size, col, out, lw, align = 'center') {
    g.font = `900 ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (out) { g.strokeStyle = out; g.lineWidth = lw; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function drawHeart(g, x, y, s, on) {
    g.save(); g.translate(x, y); g.scale(s, s); g.beginPath(); g.moveTo(0, 16);
    g.bezierCurveTo(-28, -4, -16, -24, 0, -10); g.bezierCurveTo(16, -24, 28, -4, 0, 16); g.closePath();
    g.strokeStyle = C.ink; g.lineWidth = 6; g.stroke(); g.fillStyle = on ? '#ff5a52' : '#5d3d52'; g.fill(); g.restore();
  }

  // ---------- 状態 ----------
  let state = 'title';      // title | play | dying | over
  let t = 0, last = 0, elapsed, score, shown, lives, pieces, lids, floats, parts, texts, slashes, trail;
  let spawnT, spawnN, boil, boilGoal, fever, feverN, shake, stop, mood, moodT, dieT, bestVeg, totalCut, keys, cursor, keyMode, slashDir, lastKind;
  let ptrId = null, prev = null, dead = false;   // dead: ふたに あたったら ゆびを はなすまで きれない

  const BEST_KEY = 'mijingiri-nabe-best';
  const getBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; } };
  const setBest = v => { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ほぞんできなくても あそべる */ } };

  function reset() {
    elapsed = 0; score = 0; shown = 0; lives = MAX_LIFE;
    pieces = []; lids = []; floats = []; parts = []; texts = []; slashes = []; trail = [];
    spawnT = 0.5; spawnN = 0; boil = 0; boilGoal = 40; fever = 0; feverN = 0; shake = 0; stop = 0;
    mood = 'idle'; moodT = 0; dieT = 0; bestVeg = { n: 0, name: '' }; totalCut = 0;
    keys = {}; cursor = { x: W / 2, y: 560 }; keyMode = false; slashDir = 1; lastKind = '';
    ptrId = null; prev = null; dead = false;
  }

  const gravity = () => fever > 0 ? 400 : Math.min(760, 500 + elapsed * 2.4);
  function setMood(m, d) { mood = m; moodT = d; }
  function say(s, x, y, size, col, life = 1) { texts.push({ s, x: clamp(x, 40 + size * s.length * 0.3, W - 40 - size * s.length * 0.3), y, size, col, life, max: life }); }
  function burst(x, y, col, n, sp) {
    for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(0.3, 1) * sp; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.3, r: rnd(4, 10), col, life: rnd(0.3, 0.7) }); }
    if (parts.length > 220) parts.splice(0, parts.length - 220);
  }

  // よこから なべへ むかって なげる
  function toss(o, fromLeft, peak, landX) {
    const g = gravity(), y0 = 840, vy = -Math.sqrt(2 * g * (y0 - peak));
    const T = -vy / g + Math.sqrt(2 * (SOUP_Y - peak) / g);
    o.x = fromLeft ? -100 : W + 100; o.y = y0; o.vy = vy; o.vx = (landX - o.x) / T; o.vr = rnd(0.7, 1.7) * (fromLeft ? 1 : -1);
  }
  function spawnVeg(fromLeft, peak, landX) {
    const kind = spawnN === 0 ? 'daikon' : pick(KINDS.filter(k => k !== lastKind)); lastKind = kind; spawnN++;
    const veg = { kind, n: 1, landed: 0, free: fever > 0 };
    const p = makePiece(veg, VEG[kind].poly.map(v => ({ ...v })), 0, 0, rnd(-0.6, 0.6));
    p.whole = true; toss(p, fromLeft, peak, landX); pieces.push(p); sfx.toss();
  }
  function spawnLid(fromLeft, peak, landX) {
    const l = { r: 58, rot: 0, x: 0, y: 0 }; toss(l, fromLeft, peak, landX); lids.push(l); sfx.toss();
  }
  function spawnWave() {
    const left = Math.random() < 0.5;
    if (fever > 0) { spawnVeg(left, rnd(230, 420), rnd(160, 560)); spawnT = 0.62; return; }
    const e = elapsed;
    const count = e < 14 ? 1 : e < 40 ? (Math.random() < 0.4 ? 2 : 1) : e < 80 ? (Math.random() < 0.65 ? 2 : 1) : (Math.random() < 0.35 ? 3 : 2);
    for (let i = 0; i < count; i++) spawnVeg(i % 2 ? !left : left, rnd(240, 460), left === (i % 2 === 0) ? rnd(330, 580) : rnd(140, 390));
    const lidP = e < 12 ? 0 : e < 35 ? 0.4 : e < 75 ? 0.6 : 0.8;
    if (Math.random() < lidP) spawnLid(!left, rnd(260, 500), rnd(180, 540));
    if (e > 70 && Math.random() < 0.35) spawnLid(left, rnd(260, 560), rnd(180, 540));
    spawnT = Math.max(1.35, 2.7 - e * 0.013) + (count - 1) * 0.45;
  }

  // ---------- きる ----------
  function applyCut(p, a, b) {
    const two = divide(p, a, b, MIN_SIDE);
    if (!two) return false;
    const i = pieces.indexOf(p); if (i < 0) return false;
    const veg = p.veg; veg.n++; totalCut++;
    const kick = 150 + 60 / Math.sqrt(veg.n);
    two.forEach(q => {
      q.vx = p.vx * 0.7 + q.nx * 95; q.vy = Math.min(p.vy * 0.45, 60) - kick + q.ny * 60;
      q.vy = Math.max(q.vy, -520);
    });
    pieces.splice(i, 1, ...two);
    const w1 = toWorld(p, a.x, a.y), w2 = toWorld(p, b.x, b.y);
    slashes.push({ x1: w1.x, y1: w1.y, x2: w2.x, y2: w2.y, life: 0.16 });
    burst(p.x, p.y, VEG[veg.kind].juice, 6, 260);
    sfx.cut(veg.n - 2);
    texts = texts.filter(q => q.veg !== veg);
    texts.push({ s: '×' + veg.n, x: clamp(p.x, 70, W - 70), y: Math.max(190, p.y - 70), size: Math.min(100, 44 + veg.n * 4), col: veg.n >= 8 ? C.yuzu : '#fff', life: 0.6, max: 0.6, veg });
    if (veg.n >= 8) { shake = Math.max(shake, 5); stop = Math.max(stop, 0.025); }
    return true;
  }
  function endBlade(p, pt) {
    const e = p.blade; p.blade = null;
    if (!e) return;
    const len = Math.hypot(pt.x - e.x, pt.y - e.y);
    if (len > Math.min(34, Math.sqrt(p.area) * 0.4)) applyCut(p, e, pt);
  }
  // はの さきを a→b へ うごかす。はいった点と でた点を むすぶ線で きれる
  function moveBlade(a, b) {
    if (state !== 'play' || dead) return;
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n;
      for (const l of lids) if (!l.hit && Math.hypot(l.x - x, l.y - y) < l.r * 0.9) { hitLid(l, x, y); return; }
      for (const p of pieces.slice()) {
        const pt = toLocal(p, x, y), inn = inside(p.poly, pt.x, pt.y);
        if (inn && !p.blade) p.blade = pt;
        else if (!inn && p.blade) endBlade(p, pt);
      }
    }
    trail.push({ x: b.x, y: b.y, t: 0.17 });
  }
  function liftBlade() {
    if (prev && state === 'play' && !dead) for (const p of pieces.slice()) if (p.blade) endBlade(p, toLocal(p, prev.x, prev.y));
    pieces.forEach(p => { p.blade = null; }); prev = null; dead = false; ptrId = null;
  }
  function hitLid(l, x, y) {
    l.hit = true; l.vy = -420; l.vx = (l.x < W / 2 ? -1 : 1) * 520; dead = true; pieces.forEach(p => { p.blade = null; });
    sfx.clang(); burst(x, y, '#ffe9a0', 18, 520); say('カキーン!', l.x, l.y - 90, 60, '#dfe8ff', 1);
    hurt();
  }
  function hurt() {
    lives--; shake = 20; stop = 0.09; setMood('ouch', 1.1);
    if (lives <= 0) { state = 'dying'; dieT = 1.1; sfx.over(); }
  }

  // ---------- なべに おちた ----------
  function land(p) {
    const veg = p.veg;
    burst(p.x, SOUP_Y - 6, '#ffd98c', p.whole ? 26 : 4, p.whole ? 620 : 230);
    const fx = clamp(p.x, 130, W - 130), room = Math.sqrt(1 - Math.pow((fx - W / 2) / POT_RX, 2));
    floats.push({ p, x: fx, y: SOUP_Y + 8 + rnd(-30, 30) * room, s: p.whole ? 0.6 : 0.72, ph: rnd(0, 6) });
    if (floats.length > 46) floats.shift();
    if (p.whole) {
      if (veg.free || state !== 'play') { sfx.plop(); return; }
      sfx.dobon(); say('まるごと ドボン!', p.x, SOUP_Y - 130, 54, '#ffd0c4', 1.2); hurt(); return;
    }
    sfx.plop(); veg.landed++;
    if (state === 'play' && fever <= 0) { boil++; }
    if (veg.landed === veg.n) {
      const n = veg.n, pt = n * n * 10 * (veg.free ? 2 : 1); score += pt;
      if (n > bestVeg.n) bestVeg = { n, name: VEG[veg.kind].name };
      const word = n >= 16 ? 'かみわざ!' : n >= 12 ? 'みじんぎり!' : n >= 8 ? 'おみごと!' : n >= 5 ? 'いいね!' : '';
      say(`${n}こ! +${pt}`, p.x, SOUP_Y - 90, clamp(34 + n * 2.4, 38, 74), n >= 8 ? C.yuzu : '#fff', 1.1);
      if (word) say(word, p.x, SOUP_Y - 160, clamp(30 + n * 2, 40, 66), '#ffd9c9', 1.1);
      if (n >= 5) setMood('happy', 0.9);
      if (n >= 12) { shake = Math.max(shake, 10); burst(p.x, SOUP_Y - 60, C.yuzu, 24, 640); }
      sfx.settle(n);
    }
    if (state === 'play' && fever <= 0 && boil >= boilGoal) startFever();
  }
  function startFever() {
    fever = FEVER_TIME; feverN++; boil = 0; boilGoal += 20; lids.forEach(l => { l.hit = true; l.vy = -500; });
    pieces.forEach(p => { if (p.whole) p.veg.free = true; });
    const heal = lives < MAX_LIFE; if (heal) lives++;
    spawnT = 0.2; sfx.fever(); setMood('happy', 1.6);
    say('ぐつぐつ タイム!', W / 2, 400, 76, C.yuzu, 1.7); say(heal ? 'とくてん ×2  ❤+1' : 'とくてん ×2', W / 2, 490, 46, '#fff', 1.7);
  }

  // ---------- こうしん ----------
  function move(o, dt, g) {
    o.vy += g * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.rot += (o.vr || 2) * dt;
    if (o.x > 60 && o.x < W - 60) o.entered = true;
    if (o.entered && !o.hit) { if (o.x < 40) { o.x = 40; o.vx = Math.abs(o.vx) * 0.6; } if (o.x > W - 40) { o.x = W - 40; o.vx = -Math.abs(o.vx) * 0.6; } }
    if (o.y < 170 && o.vy < 0 && !o.hit) o.vy *= 1 - Math.min(1, dt * 8);
  }
  function update(dt) {
    shake = Math.max(0, shake - dt * 40); if (moodT > 0 && (moodT -= dt) <= 0) mood = 'idle';
    trail = trail.filter(p => (p.t -= dt) > 0); slashes = slashes.filter(s => (s.life -= dt) > 0);
    texts = texts.filter(q => { q.y -= 46 * dt; return (q.life -= dt) > 0; });
    parts = parts.filter(p => { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; return (p.life -= dt) > 0; });
    if (score !== shown) shown = Math.min(score, shown + Math.max(1, Math.ceil((score - shown) * Math.min(1, dt * 9))));
    if (state !== 'play' && state !== 'dying') return;
    if (stop > 0) { stop -= dt; return; }
    if (state === 'play') {
      elapsed += dt; if (fever > 0) fever = Math.max(0, fever - dt);
      if ((spawnT -= dt) <= 0) spawnWave();
      if (!pieces.length && spawnT > 0.6) spawnT = 0.6;       // ひまな時間を つくらない
      const kx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), ky = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0);
      if (kx || ky) { const m = 780 * dt / Math.hypot(kx, ky); cursor.x = clamp(cursor.x + kx * m, 30, W - 30); cursor.y = clamp(cursor.y + ky * m, 150, SOUP_Y - 30); }
    } else if ((dieT -= dt) <= 0) { finish(); return; }
    const g = gravity();
    pieces.forEach(p => { move(p, dt, g); p.flash = Math.max(0, p.flash - dt); });
    // 指を とめていても、やさいが よこぎれば きれる
    if (prev && !dead && state === 'play') for (const p of pieces.slice()) if (p.blade) { const pt = toLocal(p, prev.x, prev.y); if (!inside(p.poly, pt.x, pt.y)) endBlade(p, pt); }
    const down = pieces.filter(p => p.y >= SOUP_Y && p.vy > 0);
    pieces = pieces.filter(p => !down.includes(p)); down.forEach(land);
    lids.forEach(l => move(l, dt, l.hit ? 900 : g));
    lids = lids.filter(l => {
      if (l.hit) return l.y < H + 100 && l.x > -150 && l.x < W + 150;
      if (l.y >= SOUP_Y - 20 && l.vy > 0) { l.hit = true; l.vy = -330; l.vx = (l.x < W / 2 ? -1 : 1) * 460; tone(1300, 0.12, 'triangle', 0.05); }
      return true;
    });
  }

  // ---------- びょうが ----------
  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    if (shake > 0) ctx.translate(rnd(-shake, shake), rnd(-shake, shake));
    const hot = fever > 0;
    if (hot) { ctx.fillStyle = `rgba(255,150,40,${0.16 + Math.sin(t * 8) * 0.05})`; ctx.fillRect(-30, -30, W + 60, H + 60); }
    drawBear(ctx, W / 2, 915, mood, t);
    drawPotBack(ctx, t, hot);
    floats.forEach(f => { const q = f.p, o = { x: q.x, y: q.y }; q.x = f.x; q.y = f.y + Math.sin(t * 3 + f.ph) * 3; drawPiece(ctx, q, f.s * 0.8, 0.55); q.x = o.x; q.y = o.y; });
    drawPotFront(ctx, t, hot ? fever / FEVER_TIME : boil / boilGoal, hot);
    steam.forEach(s => { const q = (t * 0.28 + s.p) % 1; ctx.globalAlpha = Math.sin(q * Math.PI) * (hot ? 0.5 : 0.25); const w = 90 + q * 100, h = 110 + q * 120; ctx.drawImage(puff, s.x + Math.sin(q * 6 + s.p * 9) * 26 - w / 2, SOUP_Y - 20 - q * 360 - h / 2, w, h); });
    ctx.globalAlpha = 1;
    pieces.forEach(p => drawPiece(ctx, p));
    lids.forEach(l => drawLid(ctx, l));
    // まるごと おちそうな やさいを しらせる
    pieces.forEach(p => { if (p.whole && !p.veg.free && p.vy > 0 && p.y > 650 && Math.floor(t * 10) % 2) label(ctx, '!', p.x, p.y - 130, 84, '#ff5a42', '#fff', 12); });
    parts.forEach(p => { ctx.globalAlpha = Math.min(1, p.life * 3); dot(ctx, p.x, p.y, p.r, p.r, p.col); }); ctx.globalAlpha = 1;
    slashes.forEach(s => {
      const q = s.life / 0.16, dx = s.x2 - s.x1, dy = s.y2 - s.y1, l = Math.hypot(dx, dy) || 1, k = 60 / l;
      stroke(ctx, '#fff', 12 * q, [[s.x1 - dx * k, s.y1 - dy * k], [s.x2 + dx * k, s.y2 + dy * k]]);
    });
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i]; if (b.brk) continue; const q = b.t / 0.17; stroke(ctx, `rgba(255,181,46,${q * 0.7})`, 22 * q, [[a.x, a.y], [b.x, b.y]]); stroke(ctx, '#fff', 10 * q, [[a.x, a.y], [b.x, b.y]]); }
    if (keyMode && state === 'play') drawKnife(cursor.x, cursor.y);
    texts.forEach(q => { const a = q.max - q.life, pop = a < 0.1 ? 0.6 + a * 6 : 1.2 - Math.min(0.2, (a - 0.1) * 2); ctx.globalAlpha = Math.min(1, q.life * 4); label(ctx, q.s, q.x, q.y, q.size * pop, q.col, C.ink, 13); });
    ctx.globalAlpha = 1;
    if (state === 'play' && elapsed < 7 && totalCut < 3 && pieces.length) label(ctx, totalCut ? 'もっと きって!' : keyMode ? 'スペースで きって!' : 'スワイプで きって!', W / 2, 620, 58, '#fff', C.ink, 13);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    label(ctx, shown.toLocaleString(), 28, 62, shown === score ? 62 : 70, '#fff', C.ink, 12, 'left');
    for (let i = 0; i < MAX_LIFE; i++) drawHeart(ctx, W - 50 - i * 62, 64, 1.25, i < lives);
  }
  function drawKnife(x, y) {
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.setLineDash([10, 10]); ctx.beginPath(); ctx.moveTo(-130, -75 * slashDir); ctx.lineTo(130, 75 * slashDir); ctx.stroke(); ctx.setLineDash([]);
    ctx.rotate(-0.7); ctx.strokeStyle = C.ink; ctx.lineWidth = 6; ctx.fillStyle = '#e6edf7'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(70, 0); ctx.lineTo(70, 26); ctx.quadraticCurveTo(20, 26, 0, 0); ctx.stroke(); ctx.fill();
    ctx.fillStyle = C.red; rr(ctx, 70, -2, 48, 18, 8); ctx.stroke(); ctx.fill(); ctx.restore();
  }

  // ---------- せつめい画面の デモ ----------
  let dp = [], dT = 9, dStep = 0;
  const DCUT = [[0.55, -160, -36, 160, 20], [0.85, -10, -160, 26, 160], [1.15, -170, 50, 170, -34], [1.42, -120, 120, 120, -130]];
  function demoFrame(dt) {
    dT += dt;
    if (dT > 3.2) { dT = 0; dStep = 0; const p = makePiece({ kind: 'daikon', n: 1 }, VEG.daikon.poly.map(v => ({ ...v })), 250, 330, 1.1); p.whole = true; p.vy = -430; p.vx = 60; p.vr = 0.6; dp = [p]; }
    while (dStep < DCUT.length && dT > DCUT[dStep][0]) {
      const [, x1, y1, x2, y2] = DCUT[dStep++], mx = dp.reduce((s, p) => s + p.x, 0) / dp.length, my = dp.reduce((s, p) => s + p.y, 0) / dp.length;
      dp = dp.flatMap(p => { const r = divide(p, toLocal(p, mx + x1, my + y1), toLocal(p, mx + x2, my + y2), 300); if (!r) return [p]; r.forEach(q => { q.vx = p.vx + q.nx * 70; q.vy = p.vy * 0.4 - 55 + q.ny * 45; }); return r; });
      dp.slash = { mx, my, x1, y1, x2, y2, t: dT };
    }
    const g = dctx; g.drawImage(bg, 0, 150, W, 382, 0, 0, 640, 340);
    g.save(); g.translate(-40, 340 - 1090); drawPotBack(g, t, false); g.restore();
    dp.forEach(p => { p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.flash = Math.max(0, p.flash - dt); if (p.y < 262 || p.vy < 0) drawPiece(g, p, 0.85); });
    const s = dp.slash; if (s && dT - s.t < 0.2) { const q = 1 - (dT - s.t) / 0.2; stroke(g, '#fff', 14 * q, [[s.mx + s.x1, s.my + s.y1], [s.mx + s.x2, s.my + s.y2]]); }
    g.save(); g.translate(-40, 340 - 1090); drawPotFrontRim(g); g.restore();
    if (dStep) label(g, dT > 2.2 ? `${dp.length}こ! +${dp.length * dp.length * 10}` : '×' + dp.length, 500, 70, dT > 2.2 ? 46 : 64, C.yuzu, C.ink, 12);
  }
  function drawPotFrontRim(g) { g.fillStyle = '#b5563b'; g.strokeStyle = C.ink; g.lineWidth = 8; g.beginPath(); g.moveTo(W / 2 - POT_RX, SOUP_Y); g.lineTo(W / 2 - POT_RX, 1110); g.lineTo(W / 2 + POT_RX, 1110); g.lineTo(W / 2 + POT_RX, SOUP_Y); g.ellipse(W / 2, SOUP_Y, POT_RX, POT_RY, 0, 0, Math.PI); g.fill(); g.stroke(); }

  // ---------- すすめる ----------
  function start() {
    initAudio(); reset(); state = 'play'; intro.classList.add('hidden'); result.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    shareBtn.textContent = 'けっかを コピー';
  }
  function rank() { return score >= 60000 ? 'でんせつの りょうりにん' : score >= 25000 ? 'なべ しょうぐん' : score >= 10000 ? 'いちにんまえ' : score >= 3000 ? 'みならい' : 'おてつだい'; }
  function finish() {
    state = 'over'; shown = score; liftBlade();
    const best = getBest(), isNew = score > best; if (isNew) setBest(score);
    $('resTitle').textContent = rank(); $('resScore').textContent = score.toLocaleString();
    $('resInfo').textContent = bestVeg.n ? `いちばん きざんだ: ${bestVeg.name} ${bestVeg.n}こ` : 'やさいを たくさん きざんでみよう';
    $('resOshii').textContent = isNew && best ? '🎉 じこベスト こうしん!' : !isNew && score < best ? `ベストまで あと ${(best - score).toLocaleString()}てん!`
      : bestVeg.n < 8 ? '1つを 8こに きざむと 640てん!' : `あと1こ きざめば ${(Math.pow(bestVeg.n + 1, 2) * 10).toLocaleString()}てんだった!`;
    $('resBest').textContent = `ベスト ${Math.max(best, score).toLocaleString()}`;
    result.classList.remove('hidden');
    setTimeout(() => { if (state === 'over') retryBtn.focus({ preventScroll: true }); }, 500);
  }
  function share() {
    const text = `🍲みじんぎり!とうじなべ\n${score.toLocaleString()}てん(${rank()})\n🔪${'🥕'.repeat(clamp(Math.ceil(bestVeg.n / 2), 1, 10))} さいこう ${bestVeg.n}こぎり`;
    const ok = () => { shareBtn.textContent = 'コピーしたよ!'; };
    const old = () => {
      const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select();
      let done = false; try { done = document.execCommand('copy'); } catch (e) { /* 下で しらせる */ } a.remove();
      if (done) ok(); else shareBtn.textContent = 'コピーできなかった…';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
  }
  startBtn.addEventListener('click', start); retryBtn.addEventListener('click', start); shareBtn.addEventListener('click', share);

  // ---------- 入力 ----------
  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); if (state !== 'play' || ptrId !== null) return;
    initAudio(); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    ptrId = e.pointerId; keyMode = false; dead = false; prev = at(e); trail.push({ x: prev.x, y: prev.y, t: 0.17, brk: true }); moveBlade(prev, prev);
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId !== ptrId || !prev) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (list.length ? list : [e]).forEach(q => { const n = at(q); moveBlade(prev, n); prev = n; });
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => cv.addEventListener(k, e => { if (e.pointerId === ptrId) liftBlade(); }));
  cv.addEventListener('contextmenu', e => e.preventDefault());

  function keySlash() {
    if (ptrId !== null) return;
    const a = { x: cursor.x - 130, y: cursor.y - 75 * slashDir }, b = { x: cursor.x + 130, y: cursor.y + 75 * slashDir };
    dead = false; trail.push({ x: a.x, y: a.y, t: 0.17, brk: true }); prev = a; moveBlade(a, b); prev = b; liftBlade(); slashDir *= -1;
  }
  window.addEventListener('keydown', e => {
    if (state !== 'play') return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); keyMode = true; if (!e.repeat) keySlash(); }
    else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(k)) { e.preventDefault(); keyMode = true; keys[k] = true; }
  });
  window.addEventListener('keyup', e => { if (keys) keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  window.addEventListener('blur', () => { keys = {}; });

  function loop(ms) {
    const dt = Math.min(0.033, (ms - last) / 1000 || 0); last = ms; t += dt;
    update(dt); if (state === 'title') demoFrame(dt); render();
    requestAnimationFrame(loop);
  }
  reset(); requestAnimationFrame(loop);
})();
