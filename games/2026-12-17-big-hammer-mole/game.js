// そだてて!でかハンマーもぐらたたき
// テーマカラー: ink #3a2a4d / orange #f39a3d / leaf #6dbf5a / soil #7a4b2e / cream #fff3d6
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { ink: '#3a2a4d', orange: '#f39a3d', leaf: '#6dbf5a', soil: '#7a4b2e', cream: '#fff3d6',
    leafDark: '#4f9a42', soilDark: '#4a2c1a', pink: '#ff8fa3', gold: '#ffd54a' };
  const GAME_TIME = 60;
  const FIELD_TOP = 250, FIELD_BOTTOM = 1150;
  const HOLE_RX = 62, HOLE_RY = 24;
  // ハンマーのレベル(コンボで成長)
  const LEVELS = [
    { combo: 0, r: 70, name: 'ちびハンマー' },
    { combo: 3, r: 112, name: 'ふつうハンマー' },
    { combo: 8, r: 160, name: 'でかハンマー' },
    { combo: 15, r: 215, name: 'ギガハンマー' },
  ];

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const intro = document.getElementById('intro');
  const result = document.getElementById('result');
  const startBtn = document.getElementById('startBtn');
  const retryBtn = document.getElementById('retryBtn');
  const shareBtn = document.getElementById('shareBtn');

  // ---------- サウンド ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type = 'square', vol = 0.15, slideTo = 0, delay = 0) {
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol = 0.2, delay = 0) {
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    s.buffer = buf; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start(ac.currentTime + delay);
  }
  const sfx = {
    pop() { tone(500, 0.08, 'sine', 0.06, 900); },
    bonk(n, combo) {
      const base = 300 + Math.min(combo, 30) * 18;
      noise(0.12, 0.25 + Math.min(n, 5) * 0.05);
      tone(base, 0.12, 'square', 0.12, base * 0.6);
      for (let i = 1; i < n; i++) tone(base * (1 + i * 0.25), 0.1, 'triangle', 0.1, 0, i * 0.06);
    },
    whiff() { tone(260, 0.25, 'sawtooth', 0.08, 90); noise(0.15, 0.08); },
    levelUp() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'square', 0.09, 0, i * 0.07)); },
    gold() { [880, 1175, 1568].forEach((f, i) => tone(f, 0.15, 'triangle', 0.12, 0, i * 0.05)); },
    tick() { tone(1200, 0.05, 'square', 0.05); },
    end() { [784, 659, 523, 392].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, 0, i * 0.12)); },
  };

  // ---------- 状態 ----------
  let holes = [], moles = [], parts = [], floats = [], rings = [], swings = [];
  let state = 'intro';
  let score = 0, shownScore = 0, combo = 0, bestCombo = 0, maxAtOnce = 0, timeLeft = GAME_TIME;
  let level = 0, spawnTimer = 0, shake = 0, lastTick = 0, levelFlash = 0, elapsed = 0;
  let hover = null, totalHits = 0, whiffs = 0;
  let bestScore = 0;
  try { bestScore = +localStorage.getItem('bigHammerMoleBest') || 0; } catch (e) { bestScore = 0; }

  function makeHoles() {
    const pts = [];
    let tries = 0;
    while (pts.length < 11 && tries < 4000) {
      tries++;
      const x = 90 + Math.random() * (W - 180);
      const y = FIELD_TOP + 70 + Math.random() * (FIELD_BOTTOM - FIELD_TOP - 110);
      if (pts.every(p => Math.hypot(p.x - x, (p.y - y) * 1.15) > 175)) pts.push({ x, y });
    }
    pts.sort((a, b) => a.y - b.y);
    return pts.map(p => ({ x: p.x, y: p.y, mole: null }));
  }

  function hammerR() { return LEVELS[level].r; }
  function levelFor(c) { let l = 0; LEVELS.forEach((L, i) => { if (c >= L.combo) l = i; }); return l; }

  function reset() {
    holes = makeHoles();
    moles = []; parts = []; floats = []; rings = []; swings = [];
    score = 0; shownScore = 0; combo = 0; bestCombo = 0; maxAtOnce = 0; totalHits = 0; whiffs = 0;
    timeLeft = GAME_TIME; level = 0; spawnTimer = 0.6; shake = 0; levelFlash = 0; elapsed = 0;
    lastTick = Math.ceil(GAME_TIME);
  }

  // ---------- もぐら ----------
  function spawnMole(hole, delay, gold) {
    if (hole.mole) return;
    const stay = Math.max(0.95, 1.75 - elapsed * 0.014);
    const m = { hole, t: -delay, phase: 'wait', stay, gold, rise: 0, hitT: 0, blink: Math.random() * 3 };
    hole.mole = m; moles.push(m);
  }
  function spawnGroup() {
    const free = holes.filter(h => !h.mole);
    if (!free.length) return;
    let size = 1;
    if (elapsed > 12) size = 1 + (Math.random() < 0.6 ? 1 : 0);
    if (elapsed > 28) size = 2 + (Math.random() < 0.5 ? 1 : 0);
    if (elapsed > 44) size = 2 + Math.floor(Math.random() * 3);
    const seed = free[Math.floor(Math.random() * free.length)];
    const near = free.slice().sort((a, b) => Math.hypot(a.x - seed.x, a.y - seed.y) - Math.hypot(b.x - seed.x, b.y - seed.y));
    for (let i = 0; i < Math.min(size, near.length); i++) {
      spawnMole(near[i], i === 0 ? 0 : 0.12 + i * 0.16 + Math.random() * 0.12, Math.random() < 0.06);
    }
  }
  function updateMole(m, dt) {
    m.t += dt; m.blink += dt;
    if (m.phase === 'wait') { if (m.t >= 0) { m.phase = 'rise'; m.t = 0; if (state === 'play') sfx.pop(); } return; }
    if (m.phase === 'rise') { m.rise = Math.min(1, m.t / 0.14); if (m.t >= 0.14) { m.phase = 'up'; m.t = 0; } }
    else if (m.phase === 'up') { m.rise = 1; if (m.t >= m.stay) { m.phase = 'hide'; m.t = 0; } }
    else if (m.phase === 'hide') { m.rise = Math.max(0, 1 - m.t / 0.18); if (m.t >= 0.18) m.dead = true; }
    else if (m.phase === 'hit') { m.rise = m.t < 0.45 ? 0.75 : Math.max(0, 0.75 - (m.t - 0.45) / 0.2); if (m.t >= 0.65) m.dead = true; }
  }
  function moleHead(m) { return { x: m.hole.x, y: m.hole.y - 58 * m.rise }; }

  // ---------- 入力 ----------
  function toGame(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (state !== 'play') return;
    const p = toGame(e);
    swing(p.x, p.y);
  });
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') hover = toGame(e); });
  cv.addEventListener('pointerleave', () => { hover = null; });

  function swing(x, y) {
    const R = hammerR();
    swings.push({ x, y, t: 0, r: R });
    const hit = moles.filter(m => (m.phase === 'rise' || m.phase === 'up') && m.rise > 0.25 &&
      Math.hypot(m.hole.x - x, m.hole.y - 45 - y) <= R + 34);
    if (!hit.length) {
      whiffs++;
      const had = combo;
      combo = 0;
      const oldLv = level; level = 0;
      sfx.whiff();
      rings.push({ x, y, t: 0, r: R, color: 'rgba(255,255,255,.7)' });
      floats.push({ x, y: y - 30, t: 0, text: oldLv > 0 ? 'からぶり… ちっちゃくなった' : 'スカッ', size: oldLv > 0 ? 34 : 40, color: C.cream });
      if (had >= 3) shake = Math.max(shake, 6);
      return;
    }
    let n = 0, golds = 0;
    hit.forEach(m => {
      m.phase = 'hit'; m.t = 0;
      n += m.gold ? 3 : 1; if (m.gold) golds++;
      const hd = moleHead(m);
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2, s = 150 + Math.random() * 350;
        parts.push({ x: hd.x, y: hd.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 250, t: 0, life: 0.6 + Math.random() * 0.4,
          kind: i % 3 === 0 ? 'star' : 'dirt', color: m.gold ? C.gold : (i % 2 ? C.soil : C.orange) });
      }
    });
    const count = hit.length;
    totalHits += count;
    combo += count;
    bestCombo = Math.max(bestCombo, combo);
    maxAtOnce = Math.max(maxAtOnce, count);
    const mult = level + 1;
    const pts = 10 * n * n * mult;
    score += pts;
    sfx.bonk(count, combo);
    if (golds) sfx.gold();
    shake = Math.max(shake, 4 + count * 4);
    rings.push({ x, y, t: 0, r: R, color: count >= 2 ? C.gold : C.cream });
    let label = '+' + pts;
    if (count >= 2) label = count + 'ひき まとめて! +' + pts;
    floats.push({ x, y: y - 50, t: 0, text: label, size: 40 + Math.min(count, 5) * 8, color: count >= 2 ? C.gold : C.cream });
    const nl = levelFor(combo);
    if (nl > level) {
      level = nl; levelFlash = 1.2; sfx.levelUp();
      floats.push({ x: W / 2, y: 560, t: 0, text: LEVELS[level].name + '!', size: 64, color: C.orange, big: true });
    }
  }

  // ---------- ループ ----------
  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    update(dt); draw();
    requestAnimationFrame(loop);
  }
  function update(dt) {
    if (state === 'play') {
      elapsed += dt;
      timeLeft -= dt;
      const sec = Math.ceil(timeLeft);
      if (sec < lastTick) { lastTick = sec; if (sec <= 5 && sec > 0) sfx.tick(); }
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnGroup();
        let iv = Math.max(0.5, 1.05 - elapsed * 0.009);
        if (timeLeft < 10) iv *= 0.75;
        spawnTimer = iv * (0.8 + Math.random() * 0.4);
      }
      if (timeLeft <= 0) { timeLeft = 0; finish(); }
    }
    moles.forEach(m => updateMole(m, dt));
    moles = moles.filter(m => { if (m.dead) { m.hole.mole = null; return false; } return true; });
    parts.forEach(p => { p.t += dt; p.vy += 1100 * dt; p.x += p.vx * dt; p.y += p.vy * dt; });
    parts = parts.filter(p => p.t < p.life);
    floats.forEach(f => f.t += dt); floats = floats.filter(f => f.t < (f.big ? 1.3 : 0.9));
    rings.forEach(r => r.t += dt); rings = rings.filter(r => r.t < 0.35);
    swings.forEach(s => s.t += dt); swings = swings.filter(s => s.t < 0.28);
    shake = Math.max(0, shake - dt * 40);
    levelFlash = Math.max(0, levelFlash - dt);
    if (shownScore < score) shownScore = Math.min(score, shownScore + Math.max(3, (score - shownScore) * 10 * dt));
  }

  // ---------- 描画 ----------
  function drawBackground(c) {
    const sky = c.createLinearGradient(0, 0, 0, FIELD_TOP);
    sky.addColorStop(0, '#5b4278'); sky.addColorStop(0.55, C.orange); sky.addColorStop(1, '#ffd9a0');
    c.fillStyle = sky; c.fillRect(0, 0, W, FIELD_TOP + 10);
    // 遠くの山
    c.fillStyle = '#8a6a9a';
    c.beginPath(); c.moveTo(0, FIELD_TOP);
    for (let x = 0; x <= W; x += 40) c.lineTo(x, FIELD_TOP - 50 - Math.sin(x * 0.012) * 30 - Math.sin(x * 0.03) * 12);
    c.lineTo(W, FIELD_TOP); c.fill();
    // 中景の木
    for (let i = 0; i < 7; i++) {
      const x = 50 + i * 105, y = FIELD_TOP - 8;
      c.fillStyle = C.soilDark; c.fillRect(x - 5, y - 30, 10, 30);
      c.fillStyle = C.leafDark; c.beginPath(); c.arc(x, y - 42, 26 + (i % 3) * 5, 0, Math.PI * 2); c.fill();
    }
    // 畑
    const g = c.createLinearGradient(0, FIELD_TOP, 0, H);
    g.addColorStop(0, '#7fcf68'); g.addColorStop(1, C.leafDark);
    c.fillStyle = g; c.fillRect(0, FIELD_TOP, W, H - FIELD_TOP);
    c.strokeStyle = 'rgba(58,42,77,.08)'; c.lineWidth = 14;
    for (let y = FIELD_TOP + 40; y < H; y += 70) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y + 10); c.stroke(); }
    // 草の房
    c.fillStyle = '#5aad4a';
    for (let i = 0; i < 26; i++) {
      const x = (i * 137) % W, y = FIELD_TOP + 30 + ((i * 271) % (H - FIELD_TOP - 40));
      c.beginPath(); c.moveTo(x - 8, y); c.lineTo(x - 3, y - 16); c.lineTo(x, y); c.lineTo(x + 4, y - 20); c.lineTo(x + 8, y); c.fill();
    }
  }

  function drawHoleBack(c, h) {
    c.fillStyle = C.soil;
    c.beginPath(); c.ellipse(h.x, h.y + 4, HOLE_RX + 12, HOLE_RY + 10, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#26160e';
    c.beginPath(); c.ellipse(h.x, h.y, HOLE_RX, HOLE_RY, 0, 0, Math.PI * 2); c.fill();
  }
  function drawHoleFront(c, h) {
    c.fillStyle = C.soil;
    c.beginPath(); c.ellipse(h.x, h.y, HOLE_RX + 12, HOLE_RY + 10, 0, 0, Math.PI); c.ellipse(h.x, h.y, HOLE_RX, HOLE_RY, 0, Math.PI, 0, true); c.fill();
    c.fillStyle = '#9a6640';
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.arc(h.x + i * 26, h.y + HOLE_RY + 4 - Math.abs(i) * 3, 6, 0, Math.PI * 2); c.fill(); }
  }

  // もぐら「ポコ」: ヘルメットをかぶった ほりほり作業員
  function drawMole(c, x, baseY, rise, phase, t, gold, blink) {
    if (rise <= 0) return;
    const yTop = baseY - 105 * rise;
    let sx = 1, sy = 1;
    if (phase === 'rise') { sx = 0.9; sy = 1.12; }
    if (phase === 'hit') { const k = Math.max(0, 1 - t / 0.2); sx = 1 + 0.35 * k + 0.1; sy = 1 - 0.35 * k - 0.1; }
    c.save();
    c.beginPath(); c.rect(x - 110, baseY - 260, 220, 260); c.clip();
    c.translate(x, yTop + 60);
    c.scale(sx, sy);
    const body = gold ? C.gold : '#9b6b52', belly = gold ? '#fff1a8' : '#e8c1a0';
    // からだ
    c.fillStyle = body; c.strokeStyle = C.ink; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-50, 90); c.lineTo(-50, -5); c.arc(0, -5, 50, Math.PI, 0); c.lineTo(50, 90); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = belly; c.beginPath(); c.ellipse(0, 40, 30, 38, 0, 0, Math.PI * 2); c.fill();
    // 手(つめ)
    c.fillStyle = C.pink;
    [-1, 1].forEach(s => { c.beginPath(); c.ellipse(s * 40, 40, 14, 11, s * 0.4, 0, Math.PI * 2); c.fill(); c.stroke(); });
    // ヘルメット
    c.fillStyle = gold ? '#fff' : C.orange;
    c.beginPath(); c.arc(0, -22, 46, Math.PI * 1.05, Math.PI * 1.95); c.closePath(); c.fill(); c.stroke();
    c.fillRect(-52, -30, 104, 9); c.strokeRect(-52, -30, 104, 9);
    c.fillStyle = gold ? C.gold : C.cream; c.beginPath(); c.arc(0, -52, 9, 0, Math.PI * 2); c.fill(); c.stroke();
    if (gold) { // かんむりのキラ
      c.fillStyle = '#fff';
      [[-30, -60], [32, -54]].forEach(([px, py]) => { c.beginPath(); c.moveTo(px, py - 10); c.lineTo(px + 3, py); c.lineTo(px, py + 10); c.lineTo(px - 3, py); c.fill(); });
    }
    // かお
    if (phase === 'hit') {
      c.strokeStyle = C.ink; c.lineWidth = 4;
      [-18, 18].forEach(ex => { c.beginPath(); c.moveTo(ex - 7, -6); c.lineTo(ex + 7, 6); c.moveTo(ex + 7, -6); c.lineTo(ex - 7, 6); c.stroke(); });
      // ぐるぐる星
      c.fillStyle = C.gold;
      for (let i = 0; i < 3; i++) {
        const a = t * 8 + i * 2.1;
        c.beginPath(); c.arc(Math.cos(a) * 40, -70 + Math.sin(a) * 10, 7, 0, Math.PI * 2); c.fill();
      }
    } else {
      const closed = (blink % 2.6) < 0.12;
      [-18, 18].forEach(ex => {
        if (closed) { c.strokeStyle = C.ink; c.lineWidth = 4; c.beginPath(); c.moveTo(ex - 7, 0); c.lineTo(ex + 7, 0); c.stroke(); }
        else {
          c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, 0, 10, 0, Math.PI * 2); c.fill();
          c.fillStyle = C.ink; c.beginPath(); c.arc(ex + 2, 1, 5.5, 0, Math.PI * 2); c.fill();
        }
      });
    }
    c.fillStyle = C.pink; c.strokeStyle = C.ink; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 18, 13, 10, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,143,163,.5)';
    c.beginPath(); c.arc(-32, 18, 7, 0, Math.PI * 2); c.arc(32, 18, 7, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawHammer(c, x, y, R, t) {
    // ふりおろし: 0→0.1で振り下ろし、その後もどる
    const k = t < 0.08 ? t / 0.08 : Math.max(0, 1 - (t - 0.08) / 0.2);
    const ang = -0.9 + 0.9 * k;
    const s = R / 110;
    c.save();
    c.translate(x + 40 * s, y + 10 * s);
    c.rotate(ang);
    c.scale(s, s);
    c.globalAlpha = Math.min(1, 1.5 - t * 3);
    c.fillStyle = '#c98b4e'; c.strokeStyle = C.ink; c.lineWidth = 6;
    c.fillRect(-8, -10, 16, 140); c.strokeRect(-8, -10, 16, 140);
    c.fillStyle = C.orange;
    c.beginPath(); c.roundRect(-85, -60, 110, 70, 18); c.fill(); c.stroke();
    c.fillStyle = C.cream; c.beginPath(); c.roundRect(-92, -55, 18, 60, 6); c.fill(); c.stroke();
    c.restore();
  }

  function drawHUD(c) {
    c.fillStyle = 'rgba(58,42,77,.78)';
    c.beginPath(); c.roundRect(16, 14, W - 32, 112, 22); c.fill();
    c.fillStyle = C.cream; c.font = '900 52px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(Math.floor(shownScore).toLocaleString(), 40, 58);
    c.font = '700 22px system-ui, sans-serif'; c.fillStyle = '#d9c8e8';
    c.fillText('とくてん', 42, 102);
    // タイマー
    c.textAlign = 'right'; c.font = '900 44px system-ui, sans-serif';
    c.fillStyle = timeLeft <= 10 ? C.orange : C.cream;
    c.fillText(Math.ceil(timeLeft) + 'びょう', W - 40, 58);
    c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(W - 260, 92, 220, 14);
    c.fillStyle = timeLeft <= 10 ? C.orange : C.leaf; c.fillRect(W - 260, 92, 220 * timeLeft / GAME_TIME, 14);
    // ハンマーゲージ
    const bx = 24, by = 140;
    c.fillStyle = 'rgba(58,42,77,.6)'; c.beginPath(); c.roundRect(bx, by, W - 48, 74, 20); c.fill();
    const glow = levelFlash > 0 ? Math.sin(levelFlash * 20) * 0.5 + 0.5 : 0;
    c.fillStyle = glow > 0.5 ? C.gold : C.cream;
    c.font = '900 28px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillText('🔨 ' + LEVELS[level].name + '  ×' + (level + 1), bx + 18, by + 26);
    c.font = '700 22px system-ui, sans-serif'; c.fillStyle = '#d9c8e8';
    const next = LEVELS[level + 1];
    c.fillText(next ? 'つぎまで あと ' + (next.combo - combo) + 'ひき' : 'さいだいサイズ!', bx + 18, by + 56);
    c.textAlign = 'right'; c.fillStyle = combo >= 3 ? C.orange : C.cream; c.font = '900 34px system-ui, sans-serif';
    c.fillText(combo + ' コンボ', W - 44, by + 38);
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
    drawBackground(ctx);
    holes.forEach(h => {
      drawHoleBack(ctx, h);
      const m = h.mole;
      if (m && m.phase !== 'wait') drawMole(ctx, h.x, h.y, m.rise, m.phase, m.t, m.gold, m.blink);
      drawHoleFront(ctx, h);
    });
    // ねらいの輪(マウス)
    if (hover && state === 'play') {
      ctx.strokeStyle = 'rgba(255,243,214,.55)'; ctx.lineWidth = 4; ctx.setLineDash([12, 10]);
      ctx.beginPath(); ctx.arc(hover.x, hover.y, hammerR(), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    rings.forEach(r => {
      const k = r.t / 0.35;
      ctx.strokeStyle = r.color; ctx.globalAlpha = 1 - k; ctx.lineWidth = 10 * (1 - k) + 2;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * (0.6 + k * 0.5), r.r * (0.6 + k * 0.5) * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    swings.forEach(s => drawHammer(ctx, s.x, s.y, s.r, s.t));
    parts.forEach(p => {
      ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color;
      if (p.kind === 'star') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.t * 8); ctx.beginPath();
        for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, rr = i % 2 ? 5 : 12; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.fill(); ctx.restore();
      } else { ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    });
    floats.forEach(f => {
      const life = f.big ? 1.3 : 0.9, k = f.t / life;
      const pop = f.t < 0.12 ? 0.6 + f.t / 0.12 * 0.6 : 1.2 - Math.min(0.2, (f.t - 0.12));
      ctx.save(); ctx.translate(Math.max(160, Math.min(W - 160, f.x)), f.y - k * 70); ctx.scale(pop, pop);
      ctx.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
      ctx.font = '900 ' + f.size + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 9; ctx.strokeStyle = C.ink; ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      ctx.restore();
    });
    ctx.restore();
    drawHUD(ctx);
    if (state === 'play' && elapsed < 3) {
      ctx.globalAlpha = Math.min(1, 3 - elapsed);
      ctx.font = '900 40px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 8;
      ctx.strokeStyle = C.ink; ctx.strokeText('もぐらを タップ!', W / 2, 640);
      ctx.fillStyle = C.cream; ctx.fillText('もぐらを タップ!', W / 2, 640);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- 説明画面のデモ ----------
  const demo = document.getElementById('demo');
  const dctx = demo.getContext('2d');
  function drawDemo(now) {
    if (state !== 'intro') return;
    const t = now / 1000;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = dctx.createLinearGradient(0, 0, 0, 260);
    g.addColorStop(0, '#ffd9a0'); g.addColorStop(0.3, '#7fcf68'); g.addColorStop(1, C.leafDark);
    dctx.fillStyle = g; dctx.fillRect(0, 0, 640, 260);
    const cyc = t % 3;
    const pos = [[180, 200], [320, 180], [460, 200]];
    const R = cyc < 1.5 ? 70 : 160;
    pos.forEach(([x, y], i) => {
      const h = { x, y };
      drawHoleBack(dctx, h);
      const up = (cyc > 0.2 + i * 0.1 && cyc < 1.2) || (cyc > 1.7 + i * 0.1 && cyc < 2.4);
      const hitPhase = (cyc >= 2.4 && cyc < 2.9);
      if (up) drawMole(dctx, x, y, 0.95, 'up', 0, i === 1 && cyc > 1.5, t * 2 + i);
      else if (hitPhase) drawMole(dctx, x, y, 0.75, 'hit', cyc - 2.4, i === 1, 0);
      drawHoleFront(dctx, h);
    });
    dctx.strokeStyle = cyc < 1.5 ? C.cream : C.gold; dctx.lineWidth = 5; dctx.setLineDash([12, 10]);
    dctx.beginPath(); dctx.ellipse(320, 150, R * 1.15, R * 0.75, 0, 0, Math.PI * 2); dctx.stroke(); dctx.setLineDash([]);
    dctx.font = '900 30px system-ui, sans-serif'; dctx.textAlign = 'center'; dctx.lineWidth = 7; dctx.strokeStyle = C.ink;
    const label = cyc < 1.5 ? 'ちびハンマー…' : 'でかハンマーで まとめてドカン!';
    dctx.strokeText(label, 320, 36); dctx.fillStyle = cyc < 1.5 ? C.cream : C.gold; dctx.fillText(label, 320, 36);
    requestAnimationFrame(drawDemo);
  }
  requestAnimationFrame(drawDemo);

  // ---------- 開始・終了 ----------
  function start() {
    initAudio();
    reset();
    intro.classList.add('hidden'); result.classList.add('hidden');
    state = 'play';
  }
  function finish() {
    state = 'over';
    sfx.end();
    moles.forEach(m => { if (m.phase !== 'hit') { m.phase = 'hide'; m.t = 0; } });
    const isBest = score > bestScore;
    const prevBest = bestScore;
    if (isBest) { bestScore = score; try { localStorage.setItem('bigHammerMoleBest', String(score)); } catch (e) { /* noop */ } }
    setTimeout(() => {
      document.getElementById('resTitle').textContent = isBest && score > 0 ? '🎉 ハイスコア!' : 'タイムアップ!';
      document.getElementById('resScore').textContent = score.toLocaleString() + ' てん';
      document.getElementById('resInfo').textContent =
        `🔨 さいだい ${bestCombo} コンボ ／ いちどに ${maxAtOnce} ひき ／ からぶり ${whiffs} かい`;
      let oshii = '';
      if (!isBest && prevBest > 0 && score >= prevBest * 0.8) oshii = `ベストまで あと ${(prevBest - score).toLocaleString()} てん!`;
      else if (bestCombo < 8) oshii = '8コンボで「でかハンマー」に なるよ!';
      else if (maxAtOnce < 3) oshii = 'もぐらが あつまるまで まって、まとめて たたこう!';
      else if (whiffs >= 5) oshii = 'からぶりを へらせば ハンマーが そだつ!';
      document.getElementById('resOshii').textContent = oshii;
      document.getElementById('resBest').textContent = 'ベスト: ' + bestScore.toLocaleString() + ' てん';
      shareBtn.textContent = 'けっかを コピー';
      result.classList.remove('hidden');
    }, 900);
  }
  function shareText() {
    const hammers = '🔨'.repeat(Math.min(4, levelFor(bestCombo) + 1));
    return `そだてて!でかハンマーもぐらたたき\n${score.toLocaleString()}てん ${hammers}\nさいだい${bestCombo}コンボ / いちどに${maxAtOnce}ひき`;
  }
  startBtn.addEventListener('click', start);
  retryBtn.addEventListener('click', start);
  shareBtn.addEventListener('click', () => {
    const txt = shareText();
    const done = () => { shareBtn.textContent = 'コピーしたよ!'; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallback(txt, done));
      else fallback(txt, done);
    } catch (e) { fallback(txt, done); }
  });
  function fallback(txt, done) {
    const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* noop */ }
    ta.remove();
  }
  window.addEventListener('keydown', e => {
    if ((e.code === 'Space' || e.code === 'Enter') && state !== 'play') {
      if (state === 'intro' || !result.classList.contains('hidden')) { e.preventDefault(); start(); }
    }
  });

  reset();
  state = 'intro';
  requestAnimationFrame(loop);
})();
