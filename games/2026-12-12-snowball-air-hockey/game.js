// そだててシュート!ゆきだまエアホッケー
(() => {
  'use strict';
  const W = 360, H = 600, CX = W / 2, MID = H / 2;
  const GOAL = 170;            // ゴールの口のはば
  const MR = 24;               // マレット半径
  const R_MIN = 12, R_MAX = 25;
  const WIN_PTS = 7;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);

  const ROUNDS = [
    { name: 'ペンギン', icon: '🐧', color: '#3b4f8a', speed: 165, think: 0.35, err: 60, predict: 0, shot: 600, bank: 0.15, defY: 64,
      snow: [{ t: 'r', x: 0, y: 150, w: 70, h: 115 }, { t: 'r', x: 290, y: 150, w: 70, h: 115 }, { t: 'r', x: 0, y: 335, w: 70, h: 115 }, { t: 'r', x: 290, y: 335, w: 70, h: 115 }], bumpers: [] },
    { name: 'キツネ', icon: '🦊', color: '#c0602a', speed: 215, think: 0.26, err: 50, predict: 0.3, shot: 720, bank: 0.35, defY: 70,
      snow: [{ t: 'c', x: 92, y: 212, r: 54 }, { t: 'c', x: 268, y: 388, r: 54 }, { t: 'c', x: 268, y: 212, r: 30 }, { t: 'c', x: 92, y: 388, r: 30 }], bumpers: [] },
    { name: 'シロクマ', icon: '🐻‍❄️', color: '#5a6b7a', speed: 265, think: 0.22, err: 42, predict: 0.45, shot: 840, bank: 0.45, defY: 74,
      snow: [{ t: 'r', x: 0, y: 165, w: 62, h: 100 }, { t: 'r', x: 298, y: 165, w: 62, h: 100 }, { t: 'r', x: 0, y: 335, w: 62, h: 100 }, { t: 'r', x: 298, y: 335, w: 62, h: 100 }], bumpers: [{ x: 112, y: MID, r: 16 }, { x: 248, y: MID, r: 16 }] }
  ];

  // ---------- サウンド ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0, slide = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.12, freq = 1200) {
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
  }
  let lastHitSnd = 0;
  const sfx = {
    hit(sp) { const now = performance.now(); if (now - lastHitSnd < 60) return; lastHitSnd = now;
      tone(300 + Math.min(sp, 900) * 0.6, 0.07, 'square', 0.08); noise(0.05, 0.08, 2500); },
    wall() { const now = performance.now(); if (now - lastHitSnd < 60) return; lastHitSnd = now; tone(160, 0.08, 'triangle', 0.12); },
    bump() { tone(520, 0.12, 'sine', 0.14, 0, 1.6); },
    grow() { noise(0.12, 0.12, 700); tone(660, 0.1, 'sine', 0.08, 0.02, 1.5); },
    goal(p) { [523, 659, 784, 1047].slice(0, 1 + p).forEach((f, i) => tone(f, 0.18, 'square', 0.07, i * 0.09)); },
    lose() { tone(330, 0.35, 'sawtooth', 0.07, 0, 0.5); },
    win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, i * 0.12)); },
    go() { tone(880, 0.15, 'square', 0.06); }
  };

  // ---------- 状態 ----------
  let round = 0, cfg = ROUNDS[0];
  let pScore = 0, cScore = 0, total = 0, big3 = 0;
  let state = 'title', timer = 0, banner = '', bannerSub = '';
  let puck, me, cpu, cpuTarget = { x: CX, y: 70 }, thinkT = 0, cpuAim = null;
  let stillT = 0, lastLv = 1, defErr = 0, cpuStrike = 0;
  const anchor = { x: 0, y: 0, t: 0 };
  let floats = [], puffs = [];
  let hitCooldownMe = 0, hitCooldownCpu = 0;
  let roundLog = [];

  const keys = {};
  let ptr = { active: false, x: CX, y: H - 80 };

  function lvOf(r) { return r < 16 ? 1 : r < 20.5 ? 2 : 3; }
  function vmax(r) { return 1000 - (r - R_MIN) * 20; }

  function resetPositions(serveToMe) {
    puck = { x: CX, y: serveToMe ? MID + 90 : MID - 90, vx: 0, vy: 0, r: R_MIN };
    me = { x: CX, y: H - 60, vx: 0, vy: 0 };
    cpu = { x: CX, y: 60, vx: 0, vy: 0 };
    ptr.x = CX; ptr.y = H - 60;
    cpuTarget = { x: CX, y: cfg.defY }; cpuAim = null; thinkT = 0.6; stillT = 0; lastLv = 1;
  }

  function startRound(i) {
    round = i; cfg = ROUNDS[i]; pScore = 0; cScore = 0;
    resetPositions(true);
    state = 'ready'; timer = 1.6;
    banner = `ラウンド ${i + 1}`; bannerSub = `VS ${cfg.icon} ${cfg.name}`;
    floats = []; puffs = [];
    updateHud();
  }

  function startGame() {
    initAudio();
    total = 0; big3 = 0; roundLog = [];
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    startRound(0);
  }

  function updateHud() {
    $('hudRound').textContent = `ラウンド ${round + 1}/3`;
    $('hudVs').textContent = `VS ${cfg.icon} ${pScore} - ${cScore}`;
    $('hudScore').textContent = `${total}てん`;
  }

  // ---------- 入力 ----------
  function toWorld(e) {
    const rc = canvas.getBoundingClientRect();
    return { x: (e.clientX - rc.left) / rc.width * W, y: (e.clientY - rc.top) / rc.height * H };
  }
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); initAudio();
    const p = toWorld(e); ptr.active = true; ptr.x = p.x; ptr.y = p.y - (e.pointerType === 'touch' ? 18 : 0);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' && !ptr.active) return;
    const p = toWorld(e); ptr.x = p.x; ptr.y = p.y - (e.pointerType === 'touch' ? 18 : 0);
  });
  const endPtr = () => { ptr.active = false; };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(k)) {
      keys[k] = true; if (state !== 'title') e.preventDefault();
    }
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);

  // ---------- 物理 ----------
  function inSnow(x, y) {
    for (const s of cfg.snow) {
      if (s.t === 'r') { if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return true; }
      else if ((x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r) return true;
    }
    return false;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function moveMallet(m, tx, ty, maxSp, h, yMin, yMax) {
    tx = clamp(tx, MR, W - MR); ty = clamp(ty, yMin, yMax);
    const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy), step = maxSp * h;
    let nx, ny;
    if (d <= step) { nx = tx; ny = ty; } else { nx = m.x + dx / d * step; ny = m.y + dy / d * step; }
    // バンパーをよける
    for (const b of cfg.bumpers) {
      const ex = nx - b.x, ey = ny - b.y, ed = Math.hypot(ex, ey), md = b.r + MR;
      if (ed < md && ed > 0.01) { nx = b.x + ex / ed * md; ny = b.y + ey / ed * md; }
    }
    nx = clamp(nx, MR, W - MR); ny = clamp(ny, yMin, yMax);
    m.vx = (nx - m.x) / h; m.vy = (ny - m.y) / h; m.x = nx; m.y = ny;
  }

  function collideMallet(m, isMe) {
    const dx = puck.x - m.x, dy = puck.y - m.y;
    const d = Math.hypot(dx, dy), minD = puck.r + MR;
    if (d >= minD || d < 0.001) return;
    const nx = dx / d, ny = dy / d;
    puck.x = m.x + nx * minD; puck.y = m.y + ny * minD;
    const rel = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
    if (rel < 0) {
      const mf = 1 - (puck.r - R_MIN) * 0.022;       // 大きいほど重い
      const imp = -(1 + 0.85) * rel * mf;
      puck.vx += imp * nx; puck.vy += imp * ny;
      const cd = isMe ? hitCooldownMe : hitCooldownCpu;
      if (cd <= 0) { sfx.hit(Math.abs(rel)); if (isMe) hitCooldownMe = 0.08; else hitCooldownCpu = 0.08; }
    }
  }

  function goalScored(byMe) {
    const pts = lvOf(puck.r);
    if (byMe) {
      pScore += pts; total += pts * 100; if (pts === 3) { big3++; total += 100; }
      floats.push({ x: CX, y: 60, t: 1.2, text: `+${pts}てん!`, color: pts === 3 ? '#ffb400' : '#e8414f' });
      sfx.goal(pts);
    } else {
      cScore += pts;
      floats.push({ x: CX, y: H - 60, t: 1.2, text: `-${pts}…`, color: '#3b4f8a' });
      sfx.lose();
    }
    for (let i = 0; i < 18; i++) puffs.push({ x: puck.x, y: byMe ? 6 : H - 6, vx: (Math.random() - 0.5) * 260, vy: (byMe ? 1 : -1) * Math.random() * 200, t: 0.7 });
    updateHud();
    if (pScore >= WIN_PTS || cScore >= WIN_PTS) {
      const won = pScore >= WIN_PTS;
      roundLog.push(`${cfg.icon} ${pScore}-${cScore} ${won ? 'かち' : 'まけ'}`);
      if (won) { total += 500 + Math.max(0, WIN_PTS - cScore) * 50; sfx.win(); }
      state = 'roundEnd'; timer = 2.0;
      banner = won ? 'ラウンドかち!' : 'ラウンドまけ…';
      bannerSub = `${pScore} - ${cScore}`;
      updateHud();
      // ボールをとめる
      puck.vx = puck.vy = 0; puck.hidden = true;
      return;
    }
    state = 'goal'; timer = 1.1; puck.hidden = true;
    puck.serveToMe = !byMe;
  }

  function stepPhysics(dt) {
    // プレイヤーの目標
    let tx = ptr.x, ty = ptr.y;
    let kx = 0, ky = 0;
    if (keys.arrowleft || keys.a) kx -= 1; if (keys.arrowright || keys.d) kx += 1;
    if (keys.arrowup || keys.w) ky -= 1; if (keys.arrowdown || keys.s) ky += 1;
    if (kx || ky) {
      const kl = Math.hypot(kx, ky);
      ptr.x = clamp(me.x + kx / kl * 40, MR, W - MR); ptr.y = clamp(me.y + ky / kl * 40, MID, H - MR);
      tx = ptr.x; ty = ptr.y;
    }
    cpuThink(dt);

    const sp = Math.hypot(puck.vx, puck.vy);
    const n = clamp(Math.ceil((sp + 1500) * dt / 5), 1, 14);
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      moveMallet(me, tx, ty, kx || ky ? 520 : 1500, h, MID, H - MR);
      moveMallet(cpu, cpuTarget.x, cpuTarget.y, cpuStrike > 0 ? cfg.shot : cfg.speed, h, MR, MID);
      // パック移動
      const ox = puck.x, oy = puck.y;
      puck.x += puck.vx * h; puck.y += puck.vy * h;
      const dist = Math.hypot(puck.x - ox, puck.y - oy);
      const snow = inSnow(puck.x, puck.y);
      if (snow) {
        puck.r = Math.min(R_MAX, puck.r + dist * 0.04);
        if (dist > 0.5 && Math.random() < 0.3) puffs.push({ x: puck.x, y: puck.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, t: 0.4 });
      } else {
        puck.r = Math.max(R_MIN, puck.r - 0.9 * h);
      }
      const fr = Math.exp(-(snow ? 1.5 : 0.22) * h);
      puck.vx *= fr; puck.vy *= fr;
      // 横かべ
      if (puck.x - puck.r < 0) { puck.x = puck.r; puck.vx = Math.abs(puck.vx) * 0.88; sfx.wall(); }
      if (puck.x + puck.r > W) { puck.x = W - puck.r; puck.vx = -Math.abs(puck.vx) * 0.88; sfx.wall(); }
      const inMouth = Math.abs(puck.x - CX) < GOAL / 2;
      if (!inMouth) {
        if (puck.y - puck.r < 0) { puck.y = puck.r; puck.vy = Math.abs(puck.vy) * 0.88; sfx.wall(); }
        if (puck.y + puck.r > H) { puck.y = H - puck.r; puck.vy = -Math.abs(puck.vy) * 0.88; sfx.wall(); }
      }
      // ゴールポスト
      for (const px of [CX - GOAL / 2, CX + GOAL / 2]) for (const py of [0, H]) {
        const dx = puck.x - px, dy = puck.y - py, d = Math.hypot(dx, dy);
        if (d < puck.r && d > 0.001) {
          const nx = dx / d, ny = dy / d;
          puck.x = px + nx * puck.r; puck.y = py + ny * puck.r;
          const rel = puck.vx * nx + puck.vy * ny;
          if (rel < 0) { puck.vx -= 1.8 * rel * nx; puck.vy -= 1.8 * rel * ny; sfx.wall(); }
        }
      }
      // バンパー
      for (const b of cfg.bumpers) {
        const dx = puck.x - b.x, dy = puck.y - b.y, d = Math.hypot(dx, dy), md = puck.r + b.r;
        if (d < md && d > 0.001) {
          const nx = dx / d, ny = dy / d;
          puck.x = b.x + nx * md; puck.y = b.y + ny * md;
          const rel = puck.vx * nx + puck.vy * ny;
          if (rel < 0) { puck.vx -= 2.1 * rel * nx; puck.vy -= 2.1 * rel * ny; b.flash = 0.2; sfx.bump(); }
          // 止まっていても少しおしだす
          puck.vx += nx * 40; puck.vy += ny * 40;
        }
      }
      collideMallet(me, true);
      collideMallet(cpu, false);
      // スピード上限(大きいほどおそい)
      const s2 = Math.hypot(puck.vx, puck.vy), vm = vmax(puck.r);
      if (s2 > vm) { puck.vx *= vm / s2; puck.vy *= vm / s2; }
      // ゴール判定
      if (puck.y < -3 && inMouth) { goalScored(true); return; }
      if (puck.y > H + 3 && inMouth) { goalScored(false); return; }
      // 万一ゴールの外にはみ出したら戻す
      if (puck.y < -puck.r * 2 || puck.y > H + puck.r * 2) { puck.x = CX; puck.y = MID; puck.vx = puck.vy = 0; }
    }
    // レベル変化の音
    const lv = lvOf(puck.r);
    if (lv > lastLv) { sfx.grow(); floats.push({ x: puck.x, y: puck.y - 30, t: 0.8, text: `${lv}てんパック!`, color: lv === 3 ? '#ffb400' : '#2a6fb8' }); }
    lastLv = lv;
    // 同じところでこぜりあいが続いたらおしだす
    if (Math.hypot(puck.x - anchor.x, puck.y - anchor.y) > 70) { anchor.x = puck.x; anchor.y = puck.y; anchor.t = 0; }
    else if ((anchor.t += dt) > 2.5) {
      anchor.t = 0;
      puck.vx = (CX - puck.x) * 1.5 + (Math.random() - 0.5) * 80;
      puck.vy = puck.y < MID ? 260 : -260;
    }
    // 止まりっぱなし対策
    if (Math.hypot(puck.vx, puck.vy) < 15) {
      stillT += dt;
      const nearMid = Math.abs(puck.y - MID) < puck.r + 4;
      if (stillT > (nearMid ? 1.5 : 4)) {
        stillT = 0;
        puck.vx += (CX - puck.x) * 0.6 + (Math.random() - 0.5) * 60;
        puck.vy += nearMid ? (Math.random() < 0.5 ? -120 : 120) : (MID - puck.y) * 0.5;
      }
    } else stillT = 0;
  }

  // ---------- CPU ----------
  function cpuThink(dt) {
    thinkT -= dt; cpuStrike -= dt;
    const inMyHalf = puck.y < MID - 6 && (puck.vy < 150 || puck.y < cpu.y + 10);
    let fresh = false;
    if (thinkT <= 0 || !cpuAim) {
      thinkT = cfg.think; fresh = true; defErr = (Math.random() - 0.5) * cfg.err * 1.6;
      // ねらう先(上から見て相手ゴール=下)
      const gx = CX + (Math.random() - 0.5) * cfg.err * 2;
      const r = Math.random();
      if (r < cfg.bank / 2) cpuAim = { x: -gx, y: H + 10 };            // 左かべバンク
      else if (r < cfg.bank) cpuAim = { x: 2 * W - gx, y: H + 10 };   // 右かべバンク
      else cpuAim = { x: gx, y: H + 10 };
    }
    if (!fresh) return;   // 考えるタイミングでだけ目標をきめる(反応のおくれ)
    if (inMyHalf) {
      // パックが下から向かってくる&CPUより下:守りながらむかえうつ
      const ax = cpuAim.x - puck.x, ay = cpuAim.y - puck.y, al = Math.hypot(ax, ay) || 1;
      let dx = ax / al, dy = ay / al;
      const back = puck.r + MR + 4;
      let bx = puck.x - dx * back, by = puck.y - dy * back;
      if (bx < MR || bx > W - MR) {
        // かべぎわ:まっすぐ下へうつ
        dx = puck.x < CX ? 0.25 : -0.25; dy = Math.sqrt(1 - dx * dx);
        bx = puck.x - dx * back; by = puck.y - dy * back;
      }
      const behind = ((cpu.x - puck.x) * dx + (cpu.y - puck.y) * dy) < -(puck.r + MR) * 0.4;
      const fastUp = puck.vy < -250;
      if (fastUp && puck.y > cpu.y + 40) {
        // 速いパックは軌道上でまちぶせ
        const t = (cfg.defY + 30 - puck.y) / puck.vy;
        let px = puck.x + puck.vx * Math.max(0, t);
        // かべ反射を考える
        for (let k = 0; k < 3; k++) { if (px < 0) px = -px; if (px > W) px = 2 * W - px; }
        px = puck.x + (px - puck.x) * cfg.predict + defErr;
        cpuTarget = { x: CX + (px - CX) * 0.9, y: cfg.defY };
      } else if (behind && Math.hypot(cpu.x - bx, cpu.y - by) < 22) {
        cpuTarget = { x: puck.x + dx * 70, y: puck.y + dy * 70 }; cpuStrike = 0.3;     // うつ!
      } else if (by < MR + 2) {
        // パックがかべぎわ:よこからはじく
        cpuTarget = { x: puck.x + (puck.x < CX ? 1 : -1) * -40, y: puck.y + 10 };
        if (Math.hypot(cpu.x - cpuTarget.x, cpu.y - cpuTarget.y) < 12) cpuTarget = { x: puck.x, y: puck.y + 20 };
      } else {
        // まわりこむ(パックにぶつからないよう横から)
        const side = Math.hypot(cpu.x - bx, cpu.y - by);
        if (!behind && side > 40 && cpu.y > puck.y - 10) {
          const off = cpu.x < puck.x ? -1 : 1;
          cpuTarget = { x: puck.x + off * (puck.r + MR + 14), y: puck.y - (puck.r + MR) };
        } else cpuTarget = { x: bx, y: by };
      }
    } else {
      // 守り(考えるタイミングでだけ位置をきめる=反応のおくれ)
      let px = puck.x;
      if (puck.vy < -50) {
        const t = (cfg.defY - puck.y) / puck.vy;
        px = puck.x + puck.vx * t;
        for (let k = 0; k < 3; k++) { if (px < 0) px = -px; if (px > W) px = 2 * W - px; }
        px = puck.x + (px - puck.x) * cfg.predict;
      }
      px += defErr;
      cpuTarget = { x: CX + clamp(px - CX, -GOAL / 2, GOAL / 2) * 0.85, y: cfg.defY };
    }
  }

  // ---------- 終了 ----------
  function finish(cleared) {
    state = 'over';
    const rank = total >= 3800 ? 'S' : total >= 2800 ? 'A' : total >= 1600 ? 'B' : 'C';
    $('resTitle').textContent = cleared ? '🏆 ぜんぶかった!チャンピオン!' : `まけちゃった…(ラウンド ${round + 1})`;
    $('resScore').textContent = `${total}てん`;
    $('resRank').textContent = `ランク ${rank}`;
    $('resInfo').innerHTML = roundLog.join(' / ') + `<br>3てんゴール ${big3}かい`;
    let best = 0;
    try { best = Number(localStorage.getItem('snowball-air-hockey-best') || 0); } catch (e) {}
    if (total > best) { best = total; try { localStorage.setItem('snowball-air-hockey-best', String(best)); } catch (e) {} }
    $('resBest').textContent = `ベスト ${best}てん`;
    $('result').classList.remove('hidden');
  }

  // ---------- 更新 ----------
  function update(dt) {
    hitCooldownMe -= dt; hitCooldownCpu -= dt;
    for (const f of floats) { f.t -= dt; f.y -= 30 * dt; }
    floats = floats.filter(f => f.t > 0);
    for (const p of puffs) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    puffs = puffs.filter(p => p.t > 0);
    for (const b of cfg.bumpers) if (b.flash) b.flash = Math.max(0, b.flash - dt);

    if (state === 'ready') {
      timer -= dt;
      // マレットは動かせる
      moveMallet(me, ptr.x, ptr.y, 1500, dt, MID, H - MR);
      if (timer <= 0) { state = 'play'; sfx.go(); }
    } else if (state === 'play') {
      stepPhysics(dt);
    } else if (state === 'goal') {
      timer -= dt;
      moveMallet(me, ptr.x, ptr.y, 1500, dt, MID, H - MR);
      moveMallet(cpu, CX, cfg.defY, cfg.speed, dt, MR, MID);
      if (timer <= 0) {
        const s = puck.serveToMe;
        puck = { x: CX, y: s ? MID + 90 : MID - 90, vx: 0, vy: 0, r: R_MIN };
        lastLv = 1; stillT = 0; cpuAim = null;
        state = 'play';
      }
    } else if (state === 'roundEnd') {
      timer -= dt;
      if (timer <= 0) {
        if (pScore >= WIN_PTS) {
          if (round + 1 < ROUNDS.length) startRound(round + 1);
          else finish(true);
        } else finish(false);
      }
    }
  }

  // ---------- 描画 ----------
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function draw() {
    // リンク
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d6ecff'); g.addColorStop(0.5, '#eef8ff'); g.addColorStop(1, '#d6ecff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(150,190,230,.35)'; ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(i * 47 - 20, 0); ctx.lineTo(i * 47 + 60, H); ctx.stroke(); }
    // ゆき
    for (const s of cfg.snow) {
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#b9d4ee'; ctx.lineWidth = 2;
      if (s.t === 'r') { roundRect(s.x - 6, s.y, s.w + 6, s.h, 18); ctx.fill(); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = '#a9c9ea'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const cx = s.t === 'r' ? s.x + s.w / 2 : s.x, cy = s.t === 'r' ? s.y + s.h / 2 : s.y;
      ctx.fillText('❄', cx, cy - 18); ctx.fillText('❄', cx - 12, cy + 12); ctx.fillText('❄', cx + 12, cy + 6);
    }
    // ライン
    ctx.strokeStyle = '#e8414f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, MID); ctx.lineTo(W, MID); ctx.stroke();
    ctx.strokeStyle = 'rgba(232,65,79,.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CX, MID, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(42,111,184,.4)';
    ctx.beginPath(); ctx.arc(CX, 0, 80, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, H, 80, Math.PI, 0); ctx.stroke();
    // ゴール
    ctx.fillStyle = '#1c2a44';
    ctx.fillRect(CX - GOAL / 2, 0, GOAL, 7); ctx.fillRect(CX - GOAL / 2, H - 7, GOAL, 7);
    ctx.fillStyle = cfg.color; ctx.fillRect(CX - GOAL / 2 - 6, 0, 6, 12); ctx.fillRect(CX + GOAL / 2, 0, 6, 12);
    ctx.fillStyle = '#e8414f'; ctx.fillRect(CX - GOAL / 2 - 6, H - 12, 6, 12); ctx.fillRect(CX + GOAL / 2, H - 12, 6, 12);
    // スコア
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = 'rgba(59,79,138,.45)'; ctx.fillText(String(cScore), 10, MID - 26);
    ctx.fillStyle = 'rgba(232,65,79,.5)'; ctx.fillText(String(pScore), 10, MID + 28);
    ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = 'rgba(28,28,40,.45)';
    ctx.fillText(`/${WIN_PTS}`, 34, MID - 20); ctx.fillText(`/${WIN_PTS}`, 34, MID + 34);
    // バンパー
    for (const b of cfg.bumpers) {
      ctx.fillStyle = b.flash ? '#ffe27a' : '#ffd0d4';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 3, 0, Math.PI * 2); ctx.fill();
      ctx.font = `${b.r * 1.7}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('🎁', b.x, b.y + 1);
    }
    // パフ
    for (const p of puffs) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, p.t * 2)})`; ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
    // マレット
    drawMallet(cpu, cfg.color, cfg.icon);
    drawMallet(me, '#e8414f', '');
    // パック
    if (!puck.hidden) {
      const lv = lvOf(puck.r);
      ctx.fillStyle = 'rgba(0,30,80,.18)'; ctx.beginPath(); ctx.ellipse(puck.x + 3, puck.y + 4, puck.r, puck.r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      if (lv === 3) { ctx.fillStyle = 'rgba(255,210,63,.45)'; ctx.beginPath(); ctx.arc(puck.x, puck.y, puck.r + 6, 0, Math.PI * 2); ctx.fill(); }
      const pg = ctx.createRadialGradient(puck.x - puck.r * 0.35, puck.y - puck.r * 0.35, 2, puck.x, puck.y, puck.r);
      pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, lv === 3 ? '#ffe27a' : lv === 2 ? '#cfe3ff' : '#dfe9f5');
      ctx.fillStyle = pg; ctx.strokeStyle = lv === 3 ? '#d99a00' : '#8fb0d6'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = lv === 3 ? '#a05a00' : '#2a4f80'; ctx.font = `bold ${Math.round(puck.r * 0.95)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(lv), puck.x, puck.y + 1);
    }
    // うかぶ文字
    for (const f of floats) {
      ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
      ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.strokeText(f.text, f.x, f.y); ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
    // バナー
    if (state === 'ready' || state === 'roundEnd') {
      ctx.fillStyle = 'rgba(10,22,48,.82)'; roundRect(30, MID - 60, W - 60, 120, 16); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(banner, CX, MID - 20);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif';
      ctx.fillText(state === 'ready' && timer < 0.6 ? 'スタート!' : bannerSub, CX, MID + 22);
    }
  }
  function drawMallet(m, color, icon) {
    ctx.fillStyle = 'rgba(0,30,80,.2)'; ctx.beginPath(); ctx.arc(m.x + 3, m.y + 4, MR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(m.x, m.y, MR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(m.x, m.y, MR - 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(m.x, m.y, MR - 10, 0, Math.PI * 2); ctx.fill();
    if (icon) { ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(icon, m.x, m.y + 1); }
  }

  // ---------- ループ ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (state !== 'title' && state !== 'over') update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  resetPositions(true);
  requestAnimationFrame(loop);

  // テスト用フック
  window.__airHockey = {
    get state() { return state; }, get puck() { return puck; }, get me() { return me; }, get cpu() { return cpu; },
    get score() { return { p: pScore, c: cScore, total, round }; },
    setPtr(x, y) { ptr.x = x; ptr.y = y; }, startGame, update, startRound
  };
})();
