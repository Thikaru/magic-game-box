// ひらいてピタリ!きりがみスノー
// おりたたんだ紙を切って、ひらいた形をおてほんとピッタリ合わせるパズル。
(() => {
  'use strict';

  const N = 8;          // 紙は 8×8 マス
  const H = N / 2;
  const S2 = Math.SQRT1_2;

  // おり目(ひらくときに使う線)。f はマスの鏡うつし
  const LINES = {
    V: { o: [H, 0], d: [0, 1], f: (x, y) => [N - 1 - x, y] },   // たて(x=4)
    Z: { o: [0, H], d: [1, 0], f: (x, y) => [x, N - 1 - y] },   // よこ(y=4)
    D: { o: [0, 0], d: [S2, S2], f: (x, y) => [y, x] },          // ななめ
  };
  const FOLDS = {
    half:   { name: '2つおり', unfold: ['V'], density: 0.28 },
    quad:   { name: '4つおり', unfold: ['V', 'Z'], density: 0.34 },
    eighth: { name: '8つおり(三角)', unfold: ['D', 'V', 'Z'], density: 0.42 },
  };
  const Q_TL = [0, 0, H, H], Q_TR = [H, 0, H, H], Q_BL = [0, H, H, H];
  const STAGES = [
    { fold: 'half', fog: [], time: 45,
      text: 'おてほんの<b>左はんぶん</b>(点線のわく)とおなじ所を切ろう。おった紙はそこにあたるよ。' },
    { fold: 'half', fog: [[0, 0, H, N]], time: 45,
      text: '左はんぶんが☁️でかくれた!<b>右はんぶんをかがみうつし</b>にして考えよう。' },
    { fold: 'quad', fog: [Q_TL], time: 50,
      text: '4つにおったよ。左上が☁️の中。<b>右上か左下</b>をかがみうつしにしよう。' },
    { fold: 'eighth', fog: [Q_TL], time: 55,
      text: '三角におった!<b>ななめのおり目</b>でもうつるよ。右はしと、ななめの線が「わ」。' },
    { fold: 'quad', fog: [Q_TL, Q_TR, Q_BL], time: 60,
      text: '見えるのは<b>右下だけ</b>!<b>上下も左右も</b>ひっくりかえして考えよう。' },
    { fold: 'eighth', fog: [Q_TL, Q_TR, Q_BL], time: 70,
      text: 'さいごのしあげ!右下だけを見て、三角の紙を切りぬこう。' },
  ];

  // ---------- DOM ----------
  const $ = id => document.getElementById(id);
  const work = $('work'), wctx = work.getContext('2d');
  const tgt = $('target'), tctx = tgt.getContext('2d');
  const hudStage = $('hudStage'), hudLife = $('hudLife'), hudTime = $('hudTime'), hudScore = $('hudScore');
  const peekBtn = $('peekBtn'), resetBtn = $('resetBtn'), openBtn = $('openBtn');
  const toastEl = $('toast');

  const WS = 360, TS = 200;
  function setupCanvas(cv, ctx, size) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size * dpr; cv.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return dpr;
  }
  let wDpr = setupCanvas(work, wctx, WS);
  let tDpr = setupCanvas(tgt, tctx, TS);

  // ---------- サウンド ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ac = new AC(); }
      if (ac && ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function snip(on) {
    if (!ac) return;
    const t = ac.currentTime, len = Math.floor(ac.sampleRate * 0.06);
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = on ? 3000 : 1200;
    const g = ac.createGain(); g.gain.value = 0.25;
    src.connect(f).connect(g).connect(ac.destination); src.start(t);
  }
  const sfx = {
    cut: () => snip(true),
    uncut: () => { snip(false); },
    open: () => { tone(520, 0.12, 'triangle', 0.08); },
    ok: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.35, 'sine', 0.13, i * 0.09)); },
    ng: () => { tone(180, 0.25, 'square', 0.08); tone(140, 0.35, 'square', 0.08, 0.15); },
    tick: () => tone(1000, 0.05, 'square', 0.05),
    peek: () => { tone(660, 0.1, 'sine', 0.1); tone(880, 0.12, 'sine', 0.1, 0.08); },
  };

  // ---------- 状態 ----------
  let state = 'idle';     // idle / play / opening / judge / closing / wait / over
  let stageIdx = 0, hearts = 3, score = 0, peeks = 2;
  let fold, domain, domainSet, regions, target, cut, timeLeft, noMiss;
  let p = 0;              // ひらき具合(0=おったまま, L=ぜんぶひらいた)
  let showMarks = false, revealMode = false;
  let peekUntil = 0;
  let cursor = null, kbdUsed = false;
  let runId = 0;
  let lastTick = -1;
  let particles = [];

  const key = (x, y) => x + ',' + y;

  function canon(x, y) {
    if (x >= H) x = N - 1 - x;
    if (fold !== 'half' && y >= H) y = N - 1 - y;
    if (fold === 'eighth' && y > x) { const t = x; x = y; y = t; }
    return [x, y];
  }
  const inDomain = (x, y) => { if (x < 0 || y < 0 || x >= N || y >= N) return false; const c = canon(x, y); return c[0] === x && c[1] === y; };
  const isCutBy = (set, x, y) => set.has(key(...canon(x, y)));

  function bboxOf(cells) {
    let a = 99, b = 99, c = -99, d = -99;
    for (const [x, y] of cells) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); }
    return [a, b, c, d];
  }

  function setupStage(fresh) {
    const st = STAGES[stageIdx];
    fold = st.fold;
    domain = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inDomain(x, y)) domain.push([x, y]);
    domainSet = new Set(domain.map(c => key(...c)));
    // ひらく順のエリア
    regions = [domain];
    for (const ln of FOLDS[fold].unfold) {
      const prev = regions[regions.length - 1];
      const s = new Set(prev.map(c => key(...c)));
      const next = prev.slice();
      for (const [x, y] of prev) { const [a, b] = LINES[ln].f(x, y); if (!s.has(key(a, b))) { s.add(key(a, b)); next.push([a, b]); } }
      regions.push(next);
    }
    regions = regions.map(cells => ({ cells, bbox: bboxOf(cells) }));
    target = genTarget();
    cut = new Set();
    timeLeft = st.time;
    lastTick = -1;
    if (fresh) noMiss = true;
    p = 0; showMarks = false; revealMode = false;
    if (!cursor || !inDomain(cursor[0], cursor[1])) cursor = [domain[0][0], domain[0][1]];
    $('foldName').textContent = '✂️ ' + FOLDS[fold].name;
    $('infoText').innerHTML = st.text;
    updateHud();
  }

  function genTarget() {
    const dens = FOLDS[fold].density;
    const maxC = Math.floor(domain.length * 0.55);
    for (let tries = 0; tries < 200; tries++) {
      const s = new Set();
      for (const [x, y] of domain) if (Math.random() < dens) s.add(key(x, y));
      if (s.size < 3 || s.size > maxC) continue;
      // おった紙のどの「わ」にもふれない形ばかりだとつまらないので、おり目ぞいに1つは穴をあける
      let touchFold = false;
      for (const k of s) { const [x, y] = k.split(',').map(Number); if (x === H - 1 || (fold !== 'half' && y === H - 1) || (fold === 'eighth' && x === y)) touchFold = true; }
      if (!touchFold) continue;
      return s;
    }
    return new Set([key(H - 1, 0), key(H - 1, 1), key(H - 2, 0)]);
  }

  // ---------- レイアウト ----------
  const CELL = 40;
  function layoutFor(ri) {
    const [a, b, c, d] = regions[ri].bbox;
    const w = c - a, h = d - b;
    const zoom = Math.min(2, (N * CELL) / (w * CELL), (N * CELL) / (h * CELL));
    const cs = CELL * zoom;
    return { cs, ox: WS / 2 - cs * (a + c) / 2, oy: WS / 2 - cs * (b + d) / 2 };
  }
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const L = () => regions.length - 1;
  function currentLayout() {
    const Lm = L();
    if (p >= Lm) return layoutFor(Lm);
    const k = Math.floor(p), e = ease(p - k);
    const A = layoutFor(k), B = layoutFor(k + 1);
    return { cs: A.cs + (B.cs - A.cs) * e, ox: A.ox + (B.ox - A.ox) * e, oy: A.oy + (B.oy - A.oy) * e };
  }

  // ---------- 描画 ----------
  const PAPER = '#fdfdf8', PAPER_BACK = '#d9e9f7', BG1 = '#2a4a85', BG2 = '#1a3166';

  function drawBg() {
    const g = wctx.createLinearGradient(0, 0, 0, WS);
    g.addColorStop(0, BG1); g.addColorStop(1, BG2);
    wctx.fillStyle = g; wctx.fillRect(0, 0, WS, WS);
    wctx.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < 30; i++) { const x = (i * 97) % WS, y = (i * 53 + i * i * 7) % WS; wctx.fillRect(x, y, 2, 2); }
  }

  // ri=エリア番号。triMode のときは ななめのマスを三角にかく
  function pathCell(ctx, lay, x, y, tri) {
    const { cs, ox, oy } = lay;
    const px = ox + x * cs, py = oy + y * cs;
    if (tri) { ctx.moveTo(px, py); ctx.lineTo(px + cs, py); ctx.lineTo(px + cs, py + cs); ctx.closePath(); }
    else ctx.rect(px, py, cs, cs);
  }
  function drawRegion(ctx, lay, ri, color, set) {
    const tri = fold === 'eighth' && ri === 0;
    ctx.beginPath();
    for (const [x, y] of regions[ri].cells) {
      if (isCutBy(set, x, y)) continue;
      pathCell(ctx, lay, x, y, tri && x === y);
    }
    ctx.fillStyle = color; ctx.fill();
  }

  function applyLineTransform(ctx, lay, ln, s) {
    const { o, d } = LINES[ln];
    const Ox = lay.ox + o[0] * lay.cs, Oy = lay.oy + o[1] * lay.cs;
    // M = (1+s) d d^T - s I
    const m11 = (1 + s) * d[0] * d[0] - s, m12 = (1 + s) * d[0] * d[1];
    const m21 = m12, m22 = (1 + s) * d[1] * d[1] - s;
    ctx.transform(m11, m21, m12, m22, Ox - (m11 * Ox + m12 * Oy), Oy - (m21 * Ox + m22 * Oy));
  }

  function drawWork(now) {
    drawBg();
    const lay = currentLayout();
    const Lm = L();
    const set = cut;
    if (p <= 0) {
      drawFolded(lay, set);
    } else if (p >= Lm) {
      // 影
      wctx.save(); wctx.translate(4, 5); drawRegion(wctx, lay, Lm, 'rgba(0,0,0,.25)', set); wctx.restore();
      drawRegion(wctx, lay, Lm, PAPER, set);
      drawFoldCreases(lay, Lm);
      if (showMarks) drawMarks(lay);
    } else {
      const k = Math.floor(p), t = ease(p - k), s = -1 + 2 * t;
      const ln = FOLDS[fold].unfold[k];
      wctx.save(); wctx.translate(4, 5); drawRegion(wctx, lay, k, 'rgba(0,0,0,.25)', set); wctx.restore();
      drawRegion(wctx, lay, k, PAPER, set);
      wctx.save();
      applyLineTransform(wctx, lay, ln, s);
      drawRegion(wctx, lay, k, s < 0 ? PAPER_BACK : PAPER, set);
      wctx.restore();
    }
    // 紙ふぶき
    for (const pt of particles) {
      wctx.globalAlpha = Math.max(0, pt.life);
      wctx.font = pt.size + 'px sans-serif';
      wctx.fillText(pt.ch, pt.x, pt.y);
    }
    wctx.globalAlpha = 1;
  }

  function drawFolded(lay, set) {
    const { cs, ox, oy } = lay;
    const tri = fold === 'eighth';
    // かさなった紙の厚み
    for (let i = 3; i >= 1; i--) {
      wctx.save(); wctx.translate(i * 2.5, i * 2.5);
      wctx.beginPath();
      for (const [x, y] of domain) pathCell(wctx, lay, x, y, tri && x === y);
      wctx.fillStyle = i === 3 ? 'rgba(0,0,0,.3)' : '#c9d8e8'; wctx.fill();
      wctx.restore();
    }
    // 紙(穴はあとでぬく)
    wctx.beginPath();
    for (const [x, y] of domain) pathCell(wctx, lay, x, y, tri && x === y);
    wctx.fillStyle = PAPER; wctx.fill();
    // 穴
    for (const [x, y] of domain) {
      if (!set.has(key(x, y))) continue;
      wctx.beginPath(); pathCell(wctx, lay, x, y, tri && x === y);
      wctx.fillStyle = BG2; wctx.fill();
      wctx.strokeStyle = 'rgba(191,230,255,.55)'; wctx.lineWidth = 1.5; wctx.setLineDash([4, 3]); wctx.stroke(); wctx.setLineDash([]);
    }
    // マス目
    wctx.strokeStyle = 'rgba(80,110,160,.22)'; wctx.lineWidth = 1;
    for (const [x, y] of domain) { if (set.has(key(x, y))) continue; wctx.beginPath(); pathCell(wctx, lay, x, y, tri && x === y); wctx.stroke(); }
    // 「わ」(おり目)
    const segs = [];
    if (fold === 'half') segs.push([[H, 0], [H, N]]);
    if (fold === 'quad') { segs.push([[H, 0], [H, H]]); segs.push([[0, H], [H, H]]); }
    if (fold === 'eighth') { segs.push([[H, 0], [H, H]]); segs.push([[0, 0], [H, H]]); }
    wctx.strokeStyle = '#ffd23f'; wctx.lineWidth = 4; wctx.setLineDash([10, 6]);
    for (const [a, b] of segs) {
      wctx.beginPath(); wctx.moveTo(ox + a[0] * cs, oy + a[1] * cs); wctx.lineTo(ox + b[0] * cs, oy + b[1] * cs); wctx.stroke();
    }
    wctx.setLineDash([]);
    wctx.font = 'bold 15px sans-serif'; wctx.textAlign = 'center'; wctx.textBaseline = 'middle';
    for (const [a, b] of segs) {
      let mx = ox + (a[0] + b[0]) / 2 * cs, my = oy + (a[1] + b[1]) / 2 * cs;
      if (a[0] === b[0]) mx -= 14; else if (a[1] === b[1]) my -= 14; else { mx += 14; my -= 14; }
      wctx.fillStyle = '#ffd23f'; wctx.beginPath(); wctx.arc(mx, my, 11, 0, Math.PI * 2); wctx.fill();
      wctx.fillStyle = '#1c1c28'; wctx.fillText('わ', mx, my + 1);
    }
    // キーボードのカーソル
    if (kbdUsed && cursor && state === 'play') {
      wctx.strokeStyle = '#ff5a6e'; wctx.lineWidth = 3;
      wctx.strokeRect(ox + cursor[0] * cs + 2, oy + cursor[1] * cs + 2, cs - 4, cs - 4);
    }
  }

  function drawFoldCreases(lay, ri) {
    // ひらいた紙にうっすらおり目
    const { cs, ox, oy } = lay;
    wctx.strokeStyle = 'rgba(120,150,190,.35)'; wctx.lineWidth = 1; wctx.setLineDash([5, 4]);
    wctx.beginPath();
    wctx.moveTo(ox + H * cs, oy); wctx.lineTo(ox + H * cs, oy + N * cs);
    if (fold !== 'half') { wctx.moveTo(ox, oy + H * cs); wctx.lineTo(ox + N * cs, oy + H * cs); }
    if (fold === 'eighth') { wctx.moveTo(ox, oy); wctx.lineTo(ox + N * cs, oy + N * cs); wctx.moveTo(ox + N * cs, oy); wctx.lineTo(ox, oy + N * cs); }
    wctx.stroke(); wctx.setLineDash([]);
  }

  function drawMarks(lay) {
    const { cs, ox, oy } = lay;
    wctx.lineWidth = 3;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = isCutBy(cut, x, y), b = isCutBy(target, x, y);
      if (a === b) continue;
      const cx = ox + (x + 0.5) * cs, cy = oy + (y + 0.5) * cs, r = cs * 0.3;
      if (a && !b) { // 切りすぎ
        wctx.strokeStyle = '#ff4d5e';
        wctx.beginPath(); wctx.moveTo(cx - r, cy - r); wctx.lineTo(cx + r, cy + r); wctx.moveTo(cx + r, cy - r); wctx.lineTo(cx - r, cy + r); wctx.stroke();
      } else {      // 切りわすれ
        wctx.strokeStyle = '#2f7bff'; wctx.setLineDash([4, 3]);
        wctx.beginPath(); wctx.arc(cx, cy, r, 0, Math.PI * 2); wctx.stroke(); wctx.setLineDash([]);
      }
    }
  }

  function drawTarget(now) {
    const m = 8, cs = (TS - m * 2) / N;
    const g = tctx.createLinearGradient(0, 0, 0, TS);
    g.addColorStop(0, BG1); g.addColorStop(1, BG2);
    tctx.fillStyle = g; tctx.fillRect(0, 0, TS, TS);
    if (!target) return;
    tctx.beginPath();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!isCutBy(target, x, y)) tctx.rect(m + x * cs, m + y * cs, cs, cs);
    tctx.fillStyle = PAPER; tctx.fill();
    // おり目
    tctx.strokeStyle = 'rgba(120,150,190,.5)'; tctx.lineWidth = 1; tctx.setLineDash([3, 3]);
    tctx.beginPath();
    tctx.moveTo(m + H * cs, m); tctx.lineTo(m + H * cs, m + N * cs);
    if (fold !== 'half') { tctx.moveTo(m, m + H * cs); tctx.lineTo(m + N * cs, m + H * cs); }
    if (fold === 'eighth') { tctx.moveTo(m, m); tctx.lineTo(m + N * cs, m + N * cs); tctx.moveTo(m + N * cs, m); tctx.lineTo(m, m + N * cs); }
    tctx.stroke(); tctx.setLineDash([]);
    // くも
    const st = STAGES[stageIdx];
    const peeking = now < peekUntil;
    const alpha = peeking ? 0.12 : 1;
    if (state !== 'over') {
      for (const [fx, fy, fw, fh] of st.fog) {
        tctx.globalAlpha = alpha;
        tctx.fillStyle = '#8a9bb8';
        const x0 = m + fx * cs - 1, y0 = m + fy * cs - 1, w = fw * cs + 2, h = fh * cs + 2;
        tctx.fillRect(x0, y0, w, h);
        tctx.fillStyle = '#b4c2d8';
        for (let i = 0; i < 5; i++) {
          tctx.beginPath(); tctx.arc(x0 + w * (0.15 + i * 0.18), y0 + h * (0.3 + (i % 2) * 0.35), Math.min(w, h) * 0.22, 0, Math.PI * 2); tctx.fill();
        }
        tctx.fillStyle = '#ffffff'; tctx.font = 'bold 26px sans-serif'; tctx.textAlign = 'center'; tctx.textBaseline = 'middle';
        tctx.fillText('?', x0 + w / 2, y0 + h / 2);
        tctx.globalAlpha = 1;
      }
    }
    // おった紙にあたる所
    tctx.strokeStyle = '#ffd23f'; tctx.lineWidth = 2; tctx.setLineDash([5, 3]);
    tctx.beginPath();
    if (fold === 'half') tctx.rect(m, m, H * cs, N * cs);
    else if (fold === 'quad') tctx.rect(m, m, H * cs, H * cs);
    else { tctx.moveTo(m, m); tctx.lineTo(m + H * cs, m); tctx.lineTo(m + H * cs, m + H * cs); tctx.closePath(); }
    tctx.stroke(); tctx.setLineDash([]);
  }

  // ---------- HUD ----------
  function updateHud() {
    hudStage.textContent = `ステージ ${stageIdx + 1}/${STAGES.length}`;
    hudLife.textContent = '❤️'.repeat(Math.max(0, hearts)) + '🤍'.repeat(Math.max(0, 3 - hearts));
    const tl = Math.max(0, Math.ceil(timeLeft || 0));
    hudTime.textContent = '⏱ ' + tl;
    hudTime.classList.toggle('low', tl <= 10 && state === 'play');
    hudScore.textContent = score + 'てん';
    peekBtn.textContent = `👀 のぞく ×${peeks}`;
    const playing = state === 'play';
    const hasFog = stageIdx < STAGES.length && STAGES[stageIdx].fog.length > 0;
    peekBtn.disabled = !playing || peeks <= 0 || !hasFog;
    resetBtn.disabled = !playing;
    openBtn.disabled = !playing;
  }

  let toastTimer = 0;
  function toast(msg, ms = 1400) {
    toastEl.textContent = msg; toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
  }
  function later(ms, fn) { const id = runId; setTimeout(() => { if (id === runId) fn(); }, ms); }

  // ---------- 進行 ----------
  function startGame() {
    initAudio();
    runId++;
    stageIdx = 0; hearts = 3; score = 0; peeks = 2; particles = []; peekUntil = 0;
    $('intro').classList.add('hidden'); $('result').classList.add('hidden');
    toastEl.classList.add('hidden');
    state = 'play';
    setupStage(true);
    toast('ステージ 1 スタート!', 1000);
  }

  function openPaper() {
    if (state !== 'play') return;
    state = 'opening'; p = 0; revealMode = false;
    sfx.open(); updateHud();
  }

  function judge() {
    let diff = 0;
    for (const [x, y] of domain) if (cut.has(key(x, y)) !== target.has(key(x, y))) diff++;
    state = 'judge';
    if (diff === 0) {
      const gain = 100 + Math.ceil(timeLeft) * 3 + (noMiss ? 50 : 0);
      score += gain;
      sfx.ok();
      toast(noMiss ? `❄️ ピタリ!+${gain}` : `❄️ できた!+${gain}`, 1600);
      burst();
      updateHud();
      later(1900, () => {
        stageIdx++;
        if (stageIdx >= STAGES.length) { finish(true); return; }
        state = 'play';
        setupStage(true);
        toast(`ステージ ${stageIdx + 1} スタート!`, 1000);
        updateHud();
      });
    } else {
      hearts--; noMiss = false;
      sfx.ng();
      showMarks = true;
      toast(`ちがう…あと${diff}か所(おった紙で)`, 1900);
      updateHud();
      later(2100, () => {
        showMarks = false;
        if (hearts <= 0) { finish(false); return; }
        state = 'closing';
      });
    }
  }

  function timeUp() {
    hearts--; noMiss = false;
    sfx.ng();
    toast('⏰ じかんぎれ!こたえはこう', 1500);
    // こたえを見せる
    cut = new Set(target);
    state = 'opening'; revealMode = true; p = 0;
    updateHud();
  }

  function afterReveal() {
    state = 'wait';
    later(1500, () => {
      if (hearts <= 0) { finish(false); return; }
      state = 'play';
      setupStage(false);
      toast('あたらしいもようでもういちど!', 1100);
      updateHud();
    });
  }

  function finish(cleared) {
    state = 'over';
    if (cleared) score += peeks * 30;
    updateHud();
    $('resultTitle').textContent = cleared ? '❄️ ぜんぶピタリ!クリア!' : '⛄ おしまい';
    $('resultMsg').textContent = cleared
      ? `6まいの雪のもようをぜんぶ切りぬいた!${peeks ? `のこりの👀ボーナス +${peeks * 30}` : ''}`
      : `ステージ ${Math.min(stageIdx + 1, STAGES.length)} までたどりついた。かがみうつしのコツをつかもう!`;
    $('resultScore').textContent = score + 'てん';
    let rank = 'C';
    if (cleared) rank = score >= 1500 ? 'S' : score >= 1200 ? 'A' : 'B';
    else if (stageIdx >= 4) rank = 'B';
    $('resultRank').textContent = 'ランク ' + rank;
    let best = 0;
    try { best = Number(localStorage.getItem('kirigami-snowflake-best') || 0); } catch (e) { best = 0; }
    if (score > best) { best = score; try { localStorage.setItem('kirigami-snowflake-best', String(best)); } catch (e) { /* noop */ } $('resultBest').textContent = '🎉 じこベスト こうしん!'; }
    else $('resultBest').textContent = 'じこベスト ' + best + 'てん';
    $('result').classList.remove('hidden');
  }

  function burst() {
    const chars = ['❄️', '✨', '⭐'];
    for (let i = 0; i < 26; i++) {
      particles.push({ x: WS / 2, y: WS / 2, vx: (Math.random() - 0.5) * 320, vy: (Math.random() - 0.8) * 300,
        life: 1.4, size: 14 + Math.random() * 12, ch: chars[i % 3] });
    }
  }

  // ---------- 入力 ----------
  function setCell(x, y, val) {
    const k = key(x, y);
    if (cut.has(k) === val) return false;
    if (val) cut.add(k); else cut.delete(k);
    return true;
  }
  function cellAt(ev) {
    const r = work.getBoundingClientRect();
    const sx = (ev.clientX - r.left) * WS / r.width, sy = (ev.clientY - r.top) * WS / r.height;
    const lay = currentLayout();
    const x = Math.floor((sx - lay.ox) / lay.cs), y = Math.floor((sy - lay.oy) / lay.cs);
    return inDomain(x, y) ? [x, y] : null;
  }
  let painting = false, paintVal = true;
  work.addEventListener('pointerdown', ev => {
    if (state !== 'play') return;
    ev.preventDefault();
    const c = cellAt(ev); if (!c) return;
    kbdUsed = false;
    paintVal = !cut.has(key(...c));
    setCell(c[0], c[1], paintVal);
    paintVal ? sfx.cut() : sfx.uncut();
    painting = true;
    try { work.setPointerCapture(ev.pointerId); } catch (e) { /* noop */ }
  });
  work.addEventListener('pointermove', ev => {
    if (!painting || state !== 'play') return;
    const c = cellAt(ev); if (!c) return;
    if (setCell(c[0], c[1], paintVal)) (paintVal ? sfx.cut : sfx.uncut)();
  });
  const endPaint = () => { painting = false; };
  work.addEventListener('pointerup', endPaint);
  work.addEventListener('pointercancel', endPaint);

  function doPeek() {
    if (state !== 'play' || peeks <= 0 || !STAGES[stageIdx].fog.length) return;
    peeks--; peekUntil = performance.now() + 1600; sfx.peek(); updateHud();
  }
  function doReset() {
    if (state !== 'play') return;
    cut = new Set(); sfx.uncut();
  }
  peekBtn.addEventListener('click', doPeek);
  resetBtn.addEventListener('click', doReset);
  openBtn.addEventListener('click', openPaper);

  window.addEventListener('keydown', ev => {
    if (state !== 'play') return;
    const k = ev.key;
    const mv = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
    if (mv) {
      ev.preventDefault(); kbdUsed = true;
      const nx = cursor[0] + mv[0], ny = cursor[1] + mv[1];
      if (inDomain(nx, ny)) cursor = [nx, ny];
    } else if (k === ' ') {
      ev.preventDefault(); kbdUsed = true;
      const v = !cut.has(key(...cursor)); setCell(cursor[0], cursor[1], v); v ? sfx.cut() : sfx.uncut();
    } else if (k === 'Enter') { ev.preventDefault(); openPaper(); }
    else if (k === 'p' || k === 'P') doPeek();
    else if (k === 'r' || k === 'R') doReset();
  });

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);

  // ---------- ループ ----------
  let prev = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (state === 'play') {
      timeLeft -= dt;
      const sec = Math.ceil(timeLeft);
      if (sec <= 5 && sec > 0 && sec !== lastTick) { lastTick = sec; sfx.tick(); }
      if (timeLeft <= 0) { timeLeft = 0; timeUp(); }
      updateHud();
    } else if (state === 'opening') {
      const before = Math.floor(p);
      p += dt * 1.4;
      if (Math.floor(p) !== before && p < L()) sfx.open();
      if (p >= L()) { p = L(); if (revealMode) afterReveal(); else judge(); }
    } else if (state === 'closing') {
      p -= dt * 3.2;
      if (p <= 0) { p = 0; state = 'play'; updateHud(); }
    }
    for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 380 * dt; pt.life -= dt; }
    particles = particles.filter(pt => pt.life > 0);
    if (regions) drawWork(now); else drawBg();
    drawTarget(now);
    requestAnimationFrame(loop);
  }

  // 説明画面のうしろ用に、さいしょのステージを用意しておく
  setupStage(true);
  state = 'idle';
  updateHud();
  requestAnimationFrame(loop);
})();
