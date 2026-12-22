// ピタッとかくれろ!たこのつまみぐい
// テーマカラー: night #232752 / cream #fff1d6 / coral #ff6f61 / gold #ffc94d / teal #37a6a0
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { night: '#232752', cream: '#fff1d6', coral: '#ff6f61', gold: '#ffc94d', teal: '#37a6a0', ink: '#1a1c40' };
  const RUG = { x: 20, y: 320, w: 680, h: 860 };
  const GAME_TIME = 80, MAX_LIFE = 3;
  const BASE_R = 44, FAT_R = 7, MAX_FAT = 14;
  const SAFE = 0.7;                        // これ以上 とけこんでいれば みつからない
  const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
  const BEST_KEY = 'dg-2026-12-23-tako-best';

  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  const demo = $('demo'), dctx = demo.getContext('2d');
  const intro = $('intro'), result = $('result');
  const startBtn = $('startBtn'), retryBtn = $('retryBtn'), shareBtn = $('shareBtn');

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const TAU = Math.PI * 2;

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
  function noise(dur, vol, freq) {
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq; s.buffer = buf; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
  }
  const PENTA = [0, 2, 4, 7, 9];
  const note = n => 440 * Math.pow(2, (PENTA[n % 5] + 12 * Math.floor(n / 5)) / 12);
  const sfx = {
    eat: n => { tone(note(Math.min(n, 14)), 0.13, 'triangle', 0.16); noise(0.05, 0.14, 2400); },
    warn: () => { tone(520, 0.16, 'square', 0.06, 760); tone(520, 0.2, 'square', 0.06, 900, 0.2); },
    look: () => { tone(110, 0.5, 'sawtooth', 0.09, 90); tone(932, 0.35, 'square', 0.05); },
    hide: () => tone(700, 0.18, 'sine', 0.13, 1400),
    feint: () => tone(420, 0.35, 'sine', 0.09, 210),
    safe: n => { for (let i = 0; i < 3 + Math.min(n, 5); i++) tone(note(4 + i), 0.15, 'triangle', 0.12, 0, i * 0.06); },
    found: () => { tone(880, 0.35, 'sawtooth', 0.11, 330); noise(0.35, 0.4, 700); tone(170, 0.4, 'sine', 0.3, 45, 0.08); },
    change: () => [0, 1, 2, 3].forEach(i => tone(300 + i * 130, 0.1, 'sine', 0.09, 0, i * 0.05)),
    end: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.26, 'triangle', 0.13, 0, i * 0.12)),
    over: () => [523, 440, 349, 262].forEach((f, i) => tone(f, 0.24, 'triangle', 0.14, 0, i * 0.15)),
  };
  // しのびあしBGM。ねこが おきそうになると ピタッと とまる(=耳でも わかる あいず)
  const BGM = [147, 0, 175, 0, 196, 208, 196, 0, 147, 0, 131, 0, 139, 147, 0, 0];

  // ---------- もよう(ラグぜんたいの大きさで 1まいずつ。たこの体にも 同じ位置のまま はる) ----------
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function star(g, x, y, r, n = 5, inner = 0.48, rot = -Math.PI / 2) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, q = i % 2 ? r * inner : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath();
  }
  function scatter(g, step, fn) {
    let row = 0;
    for (let y = step / 2; y < RUG.h + step; y += step, row++) for (let x = (row % 2) * step / 2; x < RUG.w + step; x += step) fn(x, y);
  }
  const PATTERNS = [
    ['#e8574e', g => { g.fillStyle = '#ffe9d2'; scatter(g, 74, (x, y) => { g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill(); }); }],
    ['#2f9c8f', g => { g.fillStyle = '#c9f0dc'; for (let x = 0; x < RUG.w; x += 58) g.fillRect(x, 0, 22, RUG.h); }],
    ['#ffc94d', g => { g.fillStyle = '#f08a3c'; scatter(g, 84, (x, y) => { star(g, x, y, 22); g.fill(); }); }],
    ['#4a62c9', g => {
      g.strokeStyle = '#dbe6ff'; g.lineWidth = 5; g.lineCap = 'round';
      scatter(g, 86, (x, y) => { for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + 0.5; g.beginPath(); g.moveTo(x - Math.cos(a) * 20, y - Math.sin(a) * 20); g.lineTo(x + Math.cos(a) * 20, y + Math.sin(a) * 20); g.stroke(); } });
    }],
    ['#fff1d6', g => { g.fillStyle = 'rgba(226,92,92,.55)'; for (let x = 0; x < RUG.w; x += 72) g.fillRect(x, 0, 30, RUG.h); for (let y = 0; y < RUG.h; y += 72) g.fillRect(0, y, RUG.w, 30); }],
    ['#8a58b8', g => {
      g.strokeStyle = '#f2c8ff'; g.lineWidth = 11; g.lineJoin = 'round';
      for (let y = -20; y < RUG.h + 40; y += 52) { g.beginPath(); for (let x = -20, i = 0; x < RUG.w + 40; x += 34, i++) g.lineTo(x, y + (i % 2 ? 22 : 0)); g.stroke(); }
    }],
    ['#f49ab5', g => {
      g.fillStyle = '#fff'; scatter(g, 80, (x, y) => { g.beginPath(); g.moveTo(x, y + 17); g.bezierCurveTo(x - 34, y - 6, x - 14, y - 26, x, y - 8); g.bezierCurveTo(x + 14, y - 26, x + 34, y - 6, x, y + 17); g.fill(); });
    }],
    ['#7a5038', g => {
      g.strokeStyle = '#e6b877'; g.lineWidth = 8;
      scatter(g, 92, (x, y) => { g.beginPath(); g.arc(x, y, 26, 0, TAU); g.stroke(); g.beginPath(); g.arc(x, y, 9, 0, TAU); g.stroke(); });
    }],
  ].map(([base, draw]) => { const c = canvas(RUG.w, RUG.h), g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, RUG.w, RUG.h); draw(g); return c; });

  // ---------- ラグ(もようの はぎれを ぬいあわせた ボロノイ分割) ----------
  const nearest = (sites, x, y) => { let b = 0, bd = 1e9; sites.forEach((s, i) => { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  function cellPoly(sites, i) {
    let p = [[0, 0], [RUG.w, 0], [RUG.w, RUG.h], [0, RUG.h]];
    const a = sites[i];
    sites.forEach((b, j) => {
      if (j === i || !p.length) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = b.x - a.x, ny = b.y - a.y;
      const side = q => (q[0] - mx) * nx + (q[1] - my) * ny, out = [];
      p.forEach((q, k) => {
        const r = p[(k + 1) % p.length], s1 = side(q), s2 = side(r);
        if (s1 <= 0) out.push(q);
        if (s1 * s2 < 0) { const u = s1 / (s1 - s2); out.push([lerp(q[0], r[0], u), lerp(q[1], r[1], u)]); }
      });
      p = out;
    });
    return p;
  }
  function makeRug(n) {
    const sites = Array.from({ length: n }, () => ({ x: rnd(0, RUG.w), y: rnd(0, RUG.h) }));
    for (let it = 0; it < 6; it++) {        // 大きさを ならす
      const acc = sites.map(() => [0, 0, 0]);
      for (let y = 10; y < RUG.h; y += 20) for (let x = 10; x < RUG.w; x += 20) { const a = acc[nearest(sites, x, y)]; a[0] += x; a[1] += y; a[2]++; }
      sites.forEach((s, i) => { if (acc[i][2]) { s.x = acc[i][0] / acc[i][2]; s.y = acc[i][1] / acc[i][2]; } });
    }
    const types = PATTERNS.map((_, i) => i).sort(() => Math.random() - 0.5);
    sites.forEach((s, i) => { s.type = types[i]; });
    const c = canvas(RUG.w, RUG.h), g = c.getContext('2d');
    g.beginPath(); g.roundRect ? g.roundRect(0, 0, RUG.w, RUG.h, 40) : g.rect(0, 0, RUG.w, RUG.h); g.clip();
    const path = p => { g.beginPath(); p.forEach(q => g.lineTo(q[0], q[1])); g.closePath(); };
    const polys = sites.map((_, i) => cellPoly(sites, i));
    sites.forEach((s, i) => { g.save(); path(polys[i]); g.clip(); g.drawImage(PATTERNS[s.type], 0, 0); g.restore(); });
    g.lineJoin = 'round';
    polys.forEach(p => { path(p); g.strokeStyle = C.ink; g.lineWidth = 7; g.stroke(); });
    g.setLineDash([12, 10]); polys.forEach(p => { path(p); g.strokeStyle = C.cream; g.lineWidth = 3; g.stroke(); });
    return { sites, img: c };
  }
  const typeAt = (rug, x, y) => rug.sites[nearest(rug.sites, x - RUG.x, y - RUG.y)].type;

  // ---------- じょうたい ----------
  let state = 'title', t = 0, last = 0;
  let rug, oldRug, rugFade, octo, snacks, parts, floats, cat, score, shown, life, time, belly, fat, eaten, combo, looks, bestBank, foundN, shake, banner, ptrId = null, prev, keys = {}, bgmT, bgmI, final, hidSnd, flash;

  function newOcto(x, y) { return { x, y, tx: x, ty: y, vx: 0, vy: 0, speed: 0, w: PATTERNS.map(() => 0), match: 0, r: BASE_R, sq: 0, face: 0, sus: 0, maxSus: 0, stun: 0 }; }
  function reset() {
    rug = makeRug(4); oldRug = null; rugFade = 0;
    octo = newOcto(W / 2, 800); snacks = []; parts = []; floats = [];
    score = shown = 0; life = MAX_LIFE; time = GAME_TIME; belly = 0; fat = 0; eaten = 0; combo = 1; looks = 0; bestBank = 0; foundN = 0;
    shake = 0; flash = 0; banner = { s: 'おかしを たべよう!', t: 2 }; bgmT = 0; bgmI = 0; final = false; hidSnd = false; ptrId = null; keys = {};
    cat = { phase: 'sleep', t: 5, dur: 5, feint: false, paw: 0, px: 0, py: 0 };
    for (let i = 0; i < 7; i++) spawnSnack();
  }
  function spawnSnack() {
    for (let k = 0; k < 30; k++) {
      const x = rnd(RUG.x + 50, RUG.x + RUG.w - 50), y = rnd(RUG.y + 50, RUG.y + RUG.h - 50);
      if (Math.hypot(x - octo.x, y - octo.y) < octo.r + 90 || snacks.some(s => Math.hypot(s.x - x, s.y - y) < 95)) continue;
      const big = looks > 0 && Math.random() < 0.09;
      snacks.push({ x, y, kind: big ? 4 : Math.floor(rnd(0, 4)), t: 0, ph: rnd(0, 6) }); return;
    }
  }
  const lv = () => clamp((GAME_TIME - time) / GAME_TIME, 0, 1);
  function setPhase(p) {
    cat.phase = p;
    if (p === 'sleep') cat.dur = rnd(lerp(4.4, 2.8, lv()), lerp(5.6, 4.6, lv()));
    if (p === 'warn') { cat.dur = looks < 2 ? 1.9 : lerp(1.55, 0.95, lv()); cat.feint = !final && looks >= 3 && Math.random() < 0.18; if (cat.feint) cat.dur *= 0.75; sfx.warn(); hidSnd = octo.match > SAFE; }
    if (p === 'look') { cat.dur = rnd(1.4, 2.0); octo.sus = octo.maxSus = 0; sfx.look(); }
    if (p === 'angry') cat.dur = 1.3;
    cat.t = cat.dur;
  }
  function pop(x, y, col, n, sp = 260) {
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(0.3, 1) * sp; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, life: rnd(0.35, 0.7), r: rnd(5, 11), col }); }
  }
  const say = (s, x, y, col, size = 40) => floats.push({ s, x: clamp(x, 130, W - 130), y, t: 0, col, size });

  function eat(s) {
    const big = s.kind === 4;
    eaten++; fat = Math.min(MAX_FAT, fat + (big ? 2 : 1));
    octo.n = (octo.n || 0) + 1;
    const v = octo.n * 10 + (big ? 100 : 0);
    belly += v; octo.sq = 1; sfx.eat(octo.n); pop(s.x, s.y, big ? C.gold : '#ffe2b0', big ? 18 : 9);
    say('+' + v, s.x, s.y - 40, big ? C.gold : '#fff', 34 + Math.min(octo.n, 10) * 2);
  }
  function bank() {
    looks++;
    if (belly > 0) {
      const g = belly * combo; score += g; bestBank = Math.max(bestBank, g);
      sfx.safe(combo); pop(octo.x, octo.y, C.gold, 22, 420); flash = 0.35;
      say(octo.maxSus > 0.35 ? 'ギリギリ セーフ!' : octo.match > 0.97 ? 'かんぺき!' : 'セーフ!', octo.x, octo.y - octo.r - 70, C.gold, 54);
      say(`${belly}${combo > 1 ? '×' + combo : ''} = +${g.toLocaleString()}`, octo.x, octo.y - octo.r - 14, '#fff', 44);
      combo = Math.min(5, combo + 1);
    }
    belly = 0; fat = 0; octo.n = 0;
    if (looks % 3 === 0 && !final) {
      oldRug = rug; rugFade = 1; rug = makeRug([4, 5, 6, 8][Math.min(3, looks / 3)]); sfx.change(); banner = { s: 'もようがえ!', t: 1.4 };
    }
  }
  function found() {
    life--; foundN++; shake = 1; sfx.found();
    cat.px = octo.x; cat.py = octo.y; cat.paw = 1; octo.stun = 1.25; octo.sus = 0;
    say('みつかった!', octo.x, octo.y - octo.r - 40, '#ff8a7a', 58);
    if (belly) say(`-${belly}`, octo.x, octo.y + octo.r + 40, '#ffb3a8', 40);
    pop(octo.x, octo.y, '#3a2d55', 26, 480);
    belly = 0; fat = 0; octo.n = 0; combo = 1; looks++; setPhase('angry');
    if (navigator.vibrate) navigator.vibrate(120);
  }

  // ---------- こうしん ----------
  function stepOcto(o, r, dt) {
    const max = 660 - fat * 26;
    const dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy), mv = Math.min(d, max * dt, d * 18 * dt + 0.5);
    if (d > 0.01) { o.x += dx / d * mv; o.y += dy / d * mv; if (Math.abs(dx) > 4) o.face = lerp(o.face, Math.sign(dx), 0.2); }
    o.speed = lerp(o.speed, d > 0.01 ? mv / Math.max(dt, 0.001) : 0, 0.4);
    o.r += (BASE_R + fat * FAT_R - o.r) * Math.min(1, dt * 9);
    o.sq = Math.max(0, o.sq - dt * 4);
    const ty = typeAt(r, o.x, o.y), still = o.speed < 90;   // とまっている時だけ もようが うつる
    for (let i = 0; i < o.w.length; i++) o.w[i] = clamp(o.w[i] + (i === ty && still ? dt / 0.7 : -dt / 0.3), 0, 1);
    let inn = 0;                            // はみだしていない わりあい
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; if (typeAt(r, o.x + Math.cos(a) * o.r * 0.82, o.y + Math.sin(a) * o.r * 0.82) === ty) inn++; }
    o.inn = inn / 12; o.match = o.w[ty] * o.inn;
  }
  function update(dt) {
    parts.forEach(p => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; }); parts = parts.filter(p => p.t < p.life);
    floats.forEach(f => { f.t += dt; }); floats = floats.filter(f => f.t < 1.3);
    shake = Math.max(0, shake - dt * 2.2); flash = Math.max(0, flash - dt); rugFade = Math.max(0, rugFade - dt * 2); cat.paw = Math.max(0, cat.paw - dt / 1.1);
    if (banner.t > 0) banner.t -= dt;
    shown += (score - shown) * Math.min(1, dt * 9); if (score - shown < 1) shown = score;
    if (state !== 'play') return;

    // いどう
    const o = octo;
    if (o.stun > 0) { o.stun -= dt; o.tx = o.x; o.ty = o.y; o.w.fill(0); o.match = 0; }
    else {
      const kx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), ky = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0);
      if (kx || ky) { const n = Math.hypot(kx, ky); o.tx = o.x + kx / n * 55; o.ty = o.y + ky / n * 55; o.key = true; }
      else if (o.key) { o.key = false; o.tx = o.x; o.ty = o.y; }
      const m = o.r + 4;
      o.tx = clamp(o.tx, RUG.x + m, RUG.x + RUG.w - m); o.ty = clamp(o.ty, RUG.y + m, RUG.y + RUG.h - m);
      stepOcto(o, rug, dt);
      for (let i = snacks.length - 1; i >= 0; i--) { const s = snacks[i]; if (s.t > 0.15 && Math.hypot(s.x - o.x, s.y - o.y) < o.r + 22) { snacks.splice(i, 1); eat(s); } }
    }
    snacks.forEach(s => { s.t += dt; });
    if (snacks.length < 7 && Math.random() < dt * 2.6) spawnSnack();

    // ねこ
    time = Math.max(0, time - dt);
    if (time <= 0 && !final) { final = true; banner = { s: 'さいごの みまわり!', t: 1.8 }; if (cat.phase === 'sleep' || cat.feint) setPhase('warn'); }
    cat.t -= dt;
    if (cat.phase === 'warn' && !hidSnd && o.match >= SAFE) { hidSnd = true; sfx.hide(); }
    if (cat.phase === 'look') {
      const eff = Math.min(o.match, 1 - (o.speed - 40) / 160);   // じろじろ見られている時は うごいても バレる
      if (eff < SAFE) o.sus += dt * (1.05 - Math.max(0, eff)) / 0.36; else o.sus = Math.max(0, o.sus - dt * 1.2);
      o.maxSus = Math.max(o.maxSus, o.sus);
      if (o.sus >= 1) { found(); return; }
    }
    if (cat.phase === 'sleep') {
      bgmT -= dt; if (bgmT <= 0) { const f = BGM[bgmI++ % BGM.length]; if (f) tone(f, 0.16, 'triangle', 0.13); bgmT += lerp(0.24, 0.17, lv()); if (bgmT < 0) bgmT = 0.1; }
    }
    if (cat.t <= 0) {
      if (cat.phase === 'sleep') { setPhase('warn'); if (looks < 2 && !final) banner = { s: 'おきるよ!とまって かくれろ!', t: 1.9 }; }
      else if (cat.phase === 'warn') { if (cat.feint) { sfx.feint(); say('…むにゃ', W / 2 + 130, 190, '#fff', 40); setPhase('sleep'); } else setPhase('look'); }
      else if (cat.phase === 'look') { bank(); if (final) finish(); else setPhase('sleep'); }
      else if (life <= 0 || final) finish(); else setPhase('sleep');
    }
  }

  // ---------- え ----------
  function txt(g, s, x, y, size, col, out = C.ink, lw = 10, align = 'center') {
    g.font = `900 ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (out) { g.strokeStyle = out; g.lineWidth = lw; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  const ell = (g, x, y, a, b, col, rot = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, a, b, rot, 0, TAU); g.fill(); };
  const BODY = 440, bodyCv = canvas(BODY, BODY), bg = bodyCv.getContext('2d');
  function octoShape(g, r, grow, walk, sq) {
    const sx = 1 + sq * 0.16, sy = 1 - sq * 0.13;
    g.save(); g.scale(sx, sy); g.beginPath();
    g.ellipse(0, -r * 0.16, r * 0.9 + grow, r * 0.8 + grow, 0, 0, TAU);
    for (let i = 0; i < 5; i++) {
      const u = i - 2, x = u * r * 0.38, y = r * (0.62 - Math.abs(u) * 0.09) + Math.sin(walk + i * 1.9) * r * 0.07;
      g.moveTo(x + r * 0.25 + grow, y); g.arc(x, y, r * 0.25 + grow, 0, TAU);
    }
    g.fill(); g.restore();
  }
  function drawOcto(g, o, now) {
    const m = o.stun > 0 ? 0 : o.match, vis = 1 - m, walk = now * (o.speed > 40 ? 16 : 3), r = o.r;
    const sq = o.sq + Math.sin(now * 3) * 0.12 * vis + (o.stun > 0 ? 1.8 * Math.min(1, o.stun) : 0);
    g.save(); g.translate(o.x, o.y);
    g.globalAlpha = vis * 0.28; ell(g, 0, r * 0.86, r * 0.95, r * 0.24, C.ink);
    g.globalAlpha = Math.max(0, vis * 1.15 - 0.15); g.fillStyle = C.ink; octoShape(g, r, 6, walk, sq);
    g.globalAlpha = 1;
    bg.clearRect(0, 0, BODY, BODY); bg.save(); bg.translate(BODY / 2, BODY / 2); bg.fillStyle = C.coral; octoShape(bg, r, 0, walk, sq); bg.restore();
    bg.save(); bg.globalCompositeOperation = 'source-atop';
    o.w.map((w, i) => [w, i]).filter(a => a[0] > 0).sort((a, b) => a[0] - b[0])
      .forEach(([w, i]) => { bg.globalAlpha = w; bg.drawImage(PATTERNS[i], RUG.x - o.x + BODY / 2, RUG.y - o.y + BODY / 2); });
    bg.globalAlpha = 0.35 * vis; bg.translate(BODY / 2, BODY / 2);
    ell(bg, -r * 0.35, -r * 0.55, r * 0.3, r * 0.16, '#fff', -0.5); ell(bg, 0, r * 0.95, r * 1.1, r * 0.4, '#a82f3e');
    bg.restore();
    g.drawImage(bodyCv, -BODY / 2, -BODY / 2);
    // かお(とけこんでも 目だけは のこる)
    const fx = o.face * r * 0.14, e = 11 + r * 0.09, ey = -r * 0.12;
    if (o.stun > 0) {
      g.strokeStyle = C.ink; g.lineWidth = 6; g.lineCap = 'round';
      [-1, 1].forEach(s => { const x = s * r * 0.36; g.beginPath(); g.moveTo(x - 9, ey - 9); g.lineTo(x + 9, ey + 9); g.moveTo(x + 9, ey - 9); g.lineTo(x - 9, ey + 9); g.stroke(); });
    } else {
      const blink = Math.sin(now * 1.7) > 0.985 ? 0.15 : 1, dart = m > 0.6 ? Math.sin(now * 5) * 4 : fx * 0.5;
      [-1, 1].forEach(s => {
        const x = s * r * 0.36 + fx; ell(g, x, ey, e + 3, (e + 3) * blink, C.ink); ell(g, x, ey, e, e * blink, '#fff'); ell(g, x + dart, ey + 2, e * 0.52, e * 0.58 * blink, C.ink);
      });
      g.globalAlpha = vis; ell(g, fx, r * 0.2, r * 0.13 + 3, r * 0.12 + 3 + o.sq * 8, C.ink); ell(g, fx, r * 0.2, r * 0.07, r * 0.06 + o.sq * 6, '#ffd0c4');
      ell(g, -r * 0.62 + fx, r * 0.12, r * 0.13, r * 0.08, '#ffb0a0'); ell(g, r * 0.62 + fx, r * 0.12, r * 0.13, r * 0.08, '#ffb0a0');
    }
    g.restore();
  }
  function drawSnack(g, s, now) {
    const k = Math.min(1, s.t * 4), sc = k * (1 + Math.sin(k * Math.PI) * 0.3) * (1 + Math.sin(now * 3 + s.ph) * 0.05);
    g.save(); g.translate(s.x, s.y); ell(g, 0, 22, 25 * k, 8, 'rgba(26,28,64,.35)'); g.scale(sc, sc);
    g.strokeStyle = C.ink; g.lineWidth = 6; g.lineJoin = 'round';
    const both = () => { g.stroke(); g.fill(); };
    if (s.kind === 0) {                     // クッキー
      g.beginPath(); g.arc(0, 0, 24, 0, TAU); g.fillStyle = '#e2a45c'; both(); [[-9, -8], [8, -10], [2, 5], [-11, 9], [13, 7]].forEach(p => ell(g, p[0], p[1], 4.5, 4.5, '#5b3422'));
    } else if (s.kind === 1) {              // キャンディ
      g.fillStyle = '#ffd6de'; [-1, 1].forEach(d => { g.beginPath(); g.moveTo(d * 16, 0); g.lineTo(d * 34, -15); g.lineTo(d * 34, 15); g.closePath(); both(); });
      g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.fillStyle = '#fff'; both(); g.strokeStyle = '#ef4f6b'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 11, 0.4, 4.6); g.stroke();
    } else if (s.kind === 2) {              // ドーナツ
      g.beginPath(); g.arc(0, 0, 25, 0, TAU); g.fillStyle = '#ff9fc0'; both(); g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fillStyle = C.night; both();
      [[-15, -8, '#fff'], [10, -16, C.gold], [17, 4, '#fff'], [-6, 17, '#7fe0d4'], [-17, 6, C.gold]].forEach(p => ell(g, p[0], p[1], 4, 2.6, p[2], p[0]));
    } else if (s.kind === 3) {              // ショートケーキ
      g.beginPath(); g.moveTo(-26, 18); g.lineTo(-26, -4); g.lineTo(24, -14); g.lineTo(26, 18); g.closePath(); g.fillStyle = '#fff6e2'; both();
      g.fillStyle = '#f7c873'; g.fillRect(-23, 4, 46, 9); g.lineWidth = 5; g.beginPath(); g.arc(2, -17, 10, 0, TAU); g.fillStyle = '#ee3f4d'; both();
    } else {                                // ホールケーキ(レア)
      g.save(); g.globalAlpha = 0.6; g.rotate(now); g.fillStyle = C.gold; star(g, 0, 0, 54, 8, 0.6); g.fill(); g.restore();
      g.beginPath(); g.rect(-32, -10, 64, 34); g.fillStyle = '#fff6e2'; both(); g.beginPath(); g.ellipse(0, -10, 32, 12, 0, 0, TAU); g.fillStyle = '#fff'; both();
      g.fillStyle = '#ee3f4d'; g.fillRect(-29, 7, 58, 7); [-17, 0, 17].forEach(x => ell(g, x, -15, 7, 8, '#ee3f4d'));
    }
    g.restore();
  }
  // ねこ。ph: sleep / warn / look / angry
  function drawCat(g, x, y, sc, ph, now, lookX, lookY) {
    const sleep = ph === 'sleep', bob = sleep ? Math.sin(now * 1.8) * 5 : 0, up = sleep ? 0 : ph === 'warn' ? -10 + Math.sin(now * 40) * 2 : -24;
    const fur = '#f3a95f', dark = '#d47d38';
    g.save(); g.translate(x, y); g.scale(sc, sc); g.strokeStyle = C.ink; g.lineWidth = 7; g.lineJoin = g.lineCap = 'round';
    g.beginPath(); g.ellipse(0, 92, 190, 78, 0, 0, TAU); g.fillStyle = fur; g.fill(); g.stroke();
    g.save(); g.translate(0, bob + up);
    [-1, 1].forEach(s => { const e = sleep ? 10 : 0; g.beginPath(); g.moveTo(s * 118, -28); g.lineTo(s * (104 + e), -116 + e * 2); g.lineTo(s * 34, -78); g.closePath(); g.fillStyle = fur; g.fill(); g.stroke();
      g.beginPath(); g.moveTo(s * 100, -48); g.lineTo(s * (96 + e), -92 + e * 2); g.lineTo(s * 58, -72); g.closePath(); g.fillStyle = '#ffc7b8'; g.fill(); });
    g.beginPath(); g.ellipse(0, 0, 134, 98, 0, 0, TAU); g.fillStyle = fur; g.fill(); g.stroke();
    g.fillStyle = dark; [-26, 0, 26].forEach(s => { g.beginPath(); g.roundRect ? g.roundRect(s - 6, -92 + Math.abs(s) * 0.2, 12, 34, 6) : g.rect(s - 6, -90, 12, 34); g.fill(); });
    ell(g, 0, 42, 58, 40, '#fff4e0');
    if (sleep) { g.lineWidth = 7; [-1, 1].forEach(s => { g.beginPath(); g.arc(s * 58, -4, 22, 0.25, Math.PI - 0.25); g.stroke(); }); }
    else {
      const open = ph === 'warn' ? 0.35 + Math.abs(Math.sin(now * 9)) * 0.25 : 1, dx = clamp((lookX - x) / 22, -13, 13), dy = clamp((lookY - y) / 60, -4, 11);
      [-1, 1].forEach(s => {
        g.save(); g.beginPath(); g.ellipse(s * 58, -8, 34, 34 * open, 0, 0, TAU); g.fillStyle = ph === 'angry' ? '#ffd9d0' : '#fff7a8'; g.fill(); g.stroke(); g.clip();
        ell(g, s * 58 + dx, -8 + dy, ph === 'angry' ? 7 : 12, 22, C.ink); g.restore();
        if (ph === 'angry') { g.lineWidth = 9; g.beginPath(); g.moveTo(s * 90, -58); g.lineTo(s * 32, -38); g.stroke(); g.lineWidth = 7; }
      });
    }
    g.beginPath(); g.moveTo(-10, 20); g.lineTo(10, 20); g.lineTo(0, 31); g.closePath(); g.fillStyle = '#e8574e'; g.fill();
    g.lineWidth = 5; g.beginPath(); g.moveTo(0, 32); g.quadraticCurveTo(-8, 50, -26, 42); g.moveTo(0, 32); g.quadraticCurveTo(8, 50, 26, 42); g.stroke();
    if (ph === 'angry') { ell(g, 0, 56, 20, 14, '#7d2436'); }
    g.lineWidth = 4; [-1, 1].forEach(s => [0, 1].forEach(i => { g.beginPath(); g.moveTo(s * 76, 32 + i * 16); g.lineTo(s * 142, 24 + i * 26); g.stroke(); }));
    // サンタぼうし
    g.lineWidth = 7; g.beginPath(); g.moveTo(-50, -88); g.quadraticCurveTo(-10, -178, 78, -140); g.quadraticCurveTo(40, -130, 46, -88); g.closePath(); g.fillStyle = '#e8574e'; g.fill(); g.stroke();
    g.beginPath(); g.ellipse(-2, -88, 60, 15, 0, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.stroke(); g.beginPath(); g.arc(82, -136, 16, 0, TAU); g.fill(); g.stroke();
    g.restore();
    [-1, 1].forEach(s => { g.beginPath(); g.ellipse(s * 88, 112, 44, 26, 0, 0, TAU); g.fillStyle = '#fff4e0'; g.fill(); g.stroke(); });
    if (sleep) [0, 1, 2].forEach(i => { const k = (now * 0.45 + i / 3) % 1; g.globalAlpha = Math.sin(k * Math.PI); txt(g, 'z', 140 + k * 70, -50 - k * 90, 30 + k * 26, '#fff', C.ink, 7); });
    g.restore();
  }
  const room = canvas(W, H);
  (function paintRoom() {
    const g = room.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 330); sky.addColorStop(0, '#2d3270'); sky.addColorStop(1, '#4b4b94');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.05)'; for (let x = 0; x < W; x += 80) g.fillRect(x, 0, 40, 300);
    g.fillStyle = '#6d4a44'; g.fillRect(0, 285, W, H); g.fillStyle = '#5c3d3b'; for (let y = 285; y < H; y += 74) g.fillRect(0, y, W, 6);
    // まど
    g.fillStyle = '#e8c9a0'; g.fillRect(34, 104, 150, 150); g.fillStyle = '#141a45'; g.fillRect(46, 116, 126, 126); ell(g, 140, 148, 18, 18, '#ffeeb0');
    ell(g, 78, 250, 62, 26, '#dfe8ff'); g.fillStyle = '#6d4a44'; g.fillStyle = '#e8c9a0'; g.fillRect(104, 116, 10, 126); g.fillRect(28, 242, 162, 16);
    // ツリー
    g.strokeStyle = C.ink; g.lineWidth = 6; g.lineJoin = 'round'; g.fillStyle = '#7a5038'; g.fillRect(602, 264, 28, 34);
    [[0, 62, 270], [0, 50, 218], [0, 36, 170]].forEach(([, w, y]) => { g.beginPath(); g.moveTo(616 - w, y); g.lineTo(616, y - 74); g.lineTo(616 + w, y); g.closePath(); g.fillStyle = '#2f8a72'; g.fill(); g.stroke(); });
    [[592, 254, C.coral], [636, 246, C.gold], [604, 206, '#9fd8ff'], [630, 200, C.coral], [614, 158, C.gold]].forEach(p => ell(g, p[0], p[1], 8, 8, p[2]));
    star(g, 616, 96, 20); g.fillStyle = C.gold; g.stroke(); g.fill();
    g.fillStyle = C.ink; g.beginPath(); g.roundRect ? g.roundRect(RUG.x - 8, RUG.y - 4, RUG.w + 16, RUG.h + 16, 46) : g.rect(RUG.x - 8, RUG.y - 4, RUG.w + 16, RUG.h + 16); g.fill();
  })();

  function meter(g, o) {
    const ok = o.match >= SAFE, r = o.r + 26; g.lineWidth = 12; g.lineCap = 'round';
    g.strokeStyle = 'rgba(26,28,64,.55)'; g.beginPath(); g.arc(o.x, o.y, r, 0, TAU); g.stroke();
    g.lineWidth = 8; g.strokeStyle = ok ? '#8dffb0' : '#ff7a6a'; g.beginPath(); g.arc(o.x, o.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(o.match / SAFE, 0.02, 1)); g.stroke();
    if (ok) txt(g, 'OK!', o.x, o.y - r - 26, 34, '#8dffb0', C.ink, 8);
    else if (o.w.some(w => w >= 0.95) && o.inn < SAFE) txt(g, 'はみだし!', o.x, o.y - r - 26, 34, '#ffb3a8', C.ink, 8);
  }
  function render() {
    const g = ctx; g.setTransform(1, 0, 0, 1, 0, 0);
    if (shake > 0) g.translate(rnd(-14, 14) * shake, rnd(-14, 14) * shake);
    g.drawImage(room, 0, 0);
    const ph = cat.phase, look = ph === 'look' || ph === 'angry';
    drawCat(g, W / 2, 205, 0.86, ph, t, octo.x, octo.y);
    g.drawImage(rug.img, RUG.x, RUG.y);
    if (rugFade > 0 && oldRug) { g.globalAlpha = rugFade; g.drawImage(oldRug.img, RUG.x, RUG.y); g.globalAlpha = 1; }
    snacks.forEach(s => drawSnack(g, s, t));
    drawOcto(g, octo, t);
    // あかり: ねむり=うすぐらい / おきた=ねこの めせん
    if (look) {
      const l = g.createLinearGradient(0, RUG.y, 0, H); l.addColorStop(0, 'rgba(255,247,150,.5)'); l.addColorStop(1, 'rgba(255,247,150,.12)');
      g.fillStyle = l; g.beginPath(); g.moveTo(180, RUG.y); g.lineTo(540, RUG.y); g.lineTo(W + 200, H); g.lineTo(-200, H); g.closePath(); g.fill();
    } else { g.fillStyle = 'rgba(26,28,80,.13)'; g.fillRect(RUG.x, RUG.y, RUG.w, RUG.h); }
    if (cat.paw > 0) {                      // ねこパンチ
      const k = 1 - cat.paw, d = k < 0.12 ? k / 0.12 : k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4, py = lerp(-140, cat.py - 20, d);
      g.strokeStyle = C.ink; g.lineWidth = 8; g.fillStyle = '#f3a95f'; g.beginPath(); g.rect(cat.px - 50, -200, 100, py + 200); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(cat.px, py, 86, 66, 0, 0, TAU); g.fillStyle = '#fff4e0'; g.fill(); g.stroke();
      ell(g, cat.px, py + 14, 28, 20, '#ff9c9c'); [-42, 0, 42].forEach(x => ell(g, cat.px + x, py - 24 + Math.abs(x) * 0.3, 13, 14, '#ff9c9c'));
    }
    if (state === 'play' && (ph === 'warn' || ph === 'look') && octo.stun <= 0) meter(g, octo);
    if (state === 'play' && belly > 0 && ph !== 'warn' && ph !== 'look') txt(g, `${belly}${combo > 1 ? ' ×' + combo : ''}`, octo.x, octo.y - octo.r - 26, 36, C.gold, C.ink, 9);
    parts.forEach(p => { g.globalAlpha = 1 - p.t / p.life; ell(g, p.x, p.y, p.r, p.r, p.col); }); g.globalAlpha = 1;
    floats.forEach(f => { const k = f.t / 1.3; g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; const pop1 = f.t < 0.12 ? 0.6 + f.t / 0.12 * 0.55 : 1.0; txt(g, f.s, f.x, f.y - k * 60, f.size * pop1, f.col, C.ink, 10); }); g.globalAlpha = 1;
    if (ph === 'warn') txt(g, '!?', 520, 150, 78 + Math.sin(t * 30) * 5, C.gold, C.ink, 13);
    if (ph === 'look') { g.strokeStyle = `rgba(255,90,80,${0.35 + 0.65 * Math.min(1, octo.sus)})`; g.lineWidth = 10 + octo.sus * 24; g.strokeRect(0, 0, W, H); }
    if (flash > 0) { g.fillStyle = `rgba(255,235,170,${flash * 0.6})`; g.fillRect(0, 0, W, H); }
    // HUD
    txt(g, Math.round(shown).toLocaleString(), 24, 44, 52, '#fff', C.ink, 10, 'left');
    if (combo > 1) txt(g, `れんぞく ×${combo}`, 26, 88, 28, C.gold, C.ink, 7, 'left');
    for (let i = 0; i < MAX_LIFE; i++) heart(g, 604 + i * 42, 40, i < life);
    const tw = 230, tx = W / 2 - 20 - tw / 2 + 40; g.fillStyle = C.ink; g.fillRect(tx - 5, 26, tw + 10, 28); g.fillStyle = time < 12 ? '#ff8a5c' : C.gold; g.fillRect(tx, 31, tw * time / GAME_TIME, 18);
    txt(g, time > 0 ? `あさまで ${Math.ceil(time)}` : 'さいご!', tx + tw / 2, 40, 24, '#fff', C.ink, 6);
    if (banner.t > 0 && state === 'play') { const k = Math.min(1, banner.t * 4); g.globalAlpha = k; g.fillStyle = 'rgba(26,28,64,.86)'; g.fillRect(0, 352, W, 82); txt(g, banner.s, W / 2, 394, 44, C.cream, null); g.globalAlpha = 1; }
  }
  function heart(g, x, y, on) {
    g.beginPath(); g.moveTo(x, y + 16); g.bezierCurveTo(x - 32, y - 6, x - 12, y - 24, x, y - 8); g.bezierCurveTo(x + 12, y - 24, x + 32, y - 6, x, y + 16);
    g.strokeStyle = C.ink; g.lineWidth = 7; g.stroke(); g.fillStyle = on ? C.coral : '#565a8c'; g.fill();
  }

  // せつめい画面の デモ: うごく → ねこが おきる → とけこむ
  let dRug = null, dOcto = null, dSnack = null;
  function demoFrame(dt) {
    if (!dRug) {
      const sites = [{ x: 130, y: 200, type: 0 }, { x: 390, y: 170, type: 1 }, { x: 640, y: 200, type: 3 }];
      const c = canvas(RUG.w, RUG.h), q = c.getContext('2d');
      sites.forEach((s, i) => { const p = cellPoly(sites, i); q.save(); q.beginPath(); p.forEach(v => q.lineTo(v[0], v[1])); q.closePath(); q.clip(); q.drawImage(PATTERNS[s.type], 0, 0); q.restore(); q.strokeStyle = C.ink; q.lineWidth = 7; q.stroke(); });
      dRug = { sites, img: c }; dOcto = newOcto(150, 500); dSnack = { x: 330, y: 480, kind: 0, t: 1, ph: 0 };
    }
    const T = t % 6, o = dOcto; fat = 0;
    if (T < 2.2) { o.tx = lerp(140, 410, clamp((T - 0.4) / 1.5, 0, 1)); } else if (T > 5) o.tx = lerp(410, 140, clamp(T - 5, 0, 1));
    stepOcto(o, dRug, dt); if (o.x > 285 && dSnack.t) { dSnack.t = 0; o.sq = 1; } if (T > 5.7) dSnack.t = 1;
    const g = dctx; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#4b4b94'; g.fillRect(0, 0, 640, 340); g.save(); g.translate(-20, -290);
    g.drawImage(dRug.img, 0, 0, RUG.w, 300, RUG.x, 400, RUG.w, 300);
    // もようの位置を ラグと そろえるため たこも 同じだけ ずらして かく
    g.translate(0, 80); if (dSnack.t) drawSnack(g, { ...dSnack, y: 460 }, t); o.ty = 460; drawOcto(g, o, t); g.restore();
    const ph = T > 2 && T < 2.7 ? 'warn' : T >= 2.7 && T < 4.6 ? 'look' : 'sleep';
    drawCat(g, 320, 74, 0.46, ph, t, o.x - 20, 260);
    if (ph === 'look') { g.fillStyle = 'rgba(255,247,150,.25)'; g.fillRect(0, 110, 640, 230); txt(g, o.match > SAFE ? 'きえた!' : '…', 520, 60, 42, C.gold, C.ink, 9); }
  }

  // ---------- すすめる ----------
  function getBest() { try { return +localStorage.getItem(BEST_KEY) || 0; } catch (e) { return 0; } }
  function setBest(v) { try { localStorage.setItem(BEST_KEY, v); } catch (e) { /* noop */ } }
  function start() {
    initAudio(); reset(); state = 'play'; intro.classList.add('hidden'); result.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    shareBtn.textContent = 'けっかを コピー';
  }
  const rank = () => score >= 30000 ? 'まぼろしの たこ' : score >= 12000 ? 'かくれんぼ めいじん' : score >= 4000 ? 'つまみぐい じょうず' : score >= 800 ? 'みならい たこ' : 'バレバレ たこ';
  function finish() {
    state = 'over'; shown = score; ptrId = null; if (life > 0) sfx.end(); else sfx.over();
    const best = getBest(), isNew = score > best; if (isNew) setBest(score);
    $('resTitle').textContent = life > 0 ? `あさまで にげきった!\n${rank()}` : `つかまった…\n${rank()}`;
    $('resScore').textContent = score.toLocaleString();
    $('resInfo').textContent = `おかし ${eaten}こ ／ いちどの さいこう +${bestBank.toLocaleString()}`;
    $('resOshii').textContent = isNew && best ? '🎉 じこベスト こうしん!' : !isNew && score < best ? `ベストまで あと ${(best - score).toLocaleString()}てん!`
      : foundN ? 'ふとったら ひろい もようへ にげよう!' : 'もっと たべてから かくれると 大りょう!';
    $('resBest').textContent = `ベスト ${Math.max(best, score).toLocaleString()}`;
    result.classList.remove('hidden');
    setTimeout(() => { if (state === 'over') retryBtn.focus({ preventScroll: true }); }, 500);
  }
  function share() {
    const text = `🐙ピタッとかくれろ!たこのつまみぐい\n${score.toLocaleString()}てん(${rank()})\n🍪${eaten}こ ${'❤️'.repeat(Math.max(0, life))}${'🐾'.repeat(foundN)}`;
    const ok = () => { shareBtn.textContent = 'コピーしたよ!'; };
    const old = () => {
      const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select();
      let done = false; try { done = document.execCommand('copy'); } catch (e) { /* 下で しらせる */ } a.remove();
      if (done) ok(); else shareBtn.textContent = 'コピーできなかった…';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
  }
  startBtn.addEventListener('click', start); retryBtn.addEventListener('click', start); shareBtn.addEventListener('click', share);

  // ---------- 入力(どこを さわっても、ゆびの うごいた分だけ すすむ → たこが ゆびで かくれない) ----------
  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); if (state !== 'play' || ptrId !== null) return;
    initAudio(); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    ptrId = e.pointerId; prev = at(e); octo.tx = octo.x; octo.ty = octo.y;
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId !== ptrId || state !== 'play') return;
    const n = at(e); octo.tx += (n.x - prev.x) * 1.5; octo.ty += (n.y - prev.y) * 1.5; prev = n;
    const dx = octo.tx - octo.x, dy = octo.ty - octo.y, d = Math.hypot(dx, dy), m = 170;   // ゆびを とめたら すぐ とまれるように
    if (d > m) { octo.tx = octo.x + dx / d * m; octo.ty = octo.y + dy / d * m; }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => cv.addEventListener(k, e => { if (e.pointerId === ptrId) { ptrId = null; octo.tx = octo.x; octo.ty = octo.y; } }));
  cv.addEventListener('contextmenu', e => e.preventDefault());
  const keyOf = e => e.key.length === 1 ? e.key.toLowerCase() : e.key;
  window.addEventListener('keydown', e => {
    if (state !== 'play') return;
    const k = keyOf(e);
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(k)) { e.preventDefault(); keys[k] = true; }
  });
  window.addEventListener('keyup', e => { keys[keyOf(e)] = false; });
  window.addEventListener('blur', () => { keys = {}; });

  function loop(ms) {
    const dt = Math.min(0.033, (ms - last) / 1000 || 0); last = ms; t += dt;
    if (state === 'title') demoFrame(dt); else update(dt);
    render(); requestAnimationFrame(loop);
  }
  reset(); requestAnimationFrame(loop);
})();
