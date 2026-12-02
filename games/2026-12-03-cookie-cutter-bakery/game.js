// かたぬき!クリスマスクッキー工房
(() => {
  'use strict';
  const L = 360;
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = L * dpr; cv.height = L * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  const $ = (id) => document.getElementById(id);

  // ---------- 型 ----------
  const SHAPES = {
    gift:  { e: '🎁', name: 'プレゼント', c: [[0,0],[1,0],[0,1],[1,1]] },
    tree:  { e: '🎄', name: 'ツリー', c: [[1,0],[0,1],[1,1],[2,1]] },
    sock:  { e: '🧦', name: 'くつした', c: [[0,0],[0,1],[0,2],[1,2]] },
    candy: { e: '🍬', name: 'キャンディ', c: [[0,0],[0,1],[0,2]] },
    star:  { e: '⭐', name: 'ほし', c: [[1,0],[0,1],[1,1],[2,1],[1,2]] },
    snow:  { e: '❄️', name: 'ゆき', c: [[1,0],[2,0],[0,1],[1,1]] },
    bell:  { e: '🔔', name: 'ベル', c: [[0,0],[1,0],[0,1],[1,1],[0,2]] },
    man:   { e: '🧑', name: 'ジンジャーマン', c: [[1,0],[0,1],[1,1],[2,1],[0,2],[2,2]] },
  };
  function norm(cells) {
    const mx = Math.min(...cells.map(c => c[0])), my = Math.min(...cells.map(c => c[1]));
    return cells.map(c => [c[0] - mx, c[1] - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  }
  for (const k in SHAPES) {
    const s = SHAPES[k];
    const rots = [];
    let cur = norm(s.c);
    for (let i = 0; i < 4; i++) {
      const w = Math.max(...cur.map(c => c[0])), h = Math.max(...cur.map(c => c[1]));
      rots.push({ cells: cur, px: Math.floor(w / 2), py: Math.floor(h / 2), w: w + 1, h: h + 1 });
      cur = norm(cur.map(c => [-c[1], c[0]]));
    }
    s.rots = rots;
    s.size = s.c.length;
  }

  const STAGES = [
    { W: 7, H: 7, pool: ['gift', 'tree', 'sock', 'candy'], burnt: 0, slack: 9, chips: 4, knead: 2 },
    { W: 8, H: 8, pool: ['gift', 'tree', 'sock', 'candy', 'star', 'snow'], burnt: 0, slack: 8, chips: 5, knead: 2 },
    { W: 8, H: 8, pool: ['gift', 'tree', 'sock', 'star', 'snow', 'bell'], burnt: 3, slack: 6, chips: 6, knead: 2 },
    { W: 9, H: 9, pool: ['tree', 'sock', 'candy', 'star', 'snow', 'bell', 'man'], burnt: 4, slack: 6, chips: 6, knead: 1 },
    { W: 9, H: 9, pool: ['gift', 'tree', 'sock', 'candy', 'star', 'snow', 'bell', 'man'], burnt: 5, slack: 5, chips: 7, knead: 1 },
  ];
  const HARD = [
    { name: 'ふわふわ', mult: 1, col: '#f2c98a', edge: '#d9a560' },
    { name: 'しっとり', mult: 0.7, col: '#ddae6c', edge: '#b98943' },
    { name: 'かちかち', mult: 0.5, col: '#c39253', edge: '#9a6c33' },
  ];
  // セル: 0=なし(天板) 1=生地 2=こげ 3=ぬいた穴
  const EMPTY = 0, DOUGH = 1, BURNT = 2, HOLE = 3;

  const rnd = (n) => Math.floor(Math.random() * n);
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------- ステージ生成(解が必ずある) ----------
  // 型でうめつくした「正解のぬき方」を先につくり、そこから生地のよゆう(slack)をつくる
  function generate(cfg) {
    const W = cfg.W, H = cfg.H;
    let bestG = null, bestDiff = 1e9;
    for (let attempt = 0; attempt < 40; attempt++) {
      const occ = Array.from({ length: H }, () => new Array(W).fill(-1));
      const placed = [];
      let fails = 0;
      while (fails < 30) {
        // まだ少ない型を優先
        const counts = {};
        cfg.pool.forEach(k => counts[k] = 0);
        placed.forEach(p => counts[p.key]++);
        const minC = Math.min(...cfg.pool.map(k => counts[k]));
        const cand = cfg.pool.filter(k => counts[k] <= minC + (fails > 5 ? 3 : 1));
        const key = cand[rnd(cand.length)];
        const sh = SHAPES[key];
        let best = null, bestScore = -1;
        for (const r of sh.rots) {
          for (let y = 0; y + r.h <= H; y++) for (let x = 0; x + r.w <= W; x++) {
            let ok = true, adj = 0;
            for (const [cx, cy] of r.cells) { if (occ[y + cy][x + cx] >= 0) { ok = false; break; } }
            if (!ok) continue;
            for (const [cx, cy] of r.cells) {
              const gx = x + cx, gy = y + cy;
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const nx = gx + dx, ny = gy + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H || occ[ny][nx] >= 0) adj++;
              }
            }
            const sc = adj + Math.random() * 2;
            if (sc > bestScore) { bestScore = sc; best = { r, x, y }; }
          }
        }
        if (!best) { fails++; continue; }
        const cells = best.r.cells.map(([cx, cy]) => [best.x + cx, best.y + cy]);
        cells.forEach(([x, y]) => occ[y][x] = placed.length);
        placed.push({ key, cells });
      }
      const isFree = () => { const f = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (occ[y][x] < 0) f.push([x, y]); return f; };
      // 型をランダムにはずして、こげ+よゆうのぶんをつくる
      shuffle(placed);
      while (placed.length > 1 && isFree().length < cfg.burnt + cfg.slack) {
        const p = placed.pop();
        p.cells.forEach(([x, y]) => occ[y][x] = -1);
      }
      const free = isFree();
      const diff = free.length - (cfg.burnt + cfg.slack);
      const grid = Array.from({ length: H }, () => new Array(W).fill(DOUGH));
      shuffle(free).slice(0, cfg.burnt).forEach(([x, y]) => grid[y][x] = BURNT);
      const chips = Array.from({ length: H }, () => new Array(W).fill(false));
      const doughCells = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y][x] === DOUGH) doughCells.push([x, y]);
      shuffle(doughCells).slice(0, cfg.chips).forEach(([x, y]) => chips[y][x] = true);
      const orders = {};
      cfg.pool.forEach(k => { if (placed.some(p => p.key === k)) orders[k] = 0; });
      placed.forEach(p => orders[p.key]++);
      if (diff < bestDiff) { bestDiff = diff; bestG = { W, H, grid, chips, orders }; }
      if (diff === 0) break;
    }
    return bestG;
  }

  // ---------- 状態 ----------
  let st = null;          // ステージ状態
  let stageIdx = 0, lives = 3, score = 0, running = false;
  let sel = null, rot = 0, cur = { x: 0, y: 0 }, showGhost = false, pending = false;
  let effects = [];
  let msgTimer = 0;
  let stageStats = null;
  const meterEl = $('meter');

  function geom() {
    const cs = Math.floor((L - 12) / Math.max(st.W, st.H));
    const ox = Math.floor((L - cs * st.W) / 2), oy = Math.floor((L - cs * st.H) / 2);
    return { cs, ox, oy };
  }

  function orderKeys() { return Object.keys(st.orders); }
  function remainingCells() {
    let s = 0;
    for (const k in st.orders) s += st.orders[k] * SHAPES[k].size;
    return s;
  }
  function doughCount() {
    let n = 0;
    for (let y = 0; y < st.H; y++) for (let x = 0; x < st.W; x++) if (st.grid[y][x] === DOUGH) n++;
    return n;
  }
  function ghostCells(key, r, ax, ay) {
    const R = SHAPES[key].rots[r];
    return R.cells.map(([cx, cy]) => [ax - R.px + cx, ay - R.py + cy]);
  }
  function validAt(key, r, ax, ay) {
    return ghostCells(key, r, ax, ay).every(([x, y]) => x >= 0 && y >= 0 && x < st.W && y < st.H && st.grid[y][x] === DOUGH);
  }
  function anyMove() {
    for (const k in st.orders) {
      if (st.orders[k] <= 0) continue;
      for (let r = 0; r < 4; r++) for (let y = 0; y < st.H; y++) for (let x = 0; x < st.W; x++) if (validAt(k, r, x, y)) return true;
    }
    return false;
  }

  // ---------- サウンド ----------
  let actx = null;
  function initAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function tone(f, d, type = 'sine', v = 0.15, delay = 0, slide = 0) {
    if (!actx) return;
    try {
      const t = actx.currentTime + delay;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + d);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
    } catch (e) { /* 音なしで続行 */ }
  }
  const sfx = {
    cut: () => { tone(520, 0.08, 'square', 0.08); tone(780, 0.12, 'triangle', 0.12, 0.05); },
    chip: () => tone(1180, 0.1, 'triangle', 0.1, 0.12),
    bad: () => tone(180, 0.18, 'sawtooth', 0.08),
    knead: () => { for (let i = 0; i < 4; i++) tone(160 + i * 20, 0.09, 'triangle', 0.18, i * 0.11, -60); },
    clear: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.13, i * 0.12)),
    fail: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'sine', 0.13, i * 0.18)),
    rot: () => tone(660, 0.05, 'sine', 0.07),
  };

  // ---------- UI ----------
  function say(t, sec = 2.2) { $('msg').textContent = t; msgTimer = sec; }
  function updateHud() {
    $('hudStage').textContent = `ステージ ${stageIdx + 1}/${STAGES.length}`;
    $('hudLife').textContent = '❤️'.repeat(lives) + '🤍'.repeat(Math.max(0, 3 - lives));
    $('hudHard').textContent = '生地:' + HARD[st ? st.hard : 0].name;
    $('hudScore').textContent = `${score}てん`;
    const kb = $('bKnead');
    kb.textContent = `🔄 こねなおし(${st ? st.knead : 0})`;
    kb.disabled = !st || st.knead <= 0 || !running;
  }
  function drawMini(canvas, key, r) {
    const c = canvas.getContext('2d');
    const S = 58 * 2;
    canvas.width = S; canvas.height = S;
    const R = SHAPES[key].rots[r];
    const cs = Math.min(20, Math.floor((S - 16) / Math.max(R.w, R.h)));
    const ox = (S - cs * R.w) / 2, oy = (S - cs * R.h) / 2;
    c.clearRect(0, 0, S, S);
    for (const [x, y] of R.cells) {
      c.fillStyle = '#e0a45e'; c.strokeStyle = '#8a5524'; c.lineWidth = 3;
      c.fillRect(ox + x * cs + 1, oy + y * cs + 1, cs - 2, cs - 2);
      c.strokeRect(ox + x * cs + 1, oy + y * cs + 1, cs - 2, cs - 2);
    }
    c.font = '30px serif'; c.textAlign = 'right'; c.textBaseline = 'bottom';
    c.fillText(SHAPES[key].e, S - 2, S - 2);
  }
  function buildCutters() {
    const box = $('cutters');
    box.innerHTML = '';
    orderKeys().forEach((k, i) => {
      const b = document.createElement('button');
      b.className = 'cutter';
      b.dataset.key = k;
      b.setAttribute('aria-label', SHAPES[k].name);
      const c = document.createElement('canvas');
      const cnt = document.createElement('span');
      cnt.className = 'cnt';
      b.appendChild(c); b.appendChild(cnt);
      b.addEventListener('click', () => { if (running) selectCutter(k); });
      box.appendChild(b);
    });
    refreshCutters();
  }
  function refreshCutters() {
    document.querySelectorAll('.cutter').forEach(b => {
      const k = b.dataset.key;
      const left = st.orders[k];
      b.classList.toggle('sel', k === sel);
      b.classList.toggle('done', left <= 0);
      b.querySelector('.cnt').textContent = left > 0 ? '×' + left : '✓';
      drawMini(b.querySelector('canvas'), k, k === sel ? rot : 0);
    });
  }
  function selectCutter(k) {
    if (st.orders[k] <= 0) { say('その型はもうおわったよ'); return; }
    if (sel !== k) { sel = k; rot = 0; }
    pending = false;
    refreshCutters();
  }
  function autoSelect() {
    if (sel && st.orders[sel] > 0) return;
    const k = orderKeys().find(k => st.orders[k] > 0);
    sel = k || null; rot = 0;
  }
  function rotate() {
    if (!running || !sel) return;
    rot = (rot + 1) % 4;
    sfx.rot();
    refreshCutters();
  }

  // ---------- ゲーム進行 ----------
  function startStage() {
    const cfg = STAGES[stageIdx];
    const g = generate(cfg);
    st = { ...g, hard: 0, knead: cfg.knead, totalOrders: Object.values(g.orders).reduce((a, b) => a + b, 0) };
    stageStats = { pts: 0, chips: 0, startScore: score };
    sel = null; rot = 0; pending = false; showGhost = false;
    cur = { x: Math.floor(st.W / 2), y: Math.floor(st.H / 2) };
    effects = [];
    autoSelect();
    buildCutters();
    running = true;
    updateHud();
    const extra = [];
    if (cfg.burnt) extra.push('🔥こげに注意');
    if (cfg.knead < 2) extra.push('こねなおしは1回だけ');
    say(`ステージ${stageIdx + 1}:ちゅうもん${st.totalOrders}こ ${extra.join('・')}`, 3);
  }

  function place() {
    if (!running || !sel) return;
    const ax = cur.x, ay = cur.y;
    if (!validAt(sel, rot, ax, ay)) {
      sfx.bad();
      const cells = ghostCells(sel, rot, ax, ay);
      const reason = cells.some(([x, y]) => x < 0 || y < 0 || x >= st.W || y >= st.H) ? 'はみだしてるよ' :
        cells.some(([x, y]) => st.grid[y][x] === BURNT) ? '🔥こげた所はぬけない!' : '生地がないところだよ';
      say(reason, 1.5);
      return;
    }
    const cells = ghostCells(sel, rot, ax, ay);
    let chipN = 0;
    for (const [x, y] of cells) {
      st.grid[y][x] = HOLE;
      if (st.chips[y][x]) { chipN++; st.chips[y][x] = false; }
    }
    const base = Math.round(cells.length * 10 * HARD[st.hard].mult);
    const pts = base + chipN * 20;
    score += pts; stageStats.pts += pts; stageStats.chips += chipN;
    st.orders[sel]--;
    const g = geom();
    const mx = cells.reduce((a, c) => a + c[0], 0) / cells.length, my = cells.reduce((a, c) => a + c[1], 0) / cells.length;
    effects.push({ type: 'cookie', key: sel, r: rot, cells: cells.map(c => [...c]), t: 0, hard: st.hard });
    effects.push({ type: 'text', text: `+${pts}${chipN ? ' 🍫' : ''}`, x: g.ox + (mx + 0.5) * g.cs, y: g.oy + (my + 0.5) * g.cs, t: 0 });
    sfx.cut(); if (chipN) sfx.chip();
    pending = false;
    autoSelect();
    refreshCutters();
    updateHud();
    checkState();
  }

  function checkState() {
    const left = remainingCells();
    if (left === 0) { stageClear(); return; }
    const dough = doughCount();
    if (dough < left) { stageFail(`生地がたりない…(あと${left}マスぶん必要、のこり${dough}マス)`); return; }
    if (!anyMove()) {
      if (st.knead > 0) {
        say('どの型もはいらない!🔄こねなおそう', 4);
        $('bKnead').classList.add('pulse');
      } else {
        stageFail('もうどの型もぬけない…');
      }
    } else {
      $('bKnead').classList.remove('pulse');
    }
  }

  function knead() {
    if (!running || st.knead <= 0) return;
    const n = doughCount();
    let chipN = 0;
    for (let y = 0; y < st.H; y++) for (let x = 0; x < st.W; x++) if (st.grid[y][x] === DOUGH && st.chips[y][x]) chipN++;
    const grid = Array.from({ length: st.H }, () => new Array(st.W).fill(EMPTY));
    const chips = Array.from({ length: st.H }, () => new Array(st.W).fill(false));
    const rows = Math.ceil(n / st.W);
    const sy = Math.floor((st.H - rows) / 2);
    const cells = [];
    for (let i = 0; i < n; i++) {
      const x = i % st.W, y = sy + Math.floor(i / st.W);
      grid[y][x] = DOUGH; cells.push([x, y]);
    }
    shuffle(cells).slice(0, chipN).forEach(([x, y]) => chips[y][x] = true);
    st.grid = grid; st.chips = chips;
    st.knead--; st.hard = Math.min(HARD.length - 1, st.hard + 1);
    effects.push({ type: 'knead', t: 0 });
    sfx.knead();
    $('bKnead').classList.remove('pulse');
    say(`ぺったん!生地が「${HARD[st.hard].name}」になった(点×${HARD[st.hard].mult})`, 3);
    pending = false;
    updateHud();
    checkState();
  }

  function stageClear() {
    running = false;
    const bonusK = st.knead * 80;
    const bonusH = st.hard === 0 ? 100 : 0;
    const bonus = 100 + bonusK + bonusH;
    score += bonus;
    sfx.clear();
    updateHud();
    const last = stageIdx >= STAGES.length - 1;
    setTimeout(() => {
      if (last) { endGame(true); return; }
      $('clearTitle').textContent = `ステージ${stageIdx + 1} やきあがり!🍪`;
      $('clearMsg').innerHTML = `クッキーの点:${stageStats.pts}(🍫×${stageStats.chips})<br>クリアボーナス:+100<br>` +
        `のこりこねなおし:+${bonusK}<br>` + (bonusH ? 'こねなおしなし(ふわふわ):+100<br>' : '') +
        `<b>合計 ${score}てん</b>`;
      $('nextBtn').textContent = 'つぎのステージへ';
      $('clearOv').classList.remove('hidden');
    }, 700);
  }
  let afterFail = null;
  function stageFail(reason) {
    running = false;
    lives--;
    score = stageStats.startScore; // このステージでかせいだ点はなし
    sfx.fail();
    updateHud();
    setTimeout(() => {
      if (lives <= 0) { endGame(false, reason); return; }
      $('clearTitle').textContent = 'こげちゃった…💦';
      $('clearMsg').innerHTML = `${reason}<br>❤️-1。このステージの点は0にもどるよ。あたらしい生地でやりなおそう。<br>(のこり❤️${lives})`;
      $('nextBtn').textContent = 'もういちどこのステージ';
      $('clearOv').classList.remove('hidden');
    }, 900);
  }
  function endGame(clear, reason) {
    running = false;
    $('endTitle').textContent = clear ? '🎄 ぜんぶやきあがり!' : 'ゲームオーバー';
    $('endScore').textContent = `${score}てん`;
    let rank = 'C';
    if (clear) rank = score >= 4200 ? 'S' : score >= 3600 ? 'A' : 'B';
    let best = 0;
    try { best = +(localStorage.getItem('cookieCutterBest') || 0); if (score > best) { localStorage.setItem('cookieCutterBest', score); } } catch (e) { /* 保存なし */ }
    $('endMsg').innerHTML = (clear ? `ランク <b>${rank}</b><br>パティシエ認定!` : `${reason || ''}<br>ステージ${stageIdx + 1}でおわり`) +
      `<br>ハイスコア:${Math.max(best, score)}てん` + (score > best && best > 0 ? ' 🎉こうしん!' : '');
    $('endOv').classList.remove('hidden');
  }

  function newGame() {
    initAudio();
    stageIdx = 0; lives = 3; score = 0;
    ['startOv', 'clearOv', 'endOv'].forEach(id => $(id).classList.add('hidden'));
    startStage();
  }
  $('startBtn').addEventListener('click', newGame);
  $('retryBtn').addEventListener('click', newGame);
  $('nextBtn').addEventListener('click', () => {
    initAudio();
    $('clearOv').classList.add('hidden');
    if (remainingCells() === 0) stageIdx++;
    startStage();
  });
  $('bRot').addEventListener('click', rotate);
  $('bKnead').addEventListener('click', knead);

  // ---------- 入力 ----------
  function cellFromEvent(e) {
    const rect = cv.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width * L, py = (e.clientY - rect.top) / rect.height * L;
    const g = geom();
    return { x: Math.floor((px - g.ox) / g.cs), y: Math.floor((py - g.oy) / g.cs) };
  }
  function clampCur(c) {
    return { x: Math.max(0, Math.min(st.W - 1, c.x)), y: Math.max(0, Math.min(st.H - 1, c.y)) };
  }
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    if (!running || !sel) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    const c = clampCur(cellFromEvent(e));
    const inGhost = pending && showGhost && ghostCells(sel, rot, cur.x, cur.y).some(([x, y]) => x === c.x && y === c.y);
    drag = { id: e.pointerId, mouse: e.pointerType === 'mouse', confirm: inGhost, start: c, moved: false };
    if (!inGhost) cur = c;
    showGhost = true;
  });
  cv.addEventListener('pointermove', (e) => {
    if (!running || !sel || !st) return;
    const c = clampCur(cellFromEvent(e));
    if (drag && drag.id === e.pointerId) {
      if (c.x !== drag.start.x || c.y !== drag.start.y) {
        if (drag.confirm) {
          // ゴーストをつかんでずらす
          cur = clampCur({ x: cur.x + c.x - drag.start.x, y: cur.y + c.y - drag.start.y });
          drag.start = c;
        } else cur = c;
        drag.moved = true;
      }
    } else if (e.pointerType === 'mouse') {
      cur = c; showGhost = true; pending = false;
    }
  });
  function endDrag(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (!running) return;
    if (d.mouse) { place(); return; }
    if (d.confirm && !d.moved) { place(); return; }
    pending = true;
    if (validAt(sel, rot, cur.x, cur.y)) say('もういちど型をタップでぬく!', 1.6);
  }
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) showGhost = false; });

  window.addEventListener('keydown', (e) => {
    if (!running || !st) return;
    const k = e.key;
    let used = true;
    if (k === 'ArrowLeft') cur.x--;
    else if (k === 'ArrowRight') cur.x++;
    else if (k === 'ArrowUp') cur.y--;
    else if (k === 'ArrowDown') cur.y++;
    else if (k === 'r' || k === 'R' || k === 'z' || k === 'Z') rotate();
    else if (k === ' ' || k === 'Enter') place();
    else if (k === 'x' || k === 'X') knead();
    else if (/^[1-9]$/.test(k)) { const key = orderKeys()[+k - 1]; if (key) selectCutter(key); }
    else used = false;
    if (used) { e.preventDefault(); cur = clampCur(cur); showGhost = true; pending = true; }
  });

  // ---------- 描画 ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawShapeCells(cells, g, fill, stroke, alpha = 1, dx = 0, dy = 0) {
    ctx.save(); ctx.globalAlpha = alpha;
    const set = new Set(cells.map(c => c[0] + ',' + c[1]));
    ctx.fillStyle = fill;
    for (const [x, y] of cells) {
      ctx.fillRect(g.ox + x * g.cs + dx, g.oy + y * g.cs + dy, g.cs, g.cs);
    }
    // 外わく線
    ctx.strokeStyle = stroke; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x, y] of cells) {
      const X = g.ox + x * g.cs + dx, Y = g.oy + y * g.cs + dy, s = g.cs;
      if (!set.has(x + ',' + (y - 1))) { ctx.moveTo(X, Y); ctx.lineTo(X + s, Y); }
      if (!set.has(x + ',' + (y + 1))) { ctx.moveTo(X, Y + s); ctx.lineTo(X + s, Y + s); }
      if (!set.has((x - 1) + ',' + y)) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + s); }
      if (!set.has((x + 1) + ',' + y)) { ctx.moveTo(X + s, Y); ctx.lineTo(X + s, Y + s); }
    }
    ctx.stroke();
    ctx.restore();
  }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('msg').textContent = ''; }
    effects.forEach(f => f.t += dt);
    effects = effects.filter(f => f.t < (f.type === 'cookie' ? 0.8 : f.type === 'knead' ? 0.6 : 1));
    draw();
    requestAnimationFrame(frame);
  }
  function draw() {
    ctx.fillStyle = '#5b5f66'; ctx.fillRect(0, 0, L, L);
    // 天板のすじ
    ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 2;
    for (let i = -L; i < L * 2; i += 18) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - L, L); ctx.stroke(); }
    if (!st) {
      ctx.font = '80px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🍪', L / 2, L / 2);
      return;
    }
    const g = geom();
    const H = HARD[st.hard];
    const kneadFx = effects.find(f => f.type === 'knead');
    const squish = kneadFx ? Math.sin(kneadFx.t / 0.6 * Math.PI) * 0.12 : 0;
    ctx.save();
    if (squish) { ctx.translate(L / 2, L / 2); ctx.scale(1 + squish, 1 - squish); ctx.translate(-L / 2, -L / 2); }
    // 生地
    const doughCells = [];
    for (let y = 0; y < st.H; y++) for (let x = 0; x < st.W; x++) {
      const v = st.grid[y][x];
      const X = g.ox + x * g.cs, Y = g.oy + y * g.cs;
      if (v === DOUGH || v === BURNT) doughCells.push([x, y]);
      if (v === HOLE) {
        ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
        rr(X + 3, Y + 3, g.cs - 6, g.cs - 6, 5); ctx.stroke();
      }
    }
    drawShapeCells(doughCells, g, H.col, H.edge);
    for (const [x, y] of doughCells) {
      const X = g.ox + x * g.cs, Y = g.oy + y * g.cs;
      // こまかいマス目
      ctx.strokeStyle = 'rgba(120,70,20,.18)'; ctx.lineWidth = 1;
      ctx.strokeRect(X + 0.5, Y + 0.5, g.cs - 1, g.cs - 1);
      if (st.grid[y][x] === BURNT) {
        ctx.fillStyle = '#3a2214';
        rr(X + 3, Y + 3, g.cs - 6, g.cs - 6, g.cs * 0.3); ctx.fill();
        ctx.font = `${Math.floor(g.cs * 0.5)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🔥', X + g.cs / 2, Y + g.cs / 2 + 1);
      } else if (st.chips[y][x]) {
        ctx.fillStyle = '#4a2410';
        const s = g.cs;
        [[0.3, 0.35], [0.65, 0.3], [0.5, 0.68]].forEach(([a, b]) => {
          ctx.beginPath(); ctx.arc(X + s * a, Y + s * b, s * 0.09, 0, Math.PI * 2); ctx.fill();
        });
      }
    }
    ctx.restore();
    // ぬいたクッキーがとんでいく
    for (const f of effects) {
      if (f.type !== 'cookie') continue;
      const p = f.t / 0.8;
      drawShapeCells(f.cells, g, '#d9893e', '#7a4316', 1 - p, 0, -p * 60);
      const mx = f.cells.reduce((a, c) => a + c[0], 0) / f.cells.length, my = f.cells.reduce((a, c) => a + c[1], 0) / f.cells.length;
      ctx.save(); ctx.globalAlpha = 1 - p;
      ctx.font = `${Math.floor(g.cs * 0.8)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(SHAPES[f.key].e, g.ox + (mx + 0.5) * g.cs, g.oy + (my + 0.5) * g.cs - p * 60);
      ctx.restore();
    }
    // ゴースト(型)
    if (running && sel && showGhost) {
      const cells = ghostCells(sel, rot, cur.x, cur.y);
      const ok = validAt(sel, rot, cur.x, cur.y);
      const t = performance.now() / 1000;
      drawShapeCells(cells.filter(([x, y]) => x >= -1 && y >= -1 && x <= st.W && y <= st.H), g,
        ok ? 'rgba(255,255,255,.35)' : 'rgba(232,67,79,.4)', ok ? (pending ? `hsl(${45 + Math.sin(t * 6) * 10},100%,60%)` : '#fff') : '#e8434f');
      ctx.font = `${Math.floor(g.cs * 0.7)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = 0.85;
      ctx.fillText(SHAPES[sel].e, g.ox + (cur.x + 0.5) * g.cs, g.oy + (cur.y + 0.5) * g.cs);
      ctx.globalAlpha = 1;
    }
    for (const f of effects) {
      if (f.type !== 'text') continue;
      ctx.save(); ctx.globalAlpha = 1 - f.t;
      ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = '#3a1a08'; ctx.fillStyle = '#ffe36b';
      ctx.strokeText(f.text, f.x, f.y - f.t * 40); ctx.fillText(f.text, f.x, f.y - f.t * 40);
      ctx.restore();
    }
    // 生地の残量メーター
    const need = remainingCells(), have = doughCount();
    const txt = `🧈 生地 ${have}マス / ひつよう ${need}マス(よゆう ${have - need})`;
    if (meterEl.textContent !== txt) meterEl.textContent = txt;
    meterEl.style.color = have - need <= 2 ? '#ffb3b3' : '';
  }
  requestAnimationFrame(frame);
})();
