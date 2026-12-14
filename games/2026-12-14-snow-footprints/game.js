(() => {
  'use strict';

  // ===== 基本設定 =====
  const W = 360, H = 600, SC = 2;
  const PAL = { navy: '#1d2b53', snow: '#f4f8ff', ice: '#8fb3d9', red: '#ff5a5f', gold: '#ffc845' };
  const DOG_SPEED = 290;
  const LEAD = 8, LEAD_STEP = 28;
  const BEST_KEY = 'snow-footprints-v2-best';

  const SPECIES = {
    fox: { name: 'きつね', emo: '🦊', stride: 28 },
    rabbit: { name: 'うさぎ', emo: '🐰', stride: 40 },
    penguin: { name: 'ペンギン', emo: '🐧', stride: 22 },
    deer: { name: 'しか', emo: '🦌', stride: 34 },
    bird: { name: 'ことり', emo: '🐦', stride: 24 },
  };
  const ORDER = ['fox', 'rabbit', 'penguin', 'deer', 'bird'];
  const HIDES = ['bush', 'tree', 'rock', 'snowman', 'log'];
  const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const $ = id => document.getElementById(id);

  // ===== ユーティリティ =====
  const rand = (a, b) => a + Math.random() * (b - a);
  const rint = n => Math.floor(Math.random() * n);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const d2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const lerp = (a, b, t) => a + (b - a) * t;
  function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // ===== サウンド(Web Audio 自前生成) =====
  let ac = null, noiseBuf = null;
  function initAudio() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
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
      o.connect(g); g.connect(ac.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) { /* noop */ }
  }
  function noise(dur, vol = 0.08, freq = 1500, delay = 0, q = 0.8) {
    if (!ac || !noiseBuf) return;
    try {
      const t0 = ac.currentTime + delay;
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f); f.connect(g); g.connect(ac.destination);
      s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.03);
    } catch (e) { /* noop */ }
  }
  const sfx = {
    step(c) { tone(NOTES[Math.min(c, NOTES.length - 1) % NOTES.length], 0.12, 'triangle', 0.1); noise(0.05, 0.05, 2400); },
    crunch() { noise(0.06, 0.035, 900 + Math.random() * 500); },
    wrong() { tone(220, 0.12, 'square', 0.05, 0, 170); tone(180, 0.16, 'square', 0.05, 0.1, 130); },
    found() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, 'triangle', 0.12, i * 0.08)); tone(2093, 0.4, 'sine', 0.08, 0.34); noise(0.3, 0.05, 5000, 0.05, 2); },
    caught() { noise(1.2, 0.18, 700, 0, 0.5); tone(440, 0.9, 'sawtooth', 0.05, 0.05, 110); },
    heart() { tone(70, 0.1, 'sine', 0.3); tone(62, 0.12, 'sine', 0.22, 0.13); },
    start() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'triangle', 0.11, i * 0.09)); },
    whoosh() { noise(0.5, 0.12, 1200, 0, 0.6); },
    copy() { tone(1319, 0.08, 'sine', 0.1); tone(1760, 0.12, 'sine', 0.1, 0.07); },
  };

  // ===== 描画ヘルパー =====
  function ell(c, x, y, rx, ry, fill, stroke, rot = 0, lw = 1.6) {
    c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
  }
  function poly(c, pts, fill, stroke, lw = 1.6) {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.stroke(); }
  }
  function eyes(c, x, y, gap, r, mood, t) {
    const blink = (Math.sin(t * 1.7) > 0.985);
    if (mood === 'happy') {
      c.strokeStyle = PAL.navy; c.lineWidth = 1.8; c.lineCap = 'round';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * gap, y + 1, r, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
      return;
    }
    if (mood === 'dizzy') {
      c.strokeStyle = PAL.navy; c.lineWidth = 1.4;
      for (const s of [-1, 1]) {
        c.beginPath();
        for (let a = 0; a < 10; a += 0.4) { const rr = a * 0.35; c.lineTo(x + s * gap + Math.cos(a + t * 8) * rr, y + Math.sin(a + t * 8) * rr); }
        c.stroke();
      }
      return;
    }
    for (const s of [-1, 1]) {
      if (blink) { c.fillStyle = PAL.navy; c.fillRect(x + s * gap - r, y - 0.6, r * 2, 1.4); continue; }
      ell(c, x + s * gap, y, r, r * 1.15, PAL.navy);
      ell(c, x + s * gap + r * 0.35, y - r * 0.4, r * 0.38, r * 0.38, '#fff');
    }
  }

  // ===== 足あと =====
  const PR_BASE = '#a7c0de', PR_DEEP = '#6f90bd', PR_GOLD = '#ffd34d', PR_GOLD_D = '#d99a16';
  function mark(c, fn, glow) {
    c.save(); c.translate(0.9, 1.1); fn(glow ? PR_GOLD_D : PR_DEEP); c.restore();
    fn(glow ? PR_GOLD : PR_BASE);
  }
  function drawPrint(c, sp, x, y, a, side, alpha, glow, scale = 1.25) {
    if (alpha <= 0.01) return;
    c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(a + Math.PI / 2); c.scale(scale, scale);
    switch (sp) {
      case 'fox':
        c.translate(side * 3.5, 0);
        mark(c, col => {
          ell(c, 0, 2.5, 4.2, 3.8, col);
          ell(c, -4.2, -3.5, 1.7, 2.1, col, null, -0.3); ell(c, -1.4, -6, 1.7, 2.2, col);
          ell(c, 1.4, -6, 1.7, 2.2, col); ell(c, 4.2, -3.5, 1.7, 2.1, col, null, 0.3);
        }, glow);
        break;
      case 'rabbit':
        mark(c, col => {
          ell(c, -5, -6, 3, 7.5, col, null, -0.08); ell(c, 5, -6, 3, 7.5, col, null, 0.08);
          ell(c, -1.2, 7, 2.4, 2.9, col); ell(c, 1.2, 13, 2.4, 2.9, col);
        }, glow);
        break;
      case 'deer':
        c.translate(side * 5, 0);
        mark(c, col => { ell(c, -2.3, 0, 2.3, 6, col, null, 0.12); ell(c, 2.3, 0, 2.3, 6, col, null, -0.12); }, glow);
        break;
      case 'penguin':
        c.translate(side * 5, 0); c.rotate(side * 0.35);
        mark(c, col => {
          c.strokeStyle = col; c.lineWidth = 2.8; c.lineCap = 'round';
          c.globalAlpha *= 0.55; poly(c, [0, 3, -4.5, -4, 0, -6, 4.5, -4], col); c.globalAlpha /= 0.55;
          c.beginPath(); c.moveTo(0, 3); c.lineTo(-4.5, -4); c.moveTo(0, 3); c.lineTo(0, -6); c.moveTo(0, 3); c.lineTo(4.5, -4); c.stroke();
        }, glow);
        break;
      case 'bird':
        mark(c, col => {
          c.strokeStyle = col; c.lineWidth = 1.9; c.lineCap = 'round';
          for (const s of [-1, 1]) {
            const ox = s * 4.5, oy = s * 1.5;
            c.beginPath(); c.moveTo(ox, oy + 4); c.lineTo(ox, oy - 5); c.moveTo(ox, oy); c.lineTo(ox - 3.5, oy - 4);
            c.moveTo(ox, oy); c.lineTo(ox + 3.5, oy - 4); c.stroke();
          }
        }, glow);
        break;
    }
    c.restore();
  }

  // ===== キャラクター: たんていわんこ =====
  function drawDog(c, x, y, t, moving, dir, mood, s = 1) {
    const bob = moving ? Math.abs(Math.sin(t * 15)) * 4 : Math.sin(t * 3) * 0.8;
    const sq = moving ? 1 + Math.cos(t * 30) * 0.07 : 1 + Math.sin(t * 3) * 0.025;
    c.save(); c.translate(x, y); c.scale(s, s);
    ell(c, 0, 0, 13, 4.5, 'rgba(29,43,83,.18)');
    c.translate(0, -bob); c.scale(dir / sq, sq);
    const fur = '#ffe0a6', ear = '#c9813e', o = PAL.navy;
    // しっぽ
    const wag = Math.sin(t * (mood === 'happy' ? 30 : 14)) * 0.5;
    c.save(); c.translate(-9, -12); c.rotate(-0.9 + wag);
    ell(c, 0, -6, 3, 7, fur, o); c.restore();
    // 足
    const lp = moving ? Math.sin(t * 15) * 3 : 0;
    ell(c, -5, -2 + lp * 0.3, 3.2, 2.8, fur, o); ell(c, 5, -2 - lp * 0.3, 3.2, 2.8, fur, o);
    // からだ
    ell(c, 0, -11, 10.5, 9.5, fur, o);
    ell(c, 2, -9, 5, 5.5, '#fff6e2');
    // マフラー
    c.save(); c.translate(-4, -18); c.rotate(Math.sin(t * 10) * 0.25 + (moving ? -0.4 : 0));
    poly(c, [0, 0, -9, 3, -10, 8, -2, 5], PAL.red, o, 1.4); c.restore();
    poly(c, [-9, -21, 9, -21, 8, -16, -8, -16], PAL.red, o, 1.4);
    // あたま
    ell(c, 0, -29, 12.5, 11, fur, o);
    ell(c, 3.5, -24.5, 6.5, 4.5, '#fff6e2');
    // みみ
    c.save(); c.translate(-10, -33); c.rotate(0.5 + Math.sin(t * 6) * 0.12 + (moving ? 0.3 : 0)); ell(c, 0, 5, 4, 8, ear, o); c.restore();
    c.save(); c.translate(10, -33); c.rotate(-0.5 - Math.sin(t * 6) * 0.12 - (moving ? 0.3 : 0)); ell(c, 0, 5, 4, 8, ear, o); c.restore();
    // かお
    eyes(c, 1.5, -30, 5, 2, mood, t);
    ell(c, 6, -25.5, 2.4, 1.8, o);
    if (mood !== 'dizzy') ell(c, -4.5, -25.5, 2.2, 1.4, 'rgba(255,90,95,.45)');
    // ぼうし(たんていぼう)
    poly(c, [-12, -37, -9, -45, 0, -48, 9, -45, 12, -37], '#6b5a8c', o, 1.5);
    c.fillStyle = PAL.gold; c.fillRect(-11.5, -40, 23, 3);
    ell(c, 13, -37, 4, 1.8, '#6b5a8c', o, -0.2);
    c.restore();
  }

  // ===== キャラクター: どうぶつたち =====
  function drawAnimal(c, sp, x, y, t, s = 1, mood = '') {
    const o = PAL.navy;
    c.save(); c.translate(x, y); c.scale(s, s);
    const br = Math.sin(t * 4) * 0.03;
    c.scale(1 - br, 1 + br);
    switch (sp) {
      case 'fox': {
        const f = '#ff8a3d';
        c.save(); c.translate(9, -8); c.rotate(0.5 + Math.sin(t * 5) * 0.2);
        ell(c, 0, -8, 6, 11, f, o); ell(c, 0, -16, 3.5, 4, '#fff'); c.restore();
        ell(c, -4.5, -1.5, 3, 2.5, '#5a3a2a', o); ell(c, 4.5, -1.5, 3, 2.5, '#5a3a2a', o);
        ell(c, 0, -10, 9.5, 9.5, f, o); ell(c, 0, -8, 5, 6, '#fff');
        poly(c, [-11, -27, -9, -42, -2, -33], f, o); poly(c, [11, -27, 9, -42, 2, -33], f, o);
        poly(c, [-9, -30, -8.5, -38, -4.5, -33], '#5a3a2a'); poly(c, [9, -30, 8.5, -38, 4.5, -33], '#5a3a2a');
        ell(c, 0, -26, 12, 10, f, o);
        ell(c, -5, -22, 5.5, 4, '#fff'); ell(c, 5, -22, 5.5, 4, '#fff');
        eyes(c, 0, -27, 4.5, 1.9, mood, t); ell(c, 0, -21, 2, 1.6, o);
        break;
      }
      case 'rabbit': {
        const f = '#ffffff', p = '#ffb3c1';
        c.save(); c.translate(-5, -34); c.rotate(-0.18 + Math.sin(t * 3) * 0.08); ell(c, 0, -10, 4.2, 11, f, o); ell(c, 0, -10, 2, 7.5, p); c.restore();
        c.save(); c.translate(5, -34); c.rotate(0.18 - Math.sin(t * 3 + 1) * 0.08); ell(c, 0, -10, 4.2, 11, f, o); ell(c, 0, -10, 2, 7.5, p); c.restore();
        ell(c, -5, -1.5, 4, 2.5, f, o); ell(c, 5, -1.5, 4, 2.5, f, o);
        ell(c, 0, -10, 10, 9.5, f, o); ell(c, 10, -8, 3.5, 3.5, f, o);
        ell(c, 0, -26, 11.5, 10, f, o);
        eyes(c, 0, -27, 4.5, 1.9, mood, t); ell(c, 0, -22.5, 1.8, 1.4, '#ff6f8a');
        ell(c, -7, -23, 2.4, 1.5, 'rgba(255,120,150,.45)'); ell(c, 7, -23, 2.4, 1.5, 'rgba(255,120,150,.45)');
        break;
      }
      case 'deer': {
        const f = '#b8783f', cr = '#fbe3c0';
        c.strokeStyle = '#7a4a22'; c.lineWidth = 2.2; c.lineCap = 'round';
        for (const s2 of [-1, 1]) {
          c.beginPath(); c.moveTo(s2 * 4, -34); c.lineTo(s2 * 8, -46); c.moveTo(s2 * 6, -40); c.lineTo(s2 * 11, -42); c.moveTo(s2 * 7.5, -44); c.lineTo(s2 * 5, -49); c.stroke();
        }
        ell(c, -4.5, -1.5, 2.6, 3, '#4a2e1a', o); ell(c, 4.5, -1.5, 2.6, 3, '#4a2e1a', o);
        ell(c, 0, -11, 10, 10.5, f, o); ell(c, 0, -9, 5, 6, cr);
        ell(c, -6, -14, 1.4, 1.4, cr); ell(c, 6, -12, 1.4, 1.4, cr); ell(c, -4, -7, 1.2, 1.2, cr);
        ell(c, -12, -30, 6, 3, f, o, -0.35); ell(c, 12, -30, 6, 3, f, o, 0.35);
        ell(c, 0, -27, 10, 10, f, o); ell(c, 0, -21.5, 5.5, 4, cr);
        eyes(c, 0, -28, 4.5, 1.9, mood, t); ell(c, 0, -22.5, 2, 1.5, o);
        break;
      }
      case 'penguin': {
        const n = '#2a3a6b';
        ell(c, -5, -1, 4, 2.2, '#ff9d2e', o); ell(c, 5, -1, 4, 2.2, '#ff9d2e', o);
        const fl = Math.sin(t * 8) * 0.25;
        ell(c, -12, -15, 3.5, 9, n, o, 0.4 + fl); ell(c, 12, -15, 3.5, 9, n, o, -0.4 - fl);
        ell(c, 0, -17, 12.5, 17, n, o);
        ell(c, 0, -13, 8.5, 12, '#fff');
        ell(c, -4, -26, 4.5, 5, '#fff'); ell(c, 4, -26, 4.5, 5, '#fff');
        eyes(c, 0, -26, 4, 1.7, mood, t);
        poly(c, [-3, -22, 3, -22, 0, -18], '#ff9d2e', o, 1.2);
        ell(c, -7.5, -21, 2, 1.3, 'rgba(255,120,150,.5)'); ell(c, 7.5, -21, 2, 1.3, 'rgba(255,120,150,.5)');
        break;
      }
      case 'bird': {
        const b = '#8a5a3c';
        c.strokeStyle = '#d98a2b'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(-3, -2); c.lineTo(-3, 0); c.moveTo(3, -2); c.lineTo(3, 0); c.stroke();
        poly(c, [-10, -10, -19, -15, -17, -7], b, o);
        ell(c, 0, -13, 12, 11.5, b, o);
        ell(c, 1, -9, 8, 7, PAL.red);
        c.save(); c.translate(-8, -13); c.rotate(-0.3 + Math.sin(t * 10) * 0.25); ell(c, 0, 0, 4, 7, '#6e4329', o); c.restore();
        eyes(c, 1.5, -17, 4, 1.7, mood, t);
        poly(c, [-1, -14, 4, -14, 1.5, -10], PAL.gold, o, 1.1);
        break;
      }
    }
    c.restore();
  }

  // ===== かくれば =====
  function drawHide(c, kind, x, y, wob) {
    const o = PAL.navy;
    c.save(); c.translate(x, y); c.rotate(Math.sin(wob) * 0.04);
    ell(c, 0, 1, 24, 6, 'rgba(29,43,83,.15)');
    switch (kind) {
      case 'bush':
        ell(c, -13, -10, 12, 11, '#3d8f7c', o); ell(c, 13, -10, 12, 11, '#3d8f7c', o); ell(c, 0, -16, 15, 14, '#4aa38d', o);
        ell(c, -12, -19, 7, 3.5, '#fff'); ell(c, 2, -28, 9, 4, '#fff'); ell(c, 14, -19, 6, 3, '#fff');
        break;
      case 'tree':
        c.fillStyle = '#7a4a22'; c.fillRect(-4, -10, 8, 10);
        poly(c, [-24, -10, 24, -10, 0, -34], '#2f7d6d', o); poly(c, [-19, -24, 19, -24, 0, -46], '#3d8f7c', o); poly(c, [-13, -38, 13, -38, 0, -58], '#4aa38d', o);
        poly(c, [-6, -50, 6, -50, 0, -58], '#fff'); ell(c, -12, -25, 6, 2, '#fff'); ell(c, 12, -12, 6, 2, '#fff');
        break;
      case 'rock':
        poly(c, [-26, 0, -22, -20, -6, -30, 14, -27, 26, -12, 24, 0], '#7d8ca8', o);
        poly(c, [-20, -20, -6, -30, 14, -27, 22, -16, 6, -20, -8, -17], '#fff');
        ell(c, -8, -10, 4, 2, 'rgba(29,43,83,.15)');
        break;
      case 'snowman':
        ell(c, 0, -12, 15, 13, '#fff', o); ell(c, 0, -32, 11, 10, '#fff', o);
        c.fillStyle = PAL.red; c.fillRect(-11, -25, 22, 4); c.fillRect(4, -25, 4, 10);
        c.fillStyle = o; c.fillRect(-9, -45, 18, 3); c.fillRect(-6, -55, 12, 10);
        ell(c, -4, -34, 1.6, 1.6, o); ell(c, 4, -34, 1.6, 1.6, o);
        poly(c, [0, -31, 8, -29, 0, -28], '#ff9d2e');
        ell(c, 0, -14, 1.6, 1.6, o); ell(c, 0, -8, 1.6, 1.6, o);
        break;
      case 'log':
        c.beginPath(); c.roundRect(-28, -22, 52, 20, 10); c.fillStyle = '#9a6234'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = o; c.stroke();
        ell(c, 24, -12, 6, 10, '#e3b277', o); ell(c, 24, -12, 3, 5, null, '#9a6234', 0, 1.2);
        ell(c, -2, -22, 22, 4, '#fff');
        break;
    }
    c.restore();
  }

  // ===== ふぶきぐも =====
  function drawCloud(c, x, y, t, angry, s = 1) {
    c.save(); c.translate(x, y); c.scale(s, s);
    const puffs = [[-24, 2, 14], [24, 2, 14], [-12, -10, 17], [12, -10, 17], [0, 6, 18], [-26, -10, 10], [26, -10, 10]];
    for (const [px, py, r] of puffs) ell(c, px + Math.sin(t * 3 + px) * 2, py + Math.cos(t * 4 + py) * 2, r + 2, r + 2, PAL.ice);
    for (const [px, py, r] of puffs) ell(c, px + Math.sin(t * 3 + px) * 2, py + Math.cos(t * 4 + py) * 2, r, r, '#ffffff');
    ell(c, 0, 10, 26, 8, 'rgba(143,179,217,.35)');
    // かお
    const o = PAL.navy;
    c.lineWidth = 2.4; c.strokeStyle = o; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-15, -10); c.lineTo(-5, angry ? -5 : -8); c.moveTo(15, -10); c.lineTo(5, angry ? -5 : -8); c.stroke();
    ell(c, -9, -1, 3, 3.6, o); ell(c, 9, -1, 3, 3.6, o);
    ell(c, -8, -2, 1, 1, '#fff'); ell(c, 10, -2, 1, 1, '#fff');
    ell(c, 0, 10, 4 + Math.sin(t * 10) * 1.2, 4.5, o);
    // かぜの うず
    c.strokeStyle = 'rgba(143,179,217,.9)'; c.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.1;
      c.beginPath(); c.arc(Math.cos(a) * 36, Math.sin(a) * 18 + 6, 6, a, a + 3.5); c.stroke();
    }
    c.restore();
  }

  // ===== 状態 =====
  let state = 'intro';
  let dog, trail, oldTrail, cam, cloudS, cloudOn, n, score, shown, combo, maxCombo, found, foundList;
  let parts = [], floats = [], banner = null;
  let tAll = 0, tTrail = 0, shake = 0, hitStop = 0, stateT = 0, flash = 0, heartT = 0, crunchT = 0, wrongT = 0;
  let animalsAway = [];
  const keys = {};
  const ptr = { active: false, sx: 0, sy: 0, touch: false, fixed: null };

  function level(k) {
    let sp;
    if (k < ORDER.length) sp = ORDER[k];
    else { do { sp = ORDER[rint(ORDER.length)]; } while (trail && sp === trail.sp); }
    return {
      sp,
      len: Math.min(640 + k * 70, 1300),
      cloud: 56 + k * 11,
      decoys: k === 0 ? 0 : k < 3 ? 1 : k < 6 ? 2 : 3,
      turn: Math.min(0.75 + k * 0.12, 1.35),
      kmax: Math.min(0.07 + k * 0.018, 0.2),
    };
  }

  function genPath(sx, sy, h0, count, stride, turn, kmax, wall = true) {
    const up = -Math.PI / 2, out = [];
    let x = sx, y = sy, h = h0, k = 0, seg = 0;
    for (let i = 0; i < count; i++) {
      if (seg <= 0) { seg = 3 + rint(6); k = Math.random() < 0.25 ? 0 : rand(-kmax, kmax); }
      seg--; h += k;
      if (wall) { if (x < 70) h += 0.13; if (x > 290) h -= 0.13; }
      h = clamp(h, up - turn, up + turn);
      x += Math.cos(h) * stride; y += Math.sin(h) * stride;
      if (wall) x = clamp(x, 26, 334);
      out.push({ x, y, a: h, side: i % 2 ? 1 : -1, st: false, er: false, slide: false, gl: 0 });
    }
    return out;
  }

  function makeTrail(sx, sy, k) {
    const lv = level(k);
    const sd = SPECIES[lv.sp].stride;
    const count = Math.round(lv.len / sd);
    const pts = [];
    for (let j = LEAD - 1; j >= 0; j--) pts.push({ x: sx, y: sy + j * LEAD_STEP, a: -Math.PI / 2, lead: true, er: true, st: true });
    const real = genPath(sx, sy, -Math.PI / 2 + rand(-0.3, 0.3), count, sd, lv.turn, lv.kmax);
    if (lv.sp === 'penguin') {
      const segs = k < ORDER.length ? 1 : 2;
      for (let s = 0; s < segs; s++) {
        const st = 6 + rint(Math.max(1, count - 16));
        for (let i = st; i < Math.min(st + 6, count - 3); i++) real[i].slide = true;
      }
    }
    pts.push(...real);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.sqrt(d2(pts[i].x, pts[i].y, pts[i - 1].x, pts[i - 1].y)));
    const last = pts[pts.length - 1];
    const hide = { x: last.x + Math.cos(last.a) * 24, y: last.y + Math.sin(last.a) * 24 - 4, kind: HIDES[rint(HIDES.length)] };
    hide.x = clamp(hide.x, 30, 330);
    // ニセあしあと(ほかのどうぶつ)
    const decoys = [];
    const others = ORDER.filter(s => s !== lv.sp);
    for (let d = 0; d < lv.decoys; d++) {
      const dsp = others[rint(others.length)];
      const dsd = SPECIES[dsp].stride;
      const ai = LEAD + 6 + Math.floor((count - 14) * (d + 0.5 + rand(-0.25, 0.25)) / lv.decoys);
      const P = pts[clamp(ai, LEAD + 4, pts.length - 6)];
      const fork = Math.random() < 0.5 && k >= 2;
      const sgn = Math.random() < 0.5 ? -1 : 1;
      const dh = fork ? P.a + sgn * rand(0.55, 0.8) : P.a + sgn * rand(1.0, 1.4);
      const nf = Math.round(260 / dsd), nb = fork ? 0 : Math.round(150 / dsd);
      const fwd = genPath(P.x, P.y, dh, nf, dsd, 3, 0.05, false);
      const back = genPath(P.x, P.y, dh + Math.PI, nb, dsd, 9, 0.05, false).reverse();
      back.forEach(p => { p.a += Math.PI; });
      const all = back.concat(fwd).filter(p => p.x > 12 && p.x < 348);
      const ok = [];
      for (const p of all) {
        let near = false;
        for (let i = LEAD; i < pts.length; i++) if (d2(p.x, p.y, pts[i].x, pts[i].y) < 34 * 34) { near = true; break; }
        if (!near && d2(p.x, p.y, hide.x, hide.y) > 50 * 50) ok.push(p);
      }
      ok.forEach((p, i) => { p.side = i % 2 ? 1 : -1; p.touched = false; });
      decoys.push({ sp: dsp, pts: ok });
    }
    return { sp: lv.sp, lv, pts, cum, hide, decoys, f: LEAD - 1, last: pts.length - 1, peek: 0 };
  }

  function posAt(tr, s) {
    const cum = tr.cum;
    if (s <= 0) return { x: tr.pts[0].x, y: tr.pts[0].y + (-s) };
    let lo = 0, hi = cum.length - 1;
    if (s >= cum[hi]) return { x: tr.pts[hi].x, y: tr.pts[hi].y };
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const u = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
    return { x: lerp(tr.pts[lo].x, tr.pts[hi].x, u), y: lerp(tr.pts[lo].y, tr.pts[hi].y, u) };
  }

  // ===== パーティクル =====
  function burst(x, y, nP, col, spd = 80, life = 0.6, size = 3, grav = 120) {
    for (let i = 0; i < nP; i++) {
      const a = rand(0, Math.PI * 2), v = rand(spd * 0.3, spd);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spd * 0.3, t: 0, life: rand(life * 0.6, life), col, size: rand(size * 0.6, size), grav, star: false });
    }
  }
  function stars(x, y, nP) {
    for (let i = 0; i < nP; i++) {
      const a = rand(0, Math.PI * 2), v = rand(60, 200);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, life: rand(0.6, 1.1), col: [PAL.gold, PAL.red, '#fff', PAL.ice][i % 4], size: rand(3, 6), grav: 200, star: true });
    }
  }
  function floatText(x, y, text, col, size = 14) { floats.push({ x, y, text, col, size, t: 0 }); }

  // ===== ゲーム進行 =====
  function reset() {
    n = 0; score = 0; shown = 0; combo = 0; maxCombo = 0; found = 0; foundList = [];
    parts = []; floats = []; animalsAway = []; oldTrail = null; trail = null;
    trail = makeTrail(180, 0, 0);
    dog = { x: 180, y: 0, dir: 1, moving: false, mood: '', moodT: 0, t: 0 };
    cam = dog.y - H * 0.64;
    cloudS = 0; cloudOn = false; tTrail = 0; shake = 0; hitStop = 0; flash = 0;
    ptr.active = false; ptr.fixed = null;
    showBanner(`${SPECIES[trail.sp].emo} ${SPECIES[trail.sp].name}を おいかけろ!`, 'あしあとを ふんで すすもう');
    state = 'play'; stateT = 0;
  }
  function showBanner(text, sub) { banner = { text, sub, t: 0, dur: 2.0 }; }

  function nextAnimal() {
    oldTrail = trail;
    n++;
    trail = makeTrail(oldTrail.hide.x, oldTrail.hide.y - 6, n);
    cloudS = 0; cloudOn = true; tTrail = 0;
    const sp = SPECIES[trail.sp];
    const sub = n === 1 ? 'ちがう かたちの あしあとに だまされないで!' : n === 2 ? 'ペンギンは おなかで すべるよ' : `${found}ひき みつけた!`;
    showBanner(`つぎは ${sp.emo} ${sp.name}!`, sub);
  }

  function onFound() {
    const tr = trail;
    found++; foundList.push(tr.sp);
    const bonus = 200 + n * 100;
    score += bonus;
    state = 'found'; stateT = 0; hitStop = 0.12; shake = 10; flash = 0.5;
    dog.mood = 'happy'; dog.moodT = 1.4;
    stars(tr.hide.x, tr.hide.y - 30, 36);
    floatText(tr.hide.x, tr.hide.y - 70, 'みつけた!', PAL.red, 26);
    floatText(tr.hide.x, tr.hide.y - 44, `+${bonus}`, '#d99a16', 18);
    animalsAway.push({ sp: tr.sp, x: tr.hide.x, y: tr.hide.y - 4, t: 0, vx: (tr.hide.x < 180 ? 1 : -1) * 120 });
    sfx.found();
  }

  function onCaught() {
    state = 'caught'; stateT = 0; shake = 14;
    dog.mood = 'dizzy'; dog.moodT = 99;
    sfx.caught();
    burst(dog.x, dog.y - 20, 40, '#fff', 160, 1.0, 5, -20);
  }

  function update(dt) {
    tAll += dt;
    if (hitStop > 0) { hitStop -= dt; return; }
    stateT += dt;
    dog.t += dt;
    if (dog.moodT > 0) { dog.moodT -= dt; if (dog.moodT <= 0) dog.mood = ''; }
    if (banner) { banner.t += dt; if (banner.t > banner.dur) banner = null; }
    shake = Math.max(0, shake - dt * 30);
    flash = Math.max(0, flash - dt * 1.5);
    shown += (score - shown) * Math.min(1, dt * 8); if (Math.abs(score - shown) < 1) shown = score;

    if (state === 'play' || state === 'found') moveDog(dt);
    if (state === 'play') playStep(dt);
    if (state === 'found' && stateT > 1.2) { state = 'play'; stateT = 0; nextAnimal(); }
    if (state === 'caught') {
      const cp = posAt(trail, cloudS);
      cloudS += (Math.sqrt(d2(cp.x, cp.y, dog.x, dog.y)) > 4 ? 60 : 0) * dt;
      flash = Math.min(0.85, stateT * 0.7);
      if (stateT > 1.4) { state = 'over'; showResult(); }
    }

    // カメラ
    const ty = dog.y - H * 0.64;
    cam += (ty - cam) * (1 - Math.exp(-dt * 6));

    // パーティクル
    for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt; p.vx *= 0.98; }
    parts = parts.filter(p => p.t < p.life);
    for (const f of floats) f.t += dt;
    floats = floats.filter(f => f.t < 1.1);
    for (const a of animalsAway) { a.t += dt; if (a.t > 0.5) { a.x += a.vx * dt; a.y -= 60 * dt; } }
    animalsAway = animalsAway.filter(a => a.t < 3.5);
  }

  function moveDog(dt) {
    let dx = 0, dy = 0;
    if (keys.left) dx -= 1; if (keys.right) dx += 1; if (keys.up) dy -= 1; if (keys.down) dy += 1;
    let vx = 0, vy = 0;
    if (dx || dy) {
      const l = Math.hypot(dx, dy); vx = dx / l * DOG_SPEED; vy = dy / l * DOG_SPEED; ptr.fixed = null;
    } else {
      let tx = null, ty = null;
      if (ptr.active) { tx = ptr.sx; ty = ptr.sy + cam - (ptr.touch ? 46 : 0); }
      else if (ptr.fixed) { tx = ptr.fixed.x; ty = ptr.fixed.y; }
      if (tx !== null) {
        const ddx = tx - dog.x, ddy = ty - dog.y, dd = Math.hypot(ddx, ddy);
        if (dd > 2) { const sp = Math.min(DOG_SPEED, dd * 7); vx = ddx / dd * sp; vy = ddy / dd * sp; }
      }
    }
    if (window.__sfBot && state === 'play') {
      const tr = trail, i = Math.min(tr.f + 2, tr.last), p = tr.pts[i];
      const ddx = p.x - dog.x, ddy = p.y - dog.y, dd = Math.hypot(ddx, ddy) || 1;
      const sp = DOG_SPEED * window.__sfBot; vx = ddx / dd * sp; vy = ddy / dd * sp;
    }
    dog.x = clamp(dog.x + vx * dt, 12, W - 12);
    dog.y += vy * dt;
    const spd = Math.hypot(vx, vy);
    dog.moving = spd > 25;
    if (Math.abs(vx) > 15) dog.dir = vx > 0 ? 1 : -1;
    if (dog.moving) {
      crunchT -= dt;
      if (crunchT <= 0) { crunchT = 0.2; sfx.crunch(); parts.push({ x: dog.x + rand(-6, 6), y: dog.y, vx: rand(-20, 20), vy: rand(-40, -10), t: 0, life: 0.4, col: '#fff', size: 2.5, grav: 100 }); }
    }
  }

  function playStep(dt) {
    const tr = trail;
    tTrail += dt;
    if (!cloudOn && (tTrail > 2.5 || Math.abs(dog.y) > 12 || Math.abs(dog.x - 180) > 12)) cloudOn = true;

    // 足あとをふむ
    let hit = -1;
    for (let i = tr.f + 1; i <= Math.min(tr.f + 8, tr.last); i++) {
      const p = tr.pts[i];
      if (d2(dog.x, dog.y, p.x, p.y) < 22 * 22) hit = i;
    }
    if (hit > 0) {
      const gap = hit - tr.f;
      for (let j = tr.f + 1; j <= hit; j++) tr.pts[j].st = true;
      tr.f = hit;
      combo = gap <= 2 ? combo + 1 : 1;
      maxCombo = Math.max(maxCombo, combo);
      const mult = Math.min(5, 1 + Math.floor(combo / 8));
      const pts = 10 * mult;
      score += pts;
      const p = tr.pts[hit];
      p.gl = 1;
      burst(p.x, p.y, 6, '#ffffff', 70, 0.45, 2.6);
      burst(p.x, p.y, 3, PAL.gold, 60, 0.45, 2.2);
      if (combo % 2 === 1 || mult === 1) floatText(p.x + rand(-6, 6), p.y - 14, `+${pts}`, mult > 1 ? '#e0602a' : '#d99a16', 11 + mult);
      sfx.step(combo - 1);
      if (combo > 0 && combo % 8 === 0 && combo <= 32) { floatText(dog.x, dog.y - 60, `コンボ ×${mult}!`, PAL.red, 18); tone(1568, 0.2, 'sine', 0.08, 0.05); }
    }
    for (const p of tr.pts) if (p.gl > 0) p.gl = Math.max(0, p.gl - dt * 2);

    // ニセあしあと
    wrongT -= dt;
    for (const d of tr.decoys) for (const p of d.pts) {
      if (!p.touched && !p.er && d2(dog.x, dog.y, p.x, p.y) < 15 * 15) {
        p.touched = true;
        if (wrongT <= 0) {
          wrongT = 0.8; combo = 0; sfx.wrong(); dog.mood = 'huh'; dog.moodT = 0.8; shake = 4;
          floatText(dog.x, dog.y - 56, `ちがう!${SPECIES[d.sp].name}だ`, '#5b77a6', 14);
        }
      }
    }

    // かくれがの耳ぴょこ
    tr.peek += dt;

    // みつけた?
    if (tr.f >= tr.last - 4 && d2(dog.x, dog.y, tr.hide.x, tr.hide.y) < 40 * 40) { onFound(); return; }
    if (tr.f === tr.last && d2(dog.x, dog.y, tr.hide.x, tr.hide.y) < 60 * 60) { onFound(); return; }

    // ふぶきぐも
    if (cloudOn) {
      const gap = tr.cum[tr.f] - cloudS;
      let v = tr.lv.cloud * (1 + Math.min(tTrail, 30) * 0.006);
      if (gap > 300) v *= 1 + (gap - 300) / 160;
      cloudS += v * dt;
      const cp = posAt(tr, cloudS);
      for (let i = LEAD; i < tr.pts.length; i++) {
        const p = tr.pts[i];
        if (!p.er && tr.cum[i] < cloudS) { p.er = true; if (Math.random() < 0.7) burst(p.x, p.y, 4, '#ffffff', 50, 0.5, 3, -30); }
      }
      eraseNear([...tr.decoys.flatMap(d => d.pts), ...(oldTrail ? oldTrail.pts : []), ...(oldTrail ? oldTrail.decoys.flatMap(d => d.pts) : [])], cp);
      if (Math.random() < dt * 30) parts.push({ x: cp.x + rand(-30, 30), y: cp.y + rand(-10, 20), vx: rand(-60, 60), vy: rand(-20, 40), t: 0, life: 0.7, col: '#ffffff', size: rand(2, 4), grav: 0 });
      // 心音
      if (gap < 120) {
        heartT -= dt;
        if (heartT <= 0) { heartT = 0.35 + gap / 300; sfx.heart(); }
      }
      if (cloudS >= tr.cum[tr.f] - 2) onCaught();
    }
  }
  function eraseNear(list, cp) {
    for (const p of list) if (!p.er && p.y > cp.y + 24) p.er = true;
  }

  // ===== 描画 =====
  function drawBackground(c) {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e6eff9'); g.addColorStop(1, '#f7fbff');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // 雪のうねり・小物(世界座標でスクロール)
    const CH = 220;
    const c0 = Math.floor(cam / CH) - 1, c1 = Math.floor((cam + H) / CH) + 1;
    for (let ci = c0; ci <= c1; ci++) {
      const r = seeded(ci * 7919 + 13);
      const by = ci * CH - cam;
      for (let k = 0; k < 3; k++) ell(c, r() * W, by + r() * CH, 40 + r() * 50, 9 + r() * 6, 'rgba(143,179,217,.16)');
      for (let k = 0; k < 4; k++) { const x = r() * W, y = by + r() * CH; ell(c, x, y, 1.3, 1.3, 'rgba(255,255,255,.95)'); }
      for (let k = 0; k < 2; k++) {
        const x = r() * W, y = by + r() * CH;
        c.strokeStyle = 'rgba(122,74,34,.45)'; c.lineWidth = 1.4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 6, y - 7); c.moveTo(x + 3, y - 3); c.lineTo(x + 8, y - 2); c.stroke();
      }
      // はしの木
      const side = r() < 0.5 ? -1 : 1;
      const tx = side < 0 ? 4 + r() * 8 : W - 4 - r() * 8, tyy = by + r() * CH;
      c.save(); c.translate(tx, tyy); c.scale(0.7, 0.7);
      poly(c, [-18, 0, 18, 0, 0, -26], 'rgba(61,143,124,.55)'); poly(c, [-13, -14, 13, -14, 0, -36], 'rgba(74,163,141,.55)');
      c.restore();
    }
  }

  function drawTrailPrints(c, tr, isOld) {
    if (!tr) return;
    const top = cam - 40, bot = cam + H + 40;
    for (const d of tr.decoys) for (const p of d.pts) {
      if (p.er || p.y < top || p.y > bot) continue;
      drawPrint(c, d.sp, p.x, p.y - cam, p.a, p.side, isOld ? 0.5 : 0.95, false);
    }
    // ペンギンのおなかすべり
    if (tr.sp === 'penguin') {
      c.lineCap = 'round';
      for (let i = LEAD + 1; i < tr.pts.length; i++) {
        const a = tr.pts[i - 1], b = tr.pts[i];
        if (!a.slide || !b.slide || b.er || b.y < top || b.y > bot) continue;
        c.strokeStyle = b.st ? 'rgba(255,211,77,.8)' : '#b9cde6'; c.lineWidth = 15;
        c.beginPath(); c.moveTo(a.x, a.y - cam); c.lineTo(b.x, b.y - cam); c.stroke();
        c.strokeStyle = b.st ? 'rgba(217,154,22,.6)' : 'rgba(111,144,189,.5)'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(a.x, a.y - cam); c.lineTo(b.x, b.y - cam); c.stroke();
      }
    }
    // 雲の近くはうすくなる
    const cs = isOld ? Infinity : cloudS;
    for (let i = LEAD; i < tr.pts.length; i++) {
      const p = tr.pts[i];
      if (p.er || p.y < top || p.y > bot || p.slide) continue;
      let al = isOld ? 0.5 : 1;
      if (!isOld) { const dd = tr.cum[i] - cs; if (dd < 80) al *= clamp(dd / 80, 0.15, 1); }
      const s = 1.25 + (p.gl || 0) * 0.5;
      drawPrint(c, tr.sp, p.x, p.y - cam, p.a, p.side, al, p.st && !isOld, s);
    }
  }

  function drawHideWithPeek(c, tr, old) {
    const h = tr.hide;
    if (h.y - cam < -80 || h.y - cam > H + 80) return;
    if (!old && state !== 'found') {
      const pk = Math.max(0, Math.sin(tr.peek * 2.4)) * 10 - 2;
      const hh = { bush: 22, tree: 18, rock: 18, snowman: 24, log: 12 }[h.kind];
      const ax = h.kind === 'tree' || h.kind === 'snowman' ? h.x + 14 : h.x;
      c.save(); c.beginPath(); c.rect(0, 0, W, h.y - cam - 4); c.clip();
      drawAnimal(c, tr.sp, ax, h.y - cam - hh + 24 - pk, tAll, 0.8);
      c.restore();
    }
    drawHide(c, h.kind, h.x, h.y - cam, old ? 0 : tAll * 6 * (state === 'found' ? 3 : 0.3));
    if (!old && state === 'play') {
      const bob = Math.sin(tAll * 5) * 3;
      c.font = '900 18px system-ui,sans-serif'; c.textAlign = 'center';
      c.fillStyle = PAL.red; c.fillText('!', h.x + 24, h.y - cam - 40 + bob);
    }
  }

  function drawHUD(c) {
    // 上パネル
    c.save();
    c.fillStyle = 'rgba(29,43,83,.88)';
    c.beginPath(); c.roundRect(6, 6, W - 12, 52, 14); c.fill();
    // ターゲット
    ell(c, 32, 32, 20, 20, PAL.snow, PAL.gold, 0, 2.5);
    c.save(); c.beginPath(); c.arc(32, 32, 19, 0, Math.PI * 2); c.clip();
    drawAnimal(c, trail.sp, 32, 52, tAll, 0.62); c.restore();
    ell(c, 70, 32, 14, 14, PAL.snow, PAL.ice, 0, 2);
    drawPrint(c, trail.sp, 70, 33, -Math.PI / 2, 0, 1, false, 1.05);
    c.fillStyle = PAL.snow; c.font = '700 9px system-ui,sans-serif'; c.textAlign = 'center';
    c.fillText('このあしあと', 70, 55);
    // ふぶきゲージ
    const gx = 96, gw = 130, gy = 32;
    const gap = Math.max(0, trail.cum[trail.f] - cloudS);
    const danger = state === 'play' && cloudOn && gap < 120;
    c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.roundRect(gx, gy - 5, gw, 10, 5); c.fill();
    const u = clamp(gap / 320, 0, 1);
    c.fillStyle = danger ? PAL.red : PAL.ice; c.beginPath(); c.roundRect(gx + gw * (1 - u), gy - 5, gw * u, 10, 5); c.fill();
    c.save(); drawCloud(c, gx + gw * (1 - u), gy, tAll, true, 0.3); c.restore();
    drawDog(c, gx + gw, gy + 9, tAll, false, -1, danger ? 'huh' : '', 0.42);
    c.fillStyle = danger ? '#ffb3b5' : PAL.snow; c.font = '700 9px system-ui,sans-serif';
    c.fillText(danger ? 'にげて!' : 'ふぶきぐも', gx + gw / 2, 55);
    // スコア
    c.textAlign = 'right'; c.fillStyle = PAL.gold; c.font = '900 20px system-ui,sans-serif';
    c.fillText(Math.round(shown), W - 16, 30);
    c.fillStyle = PAL.snow; c.font = '700 10px system-ui,sans-serif';
    c.fillText(`みつけた ${found}ひき`, W - 16, 48);
    c.restore();
    // コンボ
    if (combo >= 3 && state === 'play') {
      const mult = Math.min(5, 1 + Math.floor(combo / 8));
      const pulse = 1 + Math.max(0, 0.25 - (tAll % 0.25)) * 0.6;
      c.save(); c.translate(W - 50, 84); c.scale(pulse, pulse);
      c.textAlign = 'center'; c.font = '900 22px system-ui,sans-serif';
      c.lineWidth = 4; c.strokeStyle = PAL.navy; c.strokeText(`${combo}`, 0, 0);
      c.fillStyle = mult > 1 ? PAL.red : PAL.gold; c.fillText(`${combo}`, 0, 0);
      c.font = '800 10px system-ui,sans-serif'; c.lineWidth = 3; c.strokeText(`コンボ ×${mult}`, 0, 14);
      c.fillStyle = '#fff'; c.fillText(`コンボ ×${mult}`, 0, 14);
      c.restore();
    }
  }

  function render() {
    const c = ctx;
    c.setTransform(SC, 0, 0, SC, 0, 0);
    const sx = shake ? rand(-shake, shake) * 0.5 : 0, sy = shake ? rand(-shake, shake) * 0.5 : 0;
    c.save(); c.translate(sx, sy);
    drawBackground(c);
    if (trail) {
      drawTrailPrints(c, oldTrail, true);
      drawTrailPrints(c, trail, false);
      if (oldTrail) drawHideWithPeek(c, oldTrail, true);
      // ガイド(1ぴき目)
      if (n === 0 && state === 'play' && trail.f < trail.last) {
        const p = trail.pts[trail.f + 1], r = 14 + Math.sin(tAll * 8) * 3;
        ell(c, p.x, p.y - cam, r, r, null, PAL.gold, 0, 3);
      }
      const drawables = [{ y: dog.y, f: () => drawDog(c, dog.x, dog.y - cam, dog.t, dog.moving, dog.dir, dog.mood) },
        { y: trail.hide.y, f: () => drawHideWithPeek(c, trail, false) }];
      for (const a of animalsAway) {
        drawables.push({ y: a.y + 1, f: () => {
          const pop = a.t < 0.5 ? Math.sin(a.t / 0.5 * Math.PI) * 46 : Math.abs(Math.sin(a.t * 12)) * 8;
          const sq = a.t < 0.15 ? 1 - a.t * 2 : 1 + Math.sin(a.t * 24) * 0.06;
          c.save(); c.translate(a.x, a.y - cam - pop); c.scale(a.vx > 0 && a.t > 0.5 ? 1 : -1, 1); c.scale(1 / sq, sq);
          drawAnimal(c, a.sp, 0, 0, tAll, 1.1, 'happy'); c.restore();
        } });
      }
      drawables.sort((a, b) => a.y - b.y).forEach(d => d.f());
      if (dog.mood === 'huh') { c.font = '900 20px system-ui,sans-serif'; c.textAlign = 'center'; c.fillStyle = PAL.navy; c.fillText('?', dog.x + 14, dog.y - cam - 52); }
      // ふぶきぐも
      if (cloudOn || state !== 'play') {
        const cp = posAt(trail, cloudS);
        const cy = cp.y - cam - 20;
        if (cy < H + 60) drawCloud(c, cp.x, cy, tAll, true, state === 'caught' ? 1.4 : 1);
        else {
          c.save(); c.globalAlpha = 0.8; drawCloud(c, clamp(cp.x, 40, W - 40), H - 6, tAll, true, 0.55); c.restore();
        }
      }
    }
    // パーティクル
    for (const p of parts) {
      const a = 1 - p.t / p.life;
      c.globalAlpha = a;
      if (p.star) {
        c.save(); c.translate(p.x, p.y - cam); c.rotate(p.t * 6);
        const s = p.size; poly(c, [0, -s, s * 0.3, -s * 0.3, s, 0, s * 0.3, s * 0.3, 0, s, -s * 0.3, s * 0.3, -s, 0, -s * 0.3, -s * 0.3], p.col);
        c.restore();
      } else ell(c, p.x, p.y - cam, p.size, p.size, p.col, p.col === '#ffffff' || p.col === '#fff' ? 'rgba(143,179,217,.6)' : null, 0, 0.8);
    }
    c.globalAlpha = 1;
    for (const f of floats) {
      const a = 1 - f.t / 1.1, yy = f.y - cam - f.t * 30;
      const sc = f.t < 0.12 ? 0.6 + f.t / 0.12 * 0.5 : 1.1 - Math.min(0.1, (f.t - 0.12));
      c.save(); c.globalAlpha = a; c.translate(f.x, yy); c.scale(sc, sc);
      c.font = `900 ${f.size}px system-ui,sans-serif`; c.textAlign = 'center';
      c.lineWidth = 3.5; c.strokeStyle = '#fff'; c.strokeText(f.text, 0, 0);
      c.fillStyle = f.col; c.fillText(f.text, 0, 0); c.restore();
    }
    // ふる雪(画面座標・2層)
    for (let i = 0; i < 46; i++) {
      const sp = i < 23 ? 30 : 55, sz = i < 23 ? 1.4 : 2.4;
      const x = (i * 97.3 + Math.sin(tAll * 0.8 + i) * 14) % W;
      const y = ((i * 131.7 + tAll * sp - cam * (i < 23 ? 0.3 : 0.6)) % H + H) % H;
      ell(c, x, y, sz, sz, 'rgba(255,255,255,.9)', 'rgba(143,179,217,.35)', 0, 0.6);
    }
    c.restore();
    // ふぶき接近のかすみ
    if (trail && state === 'play' && cloudOn) {
      const gap = trail.cum[trail.f] - cloudS;
      if (gap < 140) {
        const k = (1 - gap / 140) * (0.75 + Math.sin(tAll * 10) * 0.15);
        const g = c.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.75);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(220,235,255,${k})`);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
    }
    if (flash > 0) { c.fillStyle = state === 'caught' || state === 'over' ? `rgba(255,255,255,${flash})` : `rgba(255,240,190,${flash * 0.6})`; c.fillRect(0, 0, W, H); }
    if (trail) drawHUD(c);
    // バナー
    if (banner && state !== 'over') {
      const b = banner, inT = Math.min(1, b.t / 0.25), outT = b.t > b.dur - 0.3 ? (b.dur - b.t) / 0.3 : 1;
      const k = Math.min(inT, outT);
      const ease = 1 - Math.pow(1 - inT, 3);
      c.save(); c.globalAlpha = k; c.translate(W / 2, H - 78); c.scale(0.6 + ease * 0.4, 0.6 + ease * 0.4);
      c.fillStyle = 'rgba(255,255,255,.95)'; c.strokeStyle = PAL.navy; c.lineWidth = 3;
      c.beginPath(); c.roundRect(-150, -30, 300, 62, 16); c.fill(); c.stroke();
      c.textAlign = 'center'; c.fillStyle = PAL.navy; c.font = '900 20px system-ui,sans-serif'; c.fillText(b.text, 0, 0);
      c.fillStyle = '#5b77a6'; c.font = '700 12px system-ui,sans-serif'; c.fillText(b.sub, 0, 20);
      c.restore();
    }
  }

  // ===== 結果 =====
  let resultAnim = 0;
  function showResult() {
    const remain = trail.last - trail.f;
    let best = { score: 0, found: 0 };
    try { best = JSON.parse(localStorage.getItem(BEST_KEY)) || best; } catch (e) { /* noop */ }
    const isBest = score > best.score;
    if (isBest) { best = { score, found: Math.max(found, best.found) }; try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* noop */ } }
    $('resTitle').textContent = found >= 8 ? 'めいたんてい!' : 'ふぶきに おいつかれた!';
    $('resInfo').textContent = `${found}ひき みつけた ・ さいだいコンボ ${maxCombo}`;
    $('resOshii').textContent = remain <= 10 ? `あと ${remain}ぽで ${SPECIES[trail.sp].name}を みつけられた!` : '';
    $('resBest').textContent = isBest ? '🏆 じこベスト こうしん!' : `じこベスト ${best.score}てん`;
    $('shareBtn').textContent = 'けっかを コピー';
    $('result').classList.remove('hidden');
    // スコアカウントアップ
    const t0 = performance.now(), target = score;
    cancelAnimationFrame(resultAnim);
    const stepA = now => {
      const u = Math.min(1, (now - t0) / 900);
      $('resScore').textContent = Math.round(target * (1 - Math.pow(1 - u, 3)));
      if (u < 1) resultAnim = requestAnimationFrame(stepA);
    };
    resultAnim = requestAnimationFrame(stepA);
    // みつけた どうぶつ
    const fc = $('resFaces'), fx = fc.getContext('2d');
    fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, fc.width, fc.height);
    fx.fillStyle = '#e6eff9'; fx.fillRect(0, 0, fc.width, fc.height);
    fx.setTransform(2, 0, 0, 2, 0, 0);
    const list = foundList.slice(-7);
    const slots = list.length + 1, gapX = 320 / (slots + 1);
    list.forEach((sp, i) => drawAnimal(fx, sp, gapX * (i + 1), 52, i, 0.85, 'happy'));
    drawCloud(fx, gapX * slots, 30, 1, true, 0.55);
    drawDog(fx, gapX * slots, 54, 0, false, 1, 'dizzy', 0.6);
  }
  function shareText() {
    const row = foundList.map(sp => SPECIES[sp].emo).join('') + '🌨️';
    return `🐾ゆきのあしあとたんてい\n${row}\n${found}ひき みつけた / ${score}てん / コンボ${maxCombo}`;
  }
  function copyShare() {
    const txt = shareText();
    const done = () => { $('shareBtn').textContent = 'コピーしたよ!'; sfx.copy(); };
    const fallback = () => {
      try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); } catch (e) { /* noop */ }
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback(); } catch (e) { fallback(); }
  }

  // ===== 入力 =====
  function toLogical(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play' && state !== 'found') return;
    e.preventDefault(); initAudio();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
    const p = toLogical(e); ptr.active = true; ptr.sx = p.x; ptr.sy = p.y; ptr.touch = e.pointerType !== 'mouse'; ptr.fixed = null;
  });
  cv.addEventListener('pointermove', e => {
    if (!ptr.active) return;
    e.preventDefault();
    const p = toLogical(e); ptr.sx = p.x; ptr.sy = p.y;
  });
  const endPtr = () => {
    if (!ptr.active) return;
    ptr.active = false;
    ptr.fixed = { x: ptr.sx, y: ptr.sy + cam - (ptr.touch ? 46 : 0) };
  };
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
  window.addEventListener('keydown', e => {
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); initAudio(); }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      if (state === 'intro') { e.preventDefault(); start(); } else if (state === 'over') { e.preventDefault(); start(); }
    }
  });
  window.addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function start() {
    initAudio(); sfx.start();
    $('intro').classList.add('hidden'); $('result').classList.add('hidden');
    reset();
  }
  $('startBtn').addEventListener('click', start);
  $('retryBtn').addEventListener('click', start);
  $('shareBtn').addEventListener('click', copyShare);

  // ===== 説明画面のデモ =====
  const demo = $('demo'), dc = demo.getContext('2d');
  const demoPts = [];
  for (let i = 0; i < 12; i++) demoPts.push({ x: 30 + i * 24, y: 105 + Math.sin(i * 0.6) * 22 });
  function renderDemo(t) {
    dc.setTransform(2, 0, 0, 2, 0, 0);
    const g = dc.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, '#e6eff9'); g.addColorStop(1, '#f7fbff');
    dc.fillStyle = g; dc.fillRect(0, 0, 320, 150);
    const ph = (t * 0.9) % 12;
    for (let i = 0; i < demoPts.length - 1; i++) {
      const p = demoPts[i], q = demoPts[i + 1];
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      const erased = i < ph - 4;
      if (!erased) drawPrint(dc, 'fox', p.x, p.y, a, i % 2 ? 1 : -1, 1, i < ph, 1.15);
    }
    const i0 = Math.floor(ph), u = ph - i0;
    const a = demoPts[Math.min(i0, 11)], b = demoPts[Math.min(i0 + 1, 11)];
    const dx = lerp(a.x, b.x, u), dy = lerp(a.y, b.y, u);
    const ci = Math.max(0, ph - 4), c0 = demoPts[Math.min(Math.floor(ci), 11)], c1 = demoPts[Math.min(Math.floor(ci) + 1, 11)];
    drawCloud(dc, lerp(c0.x, c1.x, ci % 1) - 10, lerp(c0.y, c1.y, ci % 1) - 22, t, true, 0.7);
    dc.save(); dc.beginPath(); dc.rect(0, 0, 320, 98); dc.clip();
    drawAnimal(dc, 'fox', 296, 112 - Math.max(0, Math.sin(t * 2.4)) * 8, t, 0.8); dc.restore();
    drawHide(dc, 'bush', 296, 104, t * 2);
    drawDog(dc, dx, dy + 4, t, true, 1, '', 1);
  }

  // ===== ループ =====
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state === 'intro') { renderDemo(now / 1000); }
    else { update(dt); render(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__sfDebug = () => ({ state, n, found, score, f: trail && trail.f, last: trail && trail.last, gap: trail ? trail.cum[trail.f] - cloudS : 0, combo });
})();
