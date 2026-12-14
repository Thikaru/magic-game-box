(() => {
  'use strict';

  // ===== テーマカラー =====
  const C = { night: '#1d2b53', snow: '#f4f8ff', ice: '#8fd3ff', fire: '#ff7a3d', gold: '#ffd23f', ink: '#141b33' };

  // ===== 定数 =====
  const W = 360, H = 600;
  const TOP = 112;            // ここより下(雪原)における
  const FIELD_BOTTOM = 508;
  const GX = 180, GY = 548;   // かまくら
  const MAX_HP = 5;
  const MAX_STOCK = 8, START_STOCK = 4, REGEN = 1.25;
  const MAX_LV = 6;
  const BEST_KEY = 'gattai-yukidaruma-best';

  // レベルごとの性能(合体するたびに攻撃力 ×3)
  const R = [0, 13, 17, 22, 28, 35, 43];
  const DMG = [0, 1, 3, 9, 27, 81, 243];
  const RANGE = [0, 82, 94, 108, 124, 142, 164];
  const CD = [0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
  const SPLASH = [0, 0, 0, 26, 34, 44, 58];
  const SCARF = [null, C.ice, '#7be0b0', C.gold, '#ff9ec4', '#b99bff', C.gold];

  const ENEMY = {
    s: { r: 11, spd: 30, hp: 2, pts: 10, dmg: 1 },               // ひのこ
    f: { r: 9, spd: 56, hp: 1.2, pts: 15, dmg: 1 },              // ひばな(はやい)
    b: { r: 18, spd: 17, hp: 9, pts: 40, dmg: 2, warn: true },   // おにび(かたい)
    k: { r: 34, spd: 8.5, hp: 4000, pts: 1000, dmg: 3, warn: true, boss: true } // だいかえん
  };
  const HP_GROW = 1.93;
  // [かず, 間隔(秒), {しゅるい: わりあい}]
  const WAVES = [
    [6, 1.6, { s: 1 }],
    [8, 1.4, { s: 1 }],
    [10, 1.2, { s: 0.65, f: 0.35 }],
    [10, 1.2, { s: 0.55, f: 0.25, b: 0.2 }],
    [15, 0.9, { s: 0.5, f: 0.3, b: 0.2 }],
    [18, 0.8, { s: 0.45, f: 0.3, b: 0.25 }],
    [18, 0.7, { s: 0.4, f: 0.35, b: 0.25 }],
    [14, 0.95, { s: 0.45, f: 0.35, b: 0.2 }, true] // ボス
  ];
  const MAX_WAVE = WAVES.length;

  // ===== DOM =====
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const SCALE = canvas.width / W;

  // ===== サウンド(Web Audio 自前生成) =====
  let actx = null, master = null, noiseBuf = null;
  function initAudio() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain(); master.gain.value = 0.5; master.connect(actx.destination);
        noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.6, actx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function tone(freq, dur, type, vol, slide, delay) {
    if (!actx) return;
    const t = actx.currentTime + (delay || 0);
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, ftype, freq, delay) {
    if (!actx) return;
    const t = actx.currentTime + (delay || 0);
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf; f.type = ftype || 'lowpass'; f.frequency.value = freq || 1200;
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  let lastThrow = 0, lastHit = 0;
  const sfx = {
    place() { noise(0.12, 0.35, 'lowpass', 900); tone(320, 0.12, 'sine', 0.22, 520); },
    merge(lv, chain) {
      const base = 330 * Math.pow(1.12, lv + chain);
      [1, 1.26, 1.5, 2].forEach((m, i) => tone(base * m, 0.22, 'triangle', 0.18, null, i * 0.055));
      noise(0.25, 0.25, 'highpass', 3000);
      if (lv >= 4) tone(110, 0.4, 'sine', 0.35, 55);
    },
    chain(c) { [1, 1.5, 2, 3].forEach((m, i) => tone(523 * m * (1 + c * 0.06), 0.16, 'square', 0.06, null, 0.25 + i * 0.05)); },
    throw() { const n = performance.now(); if (n - lastThrow < 70) return; lastThrow = n; noise(0.06, 0.05, 'bandpass', 2400); },
    hit(lv) { const n = performance.now(); if (n - lastHit < 45) return; lastHit = n; noise(0.1 + lv * 0.02, 0.09 + lv * 0.03, 'highpass', 1800 - lv * 150); },
    kill(big) { tone(big ? 300 : 700, 0.18, 'sine', 0.18, big ? 80 : 180); noise(0.2, 0.18, 'highpass', 2500); },
    melt() { noise(0.3, 0.22, 'highpass', 1200); tone(200, 0.2, 'sawtooth', 0.06, 90); },
    hurt() { tone(90, 0.45, 'square', 0.25, 40); noise(0.4, 0.35, 'lowpass', 500); },
    empty() { tone(140, 0.12, 'square', 0.12, 110); },
    wave() { tone(523, 0.12, 'triangle', 0.18); tone(784, 0.2, 'triangle', 0.18, null, 0.12); },
    warn() { tone(880, 0.08, 'square', 0.06); tone(880, 0.08, 'square', 0.06, null, 0.14); },
    boss() { tone(110, 0.8, 'sawtooth', 0.12, 70); tone(165, 0.8, 'sawtooth', 0.08, 100); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, null, i * 0.11)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'triangle', 0.18, null, i * 0.16)); }
  };

  // ===== 状態 =====
  let S = null;
  let nextId = 1;
  function newState() {
    return {
      phase: 'intro', // intro / play / end
      hp: MAX_HP, stock: START_STOCK, regenT: 0,
      wave: 0, waveStage: 'banner', bannerT: 0, queue: [], spawnT: 0,
      snowmen: [], fires: [], shots: [], parts: [], pops: [], rings: [], warns: [],
      score: 0, shown: 0, kills: 0, maxLv: 0, maxChain: 0,
      shake: 0, flash: 0, flashColor: '#fff', hitStop: 0, time: 0, endT: 0, won: false,
      stockShake: 0, tut: 0, hurtT: 0, boss: null, bossMaxHp: 1
    };
  }
  S = newState();

  // ===== ユーティリティ =====
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function addParts(x, y, n, color, spd, life, size, grav) {
    for (let i = 0; i < n && S.parts.length < 500; i++) {
      const a = Math.random() * Math.PI * 2, v = rnd(0.3, 1) * spd;
      S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spd * 0.2, life: rnd(0.6, 1) * life, t: 0,
        size: rnd(0.6, 1.2) * size, color, grav: grav == null ? 260 : grav });
    }
  }
  function addPop(x, y, text, size, color, life) {
    S.pops.push({ x, y, text, size, color, t: 0, life: life || 0.9 });
  }
  function shakeIt(v) { S.shake = Math.max(S.shake, v); }

  // ===== ウェーブ =====
  function buildQueue(w) {
    const [n, iv, mix, boss] = WAVES[w - 1];
    const q = [];
    const keys = Object.keys(mix);
    for (let i = 0; i < n; i++) {
      let r = Math.random(), type = keys[0];
      for (const k of keys) { r -= mix[k]; if (r <= 0) { type = k; break; } }
      // ウェーブ4で初めての「おにび」は必ず1体目の少しあとに出す
      if (w === 4 && i === 2) type = 'b';
      q.push({ type, delay: iv * rnd(0.7, 1.3) });
    }
    if (boss) q.splice(3, 0, { type: 'k', delay: 2.5 });
    return q;
  }
  function startWave() {
    S.wave++;
    S.waveStage = 'banner'; S.bannerT = 2.0;
    S.queue = buildQueue(S.wave); S.spawnT = 0.4;
    sfx.wave();
  }
  function spawn(type) {
    const e = ENEMY[type];
    const hpMul = Math.pow(HP_GROW, S.wave - 1);
    const sx = type === 'k' ? GX : rnd(26, W - 26);
    const f = { id: nextId++, type, r: e.r, spd: e.spd * rnd(0.92, 1.08) * (1 + 0.05 * (S.wave - 1)), hp: e.hp * hpMul, maxHp: e.hp * hpMul,
      pts: e.pts, dmg: e.dmg, bx: sx, by: -e.r - 4, x: sx, y: -e.r, sx, sy: -e.r - 4,
      wob: rnd(0, 6.28), wobA: type === 'k' ? 6 : rnd(6, 14), wobF: rnd(1.5, 2.6), hitT: 0, t: 0, flip: 1 };
    if (type === 'k') { f.hp = f.maxHp = e.hp; S.boss = f; S.bossMaxHp = f.maxHp; sfx.boss(); shakeIt(6); }
    S.fires.push(f);
  }

  // ===== ゆきだるまの配置と合体 =====
  function clampSnowman(s) {
    const r = R[s.lv];
    s.x = clamp(s.x, r + 4, W - r - 4);
    s.y = clamp(s.y, TOP + 4, FIELD_BOTTOM);
    const dk = dist(s.x, s.y, GX, GY + 8), minK = 60 + r;
    if (dk < minK) {
      const a = Math.atan2(s.y - (GY + 8), s.x - GX) || -Math.PI / 2;
      s.x = GX + Math.cos(a) * minK; s.y = GY + 8 + Math.sin(a) * minK;
      s.x = clamp(s.x, r + 4, W - r - 4); s.y = Math.min(s.y, FIELD_BOTTOM);
    }
  }
  function settle(focus) {
    let chain = 0;
    for (let iter = 0; iter < 30; iter++) {
      let changed = false;
      // 合体:同じ大きさで触れている組(ちかい順)
      let best = null, bd = 1e9;
      for (let i = 0; i < S.snowmen.length; i++) {
        const a = S.snowmen[i];
        if (a.lv >= MAX_LV) continue;
        for (let j = i + 1; j < S.snowmen.length; j++) {
          const b = S.snowmen[j];
          if (a.lv !== b.lv) continue;
          const d = dist(a.x, a.y, b.x, b.y);
          if (d < R[a.lv] * 2 + 6 && d < bd) { bd = d; best = [a, b]; }
        }
      }
      if (best) {
        // 元からあったほう(id が小さいほう)に育つ
        const [a, b] = best[0].id < best[1].id ? best : [best[1], best[0]];
        S.snowmen.splice(S.snowmen.indexOf(b), 1);
        addParts(b.x, b.y - R[b.lv], 10, C.snow, 120, 0.5, 3, 200);
        a.lv++;
        a.mergeT = 0.5; a.cd = Math.min(a.cd, 0.15); a.inv = 0.4;
        chain++;
        onMerge(a, chain);
        clampSnowman(a);
        focus = a;
        changed = true;
      }
      // かさなりをおしだす(新しいほうが動く)
      for (let i = 0; i < S.snowmen.length; i++) {
        for (let j = i + 1; j < S.snowmen.length; j++) {
          const a = S.snowmen[i], b = S.snowmen[j];
          if (a.lv === b.lv && a.lv < MAX_LV) continue;
          const d = dist(a.x, a.y, b.x, b.y), min = R[a.lv] + R[b.lv] + 2;
          if (d < min) {
            let mover = a.id > b.id ? a : b, other = mover === a ? b : a;
            if (mover === focus && other !== focus && mover.lv > other.lv) { const t = mover; mover = other; other = t; }
            let ang = Math.atan2(mover.y - other.y, mover.x - other.x);
            if (d < 0.01) ang = Math.random() * 6.28;
            mover.x = other.x + Math.cos(ang) * (min + 0.5);
            mover.y = other.y + Math.sin(ang) * (min + 0.5);
            clampSnowman(mover);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    if (chain > S.maxChain) S.maxChain = chain;
    return chain;
  }
  function onMerge(s, chain) {
    const lv = s.lv;
    if (lv > S.maxLv) S.maxLv = lv;
    const pts = 10 * Math.pow(3, lv - 2) * chain;
    S.score += pts;
    const hy = s.y - R[lv] * 1.2;
    S.rings.push({ x: s.x, y: s.y - R[lv] * 0.6, r0: R[lv], r1: R[lv] * 3 + 20, t: 0, life: 0.45, color: SCARF[lv] });
    addParts(s.x, s.y - R[lv] * 0.6, 14 + lv * 5, C.snow, 140 + lv * 25, 0.8, 3.5, 160);
    addParts(s.x, s.y - R[lv] * 0.6, 6 + lv * 2, SCARF[lv], 120 + lv * 20, 0.7, 3, 120);
    addPop(s.x, hy - 18, lv >= MAX_LV ? 'キング!!' : 'がったい! Lv' + lv, 13 + lv * 2, SCARF[lv], 1.0);
    addPop(s.x, hy + 2, '+' + pts + (chain > 1 ? '  ×' + chain : ''), 12, C.gold, 0.9);
    if (chain > 1) {
      addPop(W / 2, 200, 'れんさ ×' + chain + '!', 30 + chain * 4, C.gold, 1.3);
      sfx.chain(chain);
      S.flash = 0.25; S.flashColor = '#fff';
    }
    shakeIt(2 + lv * 1.3 + (chain - 1) * 2.5);
    S.hitStop = Math.max(S.hitStop, 0.03 + 0.02 * Math.min(chain, 4) + (lv >= 5 ? 0.05 : 0));
    sfx.merge(lv, chain);
    if (S.tut < 2) S.tut = 2;
  }
  function tryPlace(x, y) {
    if (S.phase !== 'play') return false;
    if (S.stock < 1) {
      S.stockShake = 0.35; sfx.empty();
      addPop(clamp(x, 60, W - 60), clamp(y, TOP + 20, H - 40), 'ゆきがたまるまで まってね', 12, C.ice, 0.8);
      return false;
    }
    S.stock--;
    const s = { id: nextId++, x, y: Math.max(y, TOP + 4), lv: 1, cd: 0.35, t: rnd(0, 6), popT: 0.35, mergeT: 0, throwT: 0, hurtT: 0, inv: 0.3 };
    clampSnowman(s);
    S.snowmen.push(s);
    if (S.maxLv < 1) S.maxLv = 1;
    sfx.place();
    addParts(s.x, s.y, 12, C.snow, 90, 0.5, 3, 300);
    shakeIt(1.5);
    if (S.tut === 0) S.tut = 1;
    settle(s);
    return true;
  }

  // ===== 攻撃 =====
  function damage(f, d, lv) {
    if (f.dead) return;
    f.hp -= d; f.hitT = f.type === 'k' ? 0.06 : 0.1;
    const shown = d >= 10 ? Math.round(d) : Math.round(d * 10) / 10;
    if (lv >= 2 || Math.random() < 0.6) {
      addPop(f.x + rnd(-6, 6), f.y - f.r - 4, String(shown), 9 + lv * 3, lv >= 3 ? SCARF[lv] : C.snow, 0.6);
    }
    if (f.hp <= 0) kill(f);
  }
  function kill(f) {
    f.dead = true;
    S.kills++;
    const pts = Math.round(f.pts * (1 + 0.25 * (S.wave - 1)));
    S.score += pts;
    const big = f.type === 'b' || f.type === 'k';
    addParts(f.x, f.y, big ? 30 : 12, '#ffffffcc', big ? 140 : 90, 0.9, big ? 5 : 3.5, -40); // ゆげ
    addParts(f.x, f.y, big ? 14 : 6, C.fire, 120, 0.4, 2.5, 100);
    addPop(f.x, f.y - 6, '+' + pts, big ? 15 : 11, C.gold, 0.8);
    sfx.kill(big);
    if (f.type === 'k') {
      shakeIt(16); S.flash = 0.5; S.flashColor = C.gold; S.hitStop = 0.15;
      addParts(f.x, f.y, 80, C.gold, 260, 1.2, 4, 150);
      S.boss = null;
    } else if (big) shakeIt(4);
  }
  function fireShot(s, target) {
    const hy = s.y - R[s.lv] * 1.3;
    S.shots.push({ x: s.x + R[s.lv] * 0.6, y: hy, target, tx: target.x, ty: target.y, lv: s.lv, dmg: DMG[s.lv], spd: 430 });
    s.throwT = 0.22;
    sfx.throw();
  }

  // ===== 更新 =====
  function update(dt) {
    S.time += dt;
    // 演出系は常に進める
    S.shake = Math.max(0, S.shake - dt * 30);
    S.flash = Math.max(0, S.flash - dt * 1.8);
    S.stockShake = Math.max(0, S.stockShake - dt);
    S.hurtT = Math.max(0, S.hurtT - dt);
    S.shown += (S.score - S.shown) * Math.min(1, dt * 7);
    if (Math.abs(S.score - S.shown) < 1) S.shown = S.score;
    for (let i = S.parts.length - 1; i >= 0; i--) {
      const p = S.parts[i]; p.t += dt;
      if (p.t >= p.life) { S.parts.splice(i, 1); continue; }
      p.vy += p.grav * dt; p.vx *= 0.98; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = S.pops.length - 1; i >= 0; i--) { const p = S.pops[i]; p.t += dt; if (p.t >= p.life) S.pops.splice(i, 1); }
    for (let i = S.rings.length - 1; i >= 0; i--) { const r = S.rings[i]; r.t += dt; if (r.t >= r.life) S.rings.splice(i, 1); }
    for (let i = S.warns.length - 1; i >= 0; i--) { const w = S.warns[i]; w.t -= dt; if (w.t <= 0) { spawn(w.type); S.warns.splice(i, 1); } }
    for (const s of S.snowmen) { s.t += dt; s.popT = Math.max(0, s.popT - dt); s.mergeT = Math.max(0, s.mergeT - dt); s.throwT = Math.max(0, s.throwT - dt); s.hurtT = Math.max(0, s.hurtT - dt); }

    if (S.phase === 'end') {
      S.endT -= dt;
      if (S.endT <= 0 && !S.resultShown) showResult();
      return;
    }
    if (S.phase !== 'play') return;
    if (S.hitStop > 0) { S.hitStop -= dt; return; }

    // ゆきのストック
    if (S.stock < MAX_STOCK) {
      S.regenT += dt;
      if (S.regenT >= REGEN) { S.regenT -= REGEN; S.stock++; }
    } else S.regenT = 0;

    // ウェーブ進行
    if (S.waveStage === 'banner') {
      S.bannerT -= dt;
      if (S.bannerT <= 0) S.waveStage = 'spawn';
    } else if (S.waveStage === 'spawn') {
      S.spawnT -= dt;
      if (S.spawnT <= 0 && S.queue.length) {
        const q = S.queue.shift();
        if (ENEMY[q.type].warn) {
          const sx = q.type === 'k' ? GX : rnd(30, W - 30);
          S.warns.push({ type: q.type, x: sx, t: 1.0 }); sfx.warn();
        } else spawn(q.type);
        S.spawnT = S.queue.length ? S.queue[0].delay : 0;
      }
      if (!S.queue.length && !S.warns.length && !S.fires.length) {
        if (S.wave >= MAX_WAVE) { endGame(true); return; }
        startWave();
      }
    }

    // ひのたま
    for (const f of S.fires) {
      f.t += dt; f.hitT = Math.max(0, f.hitT - dt);
      const dx = GX - f.sx, dy = GY - f.sy, len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len;
      f.bx += ux * f.spd * dt; f.by += uy * f.spd * dt;
      const fade = clamp((GY - f.by) / 120, 0, 1); // かまくらの直前ではまっすぐ
      const w = Math.sin(f.t * f.wobF + f.wob) * f.wobA * fade;
      f.x = f.bx - uy * w; f.y = f.by + ux * w;
      f.flip = Math.cos(f.t * f.wobF + f.wob) >= 0 ? 1 : -1;
      // ゆきだるまにぶつかる
      for (let i = S.snowmen.length - 1; i >= 0; i--) {
        const s = S.snowmen[i];
        if (s.inv > 0) continue;
        const r = R[s.lv];
        if (dist(f.x, f.y, s.x, s.y - r * 0.4) < r * 1.1 + f.r * 0.85) {
          sfx.melt();
          addParts(s.x, s.y - r, 16, '#ffffffcc', 80, 0.8, 4, -60);
          addPop(s.x, s.y - r * 2.2, 'じゅっ!', 12, C.fire, 0.7);
          damage(f, DMG[s.lv] * 2, s.lv);
          s.lv--; s.inv = 0.6; s.hurtT = 0.4;
          shakeIt(3);
          if (s.lv <= 0) { S.snowmen.splice(i, 1); addParts(s.x, s.y, 14, C.snow, 100, 0.6, 3, 200); } else S.needSettle = true;
          if (f.type !== 'k') { f.bx -= ux * 26; f.by -= uy * 26; }
          if (f.dead) break;
        }
      }
      if (f.dead) continue;
      // かまくらに到着
      if (dist(f.x, f.y, GX, GY) < 40 + f.r * 0.5) {
        f.dead = true;
        S.hp = Math.max(0, S.hp - f.dmg);
        S.hurtT = 0.6; S.flash = 0.45; S.flashColor = '#ff3b3b';
        shakeIt(12); sfx.hurt();
        addParts(GX, GY - 20, 30, C.snow, 160, 0.9, 4, 300);
        addParts(GX, GY - 20, 14, C.fire, 140, 0.5, 3, 100);
        addPop(GX, GY - 70, f.dmg > 1 ? 'あちちっ!! -' + f.dmg : 'あちっ! -1', 18, '#ff6b6b', 1.0);
        if (f.type === 'k') S.boss = null;
        if (S.hp <= 0) { endGame(false); }
      }
    }
    for (const s of S.snowmen) s.inv = Math.max(0, s.inv - dt);
    if (S.needSettle) { S.needSettle = false; settle(null); }
    S.fires = S.fires.filter(f => !f.dead);
    if (S.phase !== 'play') return;

    // ゆきだるまの攻撃(かまくらに一番近い敵をねらう)
    for (const s of S.snowmen) {
      s.cd -= dt;
      if (s.cd > 0) continue;
      let best = null, bd = 1e9;
      const cy = s.y - R[s.lv] * 0.6;
      for (const f of S.fires) {
        if (f.y < -2) continue;
        if (dist(s.x, cy, f.x, f.y) > RANGE[s.lv] + f.r) continue;
        const d = dist(f.x, f.y, GX, GY);
        if (d < bd) { bd = d; best = f; }
      }
      if (best) { fireShot(s, best); s.cd = CD[s.lv]; } else s.cd = 0.05;
    }

    // ゆきだま
    for (let i = S.shots.length - 1; i >= 0; i--) {
      const b = S.shots[i];
      if (b.target && !b.target.dead) { b.tx = b.target.x; b.ty = b.target.y; }
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
      const step = b.spd * dt;
      if (d <= step + 4) {
        S.shots.splice(i, 1);
        addParts(b.tx, b.ty, 4 + b.lv * 2, C.snow, 70 + b.lv * 15, 0.35, 2 + b.lv * 0.4, 200);
        sfx.hit(b.lv);
        if (b.target && !b.target.dead) damage(b.target, b.dmg, b.lv);
        if (SPLASH[b.lv]) {
          S.rings.push({ x: b.tx, y: b.ty, r0: 4, r1: SPLASH[b.lv], t: 0, life: 0.25, color: C.ice });
          for (const f of S.fires) if (f !== b.target && !f.dead && dist(f.x, f.y, b.tx, b.ty) < SPLASH[b.lv] + f.r) damage(f, b.dmg * 0.5, b.lv);
          if (b.lv >= 5) shakeIt(2);
        }
        continue;
      }
      b.x += dx / d * step; b.y += dy / d * step;
    }
    S.fires = S.fires.filter(f => !f.dead);
  }

  // ===== 描画 =====
  const bg = document.createElement('canvas');
  bg.width = canvas.width; bg.height = canvas.height;
  (function drawBg() {
    const b = bg.getContext('2d');
    b.scale(SCALE, SCALE);
    let g = b.createLinearGradient(0, 0, 0, TOP + 20);
    g.addColorStop(0, '#0f1736'); g.addColorStop(1, '#34508f');
    b.fillStyle = g; b.fillRect(0, 0, W, TOP + 30);
    // ほし
    for (let i = 0; i < 40; i++) {
      b.fillStyle = 'rgba(244,248,255,' + rnd(0.3, 0.9) + ')';
      b.beginPath(); b.arc(rnd(0, W), rnd(34, TOP - 20), rnd(0.5, 1.4), 0, 7); b.fill();
    }
    // とおくの山
    b.fillStyle = '#2b4277';
    b.beginPath(); b.moveTo(0, TOP);
    for (let x = 0; x <= W; x += 30) b.lineTo(x, TOP - 26 - Math.abs(Math.sin(x * 0.021)) * 30);
    b.lineTo(W, TOP); b.fill();
    b.fillStyle = '#c9dcf5';
    for (let x = 0; x <= W; x += 30) {
      const y = TOP - 26 - Math.abs(Math.sin(x * 0.021)) * 30;
      b.beginPath(); b.moveTo(x - 7, y + 7); b.lineTo(x, y); b.lineTo(x + 7, y + 7); b.fill();
    }
    // 森
    for (let x = -6; x < W + 10; x += 17) {
      const h = 14 + ((x * 7) % 11);
      b.fillStyle = '#1a2c55';
      b.beginPath(); b.moveTo(x, TOP + 2); b.lineTo(x + 7, TOP + 2 - h); b.lineTo(x + 14, TOP + 2); b.fill();
    }
    // 雪原
    g = b.createLinearGradient(0, TOP, 0, H);
    g.addColorStop(0, '#dbe9fb'); g.addColorStop(0.5, '#eef5ff'); g.addColorStop(1, '#cfe0f6');
    b.fillStyle = g;
    b.beginPath(); b.moveTo(0, TOP + 6);
    for (let x = 0; x <= W; x += 20) b.lineTo(x, TOP + Math.sin(x * 0.05) * 3);
    b.lineTo(W, H); b.lineTo(0, H); b.fill();
    // 雪のでこぼこ
    for (let i = 0; i < 28; i++) {
      const x = rnd(0, W), y = rnd(TOP + 20, H - 10), rw = rnd(14, 34);
      b.fillStyle = 'rgba(143,211,255,0.18)';
      b.beginPath(); b.ellipse(x, y + 3, rw, rw * 0.22, 0, 0, 7); b.fill();
      b.fillStyle = 'rgba(255,255,255,0.7)';
      b.beginPath(); b.ellipse(x, y, rw * 0.8, rw * 0.16, 0, 0, 7); b.fill();
    }
    // かまくらへの道(ふまれた雪)
    b.fillStyle = 'rgba(143,211,255,0.13)';
    b.beginPath(); b.moveTo(GX - 70, TOP); b.lineTo(GX + 70, TOP); b.lineTo(GX + 34, GY); b.lineTo(GX - 34, GY); b.fill();
  })();

  const flakes = [];
  for (let i = 0; i < 40; i++) flakes.push({ x: rnd(0, W), y: rnd(0, H), v: rnd(14, 34), r: rnd(0.8, 2.2), ph: rnd(0, 6) });

  function drawKamakura(x, y, hp, t, hurt) {
    const melt = 1 - hp / MAX_HP;
    const jig = hurt > 0 ? Math.sin(t * 60) * 3 * hurt : 0;
    const sq = 1 + (hurt > 0 ? Math.sin(hurt * 20) * 0.05 : 0);
    ctx.save();
    ctx.translate(x + jig, y + 30);
    ctx.scale(1 / sq, sq * (1 - melt * 0.18));
    // かげ
    ctx.fillStyle = 'rgba(29,43,83,0.18)';
    ctx.beginPath(); ctx.ellipse(0, 2, 66, 10, 0, 0, 7); ctx.fill();
    // ドーム
    const g = ctx.createLinearGradient(0, -70, 0, 0);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cddff5');
    ctx.fillStyle = g; ctx.strokeStyle = C.night; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-58, 0); ctx.bezierCurveTo(-58, -86, 58, -86, 58, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    // ブロックの線
    ctx.strokeStyle = 'rgba(143,211,255,0.7)'; ctx.lineWidth = 1.5;
    for (let k = 1; k <= 3; k++) {
      const yy = -k * 17;
      const half = 58 * Math.sqrt(Math.max(0, 1 - Math.pow(yy / -64, 2)));
      ctx.beginPath(); ctx.moveTo(-half, yy); ctx.lineTo(half, yy); ctx.stroke();
      for (let xx = -half + ((k % 2) * 9); xx < half; xx += 22) {
        ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + 17); ctx.stroke();
      }
    }
    // 入口(あたたかい光)
    const lg = ctx.createRadialGradient(0, -10, 2, 0, -10, 30);
    lg.addColorStop(0, '#ffe9a8'); lg.addColorStop(1, '#ff9a4a');
    ctx.fillStyle = lg; ctx.strokeStyle = C.night; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-20, 0); ctx.bezierCurveTo(-20, -40, 20, -40, 20, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    // なかの子ども
    const look = hurt > 0 ? 0 : Math.sin(t * 0.7) * 2.5;
    const peek = Math.sin(t * 1.7) * 1.2;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.bezierCurveTo(-18, -37, 18, -37, 18, 0); ctx.closePath(); ctx.clip();
    ctx.fillStyle = '#ffe0bd'; ctx.strokeStyle = C.night; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(look, -8 + peek, 12, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e84a5f';
    ctx.beginPath(); ctx.arc(look, -12 + peek, 12.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.snow; ctx.beginPath(); ctx.arc(look, -25 + peek, 3.5, 0, 7); ctx.fill(); ctx.stroke();
    const blink = (Math.sin(t * 1.3) > 0.97) ? 0.2 : 1;
    ctx.fillStyle = C.night;
    if (hurt > 0) {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(look - 7, -7 + peek); ctx.lineTo(look - 3, -5 + peek); ctx.lineTo(look - 7, -3 + peek);
      ctx.moveTo(look + 7, -7 + peek); ctx.lineTo(look + 3, -5 + peek); ctx.lineTo(look + 7, -3 + peek); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(look - 4.5, -5 + peek, 1.8, 2.4 * blink, 0, 0, 7); ctx.ellipse(look + 4.5, -5 + peek, 1.8, 2.4 * blink, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,120,150,0.7)';
    ctx.beginPath(); ctx.arc(look - 8, -1 + peek, 2.2, 0, 7); ctx.arc(look + 8, -1 + peek, 2.2, 0, 7); ctx.fill();
    ctx.restore();
    // とけたしずく
    if (melt > 0) {
      ctx.fillStyle = C.ice;
      for (let k = 0; k < Math.round(melt * 6); k++) {
        const dx = -44 + k * 17, ph = (t * 0.8 + k * 0.37) % 1;
        ctx.beginPath(); ctx.ellipse(dx, -50 + Math.abs(dx) * 0.6 + ph * 14, 2.4, 3.6, 0, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawSnowman(s, t) {
    const lv = s.lv, r = R[lv];
    let sx = 1, sy = 1;
    if (s.popT > 0) { const k = s.popT / 0.35; sy = 1 + Math.sin(k * Math.PI) * 0.35; sx = 1 - Math.sin(k * Math.PI) * 0.2; }
    if (s.mergeT > 0) { const k = s.mergeT / 0.5; const e = Math.sin(k * Math.PI * 2.5) * k; sx += e * 0.3; sy -= e * 0.3; }
    if (s.throwT > 0) { const k = s.throwT / 0.22; sy -= Math.sin(k * Math.PI) * 0.08; sx += Math.sin(k * Math.PI) * 0.06; }
    const bob = Math.sin(s.t * 2.4) * 0.025;
    sy += bob; sx -= bob;
    ctx.save();
    ctx.translate(s.x, s.y + r * 0.95);
    // かげ
    ctx.fillStyle = 'rgba(29,43,83,0.18)';
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.28, 0, 0, 7); ctx.fill();
    ctx.scale(sx, sy);
    const hurt = s.hurtT > 0 && Math.floor(s.hurtT * 20) % 2 === 0;
    const body = hurt ? '#ffd6c2' : C.snow;
    const lw = 2 + lv * 0.35;
    ctx.lineWidth = lw; ctx.strokeStyle = C.night;
    // うで(ぼう)
    const armA = s.throwT > 0 ? -1.2 + (1 - s.throwT / 0.22) * 1.6 : -0.5 + Math.sin(s.t * 2) * 0.1;
    ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = 1.5 + lv * 0.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 1.25); ctx.lineTo(-r * 1.35, -r * 1.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.7, -r * 1.25); ctx.lineTo(r * 0.7 + Math.cos(armA) * r * 0.75, -r * 1.25 + Math.sin(armA) * r * 0.75); ctx.stroke();
    // からだ
    ctx.lineWidth = lw; ctx.strokeStyle = C.night;
    let g = ctx.createRadialGradient(-r * 0.35, -r * 1.3, r * 0.2, 0, -r * 0.9, r * 1.1);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, hurt ? '#ffb89a' : '#cfe0f6');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, -r * 0.95, r, 0, 7); ctx.fill(); ctx.stroke();
    // あたま
    const hr = r * 0.66, hy = -r * 2.25;
    g = ctx.createRadialGradient(-hr * 0.35, hy - hr * 0.35, hr * 0.15, 0, hy, hr * 1.1);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, hurt ? '#ffb89a' : '#d8e7f8');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, hy, hr, 0, 7); ctx.fill(); ctx.stroke();
    // ボタン
    ctx.fillStyle = C.night;
    for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.arc(0, -r * (0.7 + k * 0.42), Math.max(1.3, r * 0.08), 0, 7); ctx.fill(); }
    // マフラー
    ctx.fillStyle = SCARF[lv]; ctx.strokeStyle = C.night; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-hr * 1.05, hy + hr * 0.62, hr * 2.1, hr * 0.42, hr * 0.2) : ctx.rect(-hr * 1.05, hy + hr * 0.62, hr * 2.1, hr * 0.42);
    ctx.fill(); ctx.stroke();
    const tail = Math.sin(s.t * 4) * 0.2;
    ctx.save(); ctx.translate(hr * 0.55, hy + hr * 0.9); ctx.rotate(0.3 + tail);
    ctx.fillRect(-hr * 0.15, 0, hr * 0.34, hr * 0.75); ctx.strokeRect(-hr * 0.15, 0, hr * 0.34, hr * 0.75);
    ctx.restore();
    // かお
    const blink = (Math.sin(s.t * 1.1 + s.id) > 0.985) ? 0.15 : 1;
    const er = Math.max(1.6, hr * 0.13);
    ctx.fillStyle = C.night;
    if (s.hurtT > 0) {
      ctx.lineWidth = 1.6; ctx.strokeStyle = C.night;
      for (const ex of [-hr * 0.36, hr * 0.36]) {
        ctx.beginPath(); ctx.moveTo(ex - er, hy - hr * 0.2 - er); ctx.lineTo(ex + er, hy - hr * 0.2 + er);
        ctx.moveTo(ex + er, hy - hr * 0.2 - er); ctx.lineTo(ex - er, hy - hr * 0.2 + er); ctx.stroke();
      }
    } else {
      ctx.beginPath(); ctx.ellipse(-hr * 0.36, hy - hr * 0.2, er, er * 1.25 * blink, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(hr * 0.36, hy - hr * 0.2, er, er * 1.25 * blink, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-hr * 0.36 + er * 0.35, hy - hr * 0.2 - er * 0.45, er * 0.38, 0, 7); ctx.arc(hr * 0.36 + er * 0.35, hy - hr * 0.2 - er * 0.45, er * 0.38, 0, 7); ctx.fill();
    }
    // ほっぺ
    ctx.fillStyle = 'rgba(255,158,196,0.6)';
    ctx.beginPath(); ctx.arc(-hr * 0.6, hy + hr * 0.12, hr * 0.14, 0, 7); ctx.arc(hr * 0.6, hy + hr * 0.12, hr * 0.14, 0, 7); ctx.fill();
    // にんじん
    ctx.fillStyle = C.fire; ctx.strokeStyle = '#b4561f'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-hr * 0.05, hy - hr * 0.02); ctx.lineTo(hr * (0.55 + lv * 0.04), hy + hr * 0.1); ctx.lineTo(-hr * 0.05, hy + hr * 0.24); ctx.closePath(); ctx.fill(); ctx.stroke();
    // ぼうし/おうかん
    if (lv >= 6) {
      ctx.fillStyle = C.gold; ctx.strokeStyle = C.night; ctx.lineWidth = 2;
      const cy = hy - hr * 0.8, cw = hr * 0.95;
      ctx.beginPath(); ctx.moveTo(-cw, cy); ctx.lineTo(-cw, cy - hr * 0.6); ctx.lineTo(-cw * 0.5, cy - hr * 0.25); ctx.lineTo(0, cy - hr * 0.75);
      ctx.lineTo(cw * 0.5, cy - hr * 0.25); ctx.lineTo(cw, cy - hr * 0.6); ctx.lineTo(cw, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff9ec4'; ctx.beginPath(); ctx.arc(0, cy - hr * 0.2, hr * 0.12, 0, 7); ctx.fill();
    } else if (lv >= 4) {
      ctx.fillStyle = lv === 5 ? '#b99bff' : C.ice; ctx.strokeStyle = C.night; ctx.lineWidth = 2;
      ctx.save(); ctx.translate(0, hy - hr * 0.78); ctx.rotate(-0.12);
      ctx.fillRect(-hr * 0.55, -hr * 0.7, hr * 1.1, hr * 0.7); ctx.strokeRect(-hr * 0.55, -hr * 0.7, hr * 1.1, hr * 0.7);
      ctx.fillRect(-hr * 0.8, -hr * 0.05, hr * 1.6, hr * 0.18); ctx.strokeRect(-hr * 0.8, -hr * 0.05, hr * 1.6, hr * 0.18);
      ctx.restore();
    } else if (lv >= 2) {
      // ニットぼう
      ctx.fillStyle = SCARF[lv]; ctx.strokeStyle = C.night; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, hy - hr * 0.5, hr * 0.72, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.snow; ctx.beginPath(); ctx.arc(0, hy - hr * 1.22, hr * 0.2, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    // レベルのしるし(小さな雪の結晶の数)
    if (lv >= 2) {
      ctx.save();
      ctx.font = '900 ' + (8 + lv) + 'px system-ui,sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = C.night; ctx.fillStyle = SCARF[lv];
      const ty = s.y + r * 0.95 + 11 + lv;
      ctx.strokeText('Lv' + lv, s.x, ty); ctx.fillText('Lv' + lv, s.x, ty);
      ctx.restore();
    }
  }

  function flamePath(c, r, t, seed, tipH) {
    c.beginPath();
    const n = 7;
    c.moveTo(-r, 0);
    c.arc(0, 0, r, Math.PI, 0, true);
    // 上の炎のギザギザ
    for (let i = n; i >= 0; i--) {
      const u = i / n, x = r - u * 2 * r;
      const peak = (i % 2 === 0);
      const h = peak ? tipH * (0.55 + 0.45 * Math.sin(t * 9 + i * 1.7 + seed)) * (1 - Math.abs(u - 0.5) * 1.2) + r * 0.2 : r * 0.35;
      c.lineTo(x, -h - Math.sqrt(Math.max(0, r * r - (x * x))) * 0.6);
    }
    c.closePath();
  }
  function drawFire(f, t) {
    const r = f.r;
    const hit = f.hitT > 0;
    ctx.save();
    ctx.translate(f.x, f.y);
    const sq = 1 + Math.sin(t * 10 + f.id) * 0.06;
    ctx.scale(1 / sq, sq);
    // ひかり
    const glow = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.4);
    glow.addColorStop(0, f.type === 'f' ? 'rgba(255,90,140,0.45)' : 'rgba(255,122,61,0.45)'); glow.addColorStop(1, 'rgba(255,122,61,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, 7); ctx.fill();
    // 外がわ
    const tip = f.type === 'f' ? r * 2.2 : r * 1.6;
    flamePath(ctx, r, t, f.id, tip);
    const outer = f.type === 'f' ? '#ff4f8b' : f.type === 'b' ? '#e0452b' : f.type === 'k' ? '#d8321f' : C.fire;
    ctx.fillStyle = hit ? '#ffc9b0' : outer; ctx.strokeStyle = '#6b1d12'; ctx.lineWidth = f.type === 'k' ? 3 : 2;
    ctx.fill(); ctx.stroke();
    // 内がわ
    ctx.save(); ctx.scale(0.62, 0.62); ctx.translate(0, r * 0.25);
    flamePath(ctx, r, t + 0.5, f.id + 3, tip * 0.8);
    ctx.fillStyle = hit ? '#fffbe6' : C.gold; ctx.fill();
    ctx.restore();
    // かお
    const ey = -r * 0.05, ex = r * 0.36, er = Math.max(1.8, r * 0.17);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-ex, ey, er * 1.2, er * 1.4, 0, 0, 7); ctx.ellipse(ex, ey, er * 1.2, er * 1.4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = C.ink;
    const lx = f.flip * er * 0.3;
    ctx.beginPath(); ctx.arc(-ex + lx, ey + er * 0.3, er * 0.7, 0, 7); ctx.arc(ex + lx, ey + er * 0.3, er * 0.7, 0, 7); ctx.fill();
    // まゆ(いじわる顔)
    ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1.5, r * 0.1); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-ex - er * 1.3, ey - er * 2); ctx.lineTo(-ex + er * 1.1, ey - er * 1.1);
    ctx.moveTo(ex + er * 1.3, ey - er * 2); ctx.lineTo(ex - er * 1.1, ey - er * 1.1); ctx.stroke();
    // くち
    ctx.beginPath(); ctx.arc(0, r * 0.42, r * 0.2, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    if (f.type === 'b' || f.type === 'k') {
      // つの
      ctx.fillStyle = '#6b1d12';
      ctx.beginPath(); ctx.moveTo(-r * 0.75, -r * 0.55); ctx.lineTo(-r * 0.95, -r * 1.2); ctx.lineTo(-r * 0.45, -r * 0.75); ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * 0.75, -r * 0.55); ctx.lineTo(r * 0.95, -r * 1.2); ctx.lineTo(r * 0.45, -r * 0.75); ctx.fill();
    }
    ctx.restore();
    // HP バー(ダメージをうけたら)
    if (f.hp < f.maxHp && f.type !== 'k') {
      const bw = r * 2, k = clamp(f.hp / f.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(29,43,83,0.6)'; ctx.fillRect(f.x - bw / 2, f.y + r + 4, bw, 4);
      ctx.fillStyle = C.fire; ctx.fillRect(f.x - bw / 2, f.y + r + 4, bw * k, 4);
    }
  }

  function drawGhost(x, y) {
    if (S.phase !== 'play') return;
    const s = { x, y: Math.max(y, TOP + 4), lv: 1 };
    clampSnowman(s);
    ctx.save();
    // 合体相手をひからせる
    for (const o of S.snowmen) {
      if (o.lv === 1 && dist(o.x, o.y, s.x, s.y) < R[1] * 2 + 6) {
        ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(o.x, o.y - R[1] * 0.6, R[1] * 1.9, 0, 7); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = S.stock >= 1 ? 0.45 : 0.2;
    ctx.fillStyle = C.snow; ctx.strokeStyle = C.night; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, R[1], 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y - R[1] * 1.3, R[1] * 0.66, 0, 7); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 0.25; ctx.strokeStyle = C.ice; ctx.lineWidth = 1.5; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.arc(s.x, s.y - R[1] * 0.6, RANGE[1], 0, 7); ctx.stroke();
    ctx.restore();
  }

  function heart(x, y, sz, fill) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sz / 16, sz / 16);
    ctx.beginPath();
    ctx.moveTo(0, 5); ctx.bezierCurveTo(-9, -1, -7, -9, 0, -5); ctx.bezierCurveTo(7, -9, 9, -1, 0, 5);
    ctx.fillStyle = fill ? '#ff6b8a' : 'rgba(244,248,255,0.25)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = C.night; ctx.stroke();
    ctx.restore();
  }

  function txt(text, x, y, size, color, align, stroke) {
    ctx.font = '900 ' + size + 'px system-ui,-apple-system,"Hiragino Maru Gothic ProN",sans-serif';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (stroke !== false) { ctx.lineWidth = Math.max(3, size * 0.22); ctx.strokeStyle = C.night; ctx.strokeText(text, x, y); }
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }

  let pointer = { x: 0, y: 0, mouse: false, inside: false };
  const cursor = { x: GX, y: 330, on: false };

  function render() {
    const t = S.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    if (S.shake > 0) ctx.translate(rnd(-1, 1) * S.shake, rnd(-1, 1) * S.shake);

    // 予告
    for (const w of S.warns) {
      const a = 0.5 + 0.5 * Math.sin(t * 20);
      ctx.globalAlpha = a;
      ctx.fillStyle = C.fire;
      ctx.beginPath(); ctx.moveTo(w.x - 13, 40); ctx.lineTo(w.x + 13, 40); ctx.lineTo(w.x, 62); ctx.fill();
      txt('!', w.x, 74, 20, C.gold);
      ctx.globalAlpha = 1;
    }

    // チュートリアルのリング
    if (S.phase === 'play' && S.tut < 2) {
      let hx = GX, hy = 380, label = 'ここをタップ!';
      if (S.tut === 1) {
        const first = S.snowmen.find(s => s.lv === 1);
        if (first) { hx = first.x + (first.x > W - 80 ? -30 : 30); hy = first.y; label = 'となりにおくと…?'; }
        else { hx = -999; }
      }
      if (hx > -999) {
        const k = (t * 1.5) % 1;
        ctx.strokeStyle = C.gold; ctx.lineWidth = 3;
        ctx.globalAlpha = 1 - k;
        ctx.beginPath(); ctx.arc(hx, hy, 8 + k * 22, 0, 7); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.fill();
        txt(label, clamp(hx, 70, W - 70), hy + 34, 14, C.gold);
      }
    }

    // かまくら・ゆきだるま・ひのたまを奥から順に
    const list = [];
    for (const s of S.snowmen) list.push({ y: s.y + R[s.lv], d: () => drawSnowman(s, t) });
    for (const f of S.fires) list.push({ y: f.y + f.r, d: () => drawFire(f, t) });
    list.push({ y: GY + 30, d: () => drawKamakura(GX, GY, S.hp, t, S.hurtT) });
    list.sort((a, b) => a.y - b.y);
    for (const o of list) o.d();

    // ゆきだま
    for (const b of S.shots) {
      const rr = 2.5 + b.lv * 1.2;
      ctx.fillStyle = 'rgba(29,43,83,0.25)';
      ctx.beginPath(); ctx.arc(b.x + 2, b.y + 3, rr, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = C.ice; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(b.x, b.y, rr, 0, 7); ctx.fill(); ctx.stroke();
    }
    // リング
    for (const r of S.rings) {
      const k = r.t / r.life;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color; ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 3)), 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // パーティクル
    for (const p of S.parts) {
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - p.t / p.life * 0.5), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // ふる雪
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const fl of flakes) {
      ctx.beginPath(); ctx.arc(fl.x + Math.sin(t + fl.ph) * 6, fl.y, fl.r, 0, 7); ctx.fill();
    }

    // ゴースト/カーソル
    if (pointer.mouse && pointer.inside) drawGhost(pointer.x, pointer.y);
    if (cursor.on && S.phase === 'play') {
      drawGhost(cursor.x, cursor.y);
      ctx.strokeStyle = C.gold; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cursor.x - 10, cursor.y); ctx.lineTo(cursor.x + 10, cursor.y);
      ctx.moveTo(cursor.x, cursor.y - 10); ctx.lineTo(cursor.x, cursor.y + 10); ctx.stroke();
    }

    // ポップ文字
    for (const p of S.pops) {
      const k = p.t / p.life;
      const sc = k < 0.15 ? 0.5 + k / 0.15 * 0.7 : 1.2 - Math.min(0.2, (k - 0.15) * 0.8);
      ctx.save();
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.translate(p.x, p.y - k * 24); ctx.scale(sc, sc);
      txt(p.text, 0, 0, p.size, p.color);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    // フラッシュ
    if (S.flash > 0) {
      ctx.globalAlpha = Math.min(0.55, S.flash);
      ctx.fillStyle = S.flashColor; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    // HUD
    ctx.fillStyle = 'rgba(15,23,54,0.55)';
    ctx.fillRect(0, 0, W, 32);
    for (let i = 0; i < MAX_HP; i++) heart(16 + i * 19, 16, 17, i < S.hp);
    txt('ウェーブ ' + Math.max(1, S.wave) + '/' + MAX_WAVE, W / 2 + 6, 16, 14, C.snow);
    txt(String(Math.round(S.shown)), W - 10, 16, 17, C.gold, 'right');
    // ボスHP
    if (S.boss) {
      const k = clamp(S.boss.hp / S.bossMaxHp, 0, 1);
      ctx.fillStyle = 'rgba(15,23,54,0.7)'; ctx.fillRect(40, 38, W - 80, 12);
      ctx.fillStyle = C.fire; ctx.fillRect(42, 40, (W - 84) * k, 8);
      txt('だいかえん', W / 2, 44, 10, C.snow);
    }
    // ゆきストック
    const sxOff = S.stockShake > 0 ? Math.sin(S.stockShake * 60) * 4 : 0;
    ctx.fillStyle = 'rgba(29,43,83,0.55)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(6 + sxOff, H - 34, 104, 28, 10) : ctx.rect(6 + sxOff, H - 34, 104, 28); ctx.fill();
    for (let i = 0; i < MAX_STOCK; i++) {
      const cx = 18 + sxOff + (i % 4) * 25, cy = H - 27 + Math.floor(i / 4) * 14;
      const full = i < S.stock;
      const part = i === S.stock ? S.regenT / REGEN : 0;
      ctx.fillStyle = 'rgba(244,248,255,0.18)';
      ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, 7); ctx.fill();
      if (full || part > 0) {
        ctx.fillStyle = full ? C.snow : C.ice;
        ctx.beginPath(); ctx.arc(cx, cy, 5.5 * (full ? 1 : part), 0, 7); ctx.fill();
      }
    }
    txt('ゆき', 128 + sxOff, H - 20, 11, C.snow);
    // さいだいLv
    if (S.maxLv >= 2) txt('さいだい Lv' + S.maxLv, W - 10, H - 20, 12, SCARF[S.maxLv], 'right');

    // ウェーブバナー
    if (S.phase === 'play' && S.waveStage === 'banner') {
      const k = 1 - S.bannerT / 2.0;
      const x = k < 0.2 ? W + 200 - (k / 0.2) * (W / 2 + 200) : k > 0.8 ? W / 2 - ((k - 0.8) / 0.2) * (W / 2 + 200) : W / 2;
      ctx.fillStyle = 'rgba(29,43,83,0.7)'; ctx.fillRect(0, 250, W, 56);
      txt(S.wave === MAX_WAVE ? 'さいごのウェーブ!' : 'ウェーブ ' + S.wave, x, 272, 26, S.wave === MAX_WAVE ? C.fire : C.gold);
      const sub = S.wave === 1 ? 'ゆきだるまで ひのたまを とめよう' : S.wave === 3 ? 'はやい ひばな が くるよ' : S.wave === 4 ? 'かたい おにび が くるよ' : S.wave === MAX_WAVE ? 'ボス だいかえん!' : 'おなじ大きさを くっつけて つよくしよう';
      txt(sub, x, 294, 12, C.snow);
    }
  }

  // ===== ループ =====
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (cursor.on && S.phase === 'play') {
      const sp = 230 * dt;
      if (keys.ArrowLeft) cursor.x -= sp; if (keys.ArrowRight) cursor.x += sp;
      if (keys.ArrowUp) cursor.y -= sp; if (keys.ArrowDown) cursor.y += sp;
      cursor.x = clamp(cursor.x, 10, W - 10); cursor.y = clamp(cursor.y, TOP + 4, FIELD_BOTTOM);
    }
    for (const fl of flakes) { fl.y += fl.v * dt; if (fl.y > H) { fl.y = -4; fl.x = rnd(0, W); } }
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ===== 開始・終了 =====
  function startGame() {
    initAudio();
    const tut = S.tut >= 2 ? 2 : 0;
    S = newState();
    S.tut = tut;
    S.phase = 'play';
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    startWave();
  }
  function endGame(won) {
    S.phase = 'end'; S.won = won; S.endT = won ? 1.4 : 1.3;
    if (won) {
      const bonus = S.hp * 300;
      S.score += bonus;
      addPop(W / 2, 220, 'まもりきった!', 32, C.gold, 1.4);
      addPop(W / 2, 260, 'ハートボーナス +' + bonus, 16, C.snow, 1.4);
      for (let i = 0; i < 6; i++) addParts(rnd(40, W - 40), rnd(150, 400), 20, [C.gold, C.ice, '#ff9ec4'][i % 3], 200, 1.4, 4, 120);
      sfx.win();
    } else {
      addPop(W / 2, 210, 'とけちゃった…', 28, C.ice, 1.4);
      sfx.lose();
    }
  }
  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { best = 0; }
  function showResult() {
    S.resultShown = true;
    const score = S.score;
    let isBest = false;
    if (score > best) { best = score; isBest = true; try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {} }
    $('resTitle').textContent = S.won ? '⛄ かまくらをまもりきった!' : 'とけちゃった…';
    const left = MAX_WAVE - S.wave;
    let msg;
    if (S.won) msg = 'ハートが ' + S.hp + ' こ のこったよ。こんどは もっと大きく がったいさせよう!';
    else if (S.wave === MAX_WAVE && S.boss) msg = 'ボスのこり HP ' + Math.max(1, Math.round(S.boss.hp / S.bossMaxHp * 100)) + '%!あとすこし!';
    else if (left <= 0) msg = 'さいごのウェーブで まけちゃった!あとすこし!';
    else msg = 'あと ' + left + ' ウェーブ!Lv3・Lv4 を はやめに つくろう。';
    $('resMsg').textContent = msg;
    $('stWave').textContent = S.wave + ' / ' + MAX_WAVE;
    $('stLv').textContent = S.maxLv ? 'Lv' + S.maxLv : '-';
    $('stChain').textContent = S.maxChain ? '×' + S.maxChain : '-';
    $('stKills').textContent = S.kills;
    $('resBest').textContent = isBest ? '🏆 じこベスト こうしん!' : 'じこベスト ' + best;
    $('result').classList.remove('hidden');
    // スコアのカウントアップ
    const el = $('resScore'), t0 = performance.now();
    (function count(now) {
      const k = Math.min(1, (now - t0) / 700);
      el.textContent = Math.round(score * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && S.resultShown) requestAnimationFrame(count);
    })(t0);
  }

  // ===== 入力 =====
  function toLocal(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    initAudio();
    const p = toLocal(e);
    cursor.on = false;
    tryPlace(p.x, p.y);
  });
  canvas.addEventListener('pointermove', e => {
    const p = toLocal(e);
    pointer.x = p.x; pointer.y = p.y; pointer.mouse = e.pointerType === 'mouse'; pointer.inside = true;
  });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
  const keys = {};
  window.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar'].includes(e.key)) e.preventDefault();
    if (e.key === 'Enter' || e.key === ' ') {
      if (!$('intro').classList.contains('hidden')) { startGame(); return; }
      if (!$('result').classList.contains('hidden')) { startGame(); return; }
    }
    if (e.key.startsWith('Arrow')) { keys[e.key] = true; cursor.on = true; pointer.inside = false; }
    if ((e.key === ' ' || e.key === 'Enter') && S.phase === 'play') { cursor.on = true; tryPlace(cursor.x, cursor.y); }
  });
  window.addEventListener('keyup', e => { keys[e.key] = false; });
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('shareBtn').addEventListener('click', () => {
    const snow = '⛄'.repeat(Math.max(1, S.maxLv));
    const text = 'がったい!ゆきだるまディフェンス ' + (S.won ? '🏆クリア' : 'ウェーブ' + S.wave + '/' + MAX_WAVE) +
      ' ' + S.score + 'てん\n' + snow + ' さいだいLv' + S.maxLv + ' れんさ×' + S.maxChain;
    const done = () => { $('shareBtn').textContent = 'コピーしたよ!'; setTimeout(() => { $('shareBtn').textContent = 'けっかをコピー'; }, 1500); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => {});
    } catch (e) {}
  });

  // テスト・ボット用のフック(ゲームには影響しない)
  window.__kd = {
    get state() { return S; },
    place: (x, y) => tryPlace(x, y),
    step: dt => update(dt),
    start: startGame,
    R, TOP, FIELD_BOTTOM, GX, GY
  };

  requestAnimationFrame(loop);
})();
