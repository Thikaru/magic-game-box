// ふえるふえる!ゆきだまホッケー
// エアホッケー + 「ゴールするたびにゆきだま(パック)が1こふえる」
(() => {
  'use strict';

  // ---------- 定数 ----------
  const W = 360, H = 580;
  const L = 14, R = W - 14, T = 30, B = H - 30, MID = (T + B) / 2;
  const GW = 144, GX0 = (W - GW) / 2, GX1 = GX0 + GW;
  const PR = 14;            // ゆきだま半径
  const MR = 25;            // マレット半径
  const MAXP = 7;           // ゆきだまの上限
  const MAX_SPEED = 17;     // px/frame
  const SUB = 4;            // 物理サブステップ
  const HEARTS = 3;
  const COL = { navy: '#18264a', ice: '#e6f3ff', coral: '#ff5a6e', gold: '#ffc845', mint: '#4fd6c4' };

  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * DPR; canvas.height = H * DPR;

  // ---------- サウンド(Web Audio で自前生成) ----------
  let ac = null, master = null, noiseBuf = null;
  function initAudio() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
        const len = ac.sampleRate * 0.5;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0, slide = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol = 0.1, freq = 1500, type = 'lowpass', delay = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  let lastHit = 0, lastWall = 0;
  const sfx = {
    hit(sp) {
      const now = performance.now(); if (now - lastHit < 45) return; lastHit = now;
      tone(220 + sp * 28, 0.09, 'triangle', 0.22, 0, 0.6); noise(0.05, 0.12, 3000, 'highpass');
    },
    wall(sp) {
      const now = performance.now(); if (now - lastWall < 50 || sp < 2) return; lastWall = now;
      tone(130 + sp * 6, 0.07, 'sine', Math.min(0.16, 0.03 + sp * 0.01));
    },
    clack() { const now = performance.now(); if (now - lastWall < 40) return; lastWall = now; tone(900, 0.04, 'square', 0.04); },
    goal(combo) {
      const base = [523, 587, 659, 698, 784, 880, 988][Math.min(6, combo - 1)];
      [1, 1.25, 1.5, 2].forEach((m, i) => tone(base * m, 0.16, 'square', 0.07, i * 0.06));
      noise(0.35, 0.1, 5000, 'highpass', 0.02);
    },
    concede() { tone(300, 0.45, 'sawtooth', 0.1, 0, 0.4); noise(0.3, 0.15, 400); },
    spawn() { tone(500, 0.12, 'sine', 0.12, 0, 2.2); tone(1200, 0.06, 'sine', 0.05, 0.08); },
    land() { noise(0.08, 0.1, 900); tone(180, 0.08, 'sine', 0.1, 0, 0.7); },
    warn() { [880, 660].forEach((f, i) => tone(f, 0.1, 'square', 0.05, i * 0.1)); },
    over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.14, i * 0.16)); },
    start() { [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'triangle', 0.13, i * 0.07)); }
  };

  // ---------- 状態 ----------
  let S = null;
  let best = 0;
  try { best = Number(localStorage.getItem('fueru-yukidama-hockey-best') || 0); } catch (e) { best = 0; }

  const flakes = [];
  for (let i = 0; i < 34; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 2, s: 0.2 + Math.random() * 0.5, w: Math.random() * 6 });
  const scratches = [];
  for (let i = 0; i < 22; i++) scratches.push({ x: L + Math.random() * (R - L), y: T + Math.random() * (B - T), a: Math.random() * Math.PI, l: 12 + Math.random() * 40 });

  let puckId = 0;
  function makePuck(x, y, vx, vy, drop) {
    return { id: puckId++, x, y, vx, vy, sq: 0, sqA: 0, drop: drop ? 1 : 0, still: 0, trail: [], blink: Math.random() * 4 };
  }

  function newState() {
    return {
      running: false, over: false, t: 0,
      pucks: [makePuck(W / 2 + (Math.random() * 40 - 20), MID + 70, 0, 0, false)],
      pending: [],               // {delay, x} 落ちてくる予定のゆきだま
      player: { x: W / 2, y: B - 70, px: W / 2, py: B - 70, vx: 0, vy: 0, tx: W / 2, ty: B - 70, sq: 0, sqA: 0, mood: 0 },
      cpu: { x: W / 2, y: T + 60, px: W / 2, py: T + 60, vx: 0, vy: 0, tx: W / 2, ty: T + 60, sq: 0, sqA: 0, mood: 0, think: 0, err: 0 },
      hearts: HEARTS, score: 0, shown: 0, goals: 0, combo: 0, maxCombo: 0, lastGoalT: -99, maxPucks: 1,
      nextSnowT: 35, particles: [], floaters: [], shake: 0, flash: 0, flashCol: COL.gold, slow: 0,
      goalGlowTop: 0, goalGlowBot: 0, banner: null
    };
  }

  // ---------- 入力 ----------
  const keys = {};
  let pointerActive = false;
  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function setTarget(p, isTouch) {
    if (!S) return;
    S.player.tx = p.x; S.player.ty = p.y - (isTouch ? 26 : 0);
  }
  canvas.addEventListener('pointerdown', e => {
    pointerActive = true; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    setTarget(canvasPos(e), e.pointerType === 'touch'); e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || pointerActive) setTarget(canvasPos(e), e.pointerType === 'touch');
    e.preventDefault();
  });
  const endPtr = () => { pointerActive = false; };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  window.addEventListener('keydown', e => {
    const k = e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(k)) e.preventDefault();
    keys[k.toLowerCase()] = true;
    if ((k === 'Enter' || k === ' ') && !S.running && !(e.target && e.target.tagName === 'BUTTON')) {
      if (!$('intro').classList.contains('hidden')) start();
      else if (!$('result').classList.contains('hidden')) start();
    }
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  // ---------- HUD ----------
  const heartSVG = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.1-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="#ff5a6e" stroke="#fff" stroke-width="2"/></svg>';
  function renderHearts() {
    let h = '';
    for (let i = 0; i < HEARTS; i++) h += heartSVG.replace('<svg', i < S.hearts ? '<svg' : '<svg class="lost"');
    $('hudHearts').innerHTML = h;
  }
  let lastMult = 1;
  function updateHUD() {
    const diff = S.score - S.shown;
    if (diff > 0) {
      S.shown += Math.max(1, Math.ceil(diff * 0.12));
      if (S.shown > S.score) S.shown = S.score;
      $('hudScore').classList.add('pop');
    } else $('hudScore').classList.remove('pop');
    $('hudScore').textContent = S.shown.toLocaleString();
    const m = livePucks();
    if (m !== lastMult) {
      lastMult = m; const el = $('hudMult');
      el.textContent = '×' + m; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    }
  }
  function livePucks() { return S.pucks.length + S.pending.length; }

  // ---------- 演出 ----------
  function burst(x, y, n, colors, speed, life, size) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.9);
      S.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.6 + Math.random() * 0.6), max: life,
        c: colors[(Math.random() * colors.length) | 0], r: size * (0.5 + Math.random()), spin: Math.random() * 6, kind: Math.random() < 0.35 ? 'star' : 'dot' });
    }
  }
  function floater(x, y, text, color, size, life) {
    S.floaters.push({ x, y, text, color, size, life: life || 1.1, max: life || 1.1 });
  }

  // ---------- 生成 ----------
  function capNow() { return Math.min(MAXP, 3 + Math.floor(S.t / 30)); } // 30びょうごとに上限+1
  function queueSpawn(delay, force) {
    if (livePucks() >= (force ? MAXP : capNow())) return false;
    S.pending.push({ delay, x: 70 + Math.random() * (W - 140) });
    return true;
  }
  function spawnPending(dt) {
    for (let i = S.pending.length - 1; i >= 0; i--) {
      const p = S.pending[i];
      p.delay -= dt;
      if (p.delay <= 0) {
        S.pending.splice(i, 1);
        let x = p.x, y = MID;
        for (let k = 0; k < 10; k++) {
          if (!S.pucks.some(q => Math.hypot(q.x - x, q.y - y) < PR * 2.5)) break;
          x = 60 + Math.random() * (W - 120); y = MID + (Math.random() * 60 - 30);
        }
        const pk = makePuck(x, y, (Math.random() - 0.5) * 3, (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 1.5), true);
        S.pucks.push(pk);
        sfx.spawn();
      }
    }
  }

  // ---------- CPU(シロクマ) ----------
  function cpuSpeed() { return 2.2 + Math.min(S.t, 150) / 150 * 4.0 + Math.min(S.goals, 12) * 0.08; }
  function cpuAI() {
    const c = S.cpu;
    c.think -= 1;
    if (c.think > 0) return;
    c.think = Math.max(3, 13 - S.t / 12) | 0;
    c.err = (Math.random() - 0.5) * Math.max(10, 64 - S.t * 0.4);
    // いちばん あぶないゆきだま を さがす
    let target = null, bestScore = 1e9;
    for (const p of S.pucks) {
      if (p.drop > 0) continue;
      let sc;
      if (p.vy < -0.3) sc = (p.y - T) / (-p.vy);          // 上にむかってくる:到達までのフレーム
      else if (p.y < MID) sc = 40 + (p.y - T) * 0.3;     // じぶんの陣地にいる
      else sc = 200 + (p.y - MID);
      if (sc < bestScore) { bestScore = sc; target = p; }
    }
    const homeY = T + 46;
    if (!target) { c.tx = W / 2; c.ty = homeY; return; }
    const sp = Math.hypot(target.vx, target.vy);
    c.aggro = Math.random() < 0.25 + S.t / 80;   // さいしょは まもりがち、だんだん せめてくる
    if ((c.aggro || sp < 1) && target.y < MID - 10 && (sp < 5 || target.vy > 0.5) && target.y > T + 20) {
      // こうげき:ゆきだまの上がわから 下へうちおろす
      c.tx = target.x + c.err * 0.4; c.ty = target.y - (PR + MR) * 0.6;
      if (Math.abs(c.x - target.x) < 30 && c.y < target.y) c.ty = target.y + 10;
    } else if (target.vy < -0.3) {
      // まもり:ゴール前で とうちゃく地点を よそく
      const tFrames = Math.max(0, (target.y - homeY) / -target.vy);
      let px = target.x + target.vx * tFrames;
      const span = (R - PR) - (L + PR);
      let rel = ((px - (L + PR)) % (2 * span) + 2 * span) % (2 * span);
      px = (L + PR) + (rel > span ? 2 * span - rel : rel);
      c.tx = Math.max(GX0 - 10, Math.min(GX1 + 10, px + c.err));
      c.ty = homeY;
    } else {
      c.tx = W / 2 + (target.x - W / 2) * 0.4 + c.err; c.ty = homeY;
    }
  }

  // ---------- 物理 ----------
  function moveMallet(m, maxStep, minY, maxY) {
    let dx = m.tx - m.x, dy = m.ty - m.y;
    const d = Math.hypot(dx, dy);
    if (d > maxStep) { dx = dx / d * maxStep; dy = dy / d * maxStep; }
    m.x += dx; m.y += dy;
    m.x = Math.max(L + MR, Math.min(R - MR, m.x));
    m.y = Math.max(minY, Math.min(maxY, m.y));
  }
  function collideMallet(m, p, who) {
    const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy), min = PR + MR;
    if (d >= min || d === 0) return;
    const nx = dx / d, ny = dy / d;
    p.x = m.x + nx * min; p.y = m.y + ny * min;
    const rvx = p.vx - m.vx, rvy = p.vy - m.vy;
    const rel = rvx * nx + rvy * ny;
    if (rel < 0) {
      p.vx -= 1.9 * rel * nx; p.vy -= 1.9 * rel * ny;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > MAX_SPEED) { p.vx *= MAX_SPEED / sp; p.vy *= MAX_SPEED / sp; }
      const hit = Math.min(MAX_SPEED, -rel);
      p.sq = Math.min(0.45, 0.12 + hit * 0.03); p.sqA = Math.atan2(ny, nx);
      m.sq = Math.min(0.3, 0.08 + hit * 0.02); m.sqA = Math.atan2(ny, nx);
      if (hit > 2) {
        sfx.hit(hit);
        burst(p.x - nx * PR, p.y - ny * PR, 3 + (hit / 2 | 0), ['#ffffff', '#cfe6ff', who === 'p' ? COL.coral : COL.mint], 1.5 + hit * 0.25, 0.45, 2.2);
        if (hit > 11) S.shake = Math.max(S.shake, 3);
      }
    }
  }
  function collidePost(p, px, py) {
    const dx = p.x - px, dy = p.y - py, d = Math.hypot(dx, dy);
    if (d >= PR || d === 0) return;
    const nx = dx / d, ny = dy / d;
    p.x = px + nx * PR; p.y = py + ny * PR;
    const rel = p.vx * nx + p.vy * ny;
    if (rel < 0) {
      p.vx -= 1.85 * rel * nx; p.vy -= 1.85 * rel * ny; sfx.clack();
      if (-rel > 3 && S.t - (S.lastPost || -9) > 1) { // ニアミス演出
        S.lastPost = S.t;
        floater(px, py + (py === T ? 34 : -34), py === T ? 'おしい!' : 'セーフ!', py === T ? COL.gold : COL.mint, 20, 0.8);
        burst(px, py, 8, ['#ffffff', py === T ? COL.gold : COL.mint], 3, 0.5, 2.4);
        S.shake = Math.max(S.shake, 4);
      }
    }
  }

  function step(dt) {
    S.t += dt;
    const P = S.player, C = S.cpu;
    // キーボード
    const kx = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
    const ky = (keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0);
    if (kx || ky) { P.tx = P.x + kx * 40; P.ty = P.y + ky * 40; }

    cpuAI();
    P.px = P.x; P.py = P.y; C.px = C.x; C.py = C.y;
    const pMax = 26 / SUB, cMax = cpuSpeed() / SUB;
    for (let s = 0; s < SUB; s++) {
      const ox = P.x, oy = P.y, cx0 = C.x, cy0 = C.y;
      moveMallet(P, (kx || ky) ? 9 / SUB : pMax, MID + 6, B - MR + 6);
      moveMallet(C, cMax, T + MR - 6, MID - 6);
      P.vx = (P.x - ox) * SUB; P.vy = (P.y - oy) * SUB;
      C.vx = (C.x - cx0) * SUB; C.vy = (C.y - cy0) * SUB;
      for (const p of S.pucks) {
        if (p.drop > 0) continue;
        p.x += p.vx / SUB; p.y += p.vy / SUB;
        collideMallet(P, p, 'p');
        collideMallet(C, p, 'c');
        // かべ
        if (p.x < L + PR) { p.x = L + PR; if (p.vx < 0) { sfx.wall(-p.vx); p.vx = -p.vx * 0.9; p.sq = 0.15; p.sqA = 0; } }
        if (p.x > R - PR) { p.x = R - PR; if (p.vx > 0) { sfx.wall(p.vx); p.vx = -p.vx * 0.9; p.sq = 0.15; p.sqA = 0; } }
        const inMouth = p.x > GX0 && p.x < GX1;
        if (!inMouth) {
          if (p.y < T + PR) { p.y = T + PR; if (p.vy < 0) { sfx.wall(-p.vy); p.vy = -p.vy * 0.9; p.sq = 0.15; p.sqA = Math.PI / 2; } }
          if (p.y > B - PR) { p.y = B - PR; if (p.vy > 0) { sfx.wall(p.vy); p.vy = -p.vy * 0.9; p.sq = 0.15; p.sqA = Math.PI / 2; } }
        }
        collidePost(p, GX0, T); collidePost(p, GX1, T); collidePost(p, GX0, B); collidePost(p, GX1, B);
      }
      // ゆきだま同士
      for (let i = 0; i < S.pucks.length; i++) {
        const a = S.pucks[i]; if (a.drop > 0) continue;
        for (let j = i + 1; j < S.pucks.length; j++) {
          const b = S.pucks[j]; if (b.drop > 0) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d >= PR * 2 || d === 0) continue;
          const nx = dx / d, ny = dy / d, ov = (PR * 2 - d) / 2;
          a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const imp = -rel * 0.95;
            a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
            a.sq = b.sq = Math.min(0.3, 0.05 + imp * 0.03); a.sqA = b.sqA = Math.atan2(ny, nx);
            if (imp > 2) { sfx.clack(); burst((a.x + b.x) / 2, (a.y + b.y) / 2, 3, ['#ffffff', '#cfe6ff'], 1.5, 0.35, 1.8); }
          }
        }
      }
    }

    // ゴール判定・まさつ
    for (let i = S.pucks.length - 1; i >= 0; i--) {
      const p = S.pucks[i];
      if (p.drop > 0) {
        p.drop -= dt / 0.55;
        if (p.drop <= 0) { p.drop = 0; p.sq = 0.4; p.sqA = Math.PI / 2; sfx.land(); burst(p.x, p.y + PR * 0.6, 8, ['#ffffff', '#cfe6ff'], 2, 0.4, 2); }
        continue;
      }
      p.vx *= 0.996; p.vy *= 0.996;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp < 0.5) {
        p.still += dt;
        if (p.still > 3.5 && p.y < MID) { // 上で止まったら そっと下へ
          p.vy += 1.2; p.vx += (W / 2 - p.x) * 0.01; p.still = 0;
        }
      } else p.still = 0;
      p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 6) p.trail.shift();
      if (p.y < T - PR * 0.3) { S.pucks.splice(i, 1); onGoal(p, true); }
      else if (p.y > B + PR * 0.3) { S.pucks.splice(i, 1); onGoal(p, false); }
    }
    spawnPending(dt);

    // じかんでも ゆきがふる
    if (S.t >= S.nextSnowT) {
      S.nextSnowT += 22;
      if (queueSpawn(0.9)) { sfx.warn(); S.banner = { text: 'ゆきが ふってきた! +1', life: 1.6, max: 1.6, color: COL.mint }; }
    }
    S.maxPucks = Math.max(S.maxPucks, livePucks());

    // 演出の時間すすめ
    for (const m of [P, C]) { m.sq *= 0.82; if (m.mood > 0) m.mood -= dt; }
    for (const p of S.pucks) p.sq *= 0.84;
    S.particles = S.particles.filter(q => { q.x += q.vx; q.y += q.vy; q.vx *= 0.94; q.vy *= 0.94; q.vy += 0.05; q.life -= dt; q.spin += 0.2; return q.life > 0; });
    S.floaters = S.floaters.filter(f => { f.y -= 0.6; f.life -= dt; return f.life > 0; });
    if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
    S.shake *= 0.86; S.flash *= 0.88; S.goalGlowTop *= 0.93; S.goalGlowBot *= 0.93;
  }

  function onGoal(p, mine) {
    if (mine) {
      const mult = S.pucks.length + 1 + S.pending.length; // このゆきだまも ふくめた数
      S.combo = (S.t - S.lastGoalT < 2.5) ? S.combo + 1 : 1;
      S.lastGoalT = S.t;
      S.maxCombo = Math.max(S.maxCombo, S.combo);
      const pts = 100 * mult * S.combo;
      S.score += pts; S.goals++;
      sfx.goal(S.combo);
      S.shake = 9 + S.combo * 2; S.flash = 0.5; S.flashCol = COL.gold; S.goalGlowTop = 1;
      S.slow = 0.18;
      S.cpu.mood = -1.2; // めをまわす
      S.player.mood = 1.2;
      burst(p.x, T + 4, 30 + S.combo * 6, [COL.gold, COL.coral, COL.mint, '#ffffff'], 6, 1.1, 3.2);
      floater(Math.max(70, Math.min(W - 70, p.x)), T + 50, '+' + pts.toLocaleString(), '#ffffff', 26 + Math.min(14, S.combo * 3), 1.2);
      if (S.combo >= 2) floater(W / 2, MID - 30, S.combo + ' コンボ!', COL.gold, 30 + S.combo * 3, 1.2);
      // おなじゆきだまが もどってきて、さらに1こ ふえる
      queueSpawn(0.55, true);
      if (queueSpawn(0.85)) floater(W / 2, MID + 30, 'ゆきだま +1', COL.mint, 22, 1.0);
      else floater(W / 2, MID + 30, 'いまは これで MAX!', '#ffffff', 18, 1.0);
    } else {
      S.hearts--;
      S.combo = 0;
      sfx.concede();
      S.shake = 16; S.flash = 0.7; S.flashCol = COL.coral; S.goalGlowBot = 1;
      S.slow = 0.25;
      S.cpu.mood = 1.2; S.player.mood = -1.2;
      burst(p.x, B - 4, 26, [COL.coral, '#ffffff', '#ffb3c0'], 5, 0.9, 3);
      floater(W / 2, B - 70, S.hearts > 0 ? 'いたっ!' : 'ゲームセット', COL.coral, 28, 1.1);
      renderHearts();
      const hs = $('hudHearts').children[S.hearts];
      if (hs) hs.animate([{ transform: 'scale(1.6) rotate(-20deg)' }, { transform: 'scale(.75)' }], { duration: 400 });
      if (livePucks() === 0) queueSpawn(0.8, true);
      if (S.hearts <= 0) endGame();
    }
  }

  // ---------- 描画 ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawRink(time) {
    // 外わく(ボード)
    ctx.fillStyle = '#22356a'; rr(0, 0, W, H, 22); ctx.fill();
    // ゴールポケット
    for (const top of [true, false]) {
      const gy = top ? 0 : B, gh = T;
      ctx.fillStyle = '#0e1733'; rr(GX0 - 4, gy - (top ? 6 : 0), GW + 8, gh + 6, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1;
      for (let x = GX0 + 8; x < GX1; x += 12) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy + gh); ctx.stroke(); }
      for (let y = gy + 6; y < gy + gh; y += 8) { ctx.beginPath(); ctx.moveTo(GX0, y); ctx.lineTo(GX1, y); ctx.stroke(); }
      const glow = top ? S.goalGlowTop : S.goalGlowBot;
      if (glow > 0.02) {
        ctx.fillStyle = top ? `rgba(255,200,69,${glow * 0.8})` : `rgba(255,90,110,${glow * 0.8})`;
        rr(GX0 - 4, gy - (top ? 6 : 0), GW + 8, gh + 6, 10); ctx.fill();
      }
    }
    // こおり
    const g = ctx.createLinearGradient(0, T, 0, B);
    g.addColorStop(0, '#d7ebff'); g.addColorStop(0.5, '#f2f9ff'); g.addColorStop(1, '#d2e7ff');
    ctx.fillStyle = g; rr(L, T, R - L, B - T, 16); ctx.fill();
    // こおりのキズ
    ctx.strokeStyle = 'rgba(120,160,210,.18)'; ctx.lineWidth = 1;
    for (const s of scratches) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(s.a) * s.l, s.y + Math.sin(s.a) * s.l); ctx.stroke(); }
    // ライン
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,90,110,.55)';
    ctx.beginPath(); ctx.moveTo(L, MID); ctx.lineTo(R, MID); ctx.stroke();
    ctx.strokeStyle = 'rgba(79,214,196,.6)';
    ctx.beginPath(); ctx.arc(W / 2, MID, 48, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(79,214,196,.6)'; ctx.beginPath(); ctx.arc(W / 2, MID, 5, 0, Math.PI * 2); ctx.fill();
    // ゴール前の半円
    ctx.strokeStyle = 'rgba(255,200,69,.8)';
    ctx.beginPath(); ctx.arc(W / 2, T, 70, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,90,110,.7)';
    ctx.beginPath(); ctx.arc(W / 2, B, 70, Math.PI, Math.PI * 2); ctx.stroke();
    // ゴールポスト
    for (const [x, y, c] of [[GX0, T, COL.gold], [GX1, T, COL.gold], [GX0, B, COL.coral], [GX1, B, COL.coral]]) {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 1.5, y - 1.5, 2, 0, Math.PI * 2); ctx.fill();
    }
    // ボードのふち
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(GX0, T); ctx.lineTo(L + 16, T); ctx.arcTo(L, T, L, T + 16, 16); ctx.lineTo(L, B - 16); ctx.arcTo(L, B, L + 16, B, 16); ctx.lineTo(GX0, B);
    ctx.moveTo(GX1, T); ctx.lineTo(R - 16, T); ctx.arcTo(R, T, R, T + 16, 16); ctx.lineTo(R, B - 16); ctx.arcTo(R, B, R - 16, B, 16); ctx.lineTo(GX1, B);
    ctx.stroke();
    // かべの小さなライト
    for (let i = 0; i < 6; i++) {
      const y = T + 40 + i * ((B - T - 80) / 5);
      const on = (Math.sin(time * 3 + i) > 0.2);
      for (const x of [L - 7, R + 7]) {
        ctx.fillStyle = on ? (i % 2 ? COL.gold : COL.mint) : 'rgba(255,255,255,.15)';
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawSnowball(p, time) {
    const sp = Math.hypot(p.vx, p.vy);
    const dropY = p.drop > 0 ? -Math.pow(p.drop, 2) * 160 : 0;
    // 影
    const shS = p.drop > 0 ? 1 - p.drop * 0.6 : 1;
    ctx.fillStyle = 'rgba(24,38,74,.18)';
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + PR * 0.7, PR * shS, PR * 0.45 * shS, 0, 0, Math.PI * 2); ctx.fill();
    // 速いときの残像
    if (sp > 7 && p.drop === 0) {
      for (let i = 0; i < p.trail.length; i++) {
        const t = p.trail[i];
        ctx.fillStyle = `rgba(255,255,255,${0.08 + i * 0.05})`;
        ctx.beginPath(); ctx.arc(t.x, t.y, PR * (0.5 + i * 0.08), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.save();
    ctx.translate(p.x, p.y + dropY);
    // のび(速さ方向)とつぶれ(衝突方向)
    if (sp > 1 && p.drop === 0) {
      const a = Math.atan2(p.vy, p.vx), st = 1 + Math.min(0.28, sp * 0.018);
      ctx.rotate(a); ctx.scale(st, 1 / st); ctx.rotate(-a);
    }
    if (p.sq > 0.01) { ctx.rotate(p.sqA); ctx.scale(1 - p.sq, 1 + p.sq * 0.8); ctx.rotate(-p.sqA); }
    // からだ
    const g = ctx.createRadialGradient(-PR * 0.35, -PR * 0.4, 2, 0, 0, PR * 1.1);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#eef6ff'); g.addColorStop(1, '#b9d6f5');
    ctx.fillStyle = g; ctx.strokeStyle = '#7fa8d6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, PR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // かお(すすむ向きを みる)
    const lookA = sp > 0.6 ? Math.atan2(p.vy, p.vx) : 0;
    const lx = sp > 0.6 ? Math.cos(lookA) * 2.5 : 0, ly = sp > 0.6 ? Math.sin(lookA) * 2 : 0;
    const scared = p.vy > 3 && p.y > MID + 60;
    const blink = ((time + p.blink) % 3.5) < 0.12;
    ctx.fillStyle = COL.navy;
    if (blink) {
      ctx.fillRect(-6 + lx, -2 + ly, 4, 1.6); ctx.fillRect(2 + lx, -2 + ly, 4, 1.6);
    } else {
      ctx.beginPath(); ctx.arc(-4 + lx, -1.5 + ly, scared ? 2.6 : 2, 0, Math.PI * 2); ctx.arc(4 + lx, -1.5 + ly, scared ? 2.6 : 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4.6 + lx, -2.3 + ly, 0.8, 0, Math.PI * 2); ctx.arc(3.4 + lx, -2.3 + ly, 0.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,140,160,.7)';
    ctx.beginPath(); ctx.arc(-7 + lx, 2.5 + ly, 2, 0, Math.PI * 2); ctx.arc(7 + lx, 2.5 + ly, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COL.navy; ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (scared) ctx.arc(lx, 4 + ly, 2, 0, Math.PI * 2);
    else ctx.arc(lx, 1.5 + ly, 2.6, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  function malletBase(m, ring, body, knob) {
    // 影
    ctx.fillStyle = 'rgba(24,38,74,.22)';
    ctx.beginPath(); ctx.ellipse(m.x + 4, m.y + MR * 0.75, MR, MR * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(m.x, m.y);
    if (m.sq > 0.01) { ctx.rotate(m.sqA); ctx.scale(1 - m.sq, 1 + m.sq * 0.6); ctx.rotate(-m.sqA); }
    ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(0, 0, MR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 0, MR * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = knob; ctx.beginPath(); ctx.arc(0, -2, MR * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-7, -10, 6, 3.5, -0.6, 0, Math.PI * 2); ctx.fill();
  }
  function eyes(mood, time, look) {
    ctx.fillStyle = COL.navy; ctx.strokeStyle = COL.navy; ctx.lineWidth = 2; ctx.lineCap = 'round';
    if (mood > 0) { // うれしい ^ ^
      for (const sx of [-5, 5]) { ctx.beginPath(); ctx.moveTo(sx - 3, -1); ctx.lineTo(sx, -4); ctx.lineTo(sx + 3, -1); ctx.stroke(); }
    } else if (mood < 0) { // めがまわる @ @
      for (const sx of [-5, 5]) { ctx.beginPath(); ctx.arc(sx, -2, 3, time * 12, time * 12 + Math.PI * 1.5); ctx.stroke(); }
    } else {
      const bl = (time % 3) < 0.1;
      for (const sx of [-5, 5]) {
        if (bl) ctx.fillRect(sx - 2.5, -3, 5, 1.6);
        else { ctx.beginPath(); ctx.arc(sx + look, -3, 2.3, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }
  function drawPlayer(m, time) {
    malletBase(m, COL.coral, '#e24257', '#ff8a98');
    const look = Math.max(-1.5, Math.min(1.5, m.vx * 0.3));
    eyes(m.mood, time, look);
    // まゆ(きりっ)
    if (m.mood === 0 || Math.abs(m.mood) < 0.01) {
      ctx.strokeStyle = COL.navy; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-3, -7); ctx.moveTo(8, -8); ctx.lineTo(3, -7); ctx.stroke();
    }
    ctx.strokeStyle = COL.navy; ctx.lineWidth = 1.6; ctx.beginPath();
    if (m.mood < 0) ctx.arc(0, 6, 3, Math.PI * 1.1, Math.PI * 1.9); else ctx.arc(0, 2, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // ゴールドのはちまき
    ctx.strokeStyle = COL.gold; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -2, MR * 0.5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.restore();
  }
  function drawCPU(m, time) {
    // シロクマのみみ
    ctx.save(); ctx.translate(m.x, m.y);
    const bob = Math.sin(time * 4) * 1.2;
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#f4f8ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx * MR * 0.75, -MR * 0.72 + bob, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = COL.mint; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#ffc0cc'; ctx.beginPath(); ctx.arc(sx * MR * 0.75, -MR * 0.72 + bob, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    malletBase(m, COL.mint, '#2fb3a3', '#f4f8ff');
    const look = Math.max(-1.5, Math.min(1.5, m.vx * 0.3));
    eyes(m.mood, time, look);
    // はな
    ctx.fillStyle = COL.navy; ctx.beginPath(); ctx.ellipse(0, 3, 3.2, 2.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COL.navy; ctx.lineWidth = 1.4; ctx.beginPath();
    ctx.moveTo(0, 5); ctx.lineTo(0, 7);
    if (m.mood > 0) { ctx.moveTo(-4, 7); ctx.quadraticCurveTo(0, 11, 4, 7); }
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    for (const q of S.particles) {
      const a = Math.max(0, q.life / q.max);
      ctx.globalAlpha = a; ctx.fillStyle = q.c;
      if (q.kind === 'star') {
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.spin);
        const r = q.r * 1.4;
        ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.3, -r * 0.3); ctx.lineTo(r, 0); ctx.lineTo(r * 0.3, r * 0.3);
        ctx.lineTo(0, r); ctx.lineTo(-r * 0.3, r * 0.3); ctx.lineTo(-r, 0); ctx.lineTo(-r * 0.3, -r * 0.3); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else { ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
  function outlinedText(text, x, y, size, color) {
    ctx.font = `900 ${size}px system-ui, "Hiragino Maru Gothic ProN", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size * 0.2); ctx.strokeStyle = COL.navy;
    ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
  }

  function draw(time) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (S.shake > 0.3) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    drawRink(time);
    // おちてくる予告(かげ)
    for (const p of S.pending) {
      const k = Math.max(0, 1 - p.delay / 0.9);
      ctx.strokeStyle = `rgba(79,214,196,${0.3 + k * 0.5})`; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(p.x, MID, PR + 6 - k * 4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const p of S.pucks) if (p.drop === 0) drawSnowball(p, time);
    drawCPU(S.cpu, time);
    drawPlayer(S.player, time);
    for (const p of S.pucks) if (p.drop > 0) drawSnowball(p, time);
    drawParticles();
    // ふりつもる雪(手前)
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (const f of flakes) { ctx.beginPath(); ctx.arc(f.x + Math.sin(time + f.w) * 4, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }
    for (const f of S.floaters) {
      const k = f.life / f.max, pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      outlinedText(f.text, f.x, f.y, f.size * pop, f.color);
    }
    ctx.globalAlpha = 1;
    if (S.banner) {
      const k = S.banner.life / S.banner.max;
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.fillStyle = 'rgba(24,38,74,.85)'; rr(50, MID - 92, W - 100, 36, 18); ctx.fill();
      outlinedText(S.banner.text, W / 2, MID - 74, 18, S.banner.color);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (S.flash > 0.02) {
      ctx.globalAlpha = S.flash * 0.35; ctx.fillStyle = S.flashCol; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    }
  }

  // ---------- ループ ----------
  let lastTs = 0, acc = 0;
  const FIX = 1 / 60;
  function frame(ts) {
    const time = ts / 1000;
    const dt = Math.min(0.1, (ts - (lastTs || ts)) / 1000); lastTs = ts;
    for (const f of flakes) { f.y += f.s; if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; } }
    if (S.running) {
      let scale = 1;
      if (S.slow > 0) { S.slow -= dt; scale = 0.3; }
      acc += dt * scale;
      let n = 0;
      while (acc >= FIX && n < 8) { step(FIX); acc -= FIX; n++; if (!S.running) break; }
      updateHUD();
    } else {
      // 待機中:シロクマとマレットがゆらゆら
      S.cpu.x = W / 2 + Math.sin(time * 1.3) * 40; S.cpu.vx = Math.cos(time * 1.3) * 2;
      S.particles = S.particles.filter(q => { q.x += q.vx; q.y += q.vy; q.vx *= 0.94; q.vy *= 0.94; q.vy += 0.05; q.life -= dt; return q.life > 0; });
      S.floaters = S.floaters.filter(f => { f.y -= 0.6; f.life -= dt; return f.life > 0; });
      S.shake *= 0.86; S.flash *= 0.88;
      if (S.shown < S.score) updateHUD();
    }
    draw(time);
    requestAnimationFrame(frame);
  }

  // ---------- 開始・終了 ----------
  function start() {
    initAudio();
    S = newState();
    S.running = true;
    lastMult = 0; acc = 0;
    $('intro').classList.add('hidden'); $('result').classList.add('hidden');
    renderHearts(); updateHUD();
    sfx.start();
    floater(W / 2, MID + 140, 'うえのゴールへ はじけ!', COL.gold, 22, 1.8);
  }
  function endGame() {
    S.running = false; S.over = true;
    S.player.mood = -9; S.cpu.mood = 9;
    setTimeout(() => sfx.over(), 250);
    const newBest = S.score > best;
    if (newBest) { best = S.score; try { localStorage.setItem('fueru-yukidama-hockey-best', String(best)); } catch (e) {} }
    setTimeout(() => {
      $('resTitle').textContent = newBest && S.score > 0 ? 'ベストこうしん!' : 'おしまい!';
      $('resScore').textContent = S.score.toLocaleString();
      $('resBest').textContent = newBest && S.score > 0 ? '★ じこベスト!' : 'ベスト ' + best.toLocaleString();
      $('stGoals').textContent = S.goals;
      $('stCombo').textContent = S.maxCombo;
      $('stMax').textContent = S.maxPucks + 'こ';
      $('stTime').textContent = Math.floor(S.t) + 'びょう';
      $('result').classList.remove('hidden');
      $('retryBtn').focus();
    }, 900);
  }
  $('startBtn').addEventListener('click', start);
  $('retryBtn').addEventListener('click', start);
  $('shareBtn').addEventListener('click', () => {
    const balls = '⚪'.repeat(Math.min(MAXP, S.maxPucks));
    const text = `ふえるふえる!ゆきだまホッケー\n🏒 ${S.score.toLocaleString()}点 / ゴール${S.goals} / ${S.maxCombo}コンボ\n${balls}`;
    const done = () => { $('shareBtn').textContent = 'コピーしたよ!'; setTimeout(() => { $('shareBtn').textContent = 'けっかをコピー'; }, 1500); };
    try { navigator.clipboard.writeText(text).then(done, done); } catch (e) { done(); }
  });

  S = newState();
  renderHearts();
  window.__yukidama = { get S() { return S; } }; // 動作確認用
  requestAnimationFrame(frame);
})();
