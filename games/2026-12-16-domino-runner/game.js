// ならべてにげろ!ペンギンドミノ
// うしろから たおれてくる ドミノの なみに おいつかれないよう、
// ペンギンが こおりの上に ドミノを ならべつづける アクションゲーム。
(() => {
  'use strict';

  // ===== テーマカラー =====
  const C = {
    night: '#12324a', ice: '#bfe6f2', iceLight: '#e2f5fb', red: '#e8434f',
    cream: '#fff6e0', gold: '#ffc94a', water: '#0d3b57', shadow: 'rgba(18,50,74,.22)'
  };

  // ===== 定数 =====
  const W = 720, H = 1200;
  const WALL = 38;          // 左右のキャンディかべ
  const SP = 28;            // ドミノの間かく
  const DOM_W = 36;         // ドミノのよこはば
  const DOM_L = 42;         // ドミノの高さ(たおれたときの長さ)
  const TURN = 0.26;        // 1まいごとに まがれる最大角度
  const LEAD = 12;          // たおれる前に ならべておける まい数
  const LAY_RATE = 18;      // 1びょうに ならべられる まい数
  const ROW = 260;          // ステージ生成の 1行ぶんの高さ

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const demo = document.getElementById('demo');
  const dctx = demo.getContext('2d');
  const $ = (id) => document.getElementById(id);

  // ===== サウンド(Web Audio で自前生成) =====
  let ac = null, noiseBuf = null;
  function initAudio() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    if (!ac) return;
    const t = ac.currentTime + (when || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq, q, when) {
    if (!ac) return;
    const t = ac.currentTime + (when || 0);
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(ac.destination);
    s.start(t); s.stop(t + dur + 0.02);
  }
  let lastClick = 0;
  const sfx = {
    click(m) { // カチッ(たおれる音)。倍率が上がるほど高くなる
      if (!ac) return;
      const now = ac.currentTime;
      if (now - lastClick < 0.035) return;
      lastClick = now;
      const base = 1500 + Math.min(m, 12) * 90 + Math.random() * 200;
      tone(base, 0.035, 'square', 0.05);
      noise(0.03, 0.12, 3200, 2);
    },
    gift(m) {
      const notes = [523, 659, 784, 1047, 1319];
      for (let i = 0; i < 4; i++) tone(notes[i] * (1 + Math.min(m, 10) * 0.03), 0.18, 'triangle', 0.13, i * 0.06);
    },
    graze() { tone(1760, 0.08, 'sine', 0.1); tone(2350, 0.1, 'sine', 0.08, 0.05); },
    splash() { noise(0.5, 0.35, 600, 0.7); tone(300, 0.35, 'sine', 0.18, 0, 90); },
    bonk() { tone(220, 0.25, 'square', 0.12, 0, 70); noise(0.15, 0.25, 900, 1); },
    start() { tone(523, 0.1, 'triangle', 0.12); tone(784, 0.16, 'triangle', 0.12, 0.09); },
    end() { tone(392, 0.2, 'triangle', 0.12); tone(330, 0.2, 'triangle', 0.12, 0.15); tone(262, 0.35, 'triangle', 0.12, 0.3); }
  };

  // ===== 乱数(行ごとに固定) =====
  function rng(seed) {
    let s = (seed * 2654435761) >>> 0;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  // ===== 状態 =====
  let S = null;
  let seedBase = 1;
  let mode = 'intro'; // intro | play | ending | over
  const input = { down: false, sx: 0, sy: 0, left: false, right: false };
  let best = 0;
  try { best = parseInt(localStorage.getItem('domino-runner-best') || '0', 10) || 0; } catch (e) { best = 0; }

  function reset() {
    seedBase = (Math.random() * 1e9) | 0;
    S = {
      t: 0, doms: [], fall: 0, layAcc: 0,
      head: { x: W / 2, y: 0, a: -Math.PI / 2 },
      holes: [], rows: new Set(), cracks: [],
      score: 0, shown: 0, mult: 1, maxMult: 1, gifts: 0, giftList: [],
      camY: -520, shake: 0, parts: [], pops: [],
      broken: false, crashIdx: -1, crashType: '', endT: 0, hintT: 3.5
    };
    // さいしょの ドミノ 4まい
    for (let i = 0; i < 4; i++) {
      S.doms.push({ x: W / 2, y: 112 - i * SP, a: -Math.PI / 2, gift: null, sink: 0 });
    }
    S.head.y = 112 - 3 * SP;
    ensureRows();
  }

  // ===== ステージ生成 =====
  function ensureRows() {
    const top = Math.floor((S.camY - H) / ROW), bot = Math.floor((S.camY + 2 * H) / ROW);
    for (let k = top; k <= bot; k++) if (!S.rows.has(k)) genRow(k);
  }
  function genRow(k) {
    S.rows.add(k);
    const r = rng(seedBase + k * 7919 + 13);
    const y0 = k * ROW;
    // こおりのひび(かざり)
    for (let i = 0; i < 2; i++) {
      const x = WALL + 30 + r() * (W - 2 * WALL - 60), y = y0 + r() * ROW;
      const pts = [[x, y]]; let a = r() * Math.PI * 2;
      for (let j = 0; j < 3; j++) { a += (r() - 0.5) * 1.4; const p = pts[pts.length - 1]; pts.push([p[0] + Math.cos(a) * 30, p[1] + Math.sin(a) * 30]); }
      S.cracks.push(pts);
    }
    if (y0 > -560 && y0 < 300) return; // スタート地点は あんぜん
    const dist = Math.max(0, -y0);
    const d = Math.min(1, dist / 11000);
    const n = 1 + Math.floor(r() * (1.25 + 1.75 * d));
    const placed = [];
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const rad = 36 + r() * (26 + 46 * d);
        const x = WALL + rad + 8 + r() * (W - 2 * WALL - 2 * rad - 16);
        const y = y0 + r() * ROW;
        let ok = true;
        for (const h of S.holes) if (Math.hypot(h.x - x, h.y - y) < h.r + rad + 90) { ok = false; break; }
        for (const g of S.giftList) if (Math.hypot(g.x - x, g.y - y) < rad + 50) { ok = false; break; }
        if (!ok) continue;
        const h = { x, y, r: rad, grazed: false, ph: r() * 6 };
        S.holes.push(h); placed.push(h); break;
      }
    }
    if (r() < 0.62) {
      for (let tries = 0; tries < 12; tries++) {
        const x = WALL + 60 + r() * (W - 2 * WALL - 120), y = y0 + r() * ROW;
        let ok = true;
        for (const h of S.holes) if (Math.hypot(h.x - x, h.y - y) < h.r + 46) { ok = false; break; }
        for (const g of S.giftList) if (Math.hypot(g.x - x, g.y - y) < 120) { ok = false; break; }
        if (!ok) continue;
        S.giftList.push({ x, y, idx: -1, got: false, ph: r() * 6, hue: r() < 0.5 ? 0 : 1 }); break;
      }
    }
  }

  // ===== ならべる =====
  function layOne() {
    const h = S.head;
    let a = h.a;
    if (input.down) {
      const tx = input.sx, ty = input.sy + S.camY;
      if (Math.hypot(tx - h.x, ty - h.y) > 36) {
        const want = Math.atan2(ty - h.y, tx - h.x);
        let diff = want - a;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a += Math.max(-TURN, Math.min(TURN, diff));
      }
    } else {
      if (input.left) a -= TURN;
      if (input.right) a += TURN;
    }
    const nx = h.x + Math.cos(a) * SP, ny = h.y + Math.sin(a) * SP;
    const dom = { x: nx, y: ny, a, gift: null, sink: 0 };
    h.x = nx; h.y = ny; h.a = a;

    // ぶつかりチェック
    let crash = '';
    if (nx < WALL + 12 || nx > W - WALL - 12) crash = 'wall';
    for (const ho of S.holes) {
      const dd = Math.hypot(ho.x - nx, ho.y - ny) - ho.r;
      if (dd < 6) { crash = 'hole'; dom.hole = ho; break; }
      if (dd < 26 && !ho.grazed && !crash) {
        ho.grazed = true;
        const pts = 5 * S.mult;
        S.score += pts;
        pop(nx, ny - 30, 'ギリギリ! +' + pts, C.gold);
        sparkle(nx, ny, C.gold, 8);
        sfx.graze();
      }
    }
    if (!crash) {
      const from = Math.ceil(S.fall);
      for (let j = from; j < S.doms.length - 2; j++) {
        const o = S.doms[j];
        if (Math.hypot(o.x - nx, o.y - ny) < 24) { crash = 'self'; break; }
      }
    }
    S.doms.push(dom);
    const idx = S.doms.length - 1;
    if (crash) {
      S.broken = true; S.crashIdx = idx; S.crashType = crash;
      dom.crash = crash;
      S.shake = 14;
      if (crash === 'hole') { sfx.splash(); sparkle(nx, ny, '#7fd0ee', 16); }
      else { sfx.bonk(); sparkle(nx, ny, C.red, 12); }
      pop(nx, ny - 40, crash === 'hole' ? 'ポチャン!' : crash === 'wall' ? 'ゴツン!' : 'ぶつかった!', C.red);
      return;
    }
    // プレゼントに となりあわせたら くっつける
    for (const g of S.giftList) {
      if (g.idx < 0 && !g.got && Math.hypot(g.x - nx, g.y - ny) < 46) { g.idx = idx; dom.gift = g; }
    }
  }

  // ===== エフェクト =====
  function sparkle(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 220;
      S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.4, max: 1, col, r: 4 + Math.random() * 5 });
    }
  }
  function pop(x, y, text, col) { S.pops.push({ x, y, text, col, life: 1.1 }); }

  // ===== 更新 =====
  function update(dt) {
    if (mode !== 'play' && mode !== 'ending') return;
    S.t += dt;
    S.hintT -= dt;

    // なみの速さ
    let v = S.t < 1.6 ? 0 : Math.min(11, 3.6 + (S.t - 1.6) * 0.055);
    if (S.broken) v = Math.max(v, 15);

    // ならべる(リードが いっぱいになるまで)
    if (!S.broken) {
      S.layAcc = Math.min(S.layAcc + dt, 0.2);
      while (S.layAcc >= 1 / LAY_RATE && S.doms.length - S.fall < LEAD && !S.broken) {
        S.layAcc -= 1 / LAY_RATE;
        layOne();
      }
    }

    // たおす
    const before = Math.floor(S.fall);
    const limit = S.broken ? S.crashIdx : S.doms.length - 1;
    S.fall = Math.min(S.fall + v * dt, limit + 0.999);
    const after = Math.floor(S.fall);
    for (let i = before; i < after; i++) {
      // i ばんめが たおれきった
      const d = S.doms[i];
      if (!d || d.counted) continue;
      d.counted = true;
      S.score += S.mult;
      sfx.click(S.mult);
      if (Math.random() < 0.5) S.parts.push({ x: d.x + Math.cos(d.a) * DOM_L, y: d.y + Math.sin(d.a) * DOM_L, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 40, life: 0.4, max: 0.4, col: '#ffffff', r: 4 });
      if (d.gift && !d.gift.got) {
        d.gift.got = true;
        S.mult++; S.gifts++;
        S.maxMult = Math.max(S.maxMult, S.mult);
        S.lastMultT = S.t;
        const bonus = 10 * S.mult;
        S.score += bonus;
        pop(d.gift.x, d.gift.y - 40, '×' + S.mult + '!  +' + bonus, C.gold);
        sparkle(d.gift.x, d.gift.y, C.red, 14); sparkle(d.gift.x, d.gift.y, C.gold, 10);
        S.shake = Math.max(S.shake, 6);
        sfx.gift(S.mult);
      }
    }

    // おわり判定
    if (S.broken && S.fall >= S.crashIdx - 0.05 && mode === 'play') {
      mode = 'ending'; S.endT = 1.1;
      sfx.end();
    }
    if (mode === 'ending') {
      S.endT -= dt;
      if (S.endT <= 0) finish();
    }

    // しずむ ドミノ
    for (const d of S.doms) if (d.crash === 'hole') d.sink = Math.min(1, d.sink + dt * 1.5);

    // カメラ
    const target = S.head.y - 560;
    S.camY += (target - S.camY) * Math.min(1, dt * 4);
    const front = S.doms[Math.min(S.doms.length - 1, Math.floor(S.fall))];
    if (front && front.y - S.camY > H - 80) S.camY = front.y - H + 80;
    ensureRows();
    // 画面外の古いものを そうじ
    if (S.holes.length > 80) S.holes = S.holes.filter(h => Math.abs(h.y - S.camY) < 3 * H);
    if (S.cracks.length > 160) S.cracks = S.cracks.filter(c => Math.abs(c[0][1] - S.camY) < 3 * H);

    // パーティクル
    for (const p of S.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.93; p.vy *= 0.93; p.life -= dt; }
    S.parts = S.parts.filter(p => p.life > 0);
    for (const p of S.pops) { p.y -= 50 * dt; p.life -= dt; }
    S.pops = S.pops.filter(p => p.life > 0);
    S.shake = Math.max(0, S.shake - dt * 40);

    // スコアの カウントアップ
    S.shown += Math.max(1, (S.score - S.shown) * 0.2) * (S.shown < S.score ? 1 : 0);
    if (S.shown > S.score) S.shown = S.score;
  }

  // ===== 描画パーツ =====
  function drawDomino(c, x, y, a, t, sink) {
    // t: 0=たっている → 1=たおれた
    const s = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI / 2);
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy, py = dx; // よこ方向
    const hw = DOM_W / 2 * (1 - sink * 0.5);
    const lift = 16 * (1 - s) * (1 - sink); // たっているぶんの 高さ
    const len = 9 + (DOM_L - 9) * s;
    c.save();
    c.globalAlpha = 1 - sink * 0.85;
    // かげ
    c.fillStyle = C.shadow;
    c.beginPath();
    c.moveTo(x + px * hw + 4, y + py * hw + 5);
    c.lineTo(x - px * hw + 4, y - py * hw + 5);
    c.lineTo(x - px * hw + dx * len + 4, y - py * hw + dy * len + 5);
    c.lineTo(x + px * hw + dx * len + 4, y + py * hw + dy * len + 5);
    c.closePath(); c.fill();
    // よこの面(高さ)
    if (lift > 1) {
      c.fillStyle = '#d9c9a4';
      c.beginPath();
      c.moveTo(x + px * hw, y + py * hw);
      c.lineTo(x - px * hw, y - py * hw);
      c.lineTo(x - px * hw, y - py * hw - lift);
      c.lineTo(x + px * hw, y + py * hw - lift);
      c.closePath(); c.fill();
      c.strokeStyle = C.night; c.lineWidth = 2.5; c.stroke();
    }
    // 上の面
    c.fillStyle = C.cream;
    c.beginPath();
    c.moveTo(x + px * hw, y + py * hw - lift);
    c.lineTo(x - px * hw, y - py * hw - lift);
    c.lineTo(x - px * hw + dx * len, y - py * hw + dy * len - lift);
    c.lineTo(x + px * hw + dx * len, y + py * hw + dy * len - lift);
    c.closePath(); c.fill();
    c.strokeStyle = C.night; c.lineWidth = 3; c.stroke();
    // 赤い目(ドット)
    if (s > 0.55) {
      c.fillStyle = C.red;
      const mx = x + dx * len * 0.5, my = y + dy * len * 0.5 - lift;
      c.beginPath(); c.moveTo(mx + px * hw * 0.85, my + py * hw * 0.85); c.lineTo(mx - px * hw * 0.85, my - py * hw * 0.85);
      c.strokeStyle = C.night; c.lineWidth = 2; c.stroke();
      for (const k of [-0.5, 0.5]) {
        c.beginPath();
        c.arc(mx + px * hw * k + dx * len * 0.22, my + py * hw * k + dy * len * 0.22, 3.2, 0, Math.PI * 2);
        c.arc(mx + px * hw * k - dx * len * 0.22, my + py * hw * k - dy * len * 0.22, 3.2, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  function drawPenguin(c, x, y, a, time, state) {
    // state: 'walk' | 'dizzy'
    const wob = state === 'walk' ? Math.sin(time * 14) * 0.12 : Math.sin(time * 4) * 0.25;
    const hop = state === 'walk' ? Math.abs(Math.sin(time * 14)) * 5 : 0;
    const face = Math.cos(a) >= 0 ? 1 : -1;
    c.save();
    c.translate(x, y - hop);
    // かげ
    c.fillStyle = C.shadow;
    c.beginPath(); c.ellipse(0, 22 + hop, 26, 9, 0, 0, Math.PI * 2); c.fill();
    c.rotate(wob);
    // あし
    c.fillStyle = '#ff9f3a';
    c.beginPath(); c.ellipse(-10, 20, 9, 5, 0, 0, Math.PI * 2); c.ellipse(10, 20, 9, 5, 0, 0, Math.PI * 2); c.fill();
    // からだ
    c.fillStyle = C.night; c.strokeStyle = '#08192a'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 25, 30, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    // おなか
    c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(0, 6, 16, 21, 0, 0, Math.PI * 2); c.fill();
    // マフラー
    c.fillStyle = C.red;
    c.beginPath(); c.roundRect ? c.roundRect(-20, -8, 40, 8, 4) : c.rect(-20, -8, 40, 8); c.fill();
    c.fillRect(-face * 14 - 4, -4, 8, 16);
    // つばさ
    c.fillStyle = C.night;
    const flap = state === 'walk' ? Math.sin(time * 14) * 0.5 : 1.2;
    c.save(); c.translate(-22, 2); c.rotate(0.4 + flap * 0.4); c.beginPath(); c.ellipse(0, 8, 6, 14, 0, 0, Math.PI * 2); c.fill(); c.restore();
    c.save(); c.translate(22, 2); c.rotate(-0.4 - flap * 0.4); c.beginPath(); c.ellipse(0, 8, 6, 14, 0, 0, Math.PI * 2); c.fill(); c.restore();
    // め
    if (state === 'dizzy') {
      c.strokeStyle = '#ffffff'; c.lineWidth = 3;
      for (const ex of [-9, 9]) {
        c.beginPath(); c.moveTo(ex - 5, -21); c.lineTo(ex + 5, -13); c.moveTo(ex + 5, -21); c.lineTo(ex - 5, -13); c.stroke();
      }
    } else {
      for (const ex of [-9, 9]) {
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ex, -17, 6, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#08192a'; c.beginPath(); c.arc(ex + face * 2, -16, 3.2, 0, Math.PI * 2); c.fill();
      }
    }
    // くちばし
    c.fillStyle = '#ff9f3a';
    c.beginPath(); c.moveTo(face * 4, -11); c.lineTo(face * 14, -7); c.lineTo(face * 3, -4); c.closePath(); c.fill();
    // ほっぺ
    c.fillStyle = 'rgba(232,67,79,.45)';
    c.beginPath(); c.arc(-15, -7, 4, 0, Math.PI * 2); c.arc(15, -7, 4, 0, Math.PI * 2); c.fill();
    c.restore();
    if (state === 'dizzy') {
      c.fillStyle = C.gold;
      for (let i = 0; i < 3; i++) {
        const aa = time * 5 + i * 2.1;
        star(c, x + Math.cos(aa) * 26, y - 42 + Math.sin(aa) * 8, 7);
      }
    }
  }
  function star(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, aa = -Math.PI / 2 + i * Math.PI / 5;
      c.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr);
    }
    c.closePath(); c.fill();
  }

  function drawGift(c, x, y, time, hue, attached) {
    const bob = attached ? 0 : Math.sin(time * 3) * 4;
    const sq = attached ? 1 + Math.sin(time * 20) * 0.04 : 1;
    c.save();
    c.translate(x, y + bob);
    c.scale(sq, 1 / sq);
    c.fillStyle = C.shadow;
    c.beginPath(); c.ellipse(4, 22 - bob, 24, 8, 0, 0, Math.PI * 2); c.fill();
    const body = hue ? '#3fae8f' : C.red;
    c.fillStyle = body; c.strokeStyle = C.night; c.lineWidth = 3;
    c.beginPath(); c.roundRect ? c.roundRect(-20, -16, 40, 36, 5) : c.rect(-20, -16, 40, 36); c.fill(); c.stroke();
    c.fillStyle = C.gold;
    c.fillRect(-4, -16, 8, 36); c.fillRect(-20, -2, 40, 7);
    // リボン
    c.beginPath(); c.ellipse(-9, -20, 9, 6, -0.5, 0, Math.PI * 2); c.ellipse(9, -20, 9, 6, 0.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = C.night; c.lineWidth = 2; c.stroke();
    c.restore();
  }

  function drawHole(c, x, y, r, time, ph) {
    c.save();
    // ゆきのふち
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(x, y, r + 9, 0, Math.PI * 2); c.fill();
    c.fillStyle = C.water;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    // さざなみ
    c.strokeStyle = 'rgba(127,208,238,.55)'; c.lineWidth = 3;
    const k = (time * 0.6 + ph) % 1;
    c.beginPath(); c.arc(x, y, r * (0.25 + 0.6 * k), 0, Math.PI * 2); c.globalAlpha = 1 - k; c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = 'rgba(255,255,255,.25)';
    c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.4, r * 0.3, r * 0.12, -0.5, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawWalls(c, camY) {
    for (const side of [0, 1]) {
      const x0 = side ? W - WALL : 0;
      c.fillStyle = '#ffffff';
      c.fillRect(x0, 0, WALL, H);
      c.save();
      c.beginPath(); c.rect(x0, 0, WALL, H); c.clip();
      c.fillStyle = C.red;
      const off = ((-camY) % 60 + 60) % 60;
      for (let y = -80 + off; y < H + 80; y += 60) {
        c.beginPath();
        c.moveTo(x0, y); c.lineTo(x0 + WALL, y - 30); c.lineTo(x0 + WALL, y - 6); c.lineTo(x0, y + 24);
        c.closePath(); c.fill();
      }
      c.restore();
      c.strokeStyle = C.night; c.lineWidth = 3;
      c.beginPath(); c.moveTo(side ? x0 : WALL, 0); c.lineTo(side ? x0 : WALL, H); c.stroke();
    }
  }

  // ===== メイン描画 =====
  function render(time) {
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // こおりの背景
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, C.iceLight); g.addColorStop(1, C.ice);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (!S) return;

    const sx = S.shake ? (Math.random() - 0.5) * S.shake : 0;
    const sy = S.shake ? (Math.random() - 0.5) * S.shake : 0;
    c.save();
    c.translate(sx, sy - S.camY);

    // ひび
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2;
    for (const cr of S.cracks) {
      if (Math.abs(cr[0][1] - S.camY - H / 2) > H) continue;
      c.beginPath(); c.moveTo(cr[0][0], cr[0][1]);
      for (let i = 1; i < cr.length; i++) c.lineTo(cr[i][0], cr[i][1]);
      c.stroke();
    }
    // 遠景のきらきら
    c.fillStyle = 'rgba(255,255,255,.9)';
    const base = Math.floor(S.camY / 90) * 90;
    for (let y = base; y < base + H + 180; y += 90) {
      const r = rng(Math.floor(y / 90) + 991)();
      const tw = 0.5 + 0.5 * Math.sin(time * 3 + y);
      c.globalAlpha = tw;
      star(c, WALL + 20 + r * (W - 2 * WALL - 40), y + 30, 4);
    }
    c.globalAlpha = 1;

    for (const h of S.holes) {
      if (Math.abs(h.y - S.camY - H / 2) > H / 2 + h.r + 20) continue;
      drawHole(c, h.x, h.y, h.r, time, h.ph);
    }
    // プレゼント(まだ くっついてない or 待機中)
    for (const gi of S.giftList) {
      if (gi.got || Math.abs(gi.y - S.camY - H / 2) > H / 2 + 60) continue;
      drawGift(c, gi.x, gi.y, time + gi.ph, gi.hue, gi.idx >= 0);
    }
    // ドミノ
    const startI = Math.max(0, Math.floor(S.fall) - 140);
    for (let i = startI; i < S.doms.length; i++) {
      const d = S.doms[i];
      if (Math.abs(d.y - S.camY - H / 2) > H / 2 + 60) continue;
      let t = S.fall - i;
      if (d.crash === 'wall' || d.crash === 'self') t = Math.min(t, 0.25);
      drawDomino(c, d.x, d.y, d.a, t, d.sink);
    }
    // なみの さきっぽ
    const fi = Math.floor(S.fall);
    if (S.t > 1.6 && S.doms[fi]) {
      const d = S.doms[fi];
      c.fillStyle = 'rgba(255,201,74,.35)';
      c.beginPath(); c.arc(d.x, d.y, 30 + Math.sin(time * 20) * 4, 0, Math.PI * 2); c.fill();
    }
    // ペンギン
    const h = S.head;
    drawPenguin(c, h.x + Math.cos(h.a) * 26, h.y + Math.sin(h.a) * 26 - 10, h.a, time, S.broken ? 'dizzy' : 'walk');

    // パーティクル
    for (const p of S.parts) {
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.col;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // ポップアップ
    c.textAlign = 'center'; c.font = '900 40px system-ui, sans-serif';
    for (const p of S.pops) {
      c.globalAlpha = Math.min(1, p.life * 2);
      c.lineWidth = 8; c.strokeStyle = C.night; c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.col; c.fillText(p.text, p.x, p.y);
    }
    c.globalAlpha = 1;
    c.restore();

    drawWalls(c, S.camY);

    // ゆびの ねらい
    if (input.down && !S.broken) {
      c.strokeStyle = 'rgba(232,67,79,.7)'; c.lineWidth = 4;
      c.beginPath(); c.arc(input.sx, input.sy, 22, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(input.sx, input.sy, 6, 0, Math.PI * 2); c.fillStyle = 'rgba(232,67,79,.7)'; c.fill();
    }

    // HUD
    c.fillStyle = 'rgba(18,50,74,.82)';
    c.beginPath(); c.roundRect ? c.roundRect(WALL + 10, 12, W - 2 * WALL - 20, 82, 18) : c.rect(WALL + 10, 12, W - 2 * WALL - 20, 82); c.fill();
    c.textAlign = 'left'; c.fillStyle = C.cream; c.font = '700 24px system-ui, sans-serif';
    c.fillText('とくてん', WALL + 30, 44);
    c.font = '900 42px system-ui, sans-serif';
    c.fillText(String(Math.floor(S.shown)), WALL + 30, 84);
    c.textAlign = 'right';
    const mScale = 1 + Math.max(0, 0.4 - (S.t - (S.lastMultT || -9))) ;
    c.save();
    c.translate(W - WALL - 30, 62);
    c.scale(mScale, mScale);
    c.fillStyle = C.gold; c.font = '900 52px system-ui, sans-serif';
    c.fillText('×' + S.mult, 0, 18);
    c.restore();
    c.fillStyle = C.ice; c.font = '700 22px system-ui, sans-serif';
    c.fillText(Math.floor(S.fall) + 'まい', W - WALL - 140, 78);

    // はじめのヒント
    if (mode === 'play' && S.hintT > 0) {
      c.globalAlpha = Math.min(1, S.hintT);
      c.textAlign = 'center';
      c.font = '900 44px system-ui, sans-serif';
      c.lineWidth = 10; c.strokeStyle = C.night;
      const msg = S.t < 1.6 ? 'よーい…' : 'ゆびで みちびけ!';
      c.strokeText(msg, W / 2, H * 0.72); c.fillStyle = C.gold; c.fillText(msg, W / 2, H * 0.72);
      c.globalAlpha = 1;
    }
  }

  // ===== 説明画面のデモ =====
  function renderDemo(time) {
    const c = dctx, w = demo.width, h = demo.height;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, C.iceLight); g.addColorStop(1, C.ice);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const n = 11, cyc = 4.2;
    const tt = time % cyc;
    const fall = Math.max(0, (tt - 0.6) * 4);
    drawHole(c, 470, 70, 40, time, 0);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = 60 + u * 470, y = 190 - Math.sin(u * Math.PI * 1.1) * 70 + u * 10;
      pts.push([x, y]);
    }
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      const a = i < n - 1 ? Math.atan2(q[1] - p[1], q[0] - p[0]) : Math.atan2(p[1] - o[1], p[0] - o[0]);
      drawDomino(c, p[0], p[1], a, fall - i, 0);
    }
    if (fall < 7.5) drawGift(c, pts[7][0], pts[7][1] - 40, time, 0, true);
    const last = pts[n - 1];
    drawPenguin(c, last[0] + 36, last[1] - 20, 0, time, 'walk');
  }

  // ===== ループ =====
  let prev = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    update(dt);
    render(now / 1000);
    if (mode === 'intro') renderDemo(now / 1000);
    requestAnimationFrame(loop);
  }

  // ===== 開始・終了 =====
  function start() {
    initAudio();
    reset();
    mode = 'play';
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    sfx.start();
  }
  function finish() {
    mode = 'over';
    const sc = S.score;
    const isBest = sc > best;
    const oldBest = best;
    if (isBest) { best = sc; try { localStorage.setItem('domino-runner-best', String(best)); } catch (e) { /* むし */ } }
    const why = { hole: 'ポチャン!あなに おちた', wall: 'ゴツン!かべに ぶつかった', self: 'ドミノどうしが ぶつかった' }[S.crashType] || 'とぎれた!';
    $('resTitle').textContent = why;
    $('resScore').textContent = sc + ' てん';
    $('resInfo').textContent = '🁢 ' + Math.floor(S.fall + 1) + 'まい たおした ／ 🎁 ' + S.gifts + 'こ ／ さいだい ×' + S.maxMult;
    let oshii = '';
    if (isBest && oldBest > 0) oshii = '🎉 ベストこうしん!';
    else if (isBest) oshii = '🎉 はじめての きろく!';
    else if (sc >= oldBest * 0.75) oshii = 'ベストまで あと ' + (oldBest - sc + 1) + 'てん!';
    else if (S.gifts < 2) oshii = 'ヒント:🎁の となりを とおると ×が ふえるよ';
    $('resOshii').textContent = oshii;
    $('resBest').textContent = 'ベスト: ' + best + 'てん';
    $('shareBtn').textContent = 'けっかを コピー';
    $('result').classList.remove('hidden');
  }

  function shareText() {
    const n = Math.floor(S.fall + 1);
    const bar = '🁢'.repeat(Math.min(10, Math.ceil(n / 30))) + (S.crashType === 'hole' ? '💦' : '💥');
    return '🐧ならべてにげろ!ペンギンドミノ\n' + bar + '\n' + S.score + 'てん(🁢' + n + 'まい / 🎁×' + S.maxMult + ')\n#DAILYGAMES';
  }

  $('startBtn').addEventListener('click', start);
  $('retryBtn').addEventListener('click', start);
  $('shareBtn').addEventListener('click', () => {
    const txt = shareText();
    const done = () => { $('shareBtn').textContent = 'コピーしたよ!'; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done));
      else fallbackCopy(txt, done);
    } catch (e) { fallbackCopy(txt, done); }
  });
  function fallbackCopy(txt, done) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* むし */ }
    ta.remove();
  }

  // ===== 入力 =====
  function toCanvas(e) {
    const r = cv.getBoundingClientRect();
    input.sx = (e.clientX - r.left) * (W / r.width);
    input.sy = (e.clientY - r.top) * (H / r.height);
  }
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.down = true; toCanvas(e);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* むし */ }
  });
  cv.addEventListener('pointermove', (e) => { if (input.down) toCanvas(e); });
  const up = () => { input.down = false; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('lostpointercapture', up);

  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { input.left = true; e.preventDefault(); }
    if (k === 'ArrowRight' || k === 'd' || k === 'D') { input.right = true; e.preventDefault(); }
    if ((k === 'Enter' || k === ' ') && (mode === 'intro' || mode === 'over')) { e.preventDefault(); start(); }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.left = false;
    if (k === 'ArrowRight' || k === 'd' || k === 'D') input.right = false;
  });

  reset();
  requestAnimationFrame(loop);
})();
