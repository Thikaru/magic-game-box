// ねばって大漁!わかさぎ5れん釣り
// テーマカラー: navy #10304f / ice #dff3ff / orange #ff8a3d / silver #e8f0f8 / gold #ffd84a
(() => {
  'use strict';
  const W = 720, H = 1200;
  const C = { navy: '#10304f', ice: '#dff3ff', orange: '#ff8a3d', orangeDark: '#c85d1e', silver: '#e8f0f8',
    gold: '#ffd84a', water1: '#2a6f9e', water2: '#0b2440', back: '#6fa6c8', skin: '#ffd9b8', red: '#ff4b55' };

  const LINE_X = 420;           // 釣り糸の位置(氷の穴)
  const ICE_TOP = 270, ICE_BOT = 340;
  const ROD_TIP = { x: LINE_X, y: 190 };
  const HOOK_Y = [480, 620, 760, 900, 1040];
  const HOOK_DX = [-22, 22, -22, 22, -22];
  const REEL_DIST = 900;        // つりあげで糸が上がる距離
  const REEL_TIME = 0.55, DROP_TIME = 0.6;
  const GAME_TIME = 60;
  const BUCKET = { x: 150, y: 250 };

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
  const sfx = {
    bite: (i) => tone(900 + i * 120, 0.07, 'square', 0.08, 1300 + i * 120),
    reel: () => { tone(300, 0.35, 'sawtooth', 0.05, 900); noise(0.25, 0.08, 0, 2500); },
    catch: (n) => { for (let i = 0; i < n; i++) tone(660 * Math.pow(1.19, i), 0.12, 'triangle', 0.13, 0, i * 0.07); noise(0.2, 0.12, 0, 1800); },
    empty: () => tone(260, 0.12, 'triangle', 0.08, 200),
    escape: () => { tone(500, 0.18, 'sine', 0.1, 180); },
    tairyo: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, 'square', 0.1, 0, 0.35 + i * 0.09)); },
    nushiWarn: () => { tone(110, 0.4, 'sawtooth', 0.12, 80); tone(116, 0.4, 'sawtooth', 0.08, 85, 0.05); },
    mash: (p) => tone(300 + p * 500, 0.05, 'square', 0.08),
    snap: () => { noise(0.3, 0.3, 0, 4000); tone(400, 0.3, 'sawtooth', 0.1, 90); },
    nushiGet: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'triangle', 0.14, 0, i * 0.08)); },
    tick: () => tone(1200, 0.04, 'square', 0.05),
  };

  // ---------- 状態 ----------
  let state = 'title';     // title | fishing | reeling | drop | mash | snap | over
  let time, elapsed, score, shownScore, fishTotal, bestCombo, escaped, nushiCaught, nearMiss;
  let fishes, hooks, parts, texts, flyers;
  let spawnT, schoolT, nushiT, nushiWarnT, nushiSide, nushiY;
  let lineOff, phaseT, mashCount, mashNeed, mashT, mashFish;
  let anglerMood, moodT, shake, lastTickSec, timeFlash;
  let lastTime = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = t => 1 - Math.pow(1 - t, 3);

  function reset() {
    time = GAME_TIME; elapsed = 0; score = 0; shownScore = 0; fishTotal = 0; bestCombo = 0; escaped = 0;
    nushiCaught = 0; nearMiss = 0;
    fishes = []; parts = []; texts = []; flyers = [];
    hooks = HOOK_Y.map((y, i) => ({ y, dx: HOOK_DX[i], fish: null }));
    spawnT = 0.3; schoolT = 7; nushiT = rand(22, 28); nushiWarnT = 0; nushiSide = 1; nushiY = 700;
    lineOff = 0; phaseT = 0; mashCount = 0; mashNeed = 10; mashT = 0; mashFish = null;
    anglerMood = 'idle'; moodT = 0; shake = 0; lastTickSec = 99; timeFlash = 0;
  }

  // ---------- さかな ----------
  function spawnFish(opts = {}) {
    const dir = opts.dir || (Math.random() < 0.5 ? 1 : -1);
    const gold = opts.kind ? opts.kind === 'gold' : Math.random() < 0.08;
    let y;
    if (opts.y != null) y = opts.y;
    else if (Math.random() < 0.7) y = HOOK_Y[Math.floor(Math.random() * 5)] + rand(-30, 30);
    else y = rand(430, 1090);
    fishes.push({
      kind: opts.kind || (gold ? 'gold' : 'normal'),
      x: dir > 0 ? -60 - (opts.lag || 0) : W + 60 + (opts.lag || 0), y, baseY: y,
      dir, speed: (opts.speed || rand(80, 120)) + elapsed * 1.3,
      wantBite: opts.wantBite != null ? opts.wantBite : Math.random() < 0.8,
      state: 'swim', ph: Math.random() * 6, hookI: -1, patience: 0, patMax: 0, target: -1,
      scale: opts.kind === 'nushi' ? 2.5 : rand(0.9, 1.1),
    });
  }
  function patience() {
    const base = Math.max(1.7, 4.2 - elapsed * 0.04);
    return rand(base, base + 2.2);
  }
  function hookPos(i) {
    return { x: LINE_X + hooks[i].dx, y: hooks[i].y + lineOff };
  }
  function hookedCount() { return hooks.filter(h => h.fish).length; }

  function spawnNushi() {
    nushiSide = Math.random() < 0.5 ? 1 : -1;
    nushiY = HOOK_Y[1 + Math.floor(Math.random() * 4)];
    nushiWarnT = 1.4;
    sfx.nushiWarn();
  }

  // ---------- 入力 ----------
  function press() {
    if (state === 'fishing') startReel();
    else if (state === 'mash') doMash();
  }
  cv.addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); press(); });
  window.addEventListener('keydown', e => {
    if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'KeyZ'].includes(e.code)) {
      if (state === 'title' || state === 'over') return; // ボタン側で処理
      e.preventDefault();
      if (!e.repeat || state === 'mash') press();
    }
  });

  function startReel() {
    state = 'reeling'; phaseT = 0;
    anglerMood = 'reel'; moodT = REEL_TIME;
    sfx.reel();
    splash(LINE_X, ICE_TOP + 4, 8, C.ice);
  }
  function doMash() {
    mashCount++;
    sfx.mash(mashCount / mashNeed);
    shake = 8;
    for (let i = 0; i < 3; i++) parts.push({ x: LINE_X + rand(-30, 30), y: ICE_TOP, vx: rand(-200, 200), vy: rand(-400, -150), life: 0.5, max: 0.5, c: C.ice, r: rand(4, 8) });
    if (mashCount >= mashNeed) {
      // ぬしゲット → そのまま ひきあげ
      nushiCaught++;
      sfx.nushiGet();
      addText('ぬしを つりあげた!', W / 2, 560, C.gold, 56, 1.4);
      startReel();
    }
  }

  // ---------- 演出 ----------
  function splash(x, y, n, c) {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: rand(-220, 220), vy: rand(-520, -180), life: rand(0.4, 0.8), max: 0.8, c, r: rand(4, 9) });
  }
  function addText(s, x, y, c, size = 44, life = 1) {
    texts.push({ s, x, y, c, size, life, max: life });
  }

  function payout() {
    const caught = hooks.filter(h => h.fish).map(h => h.fish);
    hooks.forEach(h => { h.fish = null; });
    if (!caught.length) { if (mashFish) return; sfx.empty(); addText('からっぽ…', LINE_X, 220, C.ice, 36, 0.7); return; }
    const n = caught.length;
    let base = 0;
    caught.forEach((f, i) => {
      base += f.kind === 'gold' ? 30 : f.kind === 'nushi' ? 100 : 10;
      flyers.push({ kind: f.kind, x: LINE_X, y: ICE_TOP - 20, t: -i * 0.06, sx: LINE_X, sy: ICE_TOP - 20 });
    });
    const gain = base * n;
    score += gain;
    fishTotal += caught.filter(f => f.kind !== 'nushi').length;
    bestCombo = Math.max(bestCombo, n);
    sfx.catch(n);
    splash(LINE_X, ICE_TOP, 10 + n * 4, C.ice);
    const label = n >= 2 ? `${n}れん! ${base}×${n}` : `+${gain}`;
    addText(label, LINE_X, 150, n >= 3 ? C.gold : '#fff', 40 + n * 6, 1.2);
    if (n >= 2) addText(`+${gain}`, LINE_X, 210, C.orange, 44, 1.2);
    if (caught.filter(f => f.kind !== 'nushi').length >= 5 || n >= 5) {
      time += 5; timeFlash = 1;
      sfx.tairyo();
      addText('たいりょう!! +5びょう', W / 2, 400, C.gold, 58, 1.6);
      shake = 14;
    }
    anglerMood = n >= 3 ? 'joy' : 'happy'; moodT = 0.9;
  }

  function lineSnap() {
    const lost = hooks.filter(h => h.fish && h.fish.kind !== 'nushi').length;
    hooks.forEach(h => {
      if (h.fish) {
        const f = h.fish;
        f.state = 'flee'; f.dir = Math.random() < 0.5 ? 1 : -1; f.speed = 400; f.hookI = -1;
        if (f.kind !== 'nushi') escaped++;
      }
      h.fish = null;
    });
    sfx.snap();
    addText('ぷつん!!', LINE_X, 560, C.red, 72, 1.3);
    if (lost) addText(`${lost}ひき にげた…`, LINE_X, 640, '#fff', 40, 1.3);
    anglerMood = 'sad'; moodT = 1.4;
    shake = 18;
    state = 'snap'; phaseT = 0;
  }

  // ---------- 更新 ----------
  function update(dt) {
    const playing = state !== 'title' && state !== 'over';
    if (playing) {
      elapsed += dt;
      if (state !== 'mash') time -= dt;
      const sec = Math.ceil(time);
      if (sec <= 5 && sec !== lastTickSec && sec > 0) { sfx.tick(); lastTickSec = sec; }
      if (time <= 0 && state !== 'reeling' && state !== 'mash') { time = 0; endGame(); return; }
      if (time < 0) time = 0;
    }
    shownScore += (score - shownScore) * Math.min(1, dt * 8);
    if (Math.abs(score - shownScore) < 1) shownScore = score;
    if (moodT > 0) { moodT -= dt; if (moodT <= 0) anglerMood = 'idle'; }
    shake = Math.max(0, shake - dt * 40);
    timeFlash = Math.max(0, timeFlash - dt);

    // 糸のうごき
    if (state === 'reeling') {
      phaseT += dt;
      lineOff = -REEL_DIST * easeOut(clamp(phaseT / REEL_TIME, 0, 1));
      if (phaseT >= REEL_TIME) {
        payout();
        if (time <= 0) { time = 0; endGame(); return; }
        state = 'drop'; phaseT = 0;
      }
    } else if (state === 'drop') {
      phaseT += dt;
      lineOff = -REEL_DIST * (1 - easeOut(clamp(phaseT / DROP_TIME, 0, 1)));
      if (phaseT >= DROP_TIME) { lineOff = 0; state = 'fishing'; }
    } else if (state === 'snap') {
      phaseT += dt;
      lineOff = -REEL_DIST;
      if (phaseT >= 1.0) { state = 'drop'; phaseT = 0; }
    } else if (state === 'mash') {
      mashT -= dt;
      if (mashT <= 0) lineSnap();
    }

    if (!playing) { updateFx(dt); return; }

    // スポーン
    spawnT -= dt;
    if (spawnT <= 0) {
      spawnFish();
      spawnT = Math.max(0.42, 1.05 - elapsed * 0.01) * rand(0.7, 1.3);
    }
    schoolT -= dt;
    if (schoolT <= 0) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const n = 4 + (Math.random() < 0.5 ? 1 : 0);
      const ys = HOOK_Y.slice().sort(() => Math.random() - 0.5).slice(0, n);
      ys.forEach((y, i) => spawnFish({ dir, y: y + rand(-12, 12), lag: i * 50 + rand(0, 40), speed: 95, wantBite: true }));
      addText('むれが きた!', dir > 0 ? 170 : 550, 400, C.ice, 38, 1.2);
      schoolT = rand(8, 11);
    }
    if (elapsed > 18 && !fishes.some(f => f.kind === 'nushi') && nushiWarnT <= 0) {
      nushiT -= dt;
      if (nushiT <= 0) { spawnNushi(); nushiT = rand(16, 22); }
    }
    if (nushiWarnT > 0) {
      nushiWarnT -= dt;
      if (nushiWarnT <= 0) spawnFish({ kind: 'nushi', dir: nushiSide, y: nushiY, speed: 70, wantBite: true });
    }

    // さかな
    for (const f of fishes) {
      f.ph += dt * (f.state === 'hooked' ? 18 : 8);
      if (f.state === 'swim') {
        f.x += f.dir * f.speed * dt;
        // えさに よっていく
        const mouthX = f.x + f.dir * 34 * f.scale;
        if (f.kind === 'nushi') {
          if (state === 'fishing' && Math.abs(f.x - LINE_X) < 50) {
            // ぬしが かかった!
            f.state = 'nushi'; mashFish = f;
            state = 'mash'; mashCount = 0; mashNeed = 10 + Math.min(4, nushiCaught * 2); mashT = 3.6;
            addText('ぬしが かかった! れんだ!!', W / 2, 360, C.red, 46, 1.4);
            sfx.snap(); shake = 12; anglerMood = 'mash'; moodT = 99;
          }
          continue;
        }
        if (f.wantBite && state === 'fishing') {
          let best = -1, bd = 1e9;
          hooks.forEach((h, i) => {
            if (h.fish) return;
            const hp = hookPos(i);
            const dx = (hp.x - mouthX) * f.dir;
            if (dx < -10 || dx > 170) return;
            const d = Math.abs(hp.y - f.y);
            if (d < 70 && d < bd) { bd = d; best = i; }
          });
          if (best >= 0) {
            const hp = hookPos(best);
            f.y += clamp(hp.y - f.y, -140 * dt, 140 * dt);
            if (Math.abs(hp.x - mouthX) < 16 && Math.abs(hp.y - f.y) < 14) {
              f.state = 'hooked'; f.hookI = best; hooks[best].fish = f;
              f.patMax = f.patience = patience();
              sfx.bite(best);
              anglerMood = anglerMood === 'idle' ? 'bite' : anglerMood; if (anglerMood === 'bite') moodT = 0.25;
              parts.push({ x: hp.x, y: hp.y, vx: 0, vy: -60, life: 0.4, max: 0.4, c: '#fff', r: 10, ring: true });
            }
          } else {
            f.y += (f.baseY - f.y) * dt;
          }
        }
      } else if (f.state === 'hooked') {
        const hp = hookPos(f.hookI);
        f.x = hp.x; f.y = hp.y;
        if (state === 'fishing') {
          f.patience -= dt;
          if (f.patience <= 0) {
            hooks[f.hookI].fish = null; f.hookI = -1;
            f.state = 'flee'; f.speed = 380; escaped++;
            sfx.escape();
            addText('にげた!', f.x + f.dir * 40, f.y - 30, C.red, 30, 0.8);
            for (let k = 0; k < 6; k++) parts.push({ x: f.x, y: f.y, vx: rand(-60, 60), vy: rand(-160, -60), life: 1, max: 1, c: 'rgba(255,255,255,0.7)', r: rand(3, 7), bubble: true });
          }
        }
      } else if (f.state === 'nushi') {
        f.x += (LINE_X + f.dir * 30 - f.x) * dt * 4;
        if (state === 'reeling' || state === 'drop') {
          f.y = HOOK_Y[4] + lineOff + 40;
        } else if (state !== 'mash') {
          f.state = 'flee'; f.speed = 300;
        }
      } else if (f.state === 'flee') {
        f.x += f.dir * f.speed * dt;
        f.y += Math.sin(f.ph) * 40 * dt;
      }
    }
    // ぬしゲット時はひきあげ完了で消す
    if (state === 'drop' && mashFish && mashFish.state === 'nushi') {
      mashFish.dead = true;
      flyers.push({ kind: 'nushi', x: LINE_X, y: ICE_TOP - 20, t: 0, sx: LINE_X, sy: ICE_TOP - 20 });
      const gain = 300;
      score += gain;
      addText(`ぬし +${gain}`, LINE_X, 270, C.gold, 52, 1.4);
      mashFish = null;
      anglerMood = 'joy'; moodT = 1.2;
    }
    if (state === 'fishing' && mashFish) mashFish = null;
    fishes = fishes.filter(f => !f.dead && (f.state === 'hooked' || f.state === 'nushi' || !((f.dir > 0 && f.x > W + 260) || (f.dir < 0 && f.x < -260))));
    updateFx(dt);
  }

  function updateFx(dt) {
    for (const p of parts) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.bubble) p.vy -= 40 * dt; else if (!p.ring) p.vy += 1100 * dt;
    }
    parts = parts.filter(p => p.life > 0);
    for (const t of texts) { t.life -= dt; t.y -= 30 * dt; }
    texts = texts.filter(t => t.life > 0);
    for (const f of flyers) f.t += dt;
    flyers = flyers.filter(f => f.t < 0.7);
    // 泡
    if (Math.random() < dt * 3) parts.push({ x: rand(20, W - 20), y: H + 10, vx: rand(-10, 10), vy: rand(-90, -50), life: 8, max: 8, c: 'rgba(220,240,255,0.35)', r: rand(2, 6), bubble: true, keep: true });
    parts = parts.filter(p => !p.keep || p.y > ICE_BOT + 6);
  }

  // ---------- 描画: スプライト ----------
  function drawFish(c, x, y, ang, s, kind, ph, flash) {
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    if (Math.abs(ang) < 0.01 && flash === -1) c.scale(-1, 1);
    c.scale(s, s);
    const wig = Math.sin(ph) * 0.25;
    const L = 38, Hh = 10;
    let body = C.silver, back = C.back, belly = '#ffffff';
    if (kind === 'gold') { body = C.gold; back = '#f08a24'; belly = '#fff6c8'; }
    if (kind === 'nushi') { body = '#5b4a82'; back = '#2e2350'; belly = '#9c8cc4'; }
    // しっぽ
    c.save();
    c.translate(-L + 4, 0); c.rotate(wig);
    c.fillStyle = back; c.strokeStyle = C.navy; c.lineWidth = 2.5 / s * 1.2;
    c.beginPath(); c.moveTo(4, 0); c.lineTo(-14, -11); c.lineTo(-9, 0); c.lineTo(-14, 11); c.closePath(); c.fill(); c.stroke();
    c.restore();
    // からだ
    c.beginPath(); c.ellipse(0, 0, L, Hh, 0, 0, Math.PI * 2);
    c.fillStyle = body; c.fill();
    c.save(); c.clip();
    c.fillStyle = back; c.fillRect(-L, -Hh, L * 2, Hh * 0.8);
    c.fillStyle = belly; c.fillRect(-L, Hh * 0.35, L * 2, Hh);
    c.fillStyle = kind === 'normal' ? 'rgba(120,140,200,0.55)' : 'rgba(255,255,255,0.35)';
    c.fillRect(-L, -1.5, L * 2, 3);
    if (kind === 'nushi') { c.fillStyle = '#8f7fbf'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(-20 + i * 9, -4 + (i % 2) * 3, 2.2, 0, 7); c.fill(); } }
    c.restore();
    c.lineWidth = 2.5 / s * 1.2; c.strokeStyle = C.navy;
    c.beginPath(); c.ellipse(0, 0, L, Hh, 0, 0, Math.PI * 2); c.stroke();
    // せびれ
    c.fillStyle = back;
    c.beginPath(); c.moveTo(-6, -Hh + 1); c.lineTo(2, -Hh - 6); c.lineTo(8, -Hh + 2); c.closePath(); c.fill(); c.stroke();
    // め
    c.fillStyle = '#fff'; c.beginPath(); c.arc(L - 12, -2, 4.2, 0, 7); c.fill(); c.stroke();
    c.fillStyle = C.navy; c.beginPath(); c.arc(L - 11, -2, 2.2, 0, 7); c.fill();
    if (kind === 'nushi') {
      c.strokeStyle = C.navy; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(L - 17, -8); c.lineTo(L - 7, -5); c.stroke();
      c.beginPath(); c.moveTo(L - 2, 3); c.quadraticCurveTo(L + 8, 8 + wig * 10, L + 4, 14); c.stroke();
      c.beginPath(); c.moveTo(L - 4, 4); c.quadraticCurveTo(L + 2, 12, L - 4, 17 + wig * 8); c.stroke();
    }
    // ほっぺ
    c.fillStyle = 'rgba(255,120,140,0.45)'; c.beginPath(); c.arc(L - 16, 4, 2.6, 0, 7); c.fill();
    // あぶないフラッシュ
    if (flash > 0) {
      c.globalAlpha = flash;
      c.strokeStyle = C.red; c.lineWidth = 4;
      c.beginPath(); c.ellipse(0, 0, L + 7, Hh + 7, 0, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  function drawAngler(c, x, y, mood, t) {
    c.save();
    c.translate(x, y);
    let bob = Math.sin(t * 2.4) * 2.5, armA = 0, jump = 0, shakeX = 0;
    if (mood === 'reel') armA = -0.7;
    if (mood === 'bite') armA = 0.12;
    if (mood === 'joy') { jump = -Math.abs(Math.sin(t * 12)) * 26; armA = -1.1; }
    if (mood === 'happy') { jump = -Math.abs(Math.sin(t * 10)) * 10; armA = -0.4; }
    if (mood === 'mash') { shakeX = Math.sin(t * 60) * 4; armA = -0.5 + Math.sin(t * 30) * 0.2; }
    if (mood === 'sad') bob = 6;
    // バケツ(いす)
    c.fillStyle = '#3d7fc4'; c.strokeStyle = C.navy; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-34, 40); c.lineTo(34, 40); c.lineTo(28, 92); c.lineTo(-28, 92); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(-30, 52, 60, 6);
    c.translate(shakeX, jump + bob);
    // からだ(パーカー)
    c.fillStyle = C.orange;
    c.beginPath(); c.ellipse(0, 18, 40, 40, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.fillRect(-4, -8, 8, 52);
    c.strokeStyle = C.navy;
    // あし
    c.fillStyle = C.navy;
    c.beginPath(); c.ellipse(-18, 54, 16, 9, 0, 0, 7); c.fill();
    c.beginPath(); c.ellipse(20, 54, 16, 9, 0, 0, 7); c.fill();
    // あたま(フード)
    c.fillStyle = C.orange;
    c.beginPath(); c.arc(0, -34, 36, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(0, -30, 28, 0, Math.PI * 2); c.fill();
    c.fillStyle = C.skin;
    c.beginPath(); c.arc(2, -28, 23, 0, Math.PI * 2); c.fill(); c.lineWidth = 3; c.stroke();
    // ぼんぼり
    c.fillStyle = '#fff'; c.beginPath(); c.arc(0, -72, 10, 0, 7); c.fill(); c.stroke();
    // かお
    c.fillStyle = C.navy;
    if (mood === 'joy' || mood === 'happy') {
      c.lineWidth = 3;
      c.beginPath(); c.arc(-6, -30, 4, Math.PI, 0); c.stroke();
      c.beginPath(); c.arc(12, -30, 4, Math.PI, 0); c.stroke();
      c.beginPath(); c.arc(3, -20, 7, 0, Math.PI); c.fill();
    } else if (mood === 'sad') {
      c.beginPath(); c.arc(-6, -28, 3, 0, 7); c.fill();
      c.beginPath(); c.arc(12, -28, 3, 0, 7); c.fill();
      c.lineWidth = 3; c.beginPath(); c.arc(3, -14, 6, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      c.fillStyle = '#7fd0ff'; c.beginPath(); c.ellipse(24, -40, 4, 7, 0, 0, 7); c.fill();
    } else if (mood === 'mash') {
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(-10, -33); c.lineTo(-2, -29); c.lineTo(-10, -25); c.stroke();
      c.beginPath(); c.moveTo(16, -33); c.lineTo(8, -29); c.lineTo(16, -25); c.stroke();
      c.beginPath(); c.ellipse(3, -17, 5, 4, 0, 0, 7); c.fill();
    } else {
      const blink = (Math.sin(t * 1.7) > 0.97) ? 0.6 : 3.5;
      c.beginPath(); c.ellipse(-6, -29, 3, blink, 0, 0, 7); c.fill();
      c.beginPath(); c.ellipse(12, -29, 3, blink, 0, 0, 7); c.fill();
      c.lineWidth = 2.5; c.beginPath(); c.arc(3, -21, 4, 0.2, Math.PI - 0.2); c.stroke();
    }
    c.fillStyle = 'rgba(255,110,110,0.5)';
    c.beginPath(); c.arc(-14, -20, 4.5, 0, 7); c.fill();
    c.beginPath(); c.arc(21, -20, 4.5, 0, 7); c.fill();
    // うで
    c.save();
    c.translate(22, 4); c.rotate(armA);
    c.fillStyle = C.orange; c.strokeStyle = C.navy; c.lineWidth = 3.5;
    c.beginPath(); c.ellipse(20, 0, 22, 10, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(40, 0, 8, 0, 7); c.fill(); c.stroke();
    c.restore();
    c.restore();
  }

  function rodHand(mood, t) {
    // 手の位置(竿のねもと)
    const x = 260 + 22, y = 184;
    let armA = 0;
    if (mood === 'reel') armA = -0.7;
    if (mood === 'bite') armA = 0.12;
    if (mood === 'joy') armA = -1.1;
    if (mood === 'happy') armA = -0.4;
    if (mood === 'mash') armA = -0.5 + Math.sin(t * 30) * 0.2;
    return { x: x + Math.cos(armA) * 40, y: y + Math.sin(armA) * 40 };
  }

  function drawBucketFull(c) {
    // 釣ったさかなを入れる おけ
    c.save(); c.translate(BUCKET.x - 70, BUCKET.y - 10);
    c.fillStyle = '#7a4a2a'; c.strokeStyle = C.navy; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-30, -6); c.lineTo(30, -6); c.lineTo(24, 30); c.lineTo(-24, 30); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#c9a070'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-28, 6); c.lineTo(28, 6); c.moveTo(-26, 18); c.lineTo(26, 18); c.stroke();
    c.fillStyle = '#9bd3ff'; c.beginPath(); c.ellipse(0, -6, 30, 7, 0, 0, 7); c.fill();
    c.restore();
  }

  // ---------- 描画: シーン ----------
  function drawScene(t) {
    // 空
    let g = ctx.createLinearGradient(0, 0, 0, ICE_TOP);
    g.addColorStop(0, '#2b3f78'); g.addColorStop(0.6, '#8c86c4'); g.addColorStop(1, '#ffc9a0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, ICE_TOP);
    // ゆき
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 26; i++) {
      const sx = (i * 97 + t * 18 * (1 + (i % 3) * 0.3)) % W, sy = (i * 53 + t * 40 * (1 + (i % 4) * 0.2)) % ICE_TOP;
      ctx.beginPath(); ctx.arc(sx, sy, 1.5 + (i % 3), 0, 7); ctx.fill();
    }
    // とおくの山
    ctx.fillStyle = '#5f6fae';
    ctx.beginPath(); ctx.moveTo(0, ICE_TOP); ctx.lineTo(90, 170); ctx.lineTo(180, 230); ctx.lineTo(300, 140); ctx.lineTo(430, 225);
    ctx.lineTo(560, 160); ctx.lineTo(720, 230); ctx.lineTo(720, ICE_TOP); ctx.fill();
    ctx.fillStyle = '#eef6ff';
    ctx.beginPath(); ctx.moveTo(300, 140); ctx.lineTo(330, 162); ctx.lineTo(310, 158); ctx.lineTo(290, 168); ctx.lineTo(272, 160); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(560, 160); ctx.lineTo(590, 180); ctx.lineTo(560, 176); ctx.lineTo(535, 178); ctx.closePath(); ctx.fill();
    // テント
    ctx.fillStyle = '#e65a4b'; ctx.strokeStyle = C.navy; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(560, ICE_TOP); ctx.lineTo(630, 170); ctx.lineTo(700, ICE_TOP); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7d2a2a'; ctx.beginPath(); ctx.moveTo(615, ICE_TOP); ctx.lineTo(630, 220); ctx.lineTo(645, ICE_TOP); ctx.closePath(); ctx.fill();
    // 水中
    g = ctx.createLinearGradient(0, ICE_BOT, 0, H);
    g.addColorStop(0, C.water1); g.addColorStop(1, C.water2);
    ctx.fillStyle = g; ctx.fillRect(0, ICE_BOT, W, H - ICE_BOT);
    // 光のすじ
    ctx.save(); ctx.globalAlpha = 0.09; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(LINE_X - 30, ICE_BOT); ctx.lineTo(LINE_X + 30, ICE_BOT); ctx.lineTo(LINE_X + 170 + Math.sin(t) * 20, H); ctx.lineTo(LINE_X - 170 + Math.sin(t) * 20, H); ctx.fill();
    ctx.restore();
    // 水草と底
    ctx.fillStyle = '#0a1c30';
    ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 60) ctx.lineTo(x, H - 30 - Math.sin(x * 0.05) * 14); ctx.lineTo(W, H); ctx.fill();
    ctx.strokeStyle = '#1f5a4a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const bx = 30 + i * 82, hgt = 70 + (i % 3) * 30;
      ctx.beginPath(); ctx.moveTo(bx, H - 20);
      ctx.quadraticCurveTo(bx + Math.sin(t * 1.3 + i) * 22, H - 20 - hgt / 2, bx + Math.sin(t * 1.1 + i) * 14, H - 20 - hgt); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // 氷(断面)
    g = ctx.createLinearGradient(0, ICE_TOP, 0, ICE_BOT);
    g.addColorStop(0, '#f7fcff'); g.addColorStop(0.3, C.ice); g.addColorStop(1, '#9fcfee');
    ctx.fillStyle = '#1e5a86';
    ctx.fillRect(LINE_X - 26, ICE_TOP, 52, ICE_BOT - ICE_TOP);
    ctx.fillStyle = g;
    ctx.fillRect(0, ICE_TOP, LINE_X - 26, ICE_BOT - ICE_TOP);
    ctx.fillRect(LINE_X + 26, ICE_TOP, W - LINE_X - 26, ICE_BOT - ICE_TOP);
    ctx.strokeStyle = 'rgba(120,170,210,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(60, ICE_TOP + 20); ctx.lineTo(110, ICE_TOP + 44); ctx.lineTo(150, ICE_TOP + 38);
    ctx.moveTo(520, ICE_TOP + 16); ctx.lineTo(580, ICE_TOP + 50); ctx.lineTo(640, ICE_TOP + 44); ctx.stroke();
    // 穴のふち
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(LINE_X - 40, ICE_TOP, 18, 7, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(LINE_X + 40, ICE_TOP, 18, 7, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = C.navy; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, ICE_TOP); ctx.lineTo(LINE_X - 26, ICE_TOP); ctx.moveTo(LINE_X + 26, ICE_TOP); ctx.lineTo(W, ICE_TOP); ctx.stroke();
  }

  function drawLine(t) {
    const n = hookedCount();
    const hand = rodHand(anglerMood, t);
    const bend = n * 7 + (anglerMood === 'bite' ? 14 : 0) + (state === 'mash' ? 40 + Math.sin(t * 40) * 8 : 0);
    const tip = { x: ROD_TIP.x, y: ROD_TIP.y + bend };
    // さお
    ctx.strokeStyle = '#6b3b1f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hand.x - 30, hand.y + 18); ctx.quadraticCurveTo(hand.x + 60, hand.y - 30, tip.x, tip.y); ctx.stroke();
    ctx.strokeStyle = C.orange; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(tip.x - 30, tip.y - 12); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    ctx.lineCap = 'butt';
    // 糸
    const bottom = HOOK_Y[4] + lineOff;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    const sway = state === 'mash' ? Math.sin(t * 50) * 8 : 0;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(LINE_X + sway, Math.max(tip.y, bottom + 30)); ctx.stroke();
    // おもり
    if (bottom + 30 > tip.y) {
      ctx.fillStyle = '#9aa6b8'; ctx.strokeStyle = C.navy; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(LINE_X + sway, bottom + 36, 7, 11, 0, 0, 7); ctx.fill(); ctx.stroke();
    }
    // はり
    hooks.forEach((h, i) => {
      const p = hookPos(i);
      if (p.y < ICE_TOP - 30) return;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(LINE_X + sway, p.y - 14); ctx.lineTo(p.x, p.y); ctx.stroke();
      if (!h.fish) {
        ctx.strokeStyle = '#d8e0ea'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y + 4, 5, 0, Math.PI); ctx.stroke();
        // えさ
        ctx.fillStyle = '#ff6fa0';
        const w = Math.sin(t * 6 + i) * 3;
        ctx.beginPath(); ctx.ellipse(p.x + w * 0.3, p.y + 8, 3.5, 6, w * 0.1, 0, 7); ctx.fill();
      }
    });
  }

  function drawFishes(t) {
    for (const f of fishes) {
      if (f.state === 'hooked') {
        const left = f.patience;
        let flash = 0;
        if (left < 1.3 && state === 'fishing') flash = 0.5 + 0.5 * Math.sin(t * 30);
        const ang = -Math.PI / 2 + Math.sin(f.ph) * (left < 1.3 ? 0.5 : 0.25);
        drawFish(ctx, f.x, f.y + 34 * f.scale, ang, f.scale, f.kind, f.ph, flash);
      } else if (f.state === 'nushi') {
        const ang = state === 'mash' ? -Math.PI / 2 + Math.sin(t * 25) * 0.35 : -Math.PI / 2;
        drawFish(ctx, f.x, f.y + 60, ang, f.scale, f.kind, f.ph * 2, 0);
      } else {
        drawFish(ctx, f.x, f.y + Math.sin(f.ph * 0.5) * 3, 0, f.scale, f.kind, f.ph, f.dir > 0 ? 0 : -1);
      }
    }
  }

  function drawHUD(t) {
    // 時間とスコア
    ctx.fillStyle = 'rgba(16,48,79,0.75)';
    roundRect(16, 14, 220, 64, 18); ctx.fill();
    roundRect(W - 236, 14, 220, 64, 18); ctx.fill();
    ctx.font = '900 40px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = time <= 10 ? (Math.sin(t * 10) > 0 ? C.red : '#fff') : (timeFlash > 0 ? C.gold : '#fff');
    ctx.fillText('⏱ ' + Math.ceil(time), 34, 47);
    ctx.textAlign = 'right'; ctx.fillStyle = C.gold;
    ctx.fillText(Math.round(shownScore), W - 34, 47);
    ctx.font = '700 22px system-ui, sans-serif'; ctx.fillStyle = C.ice; ctx.textAlign = 'left';
    ctx.fillText('🐟' + fishTotal, W - 226, 47);
    // かかっている数
    const n = hookedCount();
    if (state === 'fishing' || state === 'reeling') {
      for (let i = 0; i < 5; i++) {
        const x = 34 + i * 36, y = 104;
        ctx.fillStyle = i < n ? C.gold : 'rgba(255,255,255,0.25)';
        ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill();
      }
      if (n >= 1) {
        ctx.font = '900 26px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
        ctx.fillText(`×${n}`, 34 + 5 * 36 - 6, 105);
      }
    }
    // ぬしの けいこく
    if (nushiWarnT > 0) {
      const x = nushiSide > 0 ? 50 : W - 50;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 20);
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(x, nushiY, 34, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 44px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('!', x, nushiY + 2);
      ctx.globalAlpha = 1;
    }
    // れんだゲージ
    if (state === 'mash') {
      const p = mashCount / mashNeed;
      ctx.fillStyle = 'rgba(16,48,79,0.85)'; roundRect(110, 400, 500, 120, 22); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 38px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('れんだ! れんだ!', W / 2, 438);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; roundRect(140, 470, 440, 30, 15); ctx.fill();
      ctx.fillStyle = C.gold; roundRect(140, 470, 440 * clamp(p, 0, 1), 30, 15); ctx.fill();
      ctx.fillStyle = C.red; roundRect(140, 506, 440 * clamp(mashT / 3.6, 0, 1), 8, 4); ctx.fill();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function draw(t) {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    drawScene(t);
    drawBucketFull(ctx);
    drawFishes(t);
    drawLine(t);
    drawAngler(ctx, 260, 180, anglerMood, t);
    // とんでいく さかな
    for (const f of flyers) {
      if (f.t < 0) continue;
      const k = f.t / 0.7;
      const ex = BUCKET.x - 70, ey = BUCKET.y - 16;
      const x = f.sx + (ex - f.sx) * k, y = f.sy + (ey - f.sy) * k - Math.sin(k * Math.PI) * 220;
      drawFish(ctx, x, y, k * 8, f.kind === 'nushi' ? 1.6 : 0.9, f.kind, k * 20, 0);
    }
    // 粒
    for (const p of parts) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      if (p.ring) {
        ctx.strokeStyle = p.c; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r + (1 - p.life / p.max) * 30, 0, 7); ctx.stroke();
      } else {
        ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    drawHUD(t);
    // テキスト
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const tx of texts) {
      const k = tx.life / tx.max;
      ctx.globalAlpha = clamp(k * 2, 0, 1);
      const pop = 1 + Math.max(0, (k - 0.85)) * 3;
      ctx.font = `900 ${Math.round(tx.size * pop)}px system-ui, sans-serif`;
      ctx.lineWidth = 8; ctx.strokeStyle = C.navy; ctx.strokeText(tx.s, tx.x, tx.y);
      ctx.fillStyle = tx.c; ctx.fillText(tx.s, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;
    // ヒント(さいしょだけ)
    if (state === 'fishing' && elapsed < 9) {
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.lineWidth = 6; ctx.strokeStyle = C.navy;
      const s = hookedCount() >= 2 ? 'いまだ!タップで つりあげ!' : 'さかなが かかるのを まとう…';
      ctx.strokeText(s, W / 2, 1150); ctx.fillStyle = '#fff'; ctx.fillText(s, W / 2, 1150);
    }
    ctx.restore();
  }

  // ---------- ループ ----------
  function loop(ts) {
    const t = ts / 1000;
    const dt = Math.min(0.05, lastTime ? t - lastTime : 0.016);
    lastTime = t;
    update(dt);
    draw(t);
    requestAnimationFrame(loop);
  }

  // ---------- 開始・終了 ----------
  function startGame() {
    initAudio();
    reset();
    intro.classList.add('hidden'); result.classList.add('hidden');
    state = 'drop'; phaseT = 0; lineOff = -REEL_DIST;
    tone(523, 0.1, 'triangle', 0.1); tone(784, 0.15, 'triangle', 0.1, 0, 0.1);
  }
  function getBest() { try { return +localStorage.getItem('wakasagi-renzoku-best') || 0; } catch (e) { return 0; } }
  function setBest(v) { try { localStorage.setItem('wakasagi-renzoku-best', String(v)); } catch (e) { /* noop */ } }

  function endGame() {
    state = 'over';
    hooks.forEach(h => { if (h.fish) { h.fish.state = 'flee'; h.fish.speed = 300; } h.fish = null; });
    shownScore = score;
    const best = getBest();
    const isNew = score > best;
    if (isNew) setBest(score);
    document.getElementById('resTitle').textContent = score >= 1500 ? '🎉 たいりょう名人!' : '🌇 日がくれた!';
    document.getElementById('resScore').textContent = score + ' てん';
    document.getElementById('resInfo').textContent = `🐟 ${fishTotal}ひき ／ さいだい ${bestCombo}れん` + (nushiCaught ? ` ／ 🐉ぬし ${nushiCaught}` : '');
    document.getElementById('resOshii').textContent = escaped ? `にげられた さかな: ${escaped}ひき…次は もうすこし はやめに!` :
      (bestCombo < 4 ? 'もっと ねばれば 大きな れんさに なるかも!' : '');
    document.getElementById('resBest').textContent = isNew ? '🏆 じこベスト こうしん!' : `じこベスト: ${best} てん`;
    setTimeout(() => result.classList.remove('hidden'), 500);
  }

  function shareText() {
    const bar = '🐟'.repeat(Math.min(5, bestCombo)) + '▫️'.repeat(5 - Math.min(5, bestCombo));
    return `🎣 わかさぎ5れん釣り\n${score}てん ／ ${fishTotal}ひき${nushiCaught ? ` ／ 🐉×${nushiCaught}` : ''}\nさいだいれんさ ${bar}\n#DAILYGAMES`;
  }
  shareBtn.addEventListener('click', () => {
    const s = shareText();
    const done = () => { shareBtn.textContent = 'コピーしたよ!'; setTimeout(() => { shareBtn.textContent = 'けっかを コピー'; }, 1500); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(done, () => fallbackCopy(s, done));
      else fallbackCopy(s, done);
    } catch (e) { fallbackCopy(s, done); }
  });
  function fallbackCopy(s, done) {
    const ta = document.createElement('textarea');
    ta.value = s; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* noop */ }
    ta.remove();
  }

  startBtn.addEventListener('click', startGame);
  retryBtn.addEventListener('click', startGame);

  // ---------- 説明画面のデモ ----------
  function drawDemo() {
    const dc = document.getElementById('demo');
    const d = dc.getContext('2d');
    const g = d.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, C.water1); g.addColorStop(1, C.water2);
    d.fillStyle = g; d.fillRect(0, 0, 640, 300);
    d.fillStyle = C.ice; d.fillRect(0, 0, 280, 26); d.fillRect(360, 0, 280, 26);
    d.strokeStyle = 'rgba(255,255,255,0.85)'; d.lineWidth = 2;
    d.beginPath(); d.moveTo(320, 0); d.lineTo(320, 290); d.stroke();
    const ys = [60, 110, 160, 210, 260];
    ys.forEach((y, i) => {
      const hx = 320 + (i % 2 ? 16 : -16);
      d.beginPath(); d.moveTo(320, y - 10); d.lineTo(hx, y); d.stroke();
      if (i === 1 || i === 2 || i === 4) drawFish(d, hx, y + 26, -Math.PI / 2 + (i - 2) * 0.15, 0.7, i === 2 ? 'gold' : 'normal', i, i === 4 ? 1 : 0);
      else { d.fillStyle = '#ff6fa0'; d.beginPath(); d.ellipse(hx, y + 6, 3, 5, 0, 0, 7); d.fill(); }
    });
    drawFish(d, 140, 115, 0, 0.9, 'normal', 1, 0);
    drawFish(d, 500, 215, 0, 0.9, 'normal', 2, -1);
    d.font = '900 44px system-ui, sans-serif'; d.textAlign = 'center'; d.textBaseline = 'middle';
    d.lineWidth = 7; d.strokeStyle = C.navy; d.fillStyle = C.gold;
    d.strokeText('3れん ×3!', 500, 90); d.fillText('3れん ×3!', 500, 90);
    d.font = '800 24px system-ui, sans-serif'; d.fillStyle = C.red;
    d.strokeText('にげそう!', 410, 280); d.fillText('にげそう!', 410, 280);
  }

  reset();
  drawDemo();
  requestAnimationFrame(loop);
})();
