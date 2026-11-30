// いろをぬってともせ!オーナメントピンボール
(() => {
  'use strict';
  const W = 360, H = 640;
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  // ---------- 色 ----------
  const COL = {
    r: { fill: '#ff4d5e', sym: '♥', name: 'あか' },
    b: { fill: '#4da6ff', sym: '❄', name: 'あお' },
    y: { fill: '#ffd23f', sym: '★', name: 'きいろ' },
    w: { fill: '#e8eef8', sym: '', name: 'しろ' },
  };

  // ---------- 盤面 ----------
  const R = 8; // ボール半径
  const WALLS = [
    [12, 470, 12, 70], [12, 70, 70, 14], [70, 14, 290, 14], [290, 14, 348, 70], [348, 70, 348, 470],
    [12, 470, 110, 556], [348, 470, 250, 556],
  ];
  const BUMPERS = [
    { x: 62, y: 150, r: 16, flash: 0 },
    { x: 298, y: 150, r: 16, flash: 0 },
  ];
  const STAR = { x: 180, y: 90, r: 15 };
  const POS = [
    [180, 170],
    [150, 230], [210, 230],
    [120, 290], [180, 290], [240, 290],
    [95, 350], [145, 350], [215, 350], [265, 350],
    [110, 410], [180, 410], [250, 410],
  ];
  const STAGES = [
    { name: 'ステージ 1', tip: 'おなじ色のボールで かざりをたたこう!',
      orn: [[0, 'r'], [1, 'b'], [2, 'r'], [3, 'b'], [5, 'r'], [7, 'b'], [8, 'r']],
      pools: ['r', 'b'], unlight: false, move: false },
    { name: 'ステージ 2', tip: 'ちゅうい!ちがう色でたたくと ついたかざりがきえる',
      orn: [[0, 'y'], [1, 'r'], [2, 'b'], [3, 'b'], [4, 'y'], [5, 'r'], [6, 'r'], [9, 'b'], [10, 'y'], [12, 'y']],
      pools: ['r', 'b', 'y'], unlight: true, move: false },
    { name: 'ステージ 3', tip: 'ペンキだまりが うごきだす!',
      orn: [[0, 'y'], [1, 'b'], [2, 'r'], [3, 'r'], [4, 'y'], [5, 'b'], [6, 'b'], [7, 'y'], [8, 'r'], [9, 'y'], [10, 'r'], [11, 'b'], [12, 'y']],
      pools: ['r', 'b', 'y'], unlight: true, move: true },
  ];
  const POOL_BASE = { r: [52, 300], b: [308, 300], y: [180, 480] };
  const POOL_R = 20;

  // フリッパー
  const FL = 60, FR = 7;
  const flippers = [
    { px: 112, py: 560, s: 1, a: 0.52, w: 0, held: false },
    { px: 248, py: 560, s: -1, a: 0.52, w: 0, held: false },
  ];
  const A_REST = 0.52, A_UP = -0.5;

  // ---------- 状態 ----------
  let state = 'title';
  let stageIdx = 0, balls = 3, score = 0, combo = 0, lit = 0;
  let ornaments = [], pools = [];
  let ball = null, ballAge = 0, saveUsed = false;
  let timer = 0, banner = '', bannerSub = '', bannerT = 0;
  let floats = [], parts = [], trail = [];
  let tGlobal = 0, starHot = false;
  let stuckT = 0, stuckX = 0, stuckY = 0;
  const snow = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 10 + Math.random() * 20, r: 1 + Math.random() * 1.6 }));

  // ---------- サウンド ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function beep(f, d, type = 'sine', v = 0.12, f2) {
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
  }
  const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319];
  const sfx = {
    flip: () => beep(180, 0.05, 'square', 0.05),
    bump: () => beep(300, 0.09, 'square', 0.08, 600),
    paint: () => beep(420, 0.15, 'triangle', 0.1, 840),
    light: (n) => { beep(NOTES[n % 8], 0.25, 'sine', 0.14); beep(NOTES[n % 8] * 2, 0.2, 'triangle', 0.05); },
    dull: () => beep(140, 0.08, 'triangle', 0.08),
    off: () => beep(400, 0.3, 'sawtooth', 0.07, 120),
    lose: () => beep(300, 0.5, 'sawtooth', 0.08, 80),
    star: () => [0, 0.1, 0.2, 0.3].forEach((d, i) => setTimeout(() => beep(NOTES[i * 2 % 8] * 1.0, 0.3, 'sine', 0.13), d * 1000)),
  };

  // ---------- 入力 ----------
  const keys = { L: false, R: false };
  const ptrs = new Map();
  const btn = { L: false, R: false };
  function setHeld() {
    let l = keys.L || btn.L, r = keys.R || btn.R;
    for (const side of ptrs.values()) { if (side === 'L') l = true; else r = true; }
    if (l && !flippers[0].held && state === 'play') sfx.flip();
    if (r && !flippers[1].held && state === 'play') sfx.flip();
    flippers[0].held = l; flippers[1].held = r;
    document.getElementById('btnL').classList.toggle('on', l);
    document.getElementById('btnR').classList.toggle('on', r);
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'z' || k === 'Z') keys.L = true;
    else if (k === 'ArrowRight' || k === '/' || k === 'm' || k === 'M') keys.R = true;
    else if (k === ' ') { keys.L = keys.R = true; }
    else return;
    e.preventDefault(); setHeld();
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'z' || k === 'Z') keys.L = false;
    else if (k === 'ArrowRight' || k === '/' || k === 'm' || k === 'M') keys.R = false;
    else if (k === ' ') { keys.L = keys.R = false; }
    else return;
    e.preventDefault(); setHeld();
  });
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const rc = cv.getBoundingClientRect();
    ptrs.set(e.pointerId, (e.clientX - rc.left) < rc.width / 2 ? 'L' : 'R');
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    setHeld();
  });
  const ptrEnd = (e) => { ptrs.delete(e.pointerId); setHeld(); };
  cv.addEventListener('pointerup', ptrEnd);
  cv.addEventListener('pointercancel', ptrEnd);
  for (const side of ['L', 'R']) {
    const el = document.getElementById('btn' + side);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); btn[side] = true; try { el.setPointerCapture(e.pointerId); } catch (_) {} setHeld(); });
    const up = () => { btn[side] = false; setHeld(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  window.addEventListener('blur', () => { keys.L = keys.R = btn.L = btn.R = false; ptrs.clear(); setHeld(); });

  // ---------- 進行 ----------
  const $ = (id) => document.getElementById(id);
  function hud() {
    $('hudStage').textContent = STAGES[stageIdx].name;
    $('hudBalls').textContent = 'ボール ' + (balls > 0 ? '●'.repeat(Math.min(balls, 6)) : '-');
    $('hudScore').textContent = score + 'てん';
  }
  function loadStage(i) {
    stageIdx = i;
    const st = STAGES[i];
    ornaments = st.orn.map(([p, c]) => ({ x: POS[p][0], y: POS[p][1], r: 12, c, lit: false, cd: 0, pop: 0 }));
    pools = st.pools.map((c) => ({ c, x: POOL_BASE[c][0], y: POOL_BASE[c][1] }));
    lit = 0; starHot = false; ball = null;
    state = 'intro'; timer = 2.2;
    banner = st.name; bannerSub = st.tip; bannerT = 2.2;
    hud();
  }
  function newGame() {
    initAudio();
    score = 0; balls = 3; combo = 0;
    floats = []; parts = []; trail = [];
    $('startOv').classList.add('hidden');
    $('endOv').classList.add('hidden');
    loadStage(0);
  }
  function spawnBall() {
    const left = Math.random() < 0.5;
    const x = left ? 115 + Math.random() * 30 : 215 + Math.random() * 30;
    // はじめは、まだついていないかざりの色にそまって出てくる
    const need = ornaments.filter((o) => !o.lit).map((o) => o.c);
    const c0 = need.length ? need[Math.floor(Math.random() * need.length)] : 'w';
    ball = { x, y: 34, vx: (left ? -1 : 1) * (40 + Math.random() * 60), vy: 0, c: c0 };
    ballAge = 0; saveUsed = false; combo = 0; trail = [];
    stuckT = 0; stuckX = ball.x; stuckY = ball.y;
    state = 'play';
  }
  function addFloat(x, y, text, color = '#fff') { floats.push({ x, y, text, color, t: 1.1 }); }
  function burst(x, y, color, n = 12) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 160;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.6 + Math.random() * 0.3, c: color });
    }
  }
  function loseBall() {
    if (ballAge < 6 && !saveUsed) {
      addFloat(180, 520, 'セーフ!もういっかい', '#7fffb0');
      sfx.paint();
      const c = ball.c;
      spawnBall(); ball.c = c; saveUsed = true;
      return;
    }
    sfx.lose();
    balls--; ball = null; hud();
    if (balls <= 0) { endGame(false); return; }
    state = 'intro'; timer = 1.4; banner = 'のこりボール ' + balls; bannerSub = ''; bannerT = 1.4;
  }
  function clearStage() {
    sfx.star();
    const bonus = 1000 + 300 * stageIdx;
    score += bonus; hud();
    burst(STAR.x, STAR.y, '#ffd23f', 40);
    addFloat(STAR.x, STAR.y + 30, '+' + bonus, '#ffd23f');
    ball = null;
    if (stageIdx >= STAGES.length - 1) {
      state = 'clear'; timer = 1.6;
      banner = '🎄 ツリーかんせい!'; bannerSub = ''; bannerT = 1.6;
      return;
    }
    balls++;
    state = 'clear'; timer = 2.0;
    banner = 'ステージクリア!'; bannerSub = 'ボール +1'; bannerT = 2.0;
  }
  function endGame(win) {
    state = 'over';
    let rank;
    if (win) {
      score += balls * 500;
      rank = score >= 9000 ? 'S' : score >= 7000 ? 'A' : 'B';
    } else rank = 'C';
    hud();
    $('endTitle').textContent = win ? '🎄 メリークリスマス!' : 'ゲームオーバー';
    $('endScore').textContent = score + 'てん';
    $('endMsg').innerHTML = win
      ? `3ステージぜんぶのツリーをかがやかせた!<br>のこりボール ${balls}こ × 500 ボーナス<br>ランク <b>${rank}</b>`
      : `${STAGES[stageIdx].name} で ${lit}/${ornaments.length} こ ともしたよ。<br>ペンキだまりを通るルートをねらってみよう!`;
    $('endOv').classList.remove('hidden');
  }

  // ---------- 物理 ----------
  function hit(qx, qy, rad, e, svx = 0, svy = 0) {
    const dx = ball.x - qx, dy = ball.y - qy;
    const d = Math.hypot(dx, dy), min = R + rad;
    if (d >= min || d === 0) return -1;
    const nx = dx / d, ny = dy / d;
    ball.x = qx + nx * min; ball.y = qy + ny * min;
    let rvx = ball.vx - svx, rvy = ball.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      rvx -= (1 + e) * vn * nx; rvy -= (1 + e) * vn * ny;
      ball.vx = rvx + svx; ball.vy = rvy + svy;
      return -vn;
    }
    return 0;
  }
  function closestSeg(x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    let t = ((ball.x - x1) * dx + (ball.y - y1) * dy) / (dx * dx + dy * dy);
    t = Math.max(0, Math.min(1, t));
    return [x1 + dx * t, y1 + dy * t, t];
  }
  function flipTip(f) { return [f.px + f.s * FL * Math.cos(f.a), f.py + FL * Math.sin(f.a)]; }

  function physStep(dt) {
    for (const f of flippers) {
      const target = f.held ? A_UP : A_REST;
      const sp = f.held ? 22 : 12;
      const old = f.a;
      if (f.a > target) f.a = Math.max(target, f.a - sp * dt);
      else if (f.a < target) f.a = Math.min(target, f.a + sp * dt);
      f.w = (f.a - old) / dt;
    }
    if (!ball) return;
    ball.vy += 850 * dt;
    ball.vx *= 0.9997; ball.vy *= 0.9997;
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 1500) { ball.vx *= 1500 / sp; ball.vy *= 1500 / sp; }
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;

    for (const w of WALLS) { const [qx, qy] = closestSeg(w[0], w[1], w[2], w[3]); hit(qx, qy, 2, 0.45); }
    for (const f of flippers) {
      const [tx, ty] = flipTip(f);
      const [qx, qy, t] = closestSeg(f.px, f.py, tx, ty);
      const d = t * FL;
      const svx = -f.s * d * Math.sin(f.a) * f.w, svy = d * Math.cos(f.a) * f.w;
      hit(qx, qy, FR, 0.3, svx, svy);
    }
    for (const b of BUMPERS) {
      if (hit(b.x, b.y, b.r, 0.5) >= 0) {
        const dx = ball.x - b.x, dy = ball.y - b.y, d = Math.hypot(dx, dy) || 1;
        const s = Math.max(560, Math.hypot(ball.vx, ball.vy));
        ball.vx = dx / d * s; ball.vy = dy / d * s;
        b.flash = 0.15; score += 10; hud(); sfx.bump();
      }
    }
    const si = hit(STAR.x, STAR.y, STAR.r, 0.6);
    if (si >= 0) {
      if (starHot) { clearStage(); return; }
      else if (si > 60) sfx.dull();
    }
    const st = STAGES[stageIdx];
    for (const o of ornaments) {
      const imp = hit(o.x, o.y, o.r, 0.55);
      if (imp < 0 || o.cd > 0) continue;
      o.cd = 0.18;
      if (ball.c === 'w') { sfx.dull(); continue; }
      if (ball.c === o.c) {
        if (!o.lit) {
          o.lit = true; o.pop = 0.4; lit++;
          const pts = 100 + combo * 20; combo++;
          score += pts; hud();
          addFloat(o.x, o.y - 18, '+' + pts, COL[o.c].fill);
          burst(o.x, o.y, COL[o.c].fill);
          sfx.light(lit);
          if (lit === ornaments.length) { starHot = true; addFloat(180, 130, '⭐をねらえ!', '#ffd23f'); }
        } else sfx.dull();
      } else {
        if (st.unlight && o.lit) {
          o.lit = false; lit--; combo = 0; starHot = false; o.pop = 0.4;
          addFloat(o.x, o.y - 18, 'きえた!', '#ff8a8a');
          sfx.off();
        } else sfx.dull();
      }
    }
    for (const p of pools) {
      if (Math.hypot(ball.x - p.x, ball.y - p.y) < POOL_R && ball.c !== p.c) {
        ball.c = p.c; sfx.paint(); burst(ball.x, ball.y, COL[p.c].fill, 8);
      }
    }
  }

  // ---------- ループ ----------
  let last = performance.now(), acc = 0;
  const DT = 1 / 480;
  function frame(now) {
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    tGlobal += dt;
    update(dt);
    if (state === 'play' || state === 'intro' || state === 'clear') {
      acc += dt;
      while (acc >= DT) { physStep(DT); acc -= DT; if (state !== 'play' && ball === null) { /* flippers only */ } }
    } else acc = 0;
    draw();
    requestAnimationFrame(frame);
  }
  function update(dt) {
    for (const s of snow) { s.y += s.s * dt; s.x += Math.sin(tGlobal + s.y * 0.02) * 0.2; if (s.y > H) { s.y = -4; s.x = Math.random() * W; } }
    for (const b of BUMPERS) b.flash = Math.max(0, b.flash - dt);
    for (const o of ornaments) { o.cd = Math.max(0, o.cd - dt); o.pop = Math.max(0, o.pop - dt); }
    floats = floats.filter((f) => (f.t -= dt) > 0); for (const f of floats) f.y -= 30 * dt;
    parts = parts.filter((p) => (p.t -= dt) > 0); for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; }
    bannerT = Math.max(0, bannerT - dt);
    if (STAGES[stageIdx].move && (state === 'play' || state === 'intro')) {
      const t = tGlobal;
      for (const p of pools) {
        if (p.c === 'r') p.y = 300 + 80 * Math.sin(t * 0.9);
        if (p.c === 'b') p.y = 300 - 80 * Math.sin(t * 0.9);
        if (p.c === 'y') p.x = 180 + 70 * Math.sin(t * 1.2);
      }
    }
    if (state === 'intro') { timer -= dt; if (timer <= 0) spawnBall(); }
    else if (state === 'clear') {
      timer -= dt;
      if (timer <= 0) { if (stageIdx >= STAGES.length - 1) endGame(true); else loadStage(stageIdx + 1); }
    } else if (state === 'play' && ball) {
      ballAge += dt;
      trail.push([ball.x, ball.y]); if (trail.length > 10) trail.shift();
      if (ball.y > H + 20) { loseBall(); return; }
      stuckT += dt;
      if (stuckT > 2.5) {
        const cradled = ball.y > 500 && (flippers[0].held || flippers[1].held);
        if (!cradled && Math.hypot(ball.x - stuckX, ball.y - stuckY) < 6) {
          ball.vx = (Math.random() < 0.5 ? -1 : 1) * 200; ball.vy = -350;
          addFloat(ball.x, ball.y - 16, 'ゆらゆら…', '#bfe3ff');
        }
        stuckT = 0; stuckX = ball.x; stuckY = ball.y;
      }
    }
  }

  // ---------- 描画 ----------
  function starPath(x, y, r1, r2, n = 5) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / n;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }
  function draw() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1f4a'); g.addColorStop(1, '#081430');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (const s of snow) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }

    // ツリー
    ctx.fillStyle = 'rgba(40,150,80,.22)';
    ctx.beginPath(); ctx.moveTo(180, 118); ctx.lineTo(62, 440); ctx.lineTo(298, 440); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(120,70,30,.35)'; ctx.fillRect(166, 440, 28, 20);
    // ガーランド
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2;
    for (const y of [200, 260, 320, 380]) { ctx.beginPath(); ctx.moveTo(180 - (y - 118) * 0.36, y); ctx.quadraticCurveTo(180, y + 22, 180 + (y - 118) * 0.36, y); ctx.stroke(); }

    // ペンキだまり
    for (const p of pools) {
      const c = COL[p.c].fill;
      const rr = POOL_R + Math.sin(tGlobal * 4 + p.x) * 1.5;
      ctx.globalAlpha = 0.35; ctx.fillStyle = c;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rr + 4, rr, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rr - 4, rr - 7, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#10203f'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(COL[p.c].sym, p.x, p.y + 1);
    }

    // 壁
    ctx.strokeStyle = '#9fc8ff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const w of WALLS) { ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(w[2], w[3]); ctx.stroke(); }

    // バンパー
    for (const b of BUMPERS) {
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#c43a7a';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffd6ea'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = b.flash > 0 ? '#c43a7a' : '#fff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🔔', b.x, b.y + 1);
    }

    // 星
    const pulse = starHot ? 1 + Math.sin(tGlobal * 8) * 0.12 : 1;
    if (starHot) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 20; }
    ctx.fillStyle = starHot ? '#ffd23f' : '#56607a';
    starPath(STAR.x, STAR.y, (STAR.r + 4) * pulse, (STAR.r - 5) * pulse); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(starHot ? 'ねらえ!' : `${lit}/${ornaments.length}`, STAR.x, STAR.y + 32);

    // オーナメント
    for (const o of ornaments) {
      const c = COL[o.c].fill, sc = 1 + o.pop * 0.6;
      const r = o.r * sc;
      ctx.fillStyle = '#b9c0cc'; ctx.fillRect(o.x - 4, o.y - r - 4, 8, 5);
      if (o.lit) {
        ctx.shadowColor = c; ctx.shadowBlur = 16;
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(o.x - r * 0.35, o.y - r * 0.35, r * 0.28, 0, 7); ctx.fill();
        ctx.fillStyle = '#1a1030';
      } else {
        ctx.fillStyle = '#1b2440'; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = c;
      }
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(COL[o.c].sym, o.x, o.y + 1);
    }

    // フリッパー
    for (const f of flippers) {
      const [tx, ty] = flipTip(f);
      ctx.strokeStyle = f.held ? '#ffe680' : '#ffd23f'; ctx.lineWidth = FR * 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(f.px, f.py); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#b8912a'; ctx.beginPath(); ctx.arc(f.px, f.py, 4, 0, 7); ctx.fill();
    }

    // ボール
    if (ball) {
      const c = COL[ball.c].fill;
      for (let i = 0; i < trail.length; i++) {
        ctx.globalAlpha = (i / trail.length) * 0.35; ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(trail[i][0], trail[i][1], R * (i / trail.length), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(ball.x - 2.5, ball.y - 2.5, 2.2, 0, 7); ctx.fill();
    }

    for (const p of parts) { ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of floats) {
      ctx.globalAlpha = Math.min(1, f.t * 2); ctx.font = 'bold 15px sans-serif';
      ctx.lineWidth = 3; ctx.strokeStyle = '#081430'; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // ボールの色表示
    if (ball && state === 'play') {
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#bfe3ff';
      ctx.fillText('ボールの色:', 18, 618);
      ctx.fillStyle = COL[ball.c].fill; ctx.beginPath(); ctx.arc(100, 618, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#bfe3ff'; ctx.fillText(COL[ball.c].name, 112, 618);
    }

    if (bannerT > 0 && banner) {
      ctx.globalAlpha = Math.min(1, bannerT * 3);
      ctx.fillStyle = 'rgba(5,10,30,.8)'; ctx.fillRect(0, 250, W, bannerSub ? 90 : 60);
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(banner, 180, 280);
      if (bannerSub) { ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(bannerSub, 180, 316); }
      ctx.globalAlpha = 1;
    }
  }

  $('startBtn').addEventListener('click', newGame);
  $('retryBtn').addEventListener('click', newGame);
  hud();
  requestAnimationFrame(frame);
})();
