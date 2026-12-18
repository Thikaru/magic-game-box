// かさねて倍々!トナカイわなげ
// テーマカラー: navy #1b2a4a / snow #f4f7ff / brown #9a5b34 / red #e8424f / gold #f6c445
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { navy: '#1b2a4a', snow: '#f4f7ff', brown: '#9a5b34', brownDark: '#6b3b1f', tan: '#e0b080',
    red: '#e8424f', gold: '#f6c445', green: '#3fb37f', sky2: '#3b4f86', antler: '#d9b48a' };
  const RING_COLORS = [C.red, C.gold, C.green, '#5ec8f2', '#ff8fc8'];

  // レーン(奥行き)。z=0 が手前、1 が奥
  const LANES = [0.12, 0.38, 0.63, 0.88];
  const LANE_BASE = [10, 20, 30, 50];
  const MAX_STACK = 5;
  const START_RINGS = 5, MAX_RINGS = 7;
  // あたり判定の許容(手前スケールのpx)。さいしょの40びょうは ゆるめ
  const hitTol = t => 30 + Math.max(0, 16 * (1 - t / 40));
  const HEAD_DX = 46;                  // 体の中心から頭(ツノ)までの距離

  const scaleZ = z => 1.3 * (1 - 0.62 * z);
  const groundY = z => 1090 - z * 610;
  const antlerY = z => groundY(z) - 150 * scaleZ(z);
  const screenX = (wx, z) => 360 + wx * scaleZ(z);

  const cv = document.getElementById('game');
  let ctx = cv.getContext('2d');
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
  function noise(dur, vol = 0.2, delay = 0, freq = 900) {
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    s.buffer = buf; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start(ac.currentTime + delay);
  }
  const NOTES = [523, 587, 659, 784, 880, 1046, 1175, 1318];
  const sfx = {
    throw() { noise(0.18, 0.08, 0, 2400); tone(300, 0.15, 'sine', 0.05, 600); },
    hit(n) { const f = NOTES[Math.min(n - 1, 7)]; tone(f, 0.12, 'triangle', 0.16); tone(f * 1.5, 0.18, 'sine', 0.08, 0, 0.05); },
    rim() { tone(1400, 0.25, 'square', 0.05, 1300); tone(2100, 0.2, 'sine', 0.06, 0, 0.03); tone(1500, 0.15, 'square', 0.04, 0, 0.14); },
    miss() { noise(0.2, 0.18, 0, 500); tone(180, 0.2, 'sine', 0.08, 90); },
    cash(n) {
      for (let i = 0; i < n + 2; i++) tone(NOTES[Math.min(i, 7)] * (i > 4 ? 1.5 : 1), 0.12, 'square', 0.07, 0, i * 0.055);
      noise(0.1, 0.06, 0, 4000);
    },
    full() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, 0, i * 0.07)); },
    bonus() { tone(1046, 0.1, 'sine', 0.1); tone(1568, 0.16, 'sine', 0.1, 0, 0.08); },
    end() { [659, 523, 440, 349].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, 0, i * 0.13)); },
  };

  // ---------- 背景データ ----------
  const stars = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * 360, r: Math.random() * 2 + 0.6, p: Math.random() * 6 }));
  const pines = Array.from({ length: 11 }, (_, i) => ({ x: i * 72 - 10 + Math.random() * 30, h: 70 + Math.random() * 60 }));
  const flakes = Array.from({ length: 50 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 30 + Math.random() * 50, r: 1.5 + Math.random() * 2.5, p: Math.random() * 6 }));

  // ---------- 状態 ----------
  let state = 'intro';
  let deer = [], flying = [], parts = [], floats = [], dropped = [];
  let score = 0, shownScore = 0, rings = START_RINGS, elapsed = 0, spawnTimer = 0, cooldown = 0;
  let throws = 0, hits = 0, bestStack = 0, bestCash = 0, log = [], shake = 0, flash = 0, endTimer = 0, ringPulse = 0;
  let aim = { lane: 1, wx: 0 }, aiming = false, keys = {};
  let colorIdx = 0;
  let bestScore = 0;
  try { bestScore = +localStorage.getItem('reindeerRingTossBest') || 0; } catch (e) { bestScore = 0; }

  function reset() {
    deer = []; flying = []; parts = []; floats = []; dropped = [];
    score = 0; shownScore = 0; rings = START_RINGS; elapsed = 0; spawnTimer = 0.6; cooldown = 0;
    throws = 0; hits = 0; bestStack = 0; bestCash = 0; log = []; shake = 0; flash = 0; endTimer = 0;
    aim = { lane: 1, wx: 0 }; aiming = false; colorIdx = 0;
  }

  // ---------- 難易度 ----------
  function lanesOpen() { return elapsed < 12 ? 2 : elapsed < 30 ? 3 : 4; }
  function spawnDeer() {
    const open = lanesOpen();
    let lane = Math.floor(Math.random() * open);
    // 同じレーンに近すぎる個体がいれば別のレーンに
    const dir = Math.random() < 0.5 ? 1 : -1;
    const s = scaleZ(LANES[lane]);
    const edge = 360 / s + 90;
    const crowded = deer.some(d => d.lane === lane && d.dir === dir && Math.abs(d.wx - (-dir * edge)) < 150);
    if (crowded) lane = (lane + 1) % open;
    const sp = Math.min(230, 70 + elapsed * 1.3) * (0.8 + Math.random() * 0.4);
    const gold = elapsed > 8 && Math.random() < (elapsed > 60 ? 0.18 : 0.11);
    const wobbly = elapsed > 45 && Math.random() < 0.35;
    deer.push({ lane, dir, wx: -dir * (360 / scaleZ(LANES[lane]) + 90), speed: sp, rings: [], gold, wobbly,
      t: Math.random() * 10, happy: 0, hurt: 0, run: false, cashed: false, jump: 0 });
  }

  // ---------- 投げる ----------
  function available() { return rings - flying.length; }
  function throwRing() {
    if (state !== 'play' || cooldown > 0 || available() <= 0) return;
    const z = LANES[aim.lane];
    const dur = 0.5 + 0.5 * z;
    flying.push({ lane: aim.lane, wx: aim.wx, t: 0, dur, color: RING_COLORS[colorIdx++ % RING_COLORS.length],
      sx: 360, sy: 1130, spin: Math.random() * 6 });
    throws++; cooldown = 0.28;
    sfx.throw();
  }

  function deerValue(d) {
    const n = d.rings.length;
    if (!n) return 0;
    return LANE_BASE[d.lane] * Math.pow(2, n - 1) * (d.gold ? 3 : 1) * (n >= MAX_STACK ? 2 : 1);
  }

  function resolveRing(f) {
    const z = LANES[f.lane], s = scaleZ(z);
    let best = null, bd = 1e9;
    for (const d of deer) {
      if (d.lane !== f.lane || d.run) continue;
      const ax = d.wx + d.dir * HEAD_DX;
      const dd = Math.abs(ax - f.wx);
      if (dd < bd) { bd = dd; best = d; }
    }
    const x = screenX(f.wx, z), y = antlerY(z);
    const tol = hitTol(elapsed);
    if (best && bd < tol) {
      best.rings.push(f.color);
      best.happy = 0.6; best.jump = 1;
      hits++; log.push('⭕');
      const n = best.rings.length;
      bestStack = Math.max(bestStack, n);
      sfx.hit(n);
      burst(screenX(best.wx + best.dir * HEAD_DX, z), y, f.color, 10 + n * 3, s);
      const mult = Math.pow(2, n - 1) * (best.gold ? 3 : 1);
      floats.push({ x: screenX(best.wx + best.dir * HEAD_DX, z), y: y - 70 * s, text: n === 1 ? 'スポッ!' : `×${mult}!`, color: f.color, t: 0, size: 34 + n * 6 });
      if (n >= MAX_STACK) {
        // まんたん → その場でドカンと精算して走り去る
        best.run = true; best.speed = Math.max(best.speed * 2.5, 380);
        sfx.full();
        floats.push({ x: screenX(best.wx, z), y: y - 130 * s, text: 'まんたん!×2', color: C.gold, t: 0, size: 48 });
        cashOut(best);
      }
    } else if (best && bd < tol + 24) {
      log.push('💫');
      rings--;
      sfx.rim();
      const side = Math.sign(f.wx - (best.wx + best.dir * HEAD_DX)) || 1;
      parts.push({ kind: 'ring', x, y, vx: side * 260 * s, vy: -420 * s, color: f.color, s, t: 0, life: 1.1, spin: 0, gy: groundY(z) });
      floats.push({ x, y: y - 50 * s, text: 'カラン!おしい!', color: '#ffd9a0', t: 0, size: 32 });
      shake = Math.max(shake, 6);
    } else {
      log.push('❌');
      rings--;
      sfx.miss();
      parts.push({ kind: 'ring', x, y, vx: 0, vy: 60, color: f.color, s, t: 0, life: 0.8, spin: 0, gy: groundY(z) });
      floats.push({ x, y: y - 30 * s, text: 'ぽすっ', color: '#c8d4f0', t: 0, size: 28 });
    }
  }

  function cashOut(d) {
    const n = d.rings.length;
    if (!n || d.cashed) return;
    const pts = deerValue(d);
    d.cashed = true;
    score += pts;
    bestCash = Math.max(bestCash, pts);
    const z = LANES[d.lane], s = scaleZ(z);
    const x = Math.max(110, Math.min(610, screenX(d.wx, z)));
    const y = antlerY(z) - 40 * s;
    floats.push({ x, y, text: `+${pts}`, color: C.gold, t: 0, size: 44 + Math.min(n, 5) * 10, big: true });
    sfx.cash(n);
    shake = Math.max(shake, 4 + n * 3);
    flash = Math.min(0.5, 0.1 + n * 0.08);
    for (let i = 0; i < 6 + n * 4; i++) {
      parts.push({ kind: 'coin', x, y, vx: (Math.random() - 0.5) * 500, vy: -Math.random() * 500 - 100, t: 0, life: 0.9 + Math.random() * 0.4, color: C.gold });
    }
    if (n >= 3 && rings < MAX_RINGS) {
      rings++; ringPulse = 1;
      floats.push({ x, y: y + 60, text: 'わっか+1', color: '#9ff0c8', t: -0.15, size: 30 });
      sfx.bonus();
    }
  }

  function burst(x, y, color, n, s) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 260) * s;
      parts.push({ kind: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 100, t: 0, life: 0.6 + Math.random() * 0.3, color });
    }
  }

  // ---------- 更新 ----------
  function update(dt) {
    for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin(f.p + f.y * 0.01) * 12 * dt; if (f.y > H) { f.y = -5; f.x = Math.random() * W; } }
    shake = Math.max(0, shake - dt * 30);
    flash = Math.max(0, flash - dt * 1.5);
    ringPulse = Math.max(0, ringPulse - dt * 2);
    shownScore += (score - shownScore) * Math.min(1, dt * 8);
    if (Math.abs(score - shownScore) < 0.5) shownScore = score;

    if (state === 'play' || state === 'ending') {
      if (state === 'play') {
        elapsed += dt;
        cooldown = Math.max(0, cooldown - dt);
        // キーボードでねらう
        if (keys.ArrowLeft) aim.wx -= 520 * dt / scaleZ(LANES[aim.lane]);
        if (keys.ArrowRight) aim.wx += 520 * dt / scaleZ(LANES[aim.lane]);
        clampAim();
        spawnTimer -= dt;
        const maxDeer = Math.min(6, 3 + Math.floor(elapsed / 30));
        if (spawnTimer <= 0 && deer.length < maxDeer) {
          spawnDeer();
          spawnTimer = Math.max(0.85, 2.3 - elapsed * 0.022) * (0.75 + Math.random() * 0.5);
        }
      }
      for (const d of deer) {
        d.t += dt;
        let v = d.speed;
        if (d.wobbly && !d.run) v *= 0.55 + 0.75 * (0.5 + 0.5 * Math.sin(d.t * 2.2));
        d.wx += d.dir * v * dt;
        d.happy = Math.max(0, d.happy - dt);
        d.jump = Math.max(0, d.jump - dt * 2.5);
        const edge = 360 / scaleZ(LANES[d.lane]) + 100;
        if (d.dir * d.wx > edge) { cashOut(d); d.gone = true; }
      }
      deer = deer.filter(d => !d.gone);
      for (const f of flying) {
        f.t += dt / f.dur;
        f.spin += dt * 9;
        if (f.t >= 1) { f.done = true; resolveRing(f); }
      }
      flying = flying.filter(f => !f.done);

      if (state === 'play' && rings <= 0 && flying.length === 0) {
        state = 'ending'; endTimer = 0;
        sfx.end();
      }
      if (state === 'ending') {
        endTimer += dt;
        // のこっているトナカイを順番に精算
        const left = deer.filter(d => d.rings.length && !d.cashed);
        if (left.length && endTimer > 0.5) {
          cashOut(left[0]); left[0].run = true; left[0].speed = 500; endTimer = 0.15;
        } else if (!left.length && endTimer > 1.3) {
          finish();
        }
      }
    }
    for (const p of parts) {
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += (p.kind === 'ring' ? 1300 * p.s : 900) * dt;
      if (p.kind === 'ring') {
        p.spin += dt * 10;
        if (p.y > p.gy) {
          p.y = p.gy; p.vy *= -0.25; p.vx *= 0.5;
          if (!p.landed) { p.landed = true; puff(p.x, p.gy, p.s); }
        }
      }
    }
    parts = parts.filter(p => {
      if (p.t < p.life) return true;
      if (p.kind === 'ring') dropped.push({ x: p.x, y: p.gy, color: p.color, s: p.s, t: 0 });
      return false;
    });
    for (const d of dropped) d.t += dt;
    dropped = dropped.filter(d => d.t < 4);
    for (const f of floats) f.t += dt;
    floats = floats.filter(f => f.t < (f.big ? 1.4 : 0.9));
  }

  function puff(x, y, s) {
    for (let i = 0; i < 8; i++) parts.push({ kind: 'snow', x, y, vx: (Math.random() - 0.5) * 220 * s, vy: -Math.random() * 200 * s, t: 0, life: 0.5, color: '#fff' });
  }

  function clampAim() {
    const lim = 330 / scaleZ(LANES[aim.lane]);
    aim.wx = Math.max(-lim, Math.min(lim, aim.wx));
  }

  // ---------- 描画 ----------
  function drawBackground(time) {
    const g = ctx.createLinearGradient(0, 0, 0, 460);
    g.addColorStop(0, '#101b36'); g.addColorStop(1, C.sky2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 470);
    for (const s of stars) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 2 + s.p);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 月
    ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(590, 120, 46, 0, 7); ctx.fill();
    ctx.fillStyle = '#101b36'; ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.arc(575, 108, 10, 0, 7); ctx.arc(605, 138, 7, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    // 山
    ctx.fillStyle = '#2c3d6c';
    ctx.beginPath(); ctx.moveTo(0, 470); ctx.lineTo(0, 360); ctx.lineTo(120, 290); ctx.lineTo(240, 370); ctx.lineTo(380, 270); ctx.lineTo(520, 360); ctx.lineTo(640, 300); ctx.lineTo(720, 340); ctx.lineTo(720, 470); ctx.fill();
    ctx.fillStyle = '#dfe8ff';
    ctx.beginPath(); ctx.moveTo(380, 270); ctx.lineTo(352, 290); ctx.lineTo(372, 296); ctx.lineTo(388, 286); ctx.lineTo(408, 292); ctx.fill();
    ctx.beginPath(); ctx.moveTo(120, 290); ctx.lineTo(98, 304); ctx.lineTo(126, 308); ctx.lineTo(140, 302); ctx.fill();
    // 雪原
    const sg = ctx.createLinearGradient(0, 440, 0, H);
    sg.addColorStop(0, '#b9c8ee'); sg.addColorStop(0.4, '#dfe7fb'); sg.addColorStop(1, C.snow);
    ctx.fillStyle = sg; ctx.fillRect(0, 440, W, H - 440);
    // 遠くの木
    for (const p of pines) drawPine(p.x, 452, p.h * 0.55, '#24496a');
  }

  function drawPine(x, y, h, col) {
    ctx.fillStyle = col;
    for (let i = 0; i < 3; i++) {
      const w = h * (0.5 - i * 0.12), yy = y - i * h * 0.28;
      ctx.beginPath(); ctx.moveTo(x - w, yy); ctx.lineTo(x, yy - h * 0.45); ctx.lineTo(x + w, yy); ctx.fill();
    }
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(x - h * 0.08, y - h * 0.72); ctx.lineTo(x, y - h * 1.01); ctx.lineTo(x + h * 0.08, y - h * 0.72); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawLanes() {
    const open = state === 'intro' ? 4 : lanesOpen();
    for (let i = 0; i < LANES.length; i++) {
      const z = LANES[i], y = groundY(z), s = scaleZ(z);
      ctx.strokeStyle = i < open ? 'rgba(120,140,190,0.35)' : 'rgba(120,140,190,0.12)';
      ctx.lineWidth = 3 * s;
      ctx.setLineDash([14 * s, 16 * s]);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      ctx.setLineDash([]);
      // 点数ふだ
      ctx.globalAlpha = i < open ? 0.85 : 0.3;
      ctx.fillStyle = C.navy;
      roundRect(8, y - 30 * s - 8, 64 * s + 20, 30 * s + 8, 8); ctx.fill();
      ctx.fillStyle = C.gold; ctx.font = `900 ${Math.round(24 * s + 6)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(`${LANE_BASE[i]}`, 16, y - 15 * s - 4);
      ctx.globalAlpha = 1;
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // わっか(楕円の輪)
  function drawRing(x, y, r, color, tilt = 0.32, lw = 0) {
    lw = lw || r * 0.32;
    ctx.lineWidth = lw + 4;
    ctx.strokeStyle = 'rgba(20,20,40,0.55)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * tilt, 0, 0, 7); ctx.stroke();
    ctx.lineWidth = lw; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * tilt, 0, 0, 7); ctx.stroke();
    ctx.lineWidth = lw * 0.3; ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.ellipse(x, y - lw * 0.15, r, r * tilt, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
  }

  // トナカイ
  function drawReindeer(x, y, s, dir, frame, opt = {}) {
    const walk = opt.still ? 0 : Math.sin(frame * (opt.run ? 18 : 9));
    const bob = Math.abs(walk) * 4 * s + (opt.jump || 0) * 30 * s;
    ctx.save();
    ctx.translate(x, y);
    // かげ
    ctx.fillStyle = 'rgba(40,60,110,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 0, 58 * s, 12 * s, 0, 0, 7); ctx.fill();
    ctx.translate(0, -bob);
    ctx.scale(dir * s, s);
    const body = opt.gold ? '#c98a3a' : C.brown;
    const dark = opt.gold ? '#8f5a1c' : C.brownDark;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 足
    ctx.strokeStyle = dark; ctx.lineWidth = 9;
    const legs = [[-30, walk], [-18, -walk], [20, -walk], [32, walk]];
    for (const [lx, w] of legs) {
      ctx.beginPath(); ctx.moveTo(lx, -48); ctx.lineTo(lx + w * 10, -6); ctx.stroke();
    }
    // しっぽ
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-50, -74, 9, 7, -0.5, 0, 7); ctx.fill();
    // 体
    ctx.fillStyle = body; ctx.strokeStyle = C.navy; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, -66, 50, 26, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.tan;
    ctx.beginPath(); ctx.ellipse(6, -56, 30, 12, 0, 0, 7); ctx.fill();
    // マフラー
    ctx.fillStyle = opt.gold ? C.gold : C.green;
    ctx.beginPath(); ctx.ellipse(36, -86, 12, 16, 0.5, 0, 7); ctx.fill();
    // 首と頭
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(40, -96, 12, 20, 0.4, 0, 7); ctx.fill();
    const hx = HEAD_DX, hy = -112;
    // ツノ
    ctx.strokeStyle = C.antler; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(hx - 6, hy - 14); ctx.lineTo(hx - 14, hy - 42); ctx.lineTo(hx - 26, hy - 56);
    ctx.moveTo(hx - 12, hy - 34); ctx.lineTo(hx - 26, hy - 38);
    ctx.moveTo(hx + 6, hy - 14); ctx.lineTo(hx + 12, hy - 42); ctx.lineTo(hx + 24, hy - 56);
    ctx.moveTo(hx + 11, hy - 34); ctx.lineTo(hx + 26, hy - 36);
    ctx.stroke();
    // 頭
    ctx.fillStyle = body; ctx.strokeStyle = C.navy; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(hx + 4, hy, 20, 17, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.tan;
    ctx.beginPath(); ctx.ellipse(hx + 18, hy + 6, 12, 9, 0, 0, 7); ctx.fill();
    // 耳
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(hx - 14, hy - 6, 9, 4, -0.5, 0, 7); ctx.fill();
    // 鼻
    ctx.fillStyle = opt.gold ? '#ff3344' : '#3a2010';
    if (opt.gold) { ctx.shadowColor = '#ff4455'; ctx.shadowBlur = 16; }
    ctx.beginPath(); ctx.arc(hx + 28, hy + 4, opt.gold ? 7 : 5, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    // 目
    if (opt.happy) {
      ctx.strokeStyle = C.navy; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hx + 8, hy - 2, 5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.fillStyle = '#ff9fb0'; ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(hx + 6, hy + 8, 4, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx + 8, hy - 2, 6, 0, 7); ctx.fill();
      ctx.fillStyle = C.navy; ctx.beginPath(); ctx.arc(hx + 10, hy - 2, 3.2, 0, 7); ctx.fill();
    }
    ctx.restore();
    // かかったわっか(ツノの根もとから上へ積む)
    const rs = opt.rings || [];
    const ax = x + dir * HEAD_DX * s, ay = y - bob - 128 * s;
    for (let i = 0; i < rs.length; i++) drawRing(ax, ay - i * 10 * s, 26 * s, rs[i], 0.3, 7 * s);
  }

  function drawDeer(d, time) {
    const z = LANES[d.lane], s = scaleZ(z);
    const x = screenX(d.wx, z), y = groundY(z);
    if (d.gold) {
      ctx.globalAlpha = 0.25 + 0.15 * Math.sin(time * 6);
      ctx.fillStyle = C.gold;
      ctx.beginPath(); ctx.ellipse(x, y - 70 * s, 90 * s, 80 * s, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    drawReindeer(x, y, s, d.dir, d.t, { gold: d.gold, rings: d.rings, happy: d.happy > 0 || d.run, run: d.run, jump: Math.sin(d.jump * Math.PI) });
    // 今の価値バッジ
    if (d.rings.length && !d.cashed) {
      const v = deerValue(d);
      const bx = x + d.dir * HEAD_DX * s, by = y - 128 * s - d.rings.length * 10 * s - 50 * s - 16;
      ctx.font = `900 ${Math.round(18 + 10 * s)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const txt = `${v}`;
      const w = ctx.measureText(txt).width + 22;
      ctx.fillStyle = d.gold ? C.red : C.navy;
      roundRect(bx - w / 2, by - 17, w, 34, 17); ctx.fill();
      ctx.fillStyle = C.gold; ctx.fillText(txt, bx, by + 1);
    } else if (d.gold && !d.cashed) {
      ctx.font = `900 ${Math.round(16 + 10 * s)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.fillStyle = C.red;
      ctx.fillText('×3', x + d.dir * HEAD_DX * s, y - 205 * s);
    }
  }

  function drawFlying(f) {
    const z = LANES[f.lane], s = scaleZ(z);
    const tx = screenX(f.wx, z), ty = antlerY(z);
    const t = f.t;
    const e = t; // 等速で前へ
    const x = f.sx + (tx - f.sx) * e;
    const yLine = f.sy + (ty - f.sy) * e;
    const arc = (220 + 260 * z) * Math.sin(Math.PI * t);
    const sc = 1 + (s - 1) * e;
    // 着地点のかげ
    ctx.fillStyle = 'rgba(40,60,110,0.18)';
    ctx.beginPath(); ctx.ellipse(tx, groundY(z), 26 * s * (0.6 + t * 0.4), 7 * s, 0, 0, 7); ctx.fill();
    const tilt = 0.22 + 0.2 * Math.abs(Math.sin(f.spin));
    drawRing(x, yLine - arc, 34 * sc, f.color, t > 0.85 ? 0.3 : tilt, 9 * sc);
  }

  function drawAim() {
    if (state !== 'play') return;
    const z = LANES[aim.lane], s = scaleZ(z);
    const x = screenX(aim.wx, z), y = antlerY(z), gy = groundY(z);
    const can = available() > 0;
    // レーンをうっすら強調
    ctx.fillStyle = 'rgba(246,196,69,0.08)';
    ctx.fillRect(0, gy - 170 * s, W, 170 * s + 6);
    // 予想の軌道
    ctx.strokeStyle = can ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 3; ctx.setLineDash([6, 12]);
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const px = 360 + (x - 360) * t, py = 1130 + (y - 1130) * t - (220 + 260 * z) * Math.sin(Math.PI * t);
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke(); ctx.setLineDash([]);
    // ねらいマーク(ツノの高さ)
    ctx.strokeStyle = can ? C.gold : '#889';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(x, y, 30 * s, 10 * s, 0, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + 12 * s); ctx.lineTo(x, gy); ctx.stroke();
    ctx.fillStyle = 'rgba(246,196,69,0.35)';
    ctx.beginPath(); ctx.ellipse(x, gy, 22 * s, 6 * s, 0, 0, 7); ctx.fill();
  }

  function drawHUD() {
    // スコア
    ctx.fillStyle = 'rgba(16,27,54,0.75)';
    roundRect(14, 14, 300, 80, 18); ctx.fill();
    ctx.fillStyle = '#c8d4f0'; ctx.font = '700 22px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('とくてん', 32, 46);
    ctx.fillStyle = C.gold; ctx.font = '900 44px sans-serif';
    ctx.fillText(Math.round(shownScore).toLocaleString(), 32, 84);
    ctx.fillStyle = 'rgba(16,27,54,0.75)';
    roundRect(W - 200, 14, 186, 50, 16); ctx.fill();
    ctx.fillStyle = '#c8d4f0'; ctx.font = '700 22px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(`ベスト ${bestScore.toLocaleString()}`, W - 30, 48);
    // のこりのわっか
    const n = Math.max(rings, 0), av = available();
    const pul = 1 + ringPulse * 0.3;
    ctx.fillStyle = 'rgba(16,27,54,0.55)';
    roundRect(150, H - 64, 420, 54, 27); ctx.fill();
    for (let i = 0; i < MAX_RINGS; i++) {
      const x = 196 + i * 55, y = H - 37;
      if (i < n) {
        ctx.globalAlpha = i < av ? 1 : 0.35;
        drawRing(x, y, 20 * (i === n - 1 ? pul : 1), RING_COLORS[i % RING_COLORS.length], 0.5, 7);
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(x, y, 18, 9, 0, 0, 7); ctx.stroke();
      }
    }
    if (state === 'play' && elapsed < 6) {
      ctx.globalAlpha = Math.min(1, 6 - elapsed);
      ctx.fillStyle = C.navy; ctx.font = '900 30px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('おさえて ねらって、はなして なげる!', 360, 1030 + 40);
      ctx.globalAlpha = 1;
    }
  }

  function drawParts() {
    for (const p of parts) {
      const a = 1 - p.t / p.life;
      if (p.kind === 'ring') {
        ctx.globalAlpha = Math.min(1, a * 3);
        drawRing(p.x, p.y, 26 * p.s, p.color, 0.3 + 0.25 * Math.abs(Math.sin(p.spin)), 7 * p.s);
      } else if (p.kind === 'coin') {
        ctx.globalAlpha = a; ctx.fillStyle = C.gold; ctx.strokeStyle = '#b8862a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 9 * Math.abs(Math.cos(p.t * 12)) + 2, 9, 0, 0, 7); ctx.fill(); ctx.stroke();
      } else if (p.kind === 'star') {
        ctx.globalAlpha = a; ctx.fillStyle = p.color;
        star(p.x, p.y, 8 * a + 3);
      } else {
        ctx.globalAlpha = a * 0.9; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 * a + 2, 0, 7); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function star(x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }

  function drawFloats() {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of floats) {
      if (f.t < 0) continue;
      const life = f.big ? 1.4 : 0.9;
      const a = 1 - f.t / life;
      const pop = f.t < 0.12 ? 0.6 + f.t / 0.12 * 0.6 : 1.2 - Math.min(0.2, (f.t - 0.12));
      ctx.globalAlpha = Math.min(1, a * 2);
      ctx.font = `900 ${Math.round(f.size * pop)}px sans-serif`;
      ctx.lineWidth = 8; ctx.strokeStyle = C.navy;
      const y = f.y - f.t * (f.big ? 70 : 50);
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, y);
    }
    ctx.globalAlpha = 1;
  }

  let lastT = 0;
  function frame(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, t - lastT || 0.016);
    lastT = t;
    update(dt);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawBackground(t);
    drawLanes();
    for (const d of dropped) {
      ctx.globalAlpha = Math.min(1, (4 - d.t)) * 0.8;
      drawRing(d.x, d.y, 26 * d.s, d.color, 0.3, 7 * d.s);
    }
    ctx.globalAlpha = 1;
    drawAim();
    // 奥から手前の順に描く
    const byDepth = deer.slice().sort((a, b) => b.lane - a.lane);
    const flyByDepth = flying.slice().sort((a, b) => b.lane - a.lane);
    for (let lane = LANES.length - 1; lane >= 0; lane--) {
      for (const d of byDepth) if (d.lane === lane) drawDeer(d, t);
    }
    drawParts();
    for (const f of flyByDepth) drawFlying(f);
    // 雪
    ctx.fillStyle = '#fff';
    for (const f of flakes) { ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    drawFloats();
    ctx.restore();
    if (flash > 0) { ctx.fillStyle = `rgba(255,240,180,${flash * 0.5})`; ctx.fillRect(0, 0, W, H); }
    drawHUD();
    requestAnimationFrame(frame);
  }

  // ---------- 入力 ----------
  function toCanvas(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function aimAt(p) {
    // ツノの高さ(〜体の上あたり)に一番近いレーンを選ぶ
    let bi = 0, bd = 1e9;
    for (let i = 0; i < LANES.length; i++) {
      const s = scaleZ(LANES[i]);
      const ref = groundY(LANES[i]) - 95 * s;
      const d = Math.abs(p.y - ref);
      if (d < bd) { bd = d; bi = i; }
    }
    aim.lane = bi;
    aim.wx = (p.x - 360) / scaleZ(LANES[bi]);
    clampAim();
  }
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play') return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    aiming = true; aimAt(toCanvas(e));
  });
  cv.addEventListener('pointermove', e => {
    if (state !== 'play') return;
    if (aiming || e.pointerType === 'mouse') aimAt(toCanvas(e));
  });
  cv.addEventListener('pointerup', e => {
    if (!aiming) return;
    aiming = false;
    if (state !== 'play') return;
    aimAt(toCanvas(e));
    throwRing();
  });
  cv.addEventListener('pointercancel', () => { aiming = false; });

  window.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar'].includes(e.key)) e.preventDefault();
    if (state === 'intro' && (e.key === ' ' || e.key === 'Enter')) { start(); return; }
    if (state === 'over' && (e.key === ' ' || e.key === 'Enter') && Date.now() - overAt > 500) { start(); return; }
    if (state !== 'play') return;
    keys[e.key] = true;
    if (e.key === 'ArrowUp') { aim.lane = Math.min(LANES.length - 1, aim.lane + 1); clampAim(); }
    if (e.key === 'ArrowDown') { aim.lane = Math.max(0, aim.lane - 1); clampAim(); }
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) throwRing();
  });
  window.addEventListener('keyup', e => { keys[e.key] = false; });

  // ---------- 開始・終了 ----------
  let overAt = 0;
  function start() {
    initAudio();
    reset();
    intro.classList.add('hidden');
    result.classList.add('hidden');
    state = 'play';
  }
  function finish() {
    state = 'over'; overAt = Date.now();
    const isBest = score > bestScore;
    const prevBest = bestScore;
    if (isBest) { bestScore = score; try { localStorage.setItem('reindeerRingTossBest', String(score)); } catch (e) { /* noop */ } }
    document.getElementById('resTitle').textContent = isBest && score > 0 ? '🎉 ベストこうしん!' : 'わっかが なくなった!';
    document.getElementById('resScore').textContent = `${score.toLocaleString()} てん`;
    const rate = throws ? Math.round(hits / throws * 100) : 0;
    document.getElementById('resInfo').textContent = `なげた ${throws}かい ／ かかった ${hits}かい(${rate}%)／ さいだい ${bestStack}まいがさね`;
    let msg = '';
    if (isBest && prevBest > 0) msg = `まえのベストより +${(score - prevBest).toLocaleString()}てん!`;
    else if (!isBest && bestScore - score < bestScore * 0.25) msg = `ベストまで あと ${(bestScore - score).toLocaleString()}てん!おしい!`;
    else if (bestStack < 3) msg = '💡 3まい かさねると わっかが 1こ もどるよ';
    else msg = '💡 おくのレーンほど ちょっと さきを ねらおう';
    document.getElementById('resOshii').textContent = msg;
    document.getElementById('resBest').textContent = `ベスト ${bestScore.toLocaleString()}てん ／ いちばん大きい ドカン ${bestCash.toLocaleString()}てん`;
    shareBtn.textContent = 'けっかを コピー';
    setTimeout(() => { if (state === 'over') result.classList.remove('hidden'); }, 200);
  }

  function shareText() {
    const marks = log.slice(-24).join('');
    return `⭕ かさねて倍々!トナカイわなげ\n${score.toLocaleString()}てん(さいだい${bestStack}まいがさね)\n${marks}`;
  }
  shareBtn.addEventListener('click', () => {
    const txt = shareText();
    const done = () => { shareBtn.textContent = 'コピーしたよ!'; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done));
      else fallbackCopy(txt, done);
    } catch (e) { fallbackCopy(txt, done); }
  });
  function fallbackCopy(txt, done) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* noop */ }
    ta.remove();
  }
  startBtn.addEventListener('click', start);
  retryBtn.addEventListener('click', start);

  // ---------- 説明画面のデモ ----------
  const demo = document.getElementById('demo');
  const dctx = demo.getContext('2d');
  function demoFrame(now) {
    if (state !== 'intro') return;
    const t = now / 1000;
    const real = ctx;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = dctx.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, '#22345c'); g.addColorStop(0.55, C.sky2); g.addColorStop(0.56, '#dfe7fb'); g.addColorStop(1, C.snow);
    dctx.fillStyle = g; dctx.fillRect(0, 0, 640, 300);
    // 一時的に描画先を差しかえてスプライト関数を使い回す
    ctx = dctx;
    const cycle = t % 3;
    const n = Math.min(3, Math.floor(t / 3) % 4);
    const rs = RING_COLORS.slice(0, n);
    const dx = 330 + Math.sin(t * 0.8) * 40;
    drawReindeer(dx, 270, 0.95, 1, t, { rings: rs, happy: cycle > 1.6 && cycle < 2.3 });
    if (cycle < 1.6) {
      const p = cycle / 1.6;
      const tx = dx + HEAD_DX * 0.95, ty = 270 - 128 * 0.95;
      const x = 80 + (tx - 80) * p, y = 290 + (ty - 290) * p - 120 * Math.sin(Math.PI * p);
      drawRing(x, y, 32 - 7 * p, RING_COLORS[n % 5], 0.25 + 0.2 * Math.abs(Math.sin(t * 9)), 8);
    }
    dctx.font = '900 30px sans-serif'; dctx.textAlign = 'left'; dctx.fillStyle = C.gold;
    dctx.fillText(n ? `×${Math.pow(2, n - 1)}` : '', 470, 80);
    ctx = real;
    requestAnimationFrame(demoFrame);
  }

  startBtn.focus();
  requestAnimationFrame(frame);
  requestAnimationFrame(demoFrame);
})();
