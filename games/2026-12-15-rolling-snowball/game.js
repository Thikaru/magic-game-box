(() => {
  'use strict';

  // ===== 基本設定 =====
  // テーマカラー: ゆき白 / こおり青 / よぞら紺 / ひのたま橙 / きんいろ
  const W = 360, H = 600, SC = 2;
  const PAL = { navy: '#23315e', snow: '#f4f8ff', ice: '#7cc4ff', fire: '#ff7a3d', gold: '#ffd34d' };
  const TIME = 90;
  const START_R = 10;          // 半径(ワールド単位)。直径 = 2r cm として表示
  const MELT_R = 5.6;          // これより小さくなったら とけておわり
  const GROW = 0.42;           // まきこんだ面積の何わりが じぶんに足されるか
  const EAT_RATIO = 0.92;      // じぶんの半径の何倍より小さければ まきこめるか
  const MILESTONES = [50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000];
  const BEST_KEY = 'rolling-snowball-best';
  const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const $ = id => document.getElementById(id);

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function fmtSize(r) {
    const cm = r * 2;
    if (cm < 100) return Math.floor(cm) + 'cm';
    if (cm < 1000) return (Math.floor(cm / 10) / 10).toFixed(1) + 'm';
    return Math.floor(cm / 100) + 'm';
  }
  function fmtCm(cm) { return cm < 100 ? cm + 'cm' : (cm / 100) + 'm'; }

  // ===== サウンド(Web Audio 自前生成) =====
  let ac = null, noiseBuf = null, master = null;
  function initAudio() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(f, dur, type = 'sine', vol = 0.12, delay = 0, f2 = 0) {
    if (!ac) return;
    try {
      const t0 = ac.currentTime + delay;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) { /* noop */ }
  }
  function noise(dur, freq, q = 1, vol = 0.12, delay = 0, type = 'bandpass') {
    if (!ac) return;
    try {
      const t0 = ac.currentTime + delay;
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t0); s.stop(t0 + dur + 0.02);
    } catch (e) { /* noop */ }
  }
  const sfx = {
    pop(combo, big) {
      const n = NOTES[Math.min(combo, NOTES.length - 1)];
      tone(n, 0.12, 'triangle', 0.13);
      tone(n * 1.5, 0.08, 'sine', 0.05, 0.03);
      noise(0.06, 2500, 1, 0.05);
      if (big) tone(n / 2, 0.2, 'sine', 0.1);
    },
    sizzle() { noise(0.35, 5000, 0.7, 0.12, 0, 'highpass'); tone(900, 0.2, 'sine', 0.05, 0, 300); },
    bump() { tone(170, 0.08, 'sine', 0.12, 0, 110); },
    hit() { tone(220, 0.35, 'square', 0.1, 0, 60); noise(0.4, 400, 0.8, 0.18, 0, 'lowpass'); },
    milestone() { [0, 0.08, 0.16, 0.26].forEach((d, i) => tone([784, 988, 1175, 1568][i], 0.22, 'triangle', 0.12, d)); },
    boss() { tone(110, 0.7, 'sawtooth', 0.08, 0, 70); tone(116, 0.7, 'sawtooth', 0.06, 0.05, 72); },
    bossDown() { [0, 0.1, 0.2, 0.3, 0.45].forEach((d, i) => tone([523, 659, 784, 1047, 1319][i], 0.3, 'triangle', 0.13, d)); noise(0.6, 4000, 0.6, 0.1, 0, 'highpass'); },
    tick() { tone(1200, 0.05, 'square', 0.05); },
    end() { [0, 0.12, 0.24].forEach((d, i) => tone([1047, 784, 1047][i], 0.25, 'triangle', 0.12, d)); },
    melt() { tone(600, 0.8, 'sine', 0.12, 0, 120); noise(0.7, 3000, 0.5, 0.08, 0, 'highpass'); },
  };

  // ===== スプライト(すべて Canvas 描画) =====
  function eyes(c, s, ex, ey, look = 0, mood = 'happy') {
    const er = s * 0.13;
    for (const sx of [-1, 1]) {
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(ex * sx, ey, er, 0, 7); c.fill();
      c.fillStyle = PAL.navy;
      c.beginPath(); c.arc(ex * sx + look * er * 0.35, ey + er * 0.1, er * 0.6, 0, 7); c.fill();
      if (mood === 'angry') {
        c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.06); c.lineCap = 'round';
        c.beginPath(); c.moveTo(ex * sx + sx * er * 1.1, ey - er * 1.6); c.lineTo(ex * sx - sx * er * 0.8, ey - er * 0.9); c.stroke();
      }
    }
  }
  const SPR = {
    flake(c, s, t) {
      c.strokeStyle = '#6fb6f2'; c.lineWidth = Math.max(1, s * 0.16); c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + t * 0.5;
        const ca = Math.cos(a), sa = Math.sin(a);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(ca * s, sa * s); c.stroke();
        const bx = ca * s * 0.55, by = sa * s * 0.55;
        c.beginPath();
        c.moveTo(bx, by); c.lineTo(bx + Math.cos(a + 0.8) * s * 0.3, by + Math.sin(a + 0.8) * s * 0.3);
        c.moveTo(bx, by); c.lineTo(bx + Math.cos(a - 0.8) * s * 0.3, by + Math.sin(a - 0.8) * s * 0.3);
        c.stroke();
      }
    },
    berry(c, s) {
      c.fillStyle = '#3f9b5a';
      c.beginPath(); c.ellipse(s * 0.1, -s * 0.55, s * 0.55, s * 0.25, -0.5, 0, 7); c.fill();
      c.fillStyle = '#e2384b'; c.strokeStyle = '#8f1d2c'; c.lineWidth = Math.max(1, s * 0.08);
      for (const [x, y] of [[-0.35, 0.1], [0.35, 0.2]]) { c.beginPath(); c.arc(x * s, y * s, s * 0.45, 0, 7); c.fill(); c.stroke(); }
      c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(-s * 0.45, -s * 0.05, s * 0.12, 0, 7); c.fill();
    },
    mitten(c, s) {
      c.fillStyle = '#e8504f'; c.strokeStyle = '#8d2430'; c.lineWidth = Math.max(1, s * 0.08);
      c.beginPath(); c.ellipse(-s * 0.55, -s * 0.05, s * 0.25, s * 0.35, -0.6, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(-s * 0.45, -s * 0.85, s * 0.9, s * 1.35, s * 0.45); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-s * 0.55, s * 0.45, s * 1.1, s * 0.45, s * 0.15); c.fill(); c.stroke();
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(0, -s * 0.2, s * 0.14, 0, 7); c.fill();
    },
    acorn(c, s) {
      c.fillStyle = '#b8743a'; c.strokeStyle = '#5c3416'; c.lineWidth = Math.max(1, s * 0.08);
      c.beginPath(); c.ellipse(0, s * 0.15, s * 0.55, s * 0.7, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#7a4a22'; c.beginPath(); c.ellipse(0, -s * 0.35, s * 0.68, s * 0.35, 0, Math.PI, 0); c.lineTo(s * 0.68, -s * 0.3); c.lineTo(-s * 0.68, -s * 0.3); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, -s * 0.7); c.lineTo(s * 0.1, -s * 0.95); c.stroke();
    },
    bird(c, s, t) {
      const b = Math.sin(t * 6) * 0.05;
      c.fillStyle = '#a66a3f'; c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.07);
      c.beginPath(); c.ellipse(0, 0, s * 0.85, s * (0.72 + b), 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#f6e2c6'; c.beginPath(); c.ellipse(0, s * 0.25, s * 0.5, s * 0.4, 0, 0, 7); c.fill();
      c.fillStyle = '#7d4b2a'; c.beginPath(); c.ellipse(-s * 0.55, s * 0.05, s * 0.3, s * 0.45, 0.5, 0, 7); c.fill();
      c.fillStyle = '#f2a33a'; c.beginPath(); c.moveTo(s * 0.12, -s * 0.12); c.lineTo(s * 0.45, -s * 0.02); c.lineTo(s * 0.12, s * 0.08); c.fill();
      c.fillStyle = PAL.navy; c.beginPath(); c.arc(-s * 0.05, -s * 0.25, s * 0.1, 0, 7); c.arc(s * 0.32, -s * 0.25, s * 0.1, 0, 7); c.fill();
    },
    gift(c, s) {
      c.fillStyle = '#3d8fe0'; c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.07);
      c.beginPath(); c.roundRect(-s * 0.75, -s * 0.55, s * 1.5, s * 1.3, s * 0.1); c.fill(); c.stroke();
      c.fillStyle = PAL.gold;
      c.fillRect(-s * 0.13, -s * 0.55, s * 0.26, s * 1.3); c.fillRect(-s * 0.75, s * 0.0, s * 1.5, s * 0.22);
      c.beginPath(); c.ellipse(-s * 0.3, -s * 0.72, s * 0.3, s * 0.18, -0.4, 0, 7); c.ellipse(s * 0.3, -s * 0.72, s * 0.3, s * 0.18, 0.4, 0, 7); c.fill(); c.stroke();
    },
    penguin(c, s, t) {
      const w = Math.sin(t * 5) * 0.1;
      c.save(); c.rotate(w);
      c.fillStyle = PAL.navy; c.beginPath(); c.ellipse(0, 0, s * 0.62, s * 0.9, 0, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, s * 0.15, s * 0.42, s * 0.65, 0, 0, 7); c.fill();
      c.fillStyle = '#f2a33a'; c.beginPath(); c.moveTo(-s * 0.12, -s * 0.38); c.lineTo(s * 0.12, -s * 0.38); c.lineTo(0, -s * 0.22); c.fill();
      c.beginPath(); c.ellipse(-s * 0.25, s * 0.88, s * 0.2, s * 0.09, 0, 0, 7); c.ellipse(s * 0.25, s * 0.88, s * 0.2, s * 0.09, 0, 0, 7); c.fill();
      c.fillStyle = PAL.navy; c.beginPath(); c.arc(-s * 0.18, -s * 0.5, s * 0.08, 0, 7); c.arc(s * 0.18, -s * 0.5, s * 0.08, 0, 7); c.fill();
      c.restore();
    },
    sled(c, s) {
      c.strokeStyle = '#6a3b18'; c.lineWidth = Math.max(1, s * 0.1); c.lineCap = 'round';
      c.beginPath(); c.moveTo(-s * 0.9, s * 0.45); c.lineTo(s * 0.7, s * 0.45); c.quadraticCurveTo(s * 1.0, s * 0.45, s * 0.95, s * 0.15); c.stroke();
      c.fillStyle = '#d4483f'; c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.07);
      c.beginPath(); c.roundRect(-s * 0.85, -s * 0.35, s * 1.6, s * 0.6, s * 0.12); c.fill(); c.stroke();
      c.fillStyle = PAL.gold; c.fillRect(-s * 0.7, -s * 0.12, s * 1.3, s * 0.12);
    },
    tree(c, s) {
      c.fillStyle = '#7a4a22'; c.fillRect(-s * 0.12, s * 0.55, s * 0.24, s * 0.4);
      c.strokeStyle = '#1d5a3a'; c.lineWidth = Math.max(1, s * 0.05);
      for (const [top, bot, w] of [[0.1, 0.7, 0.8], [-0.35, 0.3, 0.62], [-0.95, -0.1, 0.42]]) {
        c.fillStyle = '#2f8a57';
        c.beginPath(); c.moveTo(0, top * s - s * 0.15); c.lineTo(w * s, bot * s); c.lineTo(-w * s, bot * s); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#fff';
        c.beginPath(); c.moveTo(0, top * s - s * 0.15); c.lineTo(w * s * 0.45, top * s + (bot - top) * s * 0.4); c.lineTo(-w * s * 0.45, top * s + (bot - top) * s * 0.4); c.closePath(); c.fill();
      }
      c.fillStyle = PAL.gold; c.beginPath(); c.arc(0, -s * 1.08, s * 0.1, 0, 7); c.fill();
    },
    snowman(c, s) {
      c.fillStyle = '#fff'; c.strokeStyle = '#9db6d6'; c.lineWidth = Math.max(1, s * 0.05);
      c.beginPath(); c.arc(0, s * 0.35, s * 0.6, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.arc(0, -s * 0.45, s * 0.4, 0, 7); c.fill(); c.stroke();
      c.fillStyle = PAL.navy; c.fillRect(-s * 0.3, -s * 0.95, s * 0.6, s * 0.1); c.fillRect(-s * 0.2, -s * 1.25, s * 0.4, s * 0.32);
      c.fillStyle = PAL.navy; c.beginPath(); c.arc(-s * 0.13, -s * 0.5, s * 0.05, 0, 7); c.arc(s * 0.13, -s * 0.5, s * 0.05, 0, 7); c.fill();
      c.fillStyle = PAL.fire; c.beginPath(); c.moveTo(0, -s * 0.42); c.lineTo(s * 0.3, -s * 0.36); c.lineTo(0, -s * 0.32); c.fill();
      c.fillStyle = '#e8504f'; c.fillRect(-s * 0.35, -s * 0.12, s * 0.7, s * 0.1);
    },
    house(c, s) {
      c.fillStyle = '#e9c48f'; c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.05);
      c.beginPath(); c.rect(-s * 0.7, -s * 0.15, s * 1.4, s * 0.95); c.fill(); c.stroke();
      c.fillStyle = '#c8433b'; c.beginPath(); c.moveTo(-s * 0.95, -s * 0.1); c.lineTo(0, -s * 0.85); c.lineTo(s * 0.95, -s * 0.1); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-s * 0.95, -s * 0.1); c.lineTo(0, -s * 0.85); c.lineTo(s * 0.95, -s * 0.1); c.lineTo(s * 0.7, -s * 0.18); c.lineTo(0, -s * 0.72); c.lineTo(-s * 0.7, -s * 0.18); c.closePath(); c.fill();
      c.fillStyle = PAL.gold; c.fillRect(-s * 0.5, s * 0.05, s * 0.32, s * 0.28);
      c.fillStyle = '#7a4a22'; c.fillRect(s * 0.15, s * 0.25, s * 0.3, s * 0.55);
    },
    mountain(c, s) {
      c.fillStyle = '#8fa6c8'; c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.04);
      c.beginPath(); c.moveTo(-s, s * 0.7); c.lineTo(-s * 0.15, -s * 0.8); c.lineTo(s * 0.25, -s * 0.2); c.lineTo(s * 0.45, -s * 0.45); c.lineTo(s, s * 0.7); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-s * 0.45, -s * 0.27); c.lineTo(-s * 0.15, -s * 0.8); c.lineTo(s * 0.12, -s * 0.33); c.lineTo(-s * 0.05, -s * 0.4); c.lineTo(-s * 0.2, -s * 0.25); c.closePath(); c.fill();
    },
    clump(c, s) {
      c.fillStyle = '#fff'; c.strokeStyle = '#a9c4e6'; c.lineWidth = Math.max(1, s * 0.08);
      c.beginPath();
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; c.arc(Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45, s * 0.45, 0, 7); }
      c.fill();
      c.beginPath(); c.arc(0, 0, s * 0.85, 0, 7); c.stroke();
    },
  };
  const BANDS = [
    [5, ['flake', 'berry']],
    [12, ['mitten', 'acorn', 'berry']],
    [28, ['bird', 'gift', 'mitten']],
    [65, ['penguin', 'sled', 'gift']],
    [150, ['tree', 'snowman', 'sled']],
    [350, ['house', 'tree', 'snowman']],
    [Infinity, ['mountain', 'house']],
  ];
  function typeFor(r) { for (const [lim, ts] of BANDS) if (r < lim) return pick(ts); return 'mountain'; }

  function drawFire(c, s, t, danger, boss) {
    const flick = Math.sin(t * 13) * 0.06;
    if (danger) {
      const p = 0.5 + 0.5 * Math.sin(t * 8);
      c.fillStyle = `rgba(255,60,40,${0.18 + p * 0.18})`;
      c.beginPath(); c.arc(0, 0, s * (1.35 + p * 0.12), 0, 7); c.fill();
    }
    const g = c.createRadialGradient(0, s * 0.3, s * 0.1, 0, 0, s * 1.1);
    if (danger) { g.addColorStop(0, '#ffe36b'); g.addColorStop(0.5, PAL.fire); g.addColorStop(1, '#d42a2a'); }
    else { g.addColorStop(0, '#fff4b0'); g.addColorStop(0.6, '#ffb347'); g.addColorStop(1, '#ff8a3d'); }
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, -s * (1.25 + flick));
    c.bezierCurveTo(s * 0.55, -s * 0.6, s * 0.95, -s * 0.1, s * 0.85, s * 0.35);
    c.bezierCurveTo(s * 0.75, s * 0.95, -s * 0.75, s * 0.95, -s * 0.85, s * 0.35);
    c.bezierCurveTo(-s * 0.95, -s * 0.1, -s * 0.55, -s * 0.6, 0, -s * (1.25 + flick));
    c.fill();
    c.strokeStyle = danger ? '#8f1d1d' : '#c0621f'; c.lineWidth = Math.max(1, s * 0.06); c.stroke();
    if (boss) {
      c.fillStyle = PAL.gold;
      c.beginPath(); c.moveTo(-s * 0.45, -s * 0.55); c.lineTo(-s * 0.3, -s * 0.85); c.lineTo(-s * 0.1, -s * 0.6); c.lineTo(0, -s * 0.9); c.lineTo(s * 0.1, -s * 0.6); c.lineTo(s * 0.3, -s * 0.85); c.lineTo(s * 0.45, -s * 0.55); c.closePath(); c.fill();
    }
    eyes(c, s, s * 0.3, s * 0.15, 0, danger ? 'angry' : 'happy');
    if (danger) {
      c.fillStyle = PAL.navy; c.beginPath(); c.ellipse(0, s * 0.5, s * 0.22, s * 0.12, 0, 0, 7); c.fill();
    } else {
      // こわがっている(あせ)
      c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1, s * 0.06);
      c.beginPath(); c.arc(0, s * 0.55, s * 0.12, Math.PI, 0); c.stroke();
      c.fillStyle = '#7cc4ff';
      c.beginPath(); c.moveTo(s * 0.7, -s * 0.35); c.quadraticCurveTo(s * 0.88, -s * 0.05, s * 0.7, 0); c.quadraticCurveTo(s * 0.52, -s * 0.05, s * 0.7, -s * 0.35); c.fill();
    }
  }

  // ゆきだま(主人公)。stuck = まきこんだもの
  function drawBall(c, s, roll, t, stuck, hurt, look) {
    // 影
    c.fillStyle = 'rgba(35,49,94,.18)';
    c.beginPath(); c.ellipse(s * 0.1, s * 0.92, s * 0.95, s * 0.28, 0, 0, 7); c.fill();
    const g = c.createRadialGradient(-s * 0.35, -s * 0.4, s * 0.1, 0, 0, s * 1.05);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#e9f2fd'); g.addColorStop(1, '#b9d2ef');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill();
    // ころがり模様
    c.strokeStyle = 'rgba(124,196,255,.35)'; c.lineWidth = Math.max(1, s * 0.05);
    for (let i = 0; i < 3; i++) {
      const a = roll + i * 2.1;
      c.beginPath(); c.arc(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55, s * 0.18, 0, 7); c.stroke();
    }
    // まきこんだもの
    const n = stuck.length;
    for (let i = Math.max(0, n - 40); i < n; i++) {
      const k = stuck[i];
      const ss = Math.min(k.r * k.z, s * 0.42);
      if (ss < 1.3) continue;
      const a = k.a + roll;
      c.save();
      c.translate(Math.cos(a) * s * 0.82, Math.sin(a) * s * 0.82);
      c.rotate(a + k.rot);
      SPR[k.type](c, ss, 0);
      c.restore();
    }
    c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1.5, s * 0.07);
    c.beginPath(); c.arc(0, 0, s, 0, 7); c.stroke();
    // かお(いつも正面)
    const fs = Math.max(8, s * 0.55);
    c.save(); c.translate(look * fs * 0.25, -s * 0.05);
    if (hurt) {
      c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1.2, fs * 0.08); c.lineCap = 'round';
      for (const sx of [-1, 1]) {
        c.beginPath(); c.moveTo(sx * fs * 0.38 - fs * 0.1, -fs * 0.1); c.lineTo(sx * fs * 0.38 + fs * 0.1, fs * 0.1);
        c.moveTo(sx * fs * 0.38 + fs * 0.1, -fs * 0.1); c.lineTo(sx * fs * 0.38 - fs * 0.1, fs * 0.1); c.stroke();
      }
      c.beginPath(); c.arc(0, fs * 0.45, fs * 0.12, Math.PI, 0); c.stroke();
    } else {
      const blink = (t % 3.2) < 0.12;
      c.fillStyle = PAL.navy;
      for (const sx of [-1, 1]) {
        if (blink) { c.fillRect(sx * fs * 0.38 - fs * 0.1, -fs * 0.02, fs * 0.2, fs * 0.05); continue; }
        c.beginPath(); c.ellipse(sx * fs * 0.38, 0, fs * 0.09, fs * 0.13, 0, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(sx * fs * 0.38 - fs * 0.03, -fs * 0.05, fs * 0.035, 0, 7); c.fill();
        c.fillStyle = PAL.navy;
      }
      c.strokeStyle = PAL.navy; c.lineWidth = Math.max(1.2, fs * 0.07); c.lineCap = 'round';
      c.beginPath(); c.arc(0, fs * 0.18, fs * 0.14, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = 'rgba(255,122,140,.45)';
      c.beginPath(); c.ellipse(-fs * 0.6, fs * 0.2, fs * 0.13, fs * 0.08, 0, 0, 7); c.ellipse(fs * 0.6, fs * 0.2, fs * 0.13, fs * 0.08, 0, 0, 7); c.fill();
    }
    c.restore();
  }

  // ===== 状態 =====
  let S = null;
  let phase = 'intro';
  const input = { keys: new Set(), drag: null };
  let best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) { best = 0; }

  function newState() {
    return {
      t: 0, left: TIME,
      p: { x: 0, y: 0, r: START_R, vx: 0, vy: 0, roll: 0, inv: 0, hurt: 0, look: 0, squash: 0, stuck: [] },
      cam: { x: 0, y: 0, z: 26 / START_R },
      items: [], fires: [], parts: [], pops: [], trail: [], trailT: 0,
      shake: 0, combo: 0, comboT: 0, eaten: 0, firesOut: 0, hits: 0, maxR: START_R,
      nextMs: 0, banner: null, boss: null, bossSpawned: false, bossDown: false, shownSize: START_R,
      hitStop: 0, lastTick: 99, bumpCd: 0, ended: false,
    };
  }

  function viewDiag() { return Math.hypot(W, H) / S.cam.z; }

  function spawnItem(initial) {
    const p = S.p, vd = viewDiag();
    const a = rand(0, Math.PI * 2);
    const d = initial ? rand(p.r * 2.5, vd * 0.7) : rand(vd * 0.55, vd * 0.8);
    const u = Math.random();
    let r;
    if (u < 0.5) r = p.r * rand(0.18, 0.5);
    else if (u < 0.8) r = p.r * rand(0.5, 0.85);
    else r = p.r * rand(1.25, 2.6);
    S.items.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r, type: typeFor(r), ph: rand(0, 6), vx: 0, vy: 0 });
  }
  function spawnFire(boss) {
    const p = S.p, vd = viewDiag();
    const a = rand(0, Math.PI * 2), d = vd * 0.6;
    const prog = S.t / TIME;
    const danger = boss || (S.t > 4 && Math.random() < 0.3 + 0.35 * prog);
    const r = boss ? p.r * 2.4 : danger ? p.r * rand(1.2, 1.75) : p.r * rand(0.35, 0.75);
    const f = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r, vx: 0, vy: 0, stun: 0, ph: rand(0, 6), boss: !!boss, grow: boss ? 0.006 : danger ? 0.012 : 0 };
    S.fires.push(f);
    return f;
  }

  function burst(x, y, n, col, sp, life = 0.6, size = 3) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(0.3, 1) * sp;
      S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, col, size: size * rand(0.6, 1.3) });
    }
  }
  function popText(x, y, text, col = PAL.navy, big = false) {
    S.pops.push({ x, y, text, col, life: 0.9, big });
  }

  // ===== 入力 =====
  function canvasPos(e) {
    const rc = cv.getBoundingClientRect();
    return { x: (e.clientX - rc.left) * W / rc.width, y: (e.clientY - rc.top) * H / rc.height };
  }
  cv.addEventListener('pointerdown', e => {
    if (phase !== 'play') return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
    const q = canvasPos(e);
    input.drag = { id: e.pointerId, ox: q.x, oy: q.y, x: q.x, y: q.y };
  });
  cv.addEventListener('pointermove', e => {
    if (!input.drag || input.drag.id !== e.pointerId) return;
    const q = canvasPos(e);
    const d = input.drag;
    d.x = q.x; d.y = q.y;
    // 指をうごかしつづけても よいように、基準点を少しずつついてこさせる
    const dx = d.x - d.ox, dy = d.y - d.oy, L = Math.hypot(dx, dy);
    if (L > 60) { d.ox = d.x - dx / L * 60; d.oy = d.y - dy / L * 60; }
  });
  const endDrag = e => { if (input.drag && input.drag.id === e.pointerId) input.drag = null; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  const KEYMAP = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', a: 'l', d: 'r', w: 'u', s: 'd', A: 'l', D: 'r', W: 'u', S: 'd' };
  window.addEventListener('keydown', e => {
    if (KEYMAP[e.key]) { input.keys.add(KEYMAP[e.key]); if (phase === 'play') e.preventDefault(); }
    if ((e.key === 'Enter' || e.key === ' ') && phase !== 'play') {
      e.preventDefault();
      start();
    }
  });
  window.addEventListener('keyup', e => { if (KEYMAP[e.key]) input.keys.delete(KEYMAP[e.key]); });
  window.addEventListener('blur', () => { input.keys.clear(); input.drag = null; });

  function inputVec() {
    let x = 0, y = 0;
    if (input.keys.has('l')) x -= 1;
    if (input.keys.has('r')) x += 1;
    if (input.keys.has('u')) y -= 1;
    if (input.keys.has('d')) y += 1;
    if (input.drag) {
      const d = input.drag;
      x += (d.x - d.ox) / 45; y += (d.y - d.oy) / 45;
    }
    const L = Math.hypot(x, y);
    if (L > 1) { x /= L; y /= L; }
    if (L < 0.12) { x = 0; y = 0; }
    return { x, y };
  }

  // ===== 更新 =====
  function grow(add) {
    const p = S.p;
    p.r = Math.sqrt(p.r * p.r + add);
    if (p.r > S.maxR) S.maxR = p.r;
  }

  function eat(obj, isFire) {
    const p = S.p;
    grow(GROW * obj.r * obj.r * (isFire ? 1.2 : 1));
    S.combo = S.comboT > 0 ? S.combo + 1 : 1;
    S.comboT = 1.1;
    S.eaten++;
    const a = Math.atan2(obj.y - p.y, obj.x - p.x) - p.roll;
    p.squash = 0.25;
    if (isFire) {
      S.firesOut++;
      sfx.sizzle();
      burst(obj.x, obj.y, 14, 'rgba(220,235,255,.9)', p.r * 3, 0.8, p.r * 0.12);
      popText(obj.x, obj.y - obj.r, 'ジュッ!', '#3d8fe0');
    } else {
      p.stuck.push({ type: obj.type, r: obj.r, z: 1, a, rot: rand(-0.6, 0.6) });
      if (p.stuck.length > 80) p.stuck.splice(0, p.stuck.length - 80);
      sfx.pop(S.combo, obj.r > p.r * 0.6);
      burst(obj.x, obj.y, 6, 'rgba(255,255,255,.95)', p.r * 2.2, 0.45, p.r * 0.1);
      if (S.combo >= 3) popText(obj.x, obj.y - obj.r, S.combo + 'コンボ!', PAL.navy);
    }
    // 大きいものをまきこむと少しヒットストップ
    if (obj.r > p.r * 0.65) { S.hitStop = 0.05; S.shake = Math.max(S.shake, 3); }
  }

  function hurt(f) {
    const p = S.p;
    if (p.inv > 0) return;
    const r0 = p.r;
    p.r *= 0.8;
    S.hits++;
    const lost = r0 * r0 - p.r * p.r;
    const cr = Math.sqrt(0.6 * lost / (4 * GROW));
    const away = Math.atan2(p.y - f.y, p.x - f.x);
    for (let i = 0; i < 4; i++) {
      const a = away + rand(-1.6, 1.6);
      S.items.push({ x: p.x + Math.cos(a) * p.r, y: p.y + Math.sin(a) * p.r, r: cr, type: 'clump', ph: 0, vx: Math.cos(a) * p.r * rand(7, 11), vy: Math.sin(a) * p.r * rand(7, 11), noEat: 0.35 });
    }
    // まきこんでいたものも少しはがれる
    p.stuck.splice(Math.max(0, p.stuck.length - 5), 5);
    p.vx = Math.cos(away) * p.r * 9; p.vy = Math.sin(away) * p.r * 9;
    f.vx = -Math.cos(away) * p.r * 4; f.vy = -Math.sin(away) * p.r * 4; f.stun = 0.8;
    p.inv = 1.4; p.hurt = 0.6;
    S.shake = 12; S.hitStop = 0.08; S.combo = 0;
    sfx.hit();
    burst(p.x, p.y, 18, 'rgba(255,255,255,.95)', p.r * 6, 0.7, p.r * 0.15);
    burst(p.x, p.y, 8, '#7cc4ff', p.r * 4, 0.5, p.r * 0.1);
    popText(p.x, p.y - p.r * 1.3, 'とけた!', '#e0502a', true);
    if (p.r < MELT_R) finish(true);
  }

  function update(dt) {
    const p = S.p;
    if (S.hitStop > 0) { S.hitStop -= dt; return; }
    S.t += dt; S.left = Math.max(0, TIME - S.t);

    // 残り5秒の音
    const sec = Math.ceil(S.left);
    if (sec <= 5 && sec !== S.lastTick && sec > 0) { S.lastTick = sec; sfx.tick(); }

    // 移動
    const v = inputVec();
    const spd = p.r * 6.2;
    const k = Math.min(1, dt * 5);
    p.vx = lerp(p.vx, v.x * spd, k); p.vy = lerp(p.vy, v.y * spd, k);
    p.x += p.vx * dt; p.y += p.vy * dt;
    const sp = Math.hypot(p.vx, p.vy);
    p.roll += (sp * dt / p.r) * (p.vx >= 0 ? 1 : -1);
    p.look = lerp(p.look, clamp(p.vx / (spd || 1), -1, 1), Math.min(1, dt * 8));
    p.inv = Math.max(0, p.inv - dt); p.hurt = Math.max(0, p.hurt - dt);
    p.squash = Math.max(0, p.squash - dt * 1.5);
    S.comboT = Math.max(0, S.comboT - dt); if (S.comboT === 0) S.combo = 0;
    S.bumpCd = Math.max(0, S.bumpCd - dt);

    // カメラ(大きくなるほどひいていく)
    const screenR = 26 * Math.pow(p.r / START_R, 0.1);
    S.cam.z = lerp(S.cam.z, screenR / p.r, Math.min(1, dt * 2.5));
    S.cam.x = lerp(S.cam.x, p.x, Math.min(1, dt * 8)); S.cam.y = lerp(S.cam.y, p.y, Math.min(1, dt * 8));

    // あしあと(ころがった跡)
    S.trailT -= dt;
    if (S.trailT <= 0 && sp > p.r) { S.trailT = 0.04; S.trail.push({ x: p.x, y: p.y, r: p.r }); if (S.trail.length > 70) S.trail.shift(); }

    const vd = viewDiag();
    // アイテム
    for (let i = S.items.length - 1; i >= 0; i--) {
      const it = S.items[i];
      if (it.vx || it.vy) {
        it.x += it.vx * dt; it.y += it.vy * dt;
        const fr = Math.pow(0.04, dt); it.vx *= fr; it.vy *= fr;
        if (Math.abs(it.vx) + Math.abs(it.vy) < 0.5) { it.vx = 0; it.vy = 0; }
      }
      if (it.noEat) it.noEat = Math.max(0, it.noEat - dt);
      const dx = it.x - p.x, dy = it.y - p.y, d = Math.hypot(dx, dy);
      if (d > vd * 1.05) { S.items.splice(i, 1); continue; }
      if (it.r < p.r * EAT_RATIO) {
        if (!it.noEat && d < p.r + it.r * 0.35) { S.items.splice(i, 1); eat(it, false); }
      } else if (d < p.r + it.r * 0.8 && d > 0.001) {
        // 大きいものにはぶつかってはねかえる(ダメージなし)
        const nx = dx / d, ny = dy / d, pen = p.r + it.r * 0.8 - d;
        p.x -= nx * pen; p.y -= ny * pen;
        const vn = p.vx * nx + p.vy * ny;
        if (vn > 0) { p.vx -= nx * vn * 1.6; p.vy -= ny * vn * 1.6; }
        if (S.bumpCd === 0 && vn > p.r * 2) {
          S.bumpCd = 0.3; sfx.bump(); S.shake = Math.max(S.shake, 2);
          popText(it.x, it.y - it.r, 'まだ大きい!', '#4f78b0');
        }
      }
    }
    const targetItems = 40;
    let guard = 0;
    while (S.items.length < targetItems && guard++ < 6) spawnItem(false);

    // ひのたま
    const prog = S.t / TIME;
    const fireTarget = Math.min(3 + Math.floor(S.t / 8), 12);
    const nonBoss = S.fires.filter(f => !f.boss).length;
    if (nonBoss < fireTarget && Math.random() < dt * 2) spawnFire(false);
    if (!S.bossSpawned && S.t >= 55) {
      S.bossSpawned = true;
      S.boss = spawnFire(true);
      S.banner = { text: '🔥 だいかえん が きた!', life: 2.2, col: '#e0502a' };
      sfx.boss();
    }
    for (let i = S.fires.length - 1; i >= 0; i--) {
      const f = S.fires[i];
      f.ph += dt;
      f.r *= 1 + f.grow * dt;
      const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 0.001;
      if (!f.boss && d > vd * 1.2) { S.fires.splice(i, 1); continue; }
      const danger = f.r > p.r;
      f.stun = Math.max(0, f.stun - dt);
      if (f.stun === 0) {
        let tx, ty, s;
        if (danger) { tx = dx / d; ty = dy / d; s = p.r * ((f.boss ? 3.4 : 3.0) + 2.0 * prog); }
        else {
          // 小さいひのたまは にげる(ふらふら)
          const w = Math.sin(f.ph * 1.7) * 0.8;
          tx = -dx / d * Math.cos(w) + dy / d * Math.sin(w); ty = -dy / d * Math.cos(w) - dx / d * Math.sin(w);
          s = d < p.r * 8 ? p.r * 4.0 : p.r * 1.2;
        }
        const turn = Math.min(1, dt * (danger ? 1.6 : 3));
        f.vx = lerp(f.vx, tx * s, turn); f.vy = lerp(f.vy, ty * s, turn);
      } else { f.vx *= Math.pow(0.1, dt); f.vy *= Math.pow(0.1, dt); }
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (d < p.r + f.r * 0.7) {
        if (!danger) {
          S.fires.splice(i, 1);
          if (f.boss) {
            S.bossDown = true; S.boss = null;
            sfx.bossDown(); S.shake = 14; S.hitStop = 0.15;
            S.banner = { text: '⭐ だいかえんを けした!', life: 2.4, col: '#3d8fe0' };
            burst(f.x, f.y, 40, PAL.gold, p.r * 8, 1.0, p.r * 0.15);
          }
          eat(f, true);
        } else {
          hurt(f);
          if (phase !== 'play') return;
        }
      }
    }

    // マイルストーン
    const cm = p.r * 2;
    while (S.nextMs < MILESTONES.length && cm >= MILESTONES[S.nextMs]) {
      const m = MILESTONES[S.nextMs++];
      S.banner = { text: fmtCm(m) + ' とっぱ!', life: 1.6, col: PAL.navy };
      sfx.milestone();
      burst(p.x, p.y, 26, PAL.gold, p.r * 7, 0.9, p.r * 0.12);
    }

    // パーティクル
    for (let i = S.parts.length - 1; i >= 0; i--) {
      const q = S.parts[i]; q.life -= dt;
      if (q.life <= 0) { S.parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(0.05, dt); q.vy *= Math.pow(0.05, dt);
    }
    for (let i = S.pops.length - 1; i >= 0; i--) { const q = S.pops[i]; q.life -= dt; if (q.life <= 0) S.pops.splice(i, 1); }
    if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
    S.shake = Math.max(0, S.shake - dt * 30);
    S.shownSize = lerp(S.shownSize, p.r, Math.min(1, dt * 6));

    if (S.left <= 0) finish(false);
  }

  // ===== 描画 =====
  function toScreen(x, y) { return [(x - S.cam.x) * S.cam.z + W / 2, (y - S.cam.y) * S.cam.z + H / 2]; }

  function drawBg(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e3eefb'); g.addColorStop(1, '#f7fbff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const z = S.cam.z;
    // ワールド固定の雪のでこぼこ(2層をクロスフェード)
    const L = Math.log2(S.p.r * 3);
    const base = Math.floor(L), frac = L - base;
    for (const [lv, alpha] of [[base, 1 - frac], [base + 1, 1]]) {
      const gsz = Math.pow(2, lv);
      const sx0 = Math.floor((S.cam.x - W / 2 / z) / gsz) - 1, sx1 = Math.ceil((S.cam.x + W / 2 / z) / gsz) + 1;
      const sy0 = Math.floor((S.cam.y - H / 2 / z) / gsz) - 1, sy1 = Math.ceil((S.cam.y + H / 2 / z) / gsz) + 1;
      if ((sx1 - sx0) * (sy1 - sy0) > 900) continue;
      for (let gx = sx0; gx <= sx1; gx++) for (let gy = sy0; gy <= sy1; gy++) {
        const h = hash(gx * 7 + lv * 131, gy * 13 - lv * 71);
        if (h > 0.55) continue;
        const wx = (gx + hash(gx, gy + lv)) * gsz, wy = (gy + hash(gx + lv, gy)) * gsz;
        const [x, y] = toScreen(wx, wy);
        const s = gsz * z * (0.1 + h * 0.15);
        ctx.globalAlpha = alpha * (lv === base ? 1 : 0.9);
        if (h < 0.12) {
          // きらきら
          ctx.fillStyle = '#ffffff';
          const tw = 0.5 + 0.5 * Math.sin(t * 3 + h * 50);
          ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, s * 0.25 * tw), 0, 7); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(124,160,210,.16)';
          ctx.beginPath(); ctx.ellipse(x, y + s * 0.25, s, s * 0.35, 0, 0, 7); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.9)';
          ctx.beginPath(); ctx.ellipse(x, y, s * 0.9, s * 0.3, 0, Math.PI, 0); ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    const t = performance.now() / 1000;
    ctx.setTransform(SC, 0, 0, SC, 0, 0);
    if (!S) { ctx.fillStyle = '#e3eefb'; ctx.fillRect(0, 0, W, H); return; }
    const sh = S.shake;
    ctx.save();
    ctx.translate(rand(-sh, sh) * 0.5, rand(-sh, sh) * 0.5);
    drawBg(t);
    const z = S.cam.z, p = S.p;

    // ころがった跡
    if (S.trail.length > 1) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 1; i < S.trail.length; i++) {
        const a = S.trail[i - 1], b = S.trail[i];
        const [x1, y1] = toScreen(a.x, a.y), [x2, y2] = toScreen(b.x, b.y);
        ctx.strokeStyle = `rgba(150,180,222,${0.28 * i / S.trail.length})`;
        ctx.lineWidth = b.r * z * 1.6;
        ctx.beginPath(); ctx.moveTo(x1, y1 + b.r * z * 0.3); ctx.lineTo(x2, y2 + b.r * z * 0.3); ctx.stroke();
      }
    }

    // アイテム
    for (const it of S.items) {
      const [x, y] = toScreen(it.x, it.y), s = it.r * z;
      if (x < -s * 2 || x > W + s * 2 || y < -s * 2 || y > H + s * 2) continue;
      ctx.fillStyle = 'rgba(35,49,94,.12)';
      ctx.beginPath(); ctx.ellipse(x, y + s * 0.85, s * 0.85, s * 0.22, 0, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(x, y);
      const big = it.r >= p.r * EAT_RATIO;
      if (!big) ctx.translate(0, Math.sin(t * 3 + it.ph) * s * 0.04);
      SPR[it.type](ctx, s, t + it.ph);
      ctx.restore();
    }

    // ひのたま
    for (const f of S.fires) {
      const [x, y] = toScreen(f.x, f.y), s = f.r * z;
      if (x < -s * 2 || x > W + s * 2 || y < -s * 2 || y > H + s * 2) continue;
      ctx.save(); ctx.translate(x, y + Math.sin(t * 4 + f.ph) * s * 0.06);
      drawFire(ctx, s, t + f.ph, f.r > p.r, f.boss);
      ctx.restore();
    }

    // ゆきだま
    {
      const [x, y] = toScreen(p.x, p.y), s = p.r * z;
      const blinkOff = p.inv > 0 && Math.floor(p.inv * 12) % 2 === 0;
      if (!blinkOff) {
        ctx.save(); ctx.translate(x, y);
        const sq = Math.sin(p.squash * 20) * p.squash * 0.4;
        ctx.scale(1 + sq, 1 - sq);
        drawBall(ctx, s, p.roll, t, p.stuck.map(k => ({ ...k, z })), p.hurt > 0, p.look);
        ctx.restore();
      }
    }

    // パーティクル
    for (const q of S.parts) {
      const [x, y] = toScreen(q.x, q.y);
      ctx.globalAlpha = q.life / q.max;
      ctx.fillStyle = q.col;
      ctx.beginPath(); ctx.arc(x, y, Math.max(1, q.size * z), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // ポップ文字
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const q of S.pops) {
      const [x, y] = toScreen(q.x, q.y);
      const k = q.life / 0.9;
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `900 ${q.big ? 22 : 16}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(q.text, x, y - (1 - k) * 30);
      ctx.fillStyle = q.col; ctx.fillText(q.text, x, y - (1 - k) * 30);
    }
    ctx.globalAlpha = 1;

    // 画面外の あぶないひのたま の矢印
    for (const f of S.fires) {
      if (f.r <= p.r) continue;
      const [x, y] = toScreen(f.x, f.y);
      if (x > -10 && x < W + 10 && y > -10 && y < H + 10) continue;
      const a = Math.atan2(y - H / 2, x - W / 2);
      const ex = clamp(W / 2 + Math.cos(a) * 400, 16, W - 16), ey = clamp(H / 2 + Math.sin(a) * 400, 70, H - 16);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 10);
      ctx.fillStyle = f.boss ? '#b31313' : '#e0502a';
      const s = f.boss ? 13 : 9;
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.7, -s * 0.8); ctx.lineTo(-s * 0.7, s * 0.8); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    drawHud(t);

    // ドラッグの目印
    if (input.drag) {
      const d = input.drag;
      ctx.strokeStyle = 'rgba(35,49,94,.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(d.ox, d.oy, 45, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(124,196,255,.45)';
      const dx = d.x - d.ox, dy = d.y - d.oy, L = Math.hypot(dx, dy), m = Math.min(L, 45) / (L || 1);
      ctx.beginPath(); ctx.arc(d.ox + dx * m, d.oy + dy * m, 16, 0, 7); ctx.fill();
    }
  }

  function drawHud(t) {
    const p = S.p;
    // 上の帯
    ctx.fillStyle = 'rgba(35,49,94,.82)';
    ctx.beginPath(); ctx.roundRect(8, 8, W - 16, 52, 14); ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fc6f0'; ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText('おおきさ', 20, 22);
    ctx.fillStyle = '#fff'; ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText(fmtSize(S.shownSize), 18, 42);
    // タイマー
    const fr = S.left / TIME;
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.roundRect(170, 30, 175, 12, 6); ctx.fill();
    ctx.fillStyle = S.left < 10 ? (Math.floor(t * 4) % 2 ? '#ff7a3d' : '#ffd34d') : PAL.ice;
    ctx.beginPath(); ctx.roundRect(170, 30, Math.max(12, 175 * fr), 12, 6); ctx.fill();
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('⏱ ' + Math.ceil(S.left) + 'びょう', W - 18, 20);
    // コンボ
    if (S.combo >= 2) {
      const pul = 1 + Math.max(0, S.comboT - 0.8) * 1.2;
      ctx.save(); ctx.translate(W / 2, 86); ctx.scale(pul, pul);
      ctx.textAlign = 'center'; ctx.font = '900 20px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.strokeText('まきこみ ×' + S.combo, 0, 0);
      ctx.fillStyle = S.combo >= 8 ? '#e0502a' : PAL.navy; ctx.fillText('まきこみ ×' + S.combo, 0, 0);
      ctx.restore();
    }
    // バナー
    if (S.banner) {
      const b = S.banner, k = Math.min(1, (b.life) * 3);
      const sc = 1 + Math.max(0, b.life - (b.life > 1.5 ? 1.4 : 99)) * 2;
      ctx.save(); ctx.globalAlpha = k; ctx.translate(W / 2, H * 0.3); ctx.scale(sc, sc);
      ctx.textAlign = 'center'; ctx.font = '900 30px system-ui, sans-serif';
      ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.col; ctx.fillText(b.text, 0, 0);
      ctx.restore();
    }
    // とけそう警告
    if (p.r < MELT_R * 1.35) {
      ctx.textAlign = 'center'; ctx.font = '900 14px system-ui, sans-serif';
      ctx.fillStyle = Math.floor(t * 4) % 2 ? '#e0502a' : PAL.navy;
      ctx.fillText('⚠ とけそう! ひのたまに きをつけて', W / 2, H - 22);
    } else if (S.t < 6) {
      ctx.textAlign = 'center'; ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(35,49,94,.75)';
      ctx.fillText('小さいものに ぶつかって まきこもう!', W / 2, H - 22);
    }
  }

  // ===== デモ(説明画面) =====
  const demo = $('demo'), dctx = demo.getContext('2d');
  function drawDemo(t) {
    dctx.setTransform(2, 0, 0, 2, 0, 0);
    const w = 320, h = 150;
    const g = dctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#dfeafa'); g.addColorStop(1, '#f7fbff');
    dctx.fillStyle = g; dctx.fillRect(0, 0, w, h);
    const bx = 70 + (t * 40 % 140);
    const n = Math.floor((t * 40 % 140) / 35);
    const stuck = [];
    const kinds = ['berry', 'mitten', 'acorn', 'flake'];
    for (let i = 0; i < n; i++) stuck.push({ type: kinds[i], r: 10, z: 1, a: i * 1.9, rot: 0 });
    const s = 28 + n * 3;
    const items = [['berry', 105], ['mitten', 140], ['acorn', 175], ['flake', 210]];
    items.forEach(([k, x], i) => {
      if (i < n) return;
      dctx.save(); dctx.translate(x, 100); SPR[k](dctx, 9, t); dctx.restore();
    });
    dctx.save(); dctx.translate(bx, 92); drawBall(dctx, s, t * 4, t, stuck, false, 1); dctx.restore();
    dctx.save(); dctx.translate(272, 70 + Math.sin(t * 3) * 4); drawFire(dctx, 34, t, true, false); dctx.restore();
    dctx.fillStyle = '#e0502a'; dctx.font = '900 12px system-ui, sans-serif'; dctx.textAlign = 'center';
    dctx.fillText('あぶない!', 272, 134);
  }

  // ===== 進行 =====
  function start() {
    initAudio();
    S = newState();
    for (let i = 0; i < 34; i++) spawnItem(true);
    // さいしょは まわりに 小さいものを多めに
    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2), d = rand(25, 90), r = rand(2, 5.5);
      S.items.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r, type: typeFor(r), ph: rand(0, 6), vx: 0, vy: 0 });
    }
    for (let i = 0; i < 2; i++) spawnFire(false);
    input.drag = null;
    phase = 'play';
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    tone(659, 0.1, 'triangle', 0.1); tone(988, 0.15, 'triangle', 0.1, 0.08);
  }

  let resultText = '';
  function finish(melted) {
    if (phase !== 'play') return;
    phase = 'over';
    input.drag = null;
    if (melted) sfx.melt(); else sfx.end();
    const cm = Math.floor(S.maxR * 2);
    const isBest = cm > best;
    if (isBest) { best = cm; try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* noop */ } }
    setTimeout(() => {
      $('resTitle').textContent = melted ? 'とけちゃった…' : 'タイムアップ!';
      $('resScore').textContent = fmtSize(S.maxR);
      $('resInfo').textContent = `まきこんだ数 ${S.eaten}こ ／ けした ひのたま ${S.firesOut}こ${S.bossDown ? ' ／ ⭐だいかえん撃破' : ''}`;
      let oshii = '';
      const next = MILESTONES.find(m => m > cm);
      if (melted) oshii = `のこり ${Math.ceil(S.left)}びょう だった!赤いひのたまは よけよう`;
      else if (next && next - cm <= next * 0.25) oshii = `あと ${fmtCm(next - cm)} で ${fmtCm(next)} だった!`;
      else if (S.bossSpawned && !S.bossDown) oshii = 'だいかえんより 大きくなれば けせるよ!';
      $('resOshii').textContent = oshii;
      $('resBest').textContent = isBest ? '🎉 じこベスト こうしん!' : `じこベスト ${fmtSize(best / 2)}`;
      const balls = Math.min(5, Math.max(1, MILESTONES.filter(m => cm >= m).length));
      resultText = `☃️ まきこめ!ころころゆきだま\n${'⚪'.repeat(balls)} ${fmtSize(S.maxR)}\n🎁×${S.eaten} 🔥×${S.firesOut}${S.bossDown ? ' ⭐' : ''}${melted ? ' 💧' : ''}`;
      $('shareBtn').textContent = 'けっかを コピー';
      drawResultBall();
      $('result').classList.remove('hidden');
    }, melted ? 900 : 600);
  }

  function drawResultBall() {
    const c = $('resBall').getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0);
    const w = 320, h = 110;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#dfeafa'); g.addColorStop(1, '#f7fbff');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const s = 42;
    const z = s / S.maxR;
    c.save(); c.translate(w / 2, 52);
    drawBall(c, s, 0.3, 1, S.p.stuck.map(k => ({ ...k, z })), false, 0);
    c.restore();
    // 小さく見えるものを横に並べて「何をまきこんだか」を見せる
    const kinds = [...new Set(S.p.stuck.map(k => k.type))].slice(-6);
    kinds.forEach((k, i) => {
      const x = i < 3 ? 30 + i * 30 : w - 30 - (i - 3) * 30;
      c.save(); c.translate(x, 80); SPR[k](c, 10, 0); c.restore();
    });
  }

  $('startBtn').addEventListener('click', start);
  $('retryBtn').addEventListener('click', start);
  $('shareBtn').addEventListener('click', () => {
    const done = () => { $('shareBtn').textContent = 'コピーしました!'; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(resultText).then(done, () => fallbackCopy());
      else fallbackCopy();
    } catch (e) { fallbackCopy(); }
    function fallbackCopy() {
      const ta = document.createElement('textarea'); ta.value = resultText; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* noop */ }
      ta.remove();
    }
  });

  // ===== ループ =====
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (phase === 'play') update(dt);
    else if (S && phase === 'over') {
      // おわったあとも パーティクルだけ うごかす
      for (let i = S.parts.length - 1; i >= 0; i--) { const q = S.parts[i]; q.life -= dt; if (q.life <= 0) S.parts.splice(i, 1); else { q.x += q.vx * dt; q.y += q.vy * dt; } }
    }
    render();
    if (!$('intro').classList.contains('hidden')) drawDemo(now / 1000);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // テスト用フック
  window.__rs = { get S() { return S; }, get phase() { return phase; }, start };
})();
