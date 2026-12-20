// うつとすべる!はんどうペンギン
// テーマカラー: night #22264f / ice #e4f5ff / yuzu #ffc93c / orange #ff8a3d / sea #1f5f7a
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { night: '#22264f', ice: '#e4f5ff', yuzu: '#ffc93c', yuzuDark: '#d99a12', orange: '#ff8a3d',
    orangeDark: '#c85d1e', sea: '#1f5f7a', seaDeep: '#0f3450', leaf: '#4caf50', red: '#ff4b55', ink: '#141833' };

  const CX = 360, CY = 700, R = 300;       // まるいこおり
  const HORIZON = 210;
  const P_R = 34, P_M = 1.5;
  const RECOIL = 235, P_FRIC = 1.55, P_MAX = 680;
  const SHOT_SPEED = 1150, SHOT_LIFE = 0.55, SHOT_R = 15;
  const TAP_GAP = 0.11, AUTO_GAP = 0.2;
  const CHAIN_TIME = 2.0;
  const FALL_OVER = 24;                     // ふちから これだけ出たら おちる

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
  function tone(freq, dur, type = 'square', vol = 0.12, slideTo = 0, delay = 0) {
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
  function noise(dur, vol = 0.2, delay = 0, freq = 900) {
    if (!ac) return;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    s.buffer = buf; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start(ac.currentTime + delay);
  }
  const sfx = {
    shoot: () => { tone(520, 0.09, 'triangle', 0.13, 260); noise(0.06, 0.06, 0, 1500); },
    hit: () => tone(700, 0.05, 'square', 0.06, 500),
    pop: (n) => { const f = 520 * Math.pow(1.12, Math.min(n, 12)); tone(f, 0.1, 'square', 0.09, f * 1.5); noise(0.08, 0.08, 0, 3000); },
    pochan: () => { noise(0.35, 0.22, 0, 700); tone(900, 0.25, 'sine', 0.14, 200); tone(1200, 0.12, 'sine', 0.06, 1800, 0.12); },
    bump: () => { tone(140, 0.12, 'sine', 0.2, 70); noise(0.08, 0.1, 0, 400); },
    teeter: () => tone(880, 0.06, 'square', 0.06),
    save: () => { [784, 1047, 1319].forEach((f, i) => tone(f, 0.12, 'triangle', 0.12, 0, i * 0.06)); },
    fall: () => { tone(600, 0.6, 'sawtooth', 0.08, 120); noise(0.5, 0.25, 0.35, 600); },
    over: () => { [523, 440, 349, 262].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, 0, i * 0.15)); },
    respawn: () => { [392, 523, 659].forEach((f, i) => tone(f, 0.1, 'triangle', 0.1, 0, i * 0.07)); },
    dashWarn: () => tone(1500, 0.08, 'square', 0.05, 1200),
  };

  // ---------- 背景のかざり(固定) ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  const stars = Array.from({ length: 26 }, () => ({ x: rnd(0, W), y: rnd(0, HORIZON - 40), s: rnd(1, 3), p: rnd(0, 6) }));
  const cracks = Array.from({ length: 6 }, () => {
    const a = rnd(0, Math.PI * 2), r0 = rnd(60, 200);
    const pts = [[Math.cos(a) * r0, Math.sin(a) * r0]];
    let ang = a + rnd(-1, 1);
    for (let i = 0; i < 3; i++) {
      const last = pts[pts.length - 1];
      ang += rnd(-0.7, 0.7);
      pts.push([last[0] + Math.cos(ang) * 26, last[1] + Math.sin(ang) * 26]);
    }
    return pts;
  });
  const drifts = Array.from({ length: 5 }, () => {
    const a = rnd(0, Math.PI * 2), r0 = rnd(80, 240);
    return { x: Math.cos(a) * r0, y: Math.sin(a) * r0, w: rnd(30, 60), h: rnd(10, 18) };
  });

  // ---------- 状態 ----------
  let state = 'title';     // title | play | over
  let player, shots, enemies, parts, texts, rings;
  let score, shownScore, chain, chainT, bestChain, kills, pochans, saves, lives, elapsed;
  let spawnT, shake, hitStop, fireCD, firing, aimMode, aimAngle, pointer, keys, teeterBeepT;
  let lastTime = 0;

  function reset() {
    player = { x: CX, y: CY, vx: 0, vy: 0, recoil: 0, out: false, maxOut: 0, falling: 0, inv: 1.2, bumpT: 0, walk: 0 };
    shots = []; enemies = []; parts = []; texts = []; rings = [];
    score = 0; shownScore = 0; chain = 0; chainT = 0; bestChain = 0; kills = 0; pochans = 0; saves = 0;
    lives = 3; elapsed = 0; spawnT = 1.2; shake = 0; hitStop = 0; fireCD = 0; firing = false;
    aimMode = 'pointer'; aimAngle = -Math.PI / 2; pointer = { x: CX, y: CY - 200 }; keys = {}; teeterBeepT = 0;
  }

  // ---------- 入力 ----------
  function toCanvas(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    initAudio();
    if (state !== 'play') return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    pointer = toCanvas(e); aimMode = 'pointer'; firing = true;
    if (fireCD <= AUTO_GAP - TAP_GAP) { tryFire(); }
  });
  cv.addEventListener('pointermove', e => {
    if (state !== 'play') return;
    if (e.pointerType === 'mouse' || firing) { pointer = toCanvas(e); aimMode = 'pointer'; }
  });
  const stopFire = () => { firing = false; };
  cv.addEventListener('pointerup', stopFire);
  cv.addEventListener('pointercancel', stopFire);
  cv.addEventListener('contextmenu', e => e.preventDefault());

  window.addEventListener('keydown', e => {
    const k = e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'a', 'd', 'Enter'].includes(k)) {
      if (state === 'play') e.preventDefault();
    }
    if (state !== 'play') return;
    initAudio();
    if (k === 'ArrowLeft' || k === 'a' || k === 'ArrowRight' || k === 'd') {
      if (aimMode !== 'key') { aimAngle = currentAim(); aimMode = 'key'; }
    }
    if ((k === ' ' || k === 'Enter' || k === 'ArrowUp' || k === 'w') && !keys[k]) {
      if (aimMode !== 'key') { aimAngle = currentAim(); aimMode = 'key'; }
      tryFire();
    }
    keys[k] = true;
  });
  window.addEventListener('keyup', e => { keys[e.key] = false; });

  function keyFiring() { return keys[' '] || keys.Enter || keys.ArrowUp || keys.w; }
  function currentAim() {
    if (aimMode === 'key') return aimAngle;
    const dx = pointer.x - player.x, dy = pointer.y - player.y;
    if (dx * dx + dy * dy < 16) return aimAngle;
    return Math.atan2(dy, dx);
  }

  function tryFire() {
    if (player.falling > 0 || fireCD > AUTO_GAP - TAP_GAP) return;
    const a = currentAim();
    aimAngle = a;
    const dx = Math.cos(a), dy = Math.sin(a);
    shots.push({ x: player.x + dx * 50, y: player.y + dy * 50, vx: dx * SHOT_SPEED, vy: dy * SHOT_SPEED, life: SHOT_LIFE, rot: 0 });
    player.vx -= dx * RECOIL; player.vy -= dy * RECOIL;
    const sp = Math.hypot(player.vx, player.vy);
    if (sp > P_MAX) { player.vx *= P_MAX / sp; player.vy *= P_MAX / sp; }
    player.recoil = 1;
    fireCD = AUTO_GAP;
    // はんどうの けむり
    for (let i = 0; i < 5; i++) {
      parts.push({ x: player.x + dx * 54, y: player.y + dy * 54, vx: dx * rnd(80, 220) + rnd(-60, 60), vy: dy * rnd(80, 220) + rnd(-60, 60),
        life: rnd(0.25, 0.4), max: 0.4, r: rnd(5, 10), col: '#fff6d6' });
    }
    for (let i = 0; i < 4; i++) {
      parts.push({ x: player.x - dx * 30, y: player.y - dy * 30, vx: -dx * rnd(40, 120), vy: -dy * rnd(40, 120),
        life: 0.35, max: 0.35, r: rnd(3, 6), col: 'rgba(255,255,255,0.8)' });
    }
    sfx.shoot();
  }

  // ---------- てき ----------
  const TYPES = {
    small: { r: 30, m: 1, hp: 1, acc: 230, max: 125, pts: 10, bump: 210 },
    big:   { r: 50, m: 3, hp: 4, acc: 150, max: 85,  pts: 40, bump: 330 },
    dash:  { r: 27, m: 1, hp: 1, acc: 0,   max: 640, pts: 15, bump: 480 },
  };
  function spawnEnemy() {
    let type = 'small';
    const r = Math.random();
    if (elapsed > 40 && r < 0.25) type = 'dash';
    else if (elapsed > 22 && r < 0.45) type = 'big';
    const T = TYPES[type];
    // プレイヤーの まうしろ には出にくくする
    const pa = Math.atan2(player.y - CY, player.x - CX);
    let a = rnd(0, Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      let d = Math.abs(((a - pa) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      if (Math.hypot(player.x - CX, player.y - CY) < 120 || d > 0.8) break;
      a = rnd(0, Math.PI * 2);
    }
    const e = { type, x: CX + Math.cos(a) * (R + 40), y: CY + Math.sin(a) * (R + 40), vx: 0, vy: 0,
      r: T.r, m: T.m, hp: T.hp, maxhp: T.hp, spawn: 0.8, sa: a, flash: 0, stun: 0, t: rnd(0, 6),
      mode: 'aim', modeT: 1.2, dir: 0, dead: false, wob: 0 };
    enemies.push(e);
    rings.push({ x: e.x, y: e.y, r: 10, life: 0.6, max: 0.6 });
    noise(0.15, 0.06, 0, 500);
  }

  function speedScale() { return 1 + Math.min(elapsed, 180) / 160; }

  // ---------- スコア ----------
  function addKill(e, pochan) {
    if (chainT > 0) chain++; else chain = 1;
    chainT = CHAIN_TIME;
    bestChain = Math.max(bestChain, chain);
    kills++;
    const base = TYPES[e.type].pts;
    const mult = Math.min(chain, 10);
    const pts = base * mult * (pochan ? 2 : 1);
    score += pts;
    let label = '+' + pts;
    if (chain > 1) label += '  ×' + mult;
    texts.push({ x: e.x, y: e.y - 30, s: label, life: 1.0, max: 1.0, col: pochan ? '#9fe7ff' : C.yuzu, big: chain >= 3 });
    if (pochan) {
      pochans++;
      texts.push({ x: e.x, y: e.y - 72, s: 'ぽちゃん!×2', life: 1.0, max: 1.0, col: '#ffffff', big: true });
    }
    hitStop = Math.min(0.06, 0.02 + chain * 0.006);
    shake = Math.max(shake, pochan ? 10 : 6);
  }

  function burst(x, y, n, cols, sp = 260) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(sp * 0.3, sp);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.35, 0.7), max: 0.7, r: rnd(4, 9), col: cols[i % cols.length] });
    }
  }
  function splash(x, y, big) {
    rings.push({ x, y, r: 12, life: 0.8, max: 0.8 });
    rings.push({ x, y, r: 4, life: 1.0, max: 1.0 });
    for (let i = 0; i < (big ? 22 : 14); i++) {
      parts.push({ x, y, vx: rnd(-160, 160), vy: rnd(-420, -150), g: 900, life: rnd(0.5, 0.8), max: 0.8, r: rnd(4, 8), col: i % 2 ? '#bfefff' : '#ffffff' });
    }
  }

  // ---------- 更新 ----------
  function update(dt) {
    elapsed += dt;
    fireCD = Math.max(0, fireCD - dt);
    if (chainT > 0) { chainT -= dt; if (chainT <= 0) chain = 0; }
    shake = Math.max(0, shake - dt * 30);

    // ねらい(キー)
    if (aimMode === 'key') {
      if (keys.ArrowLeft || keys.a) aimAngle -= 3.4 * dt;
      if (keys.ArrowRight || keys.d) aimAngle += 3.4 * dt;
    }
    if ((firing || (aimMode === 'key' && keyFiring())) && fireCD <= 0) tryFire();

    updatePlayer(dt);

    // うみから おばけ
    spawnT -= dt;
    const maxE = Math.min(13, 2 + Math.floor(elapsed / 9));
    if (spawnT <= 0) {
      if (enemies.length < maxE) spawnEnemy();
      if (elapsed > 30 && enemies.length < maxE && Math.random() < Math.min(0.5, (elapsed - 30) / 120)) spawnEnemy();
      spawnT = Math.max(0.5, 2.0 - elapsed * 0.014) * rnd(0.8, 1.2);
    }

    updateEnemies(dt);
    updateShots(dt);

    for (const p of parts) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.g) p.vy += p.g * dt; else { p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); }
    }
    parts = parts.filter(p => p.life > 0);
    for (const r of rings) { r.life -= dt; r.r += 90 * dt; }
    rings = rings.filter(r => r.life > 0);
    for (const t of texts) { t.life -= dt; t.y -= 50 * dt; }
    texts = texts.filter(t => t.life > 0);

    // スコア カウントアップ
    if (shownScore < score) shownScore = Math.min(score, shownScore + Math.max(1, Math.ceil((score - shownScore) * 8 * dt)));
  }

  function updatePlayer(dt) {
    const p = player;
    p.recoil = Math.max(0, p.recoil - dt * 6);
    p.inv = Math.max(0, p.inv - dt);
    p.bumpT = Math.max(0, p.bumpT - dt);
    p.walk += dt;
    if (p.falling > 0) {
      p.falling += dt;
      if (p.falling > 1.3) {
        if (lives <= 0) { gameOver(); return; }
        respawn();
      }
      return;
    }
    const fr = Math.exp(-(p.out ? 3.2 : P_FRIC) * dt);
    p.vx *= fr; p.vy *= fr;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const d = Math.hypot(p.x - CX, p.y - CY);
    if (d > R) {
      if (!p.out) { p.out = true; p.maxOut = 0; teeterBeepT = 0; }
      p.maxOut = Math.max(p.maxOut, d - R);
      teeterBeepT -= dt;
      if (teeterBeepT <= 0) { sfx.teeter(); teeterBeepT = 0.12; }
      if (d > R + FALL_OVER) fallIn();
    } else if (p.out) {
      p.out = false;
      if (p.maxOut > 8) {
        saves++;
        score += 30;
        texts.push({ x: p.x, y: p.y - 60, s: 'ギリギリセーフ!+30', life: 1.1, max: 1.1, col: '#7dff9a', big: true });
        sfx.save();
      }
    }
  }

  function fallIn() {
    const p = player;
    p.falling = 0.001; p.out = false;
    lives--;
    splash(p.x, p.y, true);
    shake = 16;
    chain = 0; chainT = 0;
    sfx.fall();
    texts.push({ x: p.x, y: p.y - 60, s: 'ぽちゃーん!', life: 1.2, max: 1.2, col: '#ffffff', big: true });
  }

  function respawn() {
    const p = player;
    p.x = CX; p.y = CY; p.vx = 0; p.vy = 0; p.falling = 0; p.inv = 2.0; p.out = false;
    // まんなかの おばけを おしのける
    for (const e of enemies) {
      const dx = e.x - CX, dy = e.y - CY, d = Math.hypot(dx, dy) || 1;
      if (d < 170) { e.vx += dx / d * 260 / e.m; e.vy += dy / d * 260 / e.m; e.stun = 0.8; }
    }
    rings.push({ x: CX, y: CY, r: 20, life: 0.6, max: 0.6 });
    sfx.respawn();
  }

  function updateEnemies(dt) {
    const p = player;
    const sc = speedScale();
    for (const e of enemies) {
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.stun = Math.max(0, e.stun - dt);
      e.wob = Math.max(0, e.wob - dt * 3);
      const T = TYPES[e.type];
      if (e.spawn > 0) {
        // うみから こおりへ よじのぼる
        e.spawn -= dt;
        const k = Math.max(0, e.spawn) / 0.8;
        const rr = R - 34 + 74 * k;
        e.x = CX + Math.cos(e.sa) * rr; e.y = CY + Math.sin(e.sa) * rr;
        if (e.spawn <= 0) { e.vx = 0; e.vy = 0; }
        continue;
      }
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      const chase = p.falling > 0 ? 0.25 : 1;
      if (e.type === 'dash') {
        e.modeT -= dt;
        if (e.mode === 'aim') {
          e.dir = Math.atan2(dy, dx);
          const fr = Math.exp(-3 * dt); e.vx *= fr; e.vy *= fr;
          if (e.modeT < 0.5 && Math.floor(e.modeT * 10) !== Math.floor((e.modeT + dt) * 10)) sfx.dashWarn();
          if (e.modeT <= 0) {
            if (p.falling > 0) { e.modeT = 0.6; }
            else { e.mode = 'dash'; e.modeT = 0.55; e.vx = Math.cos(e.dir) * T.max * Math.min(1.3, sc); e.vy = Math.sin(e.dir) * T.max * Math.min(1.3, sc); }
          }
        } else if (e.mode === 'dash') {
          if (e.modeT <= 0) { e.mode = 'rest'; e.modeT = 1.1; }
        } else {
          const fr = Math.exp(-2.5 * dt); e.vx *= fr; e.vy *= fr;
          if (e.modeT <= 0) { e.mode = 'aim'; e.modeT = 1.2; }
        }
      } else if (e.stun <= 0) {
        e.vx += dx / d * T.acc * sc * chase * dt;
        e.vy += dy / d * T.acc * sc * chase * dt;
        const sp = Math.hypot(e.vx, e.vy), mx = T.max * sc;
        if (sp > mx) { const k = Math.exp(-4 * dt); e.vx *= k + (1 - k) * mx / sp; e.vy *= k + (1 - k) * mx / sp; }
      } else {
        const fr = Math.exp(-1.8 * dt); e.vx *= fr; e.vy *= fr;
      }
      e.x += e.vx * dt; e.y += e.vy * dt;

      // プレイヤーと ぶつかる
      if (p.falling <= 0) {
        const ddx = p.x - e.x, ddy = p.y - e.y, dd = Math.hypot(ddx, ddy) || 1;
        if (dd < P_R + e.r) {
          const nx = ddx / dd, ny = ddy / dd;
          const ov = P_R + e.r - dd;
          p.x += nx * ov * 0.6; p.y += ny * ov * 0.6;
          e.x -= nx * ov * 0.4; e.y -= ny * ov * 0.4;
          if (p.inv <= 0 && p.bumpT <= 0) {
            let power = T.bump * (e.type === 'dash' && e.mode !== 'dash' ? 0.4 : 1);
            power *= Math.min(1.35, 0.85 + sc * 0.25);
            p.vx += nx * power; p.vy += ny * power;
            e.vx = -nx * 160 / e.m; e.vy = -ny * 160 / e.m;
            e.stun = 0.6; e.wob = 1;
            if (e.type === 'dash' && e.mode === 'dash') { e.mode = 'rest'; e.modeT = 1.1; }
            p.bumpT = 0.25;
            shake = Math.max(shake, 9);
            sfx.bump();
            burst((p.x + e.x) / 2, (p.y + e.y) / 2, 8, ['#ffffff', '#cfe9ff'], 200);
          } else if (p.inv > 0) {
            e.vx -= nx * 60; e.vy -= ny * 60;
          }
        }
      }
    }
    // おばけ どうし
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        const a = enemies[i], b = enemies[j];
        if (a.spawn > 0 || b.spawn > 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.r + b.r;
        if (d < min) {
          const nx = dx / d, ny = dy / d, ov = min - d, tm = a.m + b.m;
          a.x -= nx * ov * b.m / tm; a.y -= ny * ov * b.m / tm;
          b.x += nx * ov * a.m / tm; b.y += ny * ov * a.m / tm;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const j2 = -1.6 * rv / (1 / a.m + 1 / b.m);
            a.vx -= j2 * nx / a.m; a.vy -= j2 * ny / a.m;
            b.vx += j2 * nx / b.m; b.vy += j2 * ny / b.m;
          }
        }
      }
    }
    // うみへ おちた?
    for (const e of enemies) {
      if (e.spawn > 0 || e.dead) continue;
      if (Math.hypot(e.x - CX, e.y - CY) > R + e.r * 0.35) {
        e.dead = true;
        splash(e.x, e.y, e.type === 'big');
        sfx.pochan();
        addKill(e, true);
      }
    }
    enemies = enemies.filter(e => !e.dead);
  }

  function updateShots(dt) {
    for (const s of shots) {
      s.life -= dt; s.rot += dt * 14;
      s.x += s.vx * dt; s.y += s.vy * dt;
      for (const e of enemies) {
        if (e.dead || s.life <= 0) continue;
        if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + SHOT_R) {
          s.life = 0;
          e.hp--; e.flash = 0.12; e.wob = 1;
          if (e.spawn <= 0) {
            const k = 330 / e.m, sp = Math.hypot(s.vx, s.vy) || 1;
            e.vx += s.vx / sp * k; e.vy += s.vy / sp * k;
            e.stun = Math.max(e.stun, 0.35);
          }
          burst(s.x, s.y, 5, [C.yuzu, '#fff3b0'], 180);
          if (e.hp <= 0) {
            e.dead = true;
            burst(e.x, e.y, 16, ['#ffffff', '#dff3ff', C.yuzu], 320);
            rings.push({ x: e.x, y: e.y, r: e.r * 0.6, life: 0.4, max: 0.4 });
            addKill(e, false);
            sfx.pop(chain);
          } else sfx.hit();
        }
      }
    }
    for (const s of shots) {
      if (s.life <= 0 && !s.splashed && Math.hypot(s.x - CX, s.y - CY) > R && s.x > -20 && s.x < W + 20 && s.y > HORIZON && s.y < H + 20) {
        s.splashed = true;
        rings.push({ x: s.x, y: s.y, r: 4, life: 0.4, max: 0.4 });
      }
    }
    shots = shots.filter(s => s.life > 0);
    enemies = enemies.filter(e => !e.dead);
  }

  // ---------- 描画 ----------
  function drawBackground(t) {
    // そら(とうじの ゆうぐれ)
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#22264f'); sky.addColorStop(0.65, '#6a4a8a'); sky.addColorStop(1, '#ff9a5c');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON);
    for (const s of stars) {
      ctx.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + s.p);
      ctx.fillStyle = '#fff'; ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    // しずむ たいよう
    const sunG = ctx.createRadialGradient(560, HORIZON, 10, 560, HORIZON, 120);
    sunG.addColorStop(0, 'rgba(255,220,120,0.9)'); sunG.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = sunG; ctx.fillRect(420, HORIZON - 120, 280, 120);
    ctx.fillStyle = '#ffd36b';
    ctx.beginPath(); ctx.arc(560, HORIZON + 6, 40, Math.PI, 0); ctx.fill();
    // とおくの ひょうざん
    ctx.fillStyle = '#b9c9e8';
    ctx.beginPath(); ctx.moveTo(0, HORIZON); ctx.lineTo(60, HORIZON - 30); ctx.lineTo(110, HORIZON - 14); ctx.lineTo(170, HORIZON - 40);
    ctx.lineTo(240, HORIZON); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(620, HORIZON); ctx.lineTo(670, HORIZON - 24); ctx.lineTo(720, HORIZON - 10); ctx.lineTo(720, HORIZON); ctx.closePath(); ctx.fill();
    // うみ
    const sea = ctx.createLinearGradient(0, HORIZON, 0, H);
    sea.addColorStop(0, '#3a7fa0'); sea.addColorStop(0.3, C.sea); sea.addColorStop(1, C.seaDeep);
    ctx.fillStyle = sea; ctx.fillRect(0, HORIZON, W, H - HORIZON);
    // たいようの はんしゃ
    ctx.fillStyle = 'rgba(255,200,120,0.35)';
    for (let i = 0; i < 6; i++) {
      const y = HORIZON + 8 + i * 12, w = 60 - i * 7 + Math.sin(t * 3 + i) * 6;
      ctx.fillRect(560 - w / 2, y, w, 4);
    }
    // なみ
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 3;
    for (let row = 0; row < 14; row++) {
      const y = HORIZON + 40 + row * 72;
      const off = ((t * 24 + row * 50) % 120);
      for (let x = -120 + off; x < W + 60; x += 120) {
        ctx.beginPath(); ctx.arc(x, y + (row % 2) * 20, 18, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
    }
  }

  function drawIce(t) {
    // あつみ
    ctx.fillStyle = '#7fb4d1';
    ctx.beginPath(); ctx.ellipse(CX, CY + 22, R, R, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.arc(CX, CY + 30, R + 10, 0, Math.PI * 2); ctx.fill();
    // うえ
    const g = ctx.createRadialGradient(CX - 80, CY - 100, 30, CX, CY, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#e4f5ff'); g.addColorStop(1, '#bfe2f5');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill();
    // ふちの きけん表示
    const pd = Math.hypot(player.x - CX, player.y - CY);
    const danger = player.falling > 0 ? 0 : Math.max(0, Math.min(1, (pd - (R - 90)) / 90));
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#9cd0ea';
    ctx.beginPath(); ctx.arc(CX, CY, R - 4, 0, Math.PI * 2); ctx.stroke();
    if (danger > 0) {
      const pa = Math.atan2(player.y - CY, player.x - CX);
      ctx.strokeStyle = `rgba(255,75,85,${danger * (0.6 + 0.4 * Math.sin(t * 20))})`;
      ctx.lineWidth = 12;
      ctx.beginPath(); ctx.arc(CX, CY, R - 4, pa - 0.5, pa + 0.5); ctx.stroke();
    }
    // ひび・ゆきだまり
    ctx.strokeStyle = 'rgba(120,170,200,0.5)'; ctx.lineWidth = 3;
    for (const c of cracks) {
      ctx.beginPath(); ctx.moveTo(CX + c[0][0], CY + c[0][1]);
      for (const q of c) ctx.lineTo(CX + q[0], CY + q[1]);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const d of drifts) { ctx.beginPath(); ctx.ellipse(CX + d.x, CY + d.y, d.w, d.h, 0, 0, Math.PI * 2); ctx.fill(); }
    // はんしゃの すじ
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(CX, CY, R - 30, Math.PI * 1.1, Math.PI * 1.35); ctx.stroke();
  }

  function drawYuzu(x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = C.yuzu; ctx.strokeStyle = C.yuzuDark; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(217,154,18,0.6)';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(Math.cos(i * 1.7) * r * 0.5, Math.sin(i * 1.7) * r * 0.5, 1.8, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.leaf;
    ctx.beginPath(); ctx.ellipse(r * 0.4, -r * 0.9, r * 0.45, r * 0.2, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ペンギン(主役)
  function drawPlayer(c, x, y, aim, opt) {
    const t = opt.t || 0, rec = opt.recoil || 0;
    c.save(); c.translate(x, y);
    if (opt.sink) { c.globalAlpha = Math.max(0, 1 - opt.sink); c.translate(0, opt.sink * 40); c.scale(1 - opt.sink * 0.5, 1 - opt.sink * 0.5); c.rotate(opt.sink * 3); }
    // かげ
    c.fillStyle = 'rgba(30,60,90,0.25)';
    c.beginPath(); c.ellipse(0, 36, 34, 10, 0, 0, Math.PI * 2); c.fill();
    const sx = 1 + rec * 0.16, sy = 1 - rec * 0.13;
    c.scale(sx, sy);
    // あし
    c.fillStyle = C.orange;
    const step = opt.moving ? Math.sin(t * 18) * 3 : 0;
    c.beginPath(); c.ellipse(-13, 34 + step, 11, 6, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(13, 34 - step, 11, 6, 0, 0, Math.PI * 2); c.fill();
    // てばね
    const flap = opt.teeter ? Math.sin(t * 40) * 0.9 : Math.sin(t * 3) * 0.08;
    c.fillStyle = '#2b3360';
    c.save(); c.translate(-30, -2); c.rotate(0.3 - flap - (opt.teeter ? 0.8 : 0)); c.beginPath(); c.ellipse(0, 12, 8, 20, 0, 0, Math.PI * 2); c.fill(); c.restore();
    c.save(); c.translate(30, -2); c.rotate(-0.3 + flap + (opt.teeter ? 0.8 : 0)); c.beginPath(); c.ellipse(0, 12, 8, 20, 0, 0, Math.PI * 2); c.fill(); c.restore();
    // からだ
    c.fillStyle = opt.flash ? '#6f79b8' : '#2b3360'; c.strokeStyle = C.ink; c.lineWidth = 4;
    c.beginPath(); c.ellipse(0, 0, 32, 38, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(0, 9, 21, 26, 0, 0, Math.PI * 2); c.fill();
    // マフラー(ゆずいろ)
    c.fillStyle = C.orange;
    c.beginPath(); c.ellipse(0, -6, 27, 7, 0, 0, Math.PI * 2); c.fill();
    const tail = Math.sin(t * 8) * 4;
    c.beginPath(); c.moveTo(14, -6); c.lineTo(28 + tail, 10); c.lineTo(18 + tail, 14); c.lineTo(8, -2); c.closePath(); c.fill();
    // め
    const lx = Math.cos(aim) * 3, ly = Math.sin(aim) * 3;
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(-11, -20, 8, 0, Math.PI * 2); c.arc(11, -20, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = C.ink;
    if (opt.teeter || opt.sink) {
      c.lineWidth = 3; c.strokeStyle = C.ink;
      c.beginPath(); c.moveTo(-15, -24); c.lineTo(-7, -16); c.moveTo(-7, -24); c.lineTo(-15, -16);
      c.moveTo(7, -24); c.lineTo(15, -16); c.moveTo(15, -24); c.lineTo(7, -16); c.stroke();
    } else {
      c.beginPath(); c.arc(-11 + lx, -20 + ly, 4, 0, Math.PI * 2); c.arc(11 + lx, -20 + ly, 4, 0, Math.PI * 2); c.fill();
    }
    // くちばし
    c.fillStyle = C.orange;
    c.beginPath(); c.moveTo(-7, -12); c.lineTo(7, -12); c.lineTo(0, opt.teeter ? -1 : -5); c.closePath(); c.fill();
    // ほっぺ
    c.fillStyle = 'rgba(255,120,140,0.55)';
    c.beginPath(); c.arc(-21, -10, 4, 0, Math.PI * 2); c.arc(21, -10, 4, 0, Math.PI * 2); c.fill();
    c.restore();
    // ゆず ほう(たけづつ)
    if (!opt.sink) {
      c.save(); c.translate(x, y); c.rotate(aim);
      const back = rec * 10;
      c.fillStyle = '#5aa05f'; c.strokeStyle = '#2f6b37'; c.lineWidth = 3;
      c.beginPath(); c.roundRect ? c.roundRect(16 - back, -10, 46, 20, 6) : c.rect(16 - back, -10, 46, 20); c.fill(); c.stroke();
      c.strokeStyle = '#2f6b37'; c.beginPath(); c.moveTo(38 - back, -10); c.lineTo(38 - back, 10); c.stroke();
      c.fillStyle = C.yuzu; c.beginPath(); c.arc(62 - back, 0, 7, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  // ゆきおばけ
  function drawGhost(c, e, px, py, t) {
    c.save(); c.translate(e.x, e.y);
    if (e.spawn > 0) {
      const k = 1 - e.spawn / 0.8;
      c.globalAlpha = 0.35 + 0.65 * k;
      c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    }
    const look = Math.atan2(py - e.y, px - e.x);
    const lx = Math.cos(look) * 3, ly = Math.sin(look) * 3;
    const r = e.r;
    const wob = e.wob * Math.sin(t * 40) * 0.12;
    c.scale(1 + wob, 1 - wob);
    // かげ
    c.fillStyle = 'rgba(30,60,90,0.22)';
    c.beginPath(); c.ellipse(0, r * 0.95, r * 0.9, r * 0.25, 0, 0, Math.PI * 2); c.fill();
    const body = e.flash > 0 ? '#ffd0d6' : '#f7fcff';
    if (e.type === 'dash') {
      // つららどり
      const dir = e.mode === 'dash' ? Math.atan2(e.vy, e.vx) : e.dir;
      if (e.mode === 'aim' && e.modeT < 0.9) {
        c.save(); c.rotate(dir);
        c.strokeStyle = `rgba(255,75,85,${0.4 + 0.4 * Math.sin(t * 25)})`; c.lineWidth = 4; c.setLineDash([12, 10]);
        c.beginPath(); c.moveTo(r, 0); c.lineTo(r + 260, 0); c.stroke(); c.setLineDash([]);
        c.restore();
        c.fillStyle = C.red; c.font = 'bold 34px sans-serif'; c.textAlign = 'center';
        c.fillText('!', 0, -r - 10);
      }
      const shakeX = e.mode === 'aim' && e.modeT < 0.5 ? Math.sin(t * 60) * 3 : 0;
      c.translate(shakeX, Math.sin(e.t * 5) * 3);
      c.rotate(dir);
      c.fillStyle = e.flash > 0 ? '#ffd0d6' : '#bdeeff'; c.strokeStyle = '#4f9cc4'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(r + 14, 0); c.lineTo(0, -r * 0.8); c.lineTo(-r, -r * 0.3); c.lineTo(-r - 10, 0); c.lineTo(-r, r * 0.3); c.lineTo(0, r * 0.8); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#ffffff';
      c.beginPath(); c.moveTo(-4, -6); c.lineTo(-r + 2, -r * 0.6 - Math.abs(Math.sin(e.t * 12)) * 8); c.lineTo(-10, 2); c.closePath(); c.fill();
      c.fillStyle = C.ink;
      c.beginPath(); c.arc(8, -7, 4, 0, Math.PI * 2); c.arc(8, 7, 4, 0, Math.PI * 2); c.fill();
      c.restore();
      return;
    }
    const bob = Math.sin(e.t * 4) * 3;
    c.translate(0, bob);
    // からだ(なみなみの すそ)
    c.fillStyle = body; c.strokeStyle = '#8fb7d6'; c.lineWidth = e.type === 'big' ? 5 : 4;
    c.beginPath();
    c.arc(0, -r * 0.15, r, Math.PI, 0);
    c.lineTo(r, r * 0.6);
    const n = e.type === 'big' ? 4 : 3, w = 2 * r / n;
    for (let i = 0; i < n; i++) {
      const x0 = r - i * w;
      c.quadraticCurveTo(x0 - w / 2, r * 0.6 + 12 + Math.sin(e.t * 8 + i) * 4, x0 - w, r * 0.6);
    }
    c.closePath(); c.fill(); c.stroke();
    // かお
    if (e.type === 'big') {
      c.strokeStyle = C.ink; c.lineWidth = 4;
      c.beginPath(); c.moveTo(-r * 0.5, -r * 0.5); c.lineTo(-r * 0.12, -r * 0.35); c.moveTo(r * 0.5, -r * 0.5); c.lineTo(r * 0.12, -r * 0.35); c.stroke();
      // ばけつ ぼうし
      c.fillStyle = '#d9534f';
      c.beginPath(); c.moveTo(-r * 0.45, -r * 0.95); c.lineTo(r * 0.45, -r * 0.95); c.lineTo(r * 0.32, -r * 1.45); c.lineTo(-r * 0.32, -r * 1.45); c.closePath(); c.fill();
      // HP
      for (let i = 0; i < e.maxhp; i++) {
        c.fillStyle = i < e.hp ? C.orange : 'rgba(0,0,0,0.2)';
        c.beginPath(); c.arc((i - (e.maxhp - 1) / 2) * 16, r * 0.98 + 18, 5, 0, Math.PI * 2); c.fill();
      }
    }
    c.fillStyle = C.ink;
    const ey = -r * 0.2;
    c.beginPath(); c.ellipse(-r * 0.32 + lx, ey + ly, r * 0.12, r * 0.17, 0, 0, Math.PI * 2);
    c.ellipse(r * 0.32 + lx, ey + ly, r * 0.12, r * 0.17, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(120,180,255,0.5)';
    c.beginPath(); c.arc(-r * 0.55, ey + r * 0.3, r * 0.12, 0, Math.PI * 2); c.arc(r * 0.55, ey + r * 0.3, r * 0.12, 0, Math.PI * 2); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 3;
    c.beginPath();
    if (e.stun > 0) c.arc(0, ey + r * 0.38, r * 0.12, 0, Math.PI * 2);
    else c.arc(0, ey + r * 0.25, r * 0.14, 0.2, Math.PI - 0.2);
    c.stroke();
    c.restore();
  }

  function drawHeart(x, y, s, on) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = on ? C.red : 'rgba(255,255,255,0.25)';
    ctx.strokeStyle = on ? '#8a1c26' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 8);
    ctx.bezierCurveTo(-18, -4, -10, -18, 0, -8);
    ctx.bezierCurveTo(10, -18, 18, -4, 0, 8);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawHUD(t) {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,24,51,0.7)';
    ctx.strokeText(String(shownScore), 28, 82);
    ctx.fillStyle = '#ffffff'; ctx.fillText(String(shownScore), 28, 82);
    ctx.font = 'bold 24px system-ui, sans-serif'; ctx.fillStyle = C.yuzu;
    ctx.fillText('⏱ ' + Math.floor(elapsed) + 'びょう', 30, 118);
    for (let i = 0; i < 3; i++) drawHeart(W - 50 - i * 52, 52, 1.6, i < lives);
    if (chain >= 2) {
      const pulse = 1 + Math.max(0, chainT - CHAIN_TIME + 0.3) * 1.2;
      ctx.save(); ctx.translate(W - 30, 128); ctx.scale(pulse, pulse);
      ctx.textAlign = 'right';
      ctx.font = '900 42px system-ui, sans-serif';
      ctx.lineWidth = 7; ctx.strokeStyle = C.night;
      ctx.strokeText('れんさ×' + chain, 0, 0);
      ctx.fillStyle = chain >= 5 ? '#ff7a59' : C.yuzu; ctx.fillText('れんさ×' + chain, 0, 0);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(W - 230, 142, 200, 8);
      ctx.fillStyle = C.yuzu; ctx.fillRect(W - 230, 142, 200 * Math.max(0, chainT) / CHAIN_TIME, 8);
    }
    if (elapsed < 6) {
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, (6 - elapsed) / 1.5);
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.lineWidth = 6; ctx.strokeStyle = C.night;
      const msg = 'うつと はんたいへ すべるよ!';
      ctx.strokeText(msg, W / 2, CY - R - 40); ctx.fillStyle = '#fff'; ctx.fillText(msg, W / 2, CY - R - 40);
      ctx.globalAlpha = 1;
    }
  }

  function draw(t) {
    ctx.save();
    if (shake > 0) ctx.translate(rnd(-shake, shake), rnd(-shake, shake));
    drawBackground(t);
    for (const r of rings) {
      ctx.strokeStyle = `rgba(255,255,255,${r.life / r.max * 0.8})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
    }
    drawIce(t);
    // ねらいの ガイド
    const p = player;
    if (state === 'play' && p.falling <= 0) {
      const a = currentAim();
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.strokeStyle = 'rgba(255,201,60,0.7)'; ctx.lineWidth = 4; ctx.setLineDash([10, 12]);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 70, Math.sin(a) * 70); ctx.lineTo(Math.cos(a) * 200, Math.sin(a) * 200); ctx.stroke();
      ctx.setLineDash([]);
      // はんどうの むき(うすい やじるし)
      ctx.rotate(a + Math.PI);
      ctx.fillStyle = 'rgba(80,140,190,0.35)';
      ctx.beginPath(); ctx.moveTo(52, -12); ctx.lineTo(92, 0); ctx.lineTo(52, 12); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // おく→てまえ の じゅんに かく
    const list = enemies.map(e => ({ y: e.y, e }));
    if (p.falling <= 0 || p.falling < 1.0) list.push({ y: p.y, me: true });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.me) {
        if (p.inv > 0 && p.falling <= 0 && Math.floor(t * 12) % 2 === 0) continue;
        const moving = Math.hypot(p.vx, p.vy) > 40;
        drawPlayer(ctx, p.x, p.y, currentAim(), { t, recoil: p.recoil, teeter: p.out, flash: p.bumpT > 0, moving, sink: p.falling > 0 ? Math.min(1, p.falling) : 0 });
      } else drawGhost(ctx, it.e, p.x, p.y, t);
    }
    for (const s of shots) drawYuzu(s.x, s.y, SHOT_R, s.rot);
    for (const q of parts) {
      ctx.globalAlpha = Math.max(0, q.life / q.max);
      ctx.fillStyle = q.col;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const tx of texts) {
      const k = tx.life / tx.max;
      ctx.globalAlpha = Math.min(1, k * 2);
      const sz = tx.big ? 40 : 30;
      const pop = 1 + Math.max(0, k - 0.8) * 2;
      ctx.font = `900 ${Math.round(sz * pop)}px system-ui, sans-serif`;
      ctx.lineWidth = 6; ctx.strokeStyle = C.night;
      ctx.strokeText(tx.s, tx.x, tx.y); ctx.fillStyle = tx.col; ctx.fillText(tx.s, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (state === 'play' || state === 'over') drawHUD(t);
  }

  // ---------- せつめい画面の デモ ----------
  function drawDemo() {
    const dc = document.getElementById('demo');
    if (!dc) return;
    const d = dc.getContext('2d');
    const g = d.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, '#3a7fa0'); g.addColorStop(1, C.seaDeep);
    d.fillStyle = g; d.fillRect(0, 0, 640, 300);
    d.fillStyle = '#7fb4d1'; d.beginPath(); d.ellipse(320, 168, 280, 118, 0, 0, Math.PI * 2); d.fill();
    d.fillStyle = '#e4f5ff'; d.beginPath(); d.ellipse(320, 150, 280, 118, 0, 0, Math.PI * 2); d.fill();
    // すべった あと
    d.strokeStyle = 'rgba(120,170,210,0.7)'; d.lineWidth = 5; d.setLineDash([14, 10]);
    d.beginPath(); d.moveTo(330, 160); d.lineTo(220, 160); d.stroke(); d.setLineDash([]);
    d.fillStyle = 'rgba(80,140,190,0.6)';
    d.beginPath(); d.moveTo(190, 145); d.lineTo(150, 160); d.lineTo(190, 175); d.closePath(); d.fill();
    drawPlayer(d, 250, 150, 0, { t: 0.4, recoil: 0.7 });
    // ゆずだま → おばけ
    d.save();
    d.fillStyle = C.yuzu; d.strokeStyle = C.yuzuDark; d.lineWidth = 3;
    d.beginPath(); d.arc(390, 150, 15, 0, Math.PI * 2); d.fill(); d.stroke();
    d.fillStyle = C.leaf; d.beginPath(); d.ellipse(396, 136, 7, 3, -0.5, 0, Math.PI * 2); d.fill();
    d.strokeStyle = 'rgba(255,201,60,0.8)'; d.lineWidth = 4;
    d.beginPath(); d.moveTo(330, 140); d.lineTo(365, 140); d.moveTo(330, 160); d.lineTo(365, 160); d.stroke();
    d.restore();
    drawGhost(d, { x: 500, y: 140, r: 32, type: 'small', spawn: 0, wob: 0, t: 0, flash: 0, stun: 0, hp: 1, maxhp: 1 }, 250, 150, 0);
    d.font = '900 30px system-ui, sans-serif'; d.textAlign = 'center';
    d.lineWidth = 6; d.strokeStyle = C.night; d.fillStyle = '#fff';
    d.strokeText('ポン!', 400, 92); d.fillText('ポン!', 400, 92);
    d.fillStyle = C.yuzu; d.strokeText('つるーっ', 170, 230); d.fillText('つるーっ', 170, 230);
  }

  // ---------- ながれ ----------
  function startGame() {
    initAudio();
    reset();
    state = 'play';
    intro.classList.add('hidden');
    result.classList.add('hidden');
  }

  function getBest() { try { return +localStorage.getItem('recoil-penguin-best') || 0; } catch (e) { return 0; } }
  function setBest(v) { try { localStorage.setItem('recoil-penguin-best', String(v)); } catch (e) { /* noop */ } }

  let lastShare = '';
  function gameOver() {
    if (state !== 'play') return;
    state = 'over';
    firing = false;
    shownScore = score;
    sfx.over();
    const best = getBest();
    const isBest = score > best;
    if (isBest) setBest(score);
    const sec = Math.floor(elapsed);
    document.getElementById('resTitle').textContent = isBest && best > 0 ? 'ベストこうしん!' : 'ぽちゃーん!';
    document.getElementById('resScore').textContent = score + ' てん';
    document.getElementById('resInfo').textContent =
      `⏱ ${sec}びょう ／ 👻 ${kills}たい ／ 🌊 ぽちゃん ${pochans} ／ 🔗 さいだい×${bestChain}`;
    let oshii = '';
    if (!isBest && best > 0 && best - score <= Math.max(60, best * 0.2)) oshii = `ベストまで あと ${best - score} てん!`;
    else if (saves > 0) oshii = `ギリギリセーフ ${saves}かい!`;
    else if (pochans === 0) oshii = 'おばけを うみへ おとすと ×2 だよ!';
    document.getElementById('resOshii').textContent = oshii;
    document.getElementById('resBest').textContent = 'ベスト: ' + Math.max(best, score) + ' てん';
    const fish = '🟡'.repeat(Math.min(10, Math.ceil(kills / 5))) || '・';
    lastShare = `🐧うつとすべる!はんどうペンギン\n${score}てん ⏱${sec}びょう\n${fish}\n🔗れんさ×${bestChain} 🌊ぽちゃん${pochans}`;
    setTimeout(() => { if (state === 'over') result.classList.remove('hidden'); }, 500);
  }

  startBtn.addEventListener('click', startGame);
  retryBtn.addEventListener('click', startGame);
  shareBtn.addEventListener('click', () => {
    const done = () => { shareBtn.textContent = 'コピーしたよ!'; setTimeout(() => { shareBtn.textContent = 'けっかを コピー'; }, 1500); };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea'); ta.value = lastShare; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done();
      } catch (e) { /* noop */ }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lastShare).then(done, fallback);
    else fallback();
  });
  window.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && state !== 'play') {
      if (!intro.classList.contains('hidden') || !result.classList.contains('hidden')) {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
        e.preventDefault(); startGame();
      }
    }
  });

  function loop(ts) {
    const now = ts / 1000;
    let dt = Math.min(0.033, now - (lastTime || now));
    lastTime = now;
    if (state === 'play') {
      if (hitStop > 0) { hitStop -= dt; dt = 0; }
      if (dt > 0) update(dt);
    } else if (state === 'over') {
      for (const q of parts) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.g) q.vy += q.g * dt; }
      parts = parts.filter(q => q.life > 0);
    }
    draw(now);
    requestAnimationFrame(loop);
  }

  reset();
  drawDemo();
  requestAnimationFrame(loop);
})();
