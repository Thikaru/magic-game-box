(() => {
  'use strict';

  // ===== 定数 =====
  const COLS = 9, ROWS = 11, CS = 72, M = 36;
  const W = COLS * CS + M * 2, H = ROWS * CS + M * 2;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 上 右 下 左
  const SPECIES = [
    { key: 'usagi', emo: '🐰', name: 'うさぎ' },
    { key: 'kitsune', emo: '🦊', name: 'きつね' },
    { key: 'shika', emo: '🦌', name: 'しか' },
    { key: 'tori', emo: '🐦', name: 'ことり' },
  ];
  const GATE_COLORS = ['#e8414f', '#2a7de1', '#2e9e57', '#9b4fd6', '#e08a12', '#d6409b', '#178f8f', '#6b6b6b'];
  const HIDE_EMO = ['🌲', '🪨', '⛄', '🎄', '🛖', '🌳', '🪵'];
  const LETTERS = 'ABCDEF';
  const ROUNDS = [
    { n: 2, T: 24, drift: 0, dup: false },
    { n: 2, T: 20, drift: 0, dup: false },
    { n: 3, T: 22, drift: 0, dup: true },
    { n: 3, T: 20, drift: 1, dup: true },
    { n: 4, T: 24, drift: 1, dup: true },
    { n: 4, T: 22, drift: 1, dup: true },
    { n: 5, T: 27, drift: 2, dup: true },
    { n: 5, T: 25, drift: 2, dup: true },
  ];
  const MAX_LIFE = 3;
  const BEST_KEY = 'snow-footprints-best';

  // ===== DOM =====
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const lg = document.getElementById('legend');
  const lctx = lg.getContext('2d');
  const $ = id => document.getElementById(id);
  const cardsEl = $('cards'), actBtn = $('act'), tbar = $('tbar');

  // ===== 状態 =====
  let state = 'idle'; // idle | banner | play | reveal | over
  let roundIdx = 0, life = MAX_LIFE, score = 0, perfectCount = 0;
  let round = null;   // { animals, hides, gates, drifts, T }
  let t = 0, bannerT = 0, revealT = 0;
  let selected = -1;
  let lastTs = 0;
  let flakes = [];
  let audio = null;

  // ===== ユーティリティ =====
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const key = (c, r) => r * COLS + c;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cx = c => M + c * CS + CS / 2;
  const cy = r => M + r * CS + CS / 2;
  const man = (a, b) => Math.abs(a.c - b.c) + Math.abs(a.r - b.r);

  // ===== サウンド =====
  function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
    if (!audio) return;
    try {
      const o = audio.createOscillator(), g = audio.createGain();
      const st = audio.currentTime + delay;
      o.type = type; o.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(vol, st);
      g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      o.connect(g); g.connect(audio.destination);
      o.start(st); o.stop(st + dur + 0.02);
    } catch (e) { /* noop */ }
  }
  const sfx = {
    sel: () => tone(660, 0.08, 'triangle', 0.12),
    put: () => { tone(520, 0.07, 'triangle', 0.12); tone(780, 0.1, 'triangle', 0.1, 0.06); },
    ok: () => { tone(660, 0.12, 'sine', 0.15); tone(880, 0.12, 'sine', 0.15, 0.1); tone(1320, 0.2, 'sine', 0.12, 0.2); },
    ng: () => { tone(220, 0.25, 'square', 0.08); tone(165, 0.3, 'square', 0.08, 0.15); },
    tick: () => tone(1200, 0.04, 'square', 0.05),
    start: () => { tone(523, 0.1, 'triangle', 0.12); tone(659, 0.1, 'triangle', 0.12, 0.1); tone(784, 0.16, 'triangle', 0.12, 0.2); },
  };

  // ===== ステージ生成 =====
  function borderCandidates() {
    const list = [];
    for (let c = 1; c < COLS - 1; c++) { list.push({ c, r: 0, d: 2 }); list.push({ c, r: ROWS - 1, d: 0 }); }
    for (let r = 1; r < ROWS - 1; r++) { list.push({ c: 0, r, d: 1 }); list.push({ c: COLS - 1, r, d: 3 }); }
    return list;
  }

  function pickHides() {
    for (let tries = 0; tries < 500; tries++) {
      const hs = [];
      let guard = 0;
      while (hs.length < 6 && guard++ < 300) {
        const h = { c: 1 + rnd(COLS - 2), r: 2 + rnd(ROWS - 4) };
        if (hs.every(o => Math.max(Math.abs(o.c - h.c), Math.abs(o.r - h.r)) >= 2)) hs.push(h);
      }
      if (hs.length === 6) return hs;
    }
    return null;
  }

  function pickGates(n) {
    const cands = shuffle(borderCandidates());
    const gs = [];
    for (const g of cands) {
      if (gs.length >= n) break;
      if (gs.every(o => man(o, g) >= 3)) gs.push(g);
    }
    return gs.length === n ? gs : null;
  }

  function isStraightAt(path, i) {
    if (i <= 0 || i >= path.length - 1) return null;
    const a = path[i - 1], b = path[i], c2 = path[i + 1];
    const d1 = [b.c - a.c, b.r - a.r], d2 = [c2.c - b.c, c2.r - b.r];
    if (d1[0] === d2[0] && d1[1] === d2[1]) return d1[0] !== 0 ? 'h' : 'v';
    return null;
  }

  function walk(gate, target, blocked, maxLen) {
    const path = [{ c: gate.c, r: gate.r }];
    const own = new Set([key(gate.c, gate.r)]);
    let dir = gate.d;
    let cur = path[0];
    let first = true;
    while (path.length <= maxLen) {
      const opts = [];
      for (let d = 0; d < 4; d++) {
        if (first && d !== gate.d) continue;
        if (((d + 2) & 3) === dir && !first) continue;
        const n = { c: cur.c + DIRS[d][0], r: cur.r + DIRS[d][1] };
        if (n.c < 0 || n.r < 0 || n.c >= COLS || n.r >= ROWS) continue;
        const k = key(n.c, n.r);
        if (n.c === target.c && n.r === target.r) { opts.push({ d, n, w: 50 }); continue; }
        if (own.has(k) || blocked.has(k)) continue;
        // 自分のあしあとに横づけしない(からまり防止)
        let touch = false;
        for (let dd = 0; dd < 4; dd++) {
          const nb = key(n.c + DIRS[dd][0], n.r + DIRS[dd][1]);
          if (nb !== key(cur.c, cur.r) && own.has(nb)) { touch = true; break; }
        }
        if (touch) continue;
        // 外周をなぞるのは見づらいので避ける
        if (!first && (n.c === 0 || n.r === 0 || n.c === COLS - 1 || n.r === ROWS - 1)) continue;
        let w = 1;
        if (d === dir) w += 2.5;
        if (man(n, target) < man(cur, target)) w += 2.2;
        opts.push({ d, n, w });
      }
      if (!opts.length) return null;
      let sum = opts.reduce((s, o) => s + o.w, 0), x = Math.random() * sum, pick = opts[0];
      for (const o of opts) { x -= o.w; if (x <= 0) { pick = o; break; } }
      path.push(pick.n); own.add(key(pick.n.c, pick.n.r));
      dir = pick.d; cur = pick.n; first = false;
      if (cur.c === target.c && cur.r === target.r) return path;
    }
    return null;
  }

  function compatible(np, paths) {
    // 交差は「両方まっすぐ・直交」のときだけ許可
    for (let i = 0; i < np.length; i++) {
      const k = key(np[i].c, np[i].r);
      let uses = 0;
      for (const p of paths) {
        const j = p.findIndex(q => key(q.c, q.r) === k);
        if (j < 0) continue;
        uses++;
        const a = isStraightAt(np, i), b = isStraightAt(p, j);
        if (!a || !b || a === b) return false;
      }
      if (uses > 1) return false;
    }
    return true;
  }

  function buildRound(cfg) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const hides = pickHides();
      if (!hides) continue;
      const gates = pickGates(cfg.n);
      if (!gates) continue;
      const hideEmos = shuffle(HIDE_EMO.slice());
      hides.forEach((h, i) => { h.emo = hideEmos[i]; h.label = LETTERS[i]; });
      const targets = shuffle([0, 1, 2, 3, 4, 5]).slice(0, cfg.n);
      // 種族
      let sp;
      if (cfg.dup) {
        sp = [];
        const base = shuffle([0, 1, 2, 3]);
        const dupSp = base[0];
        sp.push(dupSp, dupSp);
        for (let i = 2; i < cfg.n; i++) sp.push(cfg.n >= 5 && i === 4 ? base[1] : base[i - 1]);
        shuffle(sp);
      } else {
        sp = shuffle([0, 1, 2, 3]).slice(0, cfg.n);
      }
      const blockedBase = new Set();
      hides.forEach(h => blockedBase.add(key(h.c, h.r)));
      gates.forEach(g => blockedBase.add(key(g.c, g.r)));
      const paths = [];
      let ok = true;
      for (let a = 0; a < cfg.n; a++) {
        const tg = hides[targets[a]];
        const blocked = new Set(blockedBase);
        blocked.delete(key(tg.c, tg.r));
        blocked.delete(key(gates[a].c, gates[a].r));
        let got = null;
        const minLen = Math.max(6, man(gates[a], tg) + 1);
        for (let k = 0; k < 400 && !got; k++) {
          const p = walk(gates[a], tg, blocked, man(gates[a], tg) * 2 + 8);
          if (p && p.length >= minLen && compatible(p, paths)) got = p;
        }
        if (!got) { ok = false; break; }
        paths.push(got);
      }
      if (!ok) continue;
      const animals = paths.map((p, i) => ({
        sp: sp[i], gate: gates[i], gi: i, path: p, hide: targets[i], guess: -1, result: null,
      }));
      const drifts = makeDrifts(cfg.drift, paths, hides, gates);
      if (drifts === null) continue;
      return { animals, hides, gates, drifts, T: cfg.T };
    }
    return null;
  }

  function makeDrifts(n, paths, hides, gates) {
    const drifts = [];
    if (!n) return drifts;
    const use = new Map();
    paths.forEach((p, pi) => p.forEach((q, qi) => {
      const k = key(q.c, q.r);
      if (!use.has(k)) use.set(k, []);
      use.get(k).push({ pi, qi, last: qi === p.length - 1 });
    }));
    const special = new Set();
    hides.forEach(h => special.add(key(h.c, h.r)));
    gates.forEach(g => special.add(key(g.c, g.r)));
    for (let tries = 0; tries < 300 && drifts.length < n; tries++) {
      const w = 2 + rnd(2), h = 2;
      const c0 = 1 + rnd(COLS - 1 - w), r0 = 1 + rnd(ROWS - 1 - h);
      let bad = false, covered = 0, pathSet = new Set();
      for (let r = r0; r < r0 + h && !bad; r++) for (let c = c0; c < c0 + w; c++) {
        const k = key(c, r);
        if (special.has(k)) { bad = true; break; }
        // 他のふきだまりとくっつかない
        for (const d of drifts) if (c >= d.c - 1 && c <= d.c + d.w && r >= d.r - 1 && r <= d.r + d.h) bad = true;
        const u = use.get(k);
        if (u) {
          if (u.length > 1) { bad = true; break; }
          covered++; pathSet.add(u[0].pi);
        }
      }
      // 1本だけ・2マス以上かくれる場所に置く
      if (bad || covered < 2 || pathSet.size !== 1) continue;
      drifts.push({ c: c0, r: r0, w, h, seed: Math.random() * 10 });
    }
    return drifts.length === n ? drifts : null;
  }

  function inDrift(c, r) {
    return round.drifts.some(d => c >= d.c && c < d.c + d.w && r >= d.r && r < d.r + d.h);
  }

  // ===== あしあと描画 =====
  function drawPrint(g, sp, x, y, dir, s, alpha, color) {
    if (alpha <= 0.01) return;
    g.save();
    g.translate(x, y);
    g.rotate(dir * Math.PI / 2);
    g.globalAlpha = alpha;
    g.fillStyle = color; g.strokeStyle = color;
    const e = (ex, ey, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(ex * s, ey * s, rx * s, ry * s, rot, 0, Math.PI * 2); g.fill(); };
    if (sp === 0) { // うさぎ:前に長い後ろ足2つ、うしろに小さい前足2つ
      e(-0.11, -0.13, 0.055, 0.14); e(0.11, -0.13, 0.055, 0.14);
      e(-0.02, 0.13, 0.045, 0.05); e(0.03, 0.28, 0.045, 0.05);
    } else if (sp === 1) { // きつね:一直線の肉球
      for (const py of [-0.2, 0.22]) {
        e(0, py + 0.05, 0.075, 0.06);
        for (const tx of [-0.085, -0.03, 0.03, 0.085]) e(tx, py - 0.07 - (Math.abs(tx) < 0.05 ? 0.02 : 0), 0.025, 0.03);
      }
    } else if (sp === 2) { // しか:ふたつに割れたひづめ
      for (const [px, py] of [[-0.1, 0.2], [0.1, -0.18]]) {
        e(px - 0.04, py, 0.035, 0.1, -0.12); e(px + 0.04, py, 0.035, 0.1, 0.12);
      }
    } else { // ことり:3本ゆびの足が2つならぶ
      g.lineWidth = 0.028 * s; g.lineCap = 'round';
      for (const fx of [-0.12, 0.12]) {
        g.beginPath();
        g.moveTo(fx * s, 0.06 * s); g.lineTo(fx * s, -0.15 * s);
        g.moveTo(fx * s, 0.06 * s); g.lineTo((fx - 0.09) * s, -0.1 * s);
        g.moveTo(fx * s, 0.06 * s); g.lineTo((fx + 0.09) * s, -0.1 * s);
        g.moveTo(fx * s, 0.06 * s); g.lineTo(fx * s, 0.17 * s);
        g.stroke();
      }
    }
    g.restore();
  }

  function drawLegend() {
    lctx.clearRect(0, 0, lg.width, lg.height);
    const wEach = lg.width / 4;
    SPECIES.forEach((s, i) => {
      const x0 = i * wEach;
      lctx.font = '34px sans-serif'; lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
      lctx.fillText(s.emo, x0 + 40, 48);
      drawPrint(lctx, i, x0 + 110, 48, 0, 82, 1, '#3d5378');
      lctx.fillStyle = '#3d5378'; lctx.font = 'bold 15px sans-serif';
    });
    lctx.strokeStyle = '#c9d8ec'; lctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) { lctx.beginPath(); lctx.moveTo(i * wEach, 10); lctx.lineTo(i * wEach, 86); lctx.stroke(); }
  }

  // ===== DOM カード =====
  function gateBadge(gi) {
    return `<span class="g" style="background:${GATE_COLORS[gi]}">${gi + 1}</span>`;
  }
  function renderCards() {
    cardsEl.innerHTML = '';
    if (!round) return;
    round.animals.forEach((a, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card' + (i === selected ? ' sel' : '') + (a.result === true ? ' ok' : a.result === false ? ' ng' : '');
      const to = a.guess >= 0 ? '→' + round.hides[a.guess].label : '';
      b.innerHTML = `${gateBadge(a.gi)}<span>${SPECIES[a.sp].emo}</span><span class="to">${to}</span>`;
      b.addEventListener('click', () => selectCard(i));
      cardsEl.appendChild(b);
    });
    updateAct();
  }
  function updateAct() {
    if (state === 'play') {
      actBtn.textContent = 'こたえあわせ';
      actBtn.disabled = !round.animals.every(a => a.guess >= 0);
    } else if (state === 'reveal') {
      const done = revealT > 1.6;
      actBtn.disabled = !done;
      actBtn.textContent = (life <= 0 || roundIdx >= ROUNDS.length - 1) ? 'けっかを見る ▶' : 'つぎのラウンドへ ▶';
    } else {
      actBtn.disabled = true;
      actBtn.textContent = 'こたえあわせ';
    }
  }
  function updateHud() {
    $('hudRound').textContent = `ラウンド ${roundIdx + 1}/${ROUNDS.length}`;
    $('hudLife').textContent = '❤️'.repeat(Math.max(0, life)) + '🤍'.repeat(Math.max(0, MAX_LIFE - life));
    $('hudScore').textContent = `${score}てん`;
  }

  // ===== 操作 =====
  function selectCard(i) {
    if (state !== 'play' && state !== 'banner') return;
    selected = i; sfx.sel(); renderCards();
  }
  function assign(hi) {
    if (state !== 'play' || selected < 0) return;
    // すでにそのかくれがを使っている子ははずす
    round.animals.forEach((a, i) => { if (i !== selected && a.guess === hi) a.guess = -1; });
    round.animals[selected].guess = hi;
    sfx.put();
    const next = round.animals.findIndex(a => a.guess < 0);
    selected = next >= 0 ? next : selected;
    renderCards();
  }
  function hideAt(px, py) {
    let best = -1, bd = CS * 0.75;
    round.hides.forEach((h, i) => {
      const d = Math.hypot(px - cx(h.c), py - cy(h.r));
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  cv.addEventListener('pointerdown', e => {
    if (!round) return;
    e.preventDefault();
    const rect = cv.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (W / rect.width);
    const py = (e.clientY - rect.top) * (H / rect.height);
    if (state === 'play') {
      const hi = hideAt(px, py);
      if (hi >= 0) assign(hi);
    }
  });
  actBtn.addEventListener('click', () => {
    if (state === 'play') submit();
    else if (state === 'reveal' && revealT > 1.6) nextRound();
  });
  document.addEventListener('keydown', e => {
    const k = e.key;
    if (!$('intro').classList.contains('hidden')) { if (k === 'Enter') { e.preventDefault(); startGame(); } return; }
    if (!$('result').classList.contains('hidden')) { if (k === 'Enter') { e.preventDefault(); startGame(); } return; }
    if (/^[1-5]$/.test(k) && round && +k <= round.animals.length) { selectCard(+k - 1); return; }
    const up = k.toUpperCase();
    const li = LETTERS.indexOf(up);
    if (k.length === 1 && li >= 0) { assign(li); return; }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); if (!actBtn.disabled) actBtn.click(); }
  });

  // ===== 進行 =====
  function startGame() {
    if (!audio) {
      try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
    }
    if (audio && audio.state === 'suspended') audio.resume();
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    roundIdx = 0; life = MAX_LIFE; score = 0; perfectCount = 0;
    sfx.start();
    beginRound();
  }

  function beginRound() {
    const cfg = ROUNDS[roundIdx];
    round = buildRound(cfg);
    if (!round) { // 念のため条件をゆるめて再生成
      round = buildRound({ n: cfg.n, T: cfg.T, drift: 0, dup: cfg.dup }) || buildRound({ n: 2, T: cfg.T, drift: 0, dup: false });
    }
    selected = 0; t = 0; bannerT = 1.3; revealT = 0;
    state = 'banner';
    updateHud(); renderCards();
    tbar.style.width = '100%';
  }

  function submit() {
    if (state !== 'play') return;
    state = 'reveal'; revealT = 0;
    let wrong = 0;
    round.animals.forEach(a => { a.result = a.guess === a.hide; if (!a.result) wrong++; });
    const correct = round.animals.length - wrong;
    score += correct * (100 + roundIdx * 20);
    if (wrong === 0) {
      const remain = Math.max(0, round.T - t);
      score += 50 + Math.round(remain * 10);
      perfectCount++;
      sfx.ok();
    } else {
      life -= wrong;
      sfx.ng();
    }
    selected = -1;
    updateHud(); renderCards();
  }

  function nextRound() {
    if (life <= 0) return endGame(false);
    if (roundIdx >= ROUNDS.length - 1) return endGame(true);
    roundIdx++;
    beginRound();
  }

  function endGame(clear) {
    state = 'over';
    if (clear) score += life * 200;
    let best = 0;
    try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) { /* noop */ }
    const isBest = score > best;
    if (isBest) { try { localStorage.setItem(BEST_KEY, String(score)); } catch (e) { /* noop */ } best = score; }
    $('resTitle').textContent = clear ? '🎉 めいたんてい!ぜんラウンドクリア' : '🌨️ あしあとが見えなくなった…';
    $('resScore').textContent = `${score}てん`;
    $('resDetail').textContent = clear
      ? `のこりライフ ${life} × 200 ボーナス!パーフェクト ${perfectCount}/${ROUNDS.length} ラウンド`
      : `ラウンド ${roundIdx + 1} でゲームオーバー。パーフェクト ${perfectCount} ラウンド`;
    $('resBest').textContent = isBest ? '🏆 ベストきろく こうしん!' : `ベスト: ${best}てん`;
    $('result').classList.remove('hidden');
    updateAct();
  }

  // ===== フェード計算 =====
  function printAlpha(i, len) {
    // 入口がわ(i=0)ほど早くきえる
    const T = round.T;
    const f = len > 1 ? i / (len - 1) : 1;
    const tEnd = T * (0.42 + 0.58 * f);
    const tt = state === 'banner' ? 0 : t;
    return clamp((tEnd - tt) / (T * 0.2), 0, 1);
  }

  // ===== 描画 =====
  function drawField() {
    ctx.clearRect(0, 0, W, H);
    // 雪の地面
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#f7fbff'); grd.addColorStop(1, '#e3eefb');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    // 外のさく
    ctx.fillStyle = '#c8d9ee';
    ctx.fillRect(0, 0, W, M); ctx.fillRect(0, H - M, W, M); ctx.fillRect(0, 0, M, H); ctx.fillRect(W - M, 0, M, H);
    // うすいマス目
    ctx.strokeStyle = 'rgba(150,180,215,.22)'; ctx.lineWidth = 1;
    for (let c = 0; c <= COLS; c++) { ctx.beginPath(); ctx.moveTo(M + c * CS, M); ctx.lineTo(M + c * CS, H - M); ctx.stroke(); }
    for (let r = 0; r <= ROWS; r++) { ctx.beginPath(); ctx.moveTo(M, M + r * CS); ctx.lineTo(W - M, M + r * CS); ctx.stroke(); }
  }

  function gateOuterPos(g) {
    const ox = cx(g.c) - DIRS[g.d][0] * (CS / 2 + M / 2 - 2);
    const oy = cy(g.r) - DIRS[g.d][1] * (CS / 2 + M / 2 - 2);
    return [ox, oy];
  }

  function draw() {
    drawField();
    if (!round) { drawFlakes(); return; }
    const revealing = state === 'reveal' || state === 'over';

    // あしあと
    round.animals.forEach(a => {
      const p = a.path;
      for (let i = 0; i < p.length - 1; i++) {
        const q = p[i];
        const n = p[i + 1];
        let d = 0;
        for (let k = 0; k < 4; k++) if (DIRS[k][0] === n.c - q.c && DIRS[k][1] === n.r - q.r) d = k;
        let alpha, color = '#3d5378';
        if (revealing) {
          const prog = clamp(revealT / 1.4, 0, 1) * (p.length - 1);
          alpha = i <= prog ? 0.9 : 0;
          color = GATE_COLORS[a.gi];
        } else {
          if (inDrift(q.c, q.r)) continue;
          alpha = printAlpha(i, p.length - 1) * 0.9;
        }
        drawPrint(ctx, a.sp, cx(q.c), cy(q.r), d, CS, alpha, color);
      }
    });

    // ふきだまり
    if (!revealing) {
      round.drifts.forEach(d => {
        ctx.save();
        const x0 = M + d.c * CS, y0 = M + d.r * CS, w = d.w * CS, h = d.h * CS;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(120,150,190,.45)'; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x0 - 4, y0 - 4, w + 8, h + 8, 26) : ctx.rect(x0 - 4, y0 - 4, w + 8, h + 8);
        ctx.fill();
        ctx.shadowBlur = 0;
        for (let i = 0; i < d.w * 2; i++) {
          ctx.beginPath(); ctx.arc(x0 + (i + 0.5) * CS / 2, y0 + 4, CS * 0.22, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x0 + (i + 0.5) * CS / 2, y0 + h - 4, CS * 0.22, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(160,185,215,.6)'; ctx.font = '28px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('☁️', x0 + w / 2, y0 + h / 2);
        ctx.restore();
      });
    }

    // 入口
    round.gates.forEach((g, i) => {
      const [ox, oy] = gateOuterPos(g);
      ctx.fillStyle = GATE_COLORS[i];
      ctx.beginPath(); ctx.arc(ox, oy, 16, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), ox, oy + 1);
    });

    // かくれが
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180);
    round.hides.forEach((h, i) => {
      const x = cx(h.c), y = cy(h.r);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#9cb8da'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, CS * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (state === 'play' && selected >= 0) {
        ctx.fillStyle = `rgba(255,210,63,${0.18 + 0.22 * pulse})`;
        ctx.beginPath(); ctx.arc(x, y, CS * 0.48, 0, Math.PI * 2); ctx.fill();
      }
      ctx.font = '50px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(h.emo, x, y + 2);
      // ラベル
      ctx.fillStyle = '#1c1c28';
      ctx.beginPath(); ctx.arc(x - CS * 0.36, y - CS * 0.36, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText(h.label, x - CS * 0.36, y - CS * 0.36 + 1);
      // わりあて表示
      const who = round.animals.findIndex(a => a.guess === i);
      if (who >= 0) {
        const a = round.animals[who];
        ctx.fillStyle = GATE_COLORS[a.gi];
        ctx.beginPath(); ctx.arc(x + CS * 0.32, y + CS * 0.3, 17, 0, Math.PI * 2); ctx.fill();
        ctx.font = '20px sans-serif';
        ctx.fillText(SPECIES[a.sp].emo, x + CS * 0.32, y + CS * 0.3 + 1);
        if (revealing && revealT > 1.4) {
          ctx.font = 'bold 30px sans-serif';
          ctx.fillText(a.result ? '⭕' : '❌', x + CS * 0.34, y - CS * 0.3);
        }
      }
    });

    // こたえあわせ:どうぶつが歩いてくる
    if (revealing) {
      round.animals.forEach(a => {
        const p = a.path;
        const prog = clamp(revealT / 1.4, 0, 1) * (p.length - 1);
        const i = Math.min(p.length - 2, Math.floor(prog));
        const f = prog - i;
        const x = cx(p[i].c) + (cx(p[i + 1].c) - cx(p[i].c)) * f;
        const y = cy(p[i].r) + (cy(p[i + 1].r) - cy(p[i].r)) * f;
        const done = prog >= p.length - 1;
        const fx = done ? cx(p[p.length - 1].c) - CS * 0.3 : x;
        const fy = done ? cy(p[p.length - 1].r) + CS * 0.32 : y;
        ctx.font = (done ? 30 : 40) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(SPECIES[a.sp].emo, fx, fy);
      });
    }

    drawFlakes();

    // バナー
    if (state === 'banner') {
      ctx.fillStyle = 'rgba(13,26,54,.72)';
      ctx.fillRect(0, H / 2 - 70, W, 140);
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 46px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`ラウンド ${roundIdx + 1}`, W / 2, H / 2 - 22);
      const cfg = ROUNDS[roundIdx];
      ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif';
      let sub = `${round.animals.length}ひき がかくれたよ`;
      if (cfg.dup) sub += '(おなじこ がいる!)';
      ctx.fillText(sub, W / 2, H / 2 + 28);
    }
  }

  function drawFlakes() {
    const heavy = state === 'play' ? 0.4 + 0.6 * clamp(t / (round ? round.T : 20), 0, 1) : 0.4;
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.strokeStyle = 'rgba(150,175,210,.6)'; ctx.lineWidth = 1;
    const count = Math.floor(flakes.length * heavy);
    for (let i = 0; i < count; i++) {
      const f = flakes[i];
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  function updateFlakes(dt) {
    for (const f of flakes) {
      f.y += f.v * dt; f.x += Math.sin(f.y / 40 + f.p) * 20 * dt;
      if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
    }
  }

  // ===== ループ =====
  let lastTickSec = -1;
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0);
    lastTs = ts;
    updateFlakes(dt);
    if (state === 'banner') {
      bannerT -= dt;
      if (bannerT <= 0) { state = 'play'; lastTickSec = -1; updateAct(); }
    } else if (state === 'play') {
      t += dt;
      const remain = round.T - t;
      tbar.style.width = clamp(remain / round.T * 100, 0, 100) + '%';
      const sec = Math.ceil(remain);
      if (remain <= 5 && sec !== lastTickSec && sec > 0) { lastTickSec = sec; sfx.tick(); }
      if (remain <= 0) submit();
    } else if (state === 'reveal') {
      const before = revealT;
      revealT += dt;
      if (before <= 1.6 && revealT > 1.6) updateAct();
    }
    draw();
    requestAnimationFrame(loop);
  }

  // ===== 初期化 =====
  for (let i = 0; i < 70; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 3, v: 30 + Math.random() * 50, p: Math.random() * 6 });
  drawLegend();
  updateHud();
  $('hudRound').textContent = `ラウンド 0/${ROUNDS.length}`;
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  requestAnimationFrame(loop);
})();
