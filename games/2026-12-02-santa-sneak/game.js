// ギシッ!にちゅうい サンタのしのびあし
(() => {
  'use strict';
  const COLS = 7, ROWS = 9, CS = 48, W = COLS * CS, H = ROWS * CS;
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const $ = (id) => document.getElementById(id);
  const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
  const FURN = ['🛋️', '📚', '🪴', '🧸', '🎄', '🪑', '📺', '🕰️', '🎹', '🗄️'];
  const SIGHT = 5;   // 子どもの見えるきょり
  const NOISE = 3;   // ギシッ!がとどくきょり(マンハッタン)
  const SLEEP = 3;   // 💤の数

  // ---------- へや ----------
  // '#' = 家具(通れない) 'C' = えんとつ '.' = ゆか
  // kids: x,y = ベッド / sx,sy = くつした / dirs = ねがえりで見る向きの順番 / p = 周期 / o = 開始位置
  const ROOMS = [
    {
      name: 'こどもべや',
      map: [
        '##.C.##',
        '.......',
        '.#...#.',
        '.......',
        '...#...',
        '.......',
        '#.....#',
        '.......',
        '.......',
      ],
      kids: [{ x: 1, y: 8, sx: 1, sy: 7, dirs: 'UR', p: 8, o: 1 }],
      squeaks: 6,
    },
    {
      name: 'ふたごのへや',
      map: [
        '#..C..#',
        '.......',
        '.##.##.',
        '.......',
        '.......',
        '.......',
        '...#...',
        '.......',
        '##...##',
      ],
      kids: [
        { x: 0, y: 4, sx: 0, sy: 5, dirs: 'RD', p: 7, o: 0 },
        { x: 6, y: 4, sx: 6, sy: 3, dirs: 'LU', p: 7, o: 3 },
      ],
      squeaks: 8,
    },
    {
      name: 'ひろいへや',
      map: [
        'C..#...',
        '.......',
        '.#...#.',
        '.#.....',
        '.......',
        '...##..',
        '.......',
        '#.....#',
        '.......',
      ],
      kids: [
        { x: 6, y: 0, sx: 5, sy: 0, dirs: 'LD', p: 7, o: 0 },
        { x: 0, y: 5, sx: 0, sy: 6, dirs: 'RD', p: 6, o: 2 },
        { x: 3, y: 8, sx: 3, sy: 7, dirs: 'ULR', p: 7, o: 3 },
      ],
      squeaks: 10,
    },
    {
      name: 'おおべや',
      map: [
        '...C...',
        '.#...#.',
        '.......',
        '..#.#..',
        '.......',
        '#.....#',
        '.......',
        '.#.#.#.',
        '.......',
      ],
      kids: [
        { x: 0, y: 2, sx: 1, sy: 2, dirs: 'RD', p: 6, o: 0 },
        { x: 6, y: 2, sx: 5, sy: 2, dirs: 'LD', p: 6, o: 2 },
        { x: 0, y: 8, sx: 0, sy: 7, dirs: 'UR', p: 7, o: 1 },
        { x: 6, y: 8, sx: 6, sy: 7, dirs: 'LU', p: 7, o: 3 },
      ],
      squeaks: 12,
    },
  ];

  // ---------- サウンド(Web Audio で生成) ----------
  let ac = null;
  function initAudio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(f, d, type = 'sine', v = 0.1, f2, delay = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + d + 0.02);
  }
  const sfx = {
    step() { tone(220, 0.05, 'triangle', 0.035); },
    creak() { tone(170, 0.32, 'sawtooth', 0.09, 70); tone(240, 0.22, 'square', 0.03, 120, 0.05); },
    gift() { tone(1318, 0.25, 'sine', 0.09); tone(1760, 0.35, 'sine', 0.07, null, 0.08); },
    warn() { tone(520, 0.08, 'triangle', 0.05, 440); },
    caught() { tone(600, 0.15, 'square', 0.07, 300); tone(300, 0.3, 'square', 0.07, 150, 0.15); },
    clear() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, 'sine', 0.08, null, i * 0.1)); },
    bump() { tone(110, 0.06, 'triangle', 0.05); },
  };

  // ---------- 状態 ----------
  let state = 'title';   // title / memory / play / pause / clear / over
  let roomIdx = 0, hearts = 3, score = 0;
  let R = null;          // 現在のへや
  let memEnd = 0, memDur = 0, hintUntil = 0, pauseUntil = 0, pauseThen = null;
  let pops = [];
  let flash = 0;

  const idx = (x, y) => y * COLS + x;
  const inB = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

  function buildRoom(n) {
    const def = ROOMS[n];
    const room = {
      def, wall: [], furn: [], chimney: null, kids: [], squeak: new Set(), revealed: new Set(),
      santa: { x: 0, y: 0, px: 0, py: 0, t: 1 }, delivered: 0, turns: 0, creaks: 0, hints: 1, caught: 0,
    };
    let fi = n * 3;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const c = def.map[y][x];
      room.wall[idx(x, y)] = c === '#';
      if (c === '#') room.furn[idx(x, y)] = FURN[(fi++) % FURN.length];
      if (c === 'C') room.chimney = { x, y };
    }
    room.kids = def.kids.map((k) => ({
      ...k, c: k.o, g: SLEEP, look: 0, dir: k.dirs[0], done: false, shock: 0,
    }));
    room.bed = new Set(room.kids.map((k) => idx(k.x, k.y)));
    room.santa.x = room.santa.px = room.chimney.x;
    room.santa.y = room.santa.py = room.chimney.y;
    placeSqueaks(room, def.squeaks);
    return room;
  }

  function walkable(room, x, y) {
    return inB(x, y) && !room.wall[idx(x, y)] && !room.bed.has(idx(x, y));
  }

  // ギシギシ床をランダム配置。ギシギシ床をふまずに全部のくつした&えんとつへ行けることを保証
  function placeSqueaks(room, n) {
    const ch = room.chimney;
    const ban = new Set([idx(ch.x, ch.y)]);
    for (const d of Object.values(DIRS)) if (inB(ch.x + d[0], ch.y + d[1])) ban.add(idx(ch.x + d[0], ch.y + d[1]));
    room.kids.forEach((k) => ban.add(idx(k.sx, k.sy)));
    const cand = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (walkable(room, x, y) && !ban.has(idx(x, y))) cand.push(idx(x, y));
    }
    for (let tries = 0; tries < 500; tries++) {
      for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
      const set = new Set(cand.slice(0, n));
      if (squeakFreeOk(room, set)) { room.squeak = set; return; }
    }
    room.squeak = new Set(cand.slice(0, Math.floor(n / 2)));
  }
  function squeakFreeOk(room, set) {
    const ch = room.chimney;
    const seen = new Set([idx(ch.x, ch.y)]);
    const q = [[ch.x, ch.y]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const d of Object.values(DIRS)) {
        const nx = x + d[0], ny = y + d[1], k = idx(nx, ny);
        if (!walkable(room, nx, ny) || set.has(k) || seen.has(k)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    return room.kids.every((k) => seen.has(idx(k.sx, k.sy)));
  }

  function phase(k) {
    if (k.c === k.p - 3) return 'warn';
    if (k.c >= k.p - 2) return 'look';
    return 'sleep';
  }
  function sightCells(room, k) {
    const d = DIRS[k.dir], out = [];
    let x = k.x, y = k.y;
    for (let i = 0; i < SIGHT; i++) {
      x += d[0]; y += d[1];
      if (!inB(x, y) || room.wall[idx(x, y)] || room.bed.has(idx(x, y))) break;
      out.push(idx(x, y));
    }
    return out;
  }

  // ---------- 進行 ----------
  function startGame() {
    initAudio();
    roomIdx = 0; hearts = 3; score = 0;
    $('startOv').classList.add('hidden');
    $('endOv').classList.add('hidden');
    $('clearOv').classList.add('hidden');
    enterRoom();
  }
  function enterRoom() {
    R = buildRoom(roomIdx);
    pops = [];
    memDur = 3000 + R.squeak.size * 250;
    memEnd = performance.now() + memDur;
    hintUntil = 0;
    state = 'memory';
    setMsg('ギシギシ床(オレンジ)をおぼえよう!');
    updateHud();
  }
  function setMsg(t) { $('msg').textContent = t; }
  function updateHud() {
    $('hudRoom').textContent = `へや ${roomIdx + 1}/${ROOMS.length}`;
    $('hudGift').textContent = R ? `🎁 ${R.delivered}/${R.kids.length}` : '🎁';
    $('hudLife').textContent = '❤️'.repeat(Math.max(0, hearts)) + '🖤'.repeat(Math.max(0, 3 - hearts));
    $('hudScore').textContent = `${score}てん`;
    $('bHint').textContent = R ? `👀 ヒント(${R.hints})` : '👀 ヒント';
  }
  function pop(x, y, text, color = '#fff') {
    pops.push({ x: x * CS + CS / 2, y: y * CS + CS / 2, text, color, t: 0 });
  }

  function act(dx, dy) {
    if (state !== 'play' || !R) return;
    const s = R.santa;
    if (s.t < 1) return; // 移動アニメ中
    const wait = dx === 0 && dy === 0;
    if (!wait) {
      const nx = s.x + dx, ny = s.y + dy;
      if (!walkable(R, nx, ny)) { sfx.bump(); return; }
      s.px = s.x; s.py = s.y; s.x = nx; s.y = ny; s.t = 0;
      sfx.step();
    } else {
      pop(s.x, s.y, '…', '#ccc');
    }
    R.turns++;

    // ギシッ!
    const here = idx(s.x, s.y);
    if (!wait && R.squeak.has(here)) {
      R.revealed.add(here); R.creaks++;
      sfx.creak(); flash = 0.35;
      pop(s.x, s.y, 'ギシッ!', '#ff9a3c');
      let woke = null;
      for (const k of R.kids) {
        if (Math.abs(k.x - s.x) + Math.abs(k.y - s.y) > NOISE) continue;
        k.g--; k.shock = 1;
        if (k.g <= 0 && !woke) woke = k;
        else if (phase(k) === 'sleep') k.c = k.p - 4; // もぞもぞしはじめる
      }
      if (woke) { penalty(woke, 'おきちゃった!'); return; }
    }

    // くつしたにとどける
    for (const k of R.kids) {
      if (!k.done && k.sx === s.x && k.sy === s.y) {
        k.done = true; R.delivered++;
        sfx.gift(); pop(s.x, s.y, '🎁 +50', '#ffd23f');
        score += 50;
      }
    }

    // 子どもの時間をすすめる
    let warned = false;
    for (const k of R.kids) {
      k.c = (k.c + 1) % k.p;
      if (k.c === k.p - 3) { k.dir = k.dirs[k.look % k.dirs.length]; k.look++; warned = true; }
    }
    if (warned) sfx.warn();

    // 見つかった?
    for (const k of R.kids) {
      if (phase(k) === 'look' && sightCells(R, k).includes(here)) { penalty(k, 'みつかった!'); return; }
    }

    updateHud();
    if (R.delivered === R.kids.length && s.x === R.chimney.x && s.y === R.chimney.y) { roomClear(); return; }
    statusMsg();
  }

  function statusMsg() {
    if (R.delivered === R.kids.length) { setMsg('ぜんぶとどけた!🔥えんとつへもどろう'); return; }
    if (R.kids.some((k) => phase(k) === 'warn')) { setMsg('🥱 もぞもぞ…つぎのターンに見るよ!'); return; }
    if (R.kids.some((k) => phase(k) === 'look')) { setMsg('😳 見てる!黄色いマスに入らないで'); return; }
    setMsg('そーっと…🧦へプレゼントをとどけよう');
  }

  function penalty(k, text) {
    hearts--; R.caught++;
    sfx.caught(); flash = 0.6;
    k.g = SLEEP; k.c = 0; k.shock = 1.5;
    const s = R.santa;
    pop(s.x, s.y, text, '#ff5d6c');
    setMsg(`${text} ❤️-1 えんとつへもどされた…`);
    state = 'pause';
    pauseUntil = performance.now() + 900;
    pauseThen = () => {
      if (hearts <= 0) { gameOver(); return; }
      s.x = s.px = R.chimney.x; s.y = s.py = R.chimney.y; s.t = 1;
      state = 'play';
      updateHud();
      statusMsg();
    };
    updateHud();
  }

  function roomClear() {
    state = 'pause';
    sfx.clear();
    const stepBonus = Math.max(0, 60 - R.turns) * 3;
    const quiet = R.creaks === 0 ? 100 : 0;
    const safe = R.caught === 0 ? 50 : 0;
    const base = 100;
    const gain = base + stepBonus + quiet + safe;
    score += gain;
    updateHud();
    setMsg('メリークリスマス…(ひそひそ)');
    pauseUntil = performance.now() + 600;
    pauseThen = () => {
      if (roomIdx >= ROOMS.length - 1) { finish(true); return; }
      state = 'clear';
      $('clearTitle').textContent = `へや ${roomIdx + 1} クリア!`;
      $('clearMsg').innerHTML =
        `クリア +${base}<br>すくない歩数(${R.turns}ターン) +${stepBonus}<br>` +
        `ギシッ!なし ${quiet ? '+100' : '(' + R.creaks + 'かい鳴った)'}<br>` +
        `見つからない ${safe ? '+50' : '(' + R.caught + 'かい)'}<br><b>いま ${score}てん</b>`;
      $('clearOv').classList.remove('hidden');
    };
  }
  function nextRoom() {
    if (state !== 'clear') return;
    initAudio();
    $('clearOv').classList.add('hidden');
    roomIdx++;
    enterRoom();
  }
  function gameOver() { finish(false); }
  function finish(cleared) {
    state = 'over';
    let rank = 'C';
    if (cleared) {
      rank = score >= 1500 ? 'S' : score >= 1150 ? 'A' : 'B';
    }
    $('endTitle').textContent = cleared ? '🎄 ぜんぶのへやにとどけた!' : '😲 ゲームオーバー';
    $('endScore').textContent = `${score}てん`;
    $('endMsg').innerHTML = cleared
      ? `ランク <b>${rank}</b><br>${rank === 'S' ? 'かんぺきなしのびあし!本物のサンタみたい!' : rank === 'A' ? 'すばらしい!ギシッ!をもっとへらせばSランク!' : 'クリア!ギシギシ床をもっとおぼえてみよう'}`
      : `へや ${roomIdx + 1} でつかまっちゃった…<br>もぞもぞ🥱を見たら、点線のマスからにげよう!`;
    $('endOv').classList.remove('hidden');
    setMsg('');
  }

  function useHint() {
    if (state !== 'play' || !R || R.hints <= 0) return;
    R.hints--; score = Math.max(0, score - 30);
    hintUntil = performance.now() + 1300;
    setMsg('👀 ちらっ…(-30てん)');
    updateHud();
  }

  // ---------- 描画 ----------
  function emoji(t, x, y, size) {
    ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t, x, y);
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    if (!R) {
      ctx.fillStyle = '#2a1b12'; ctx.fillRect(0, 0, W, H);
      emoji('🎅', W / 2, H / 2, 72);
      return;
    }
    const showSq = state === 'memory' || now < hintUntil;
    // ゆか
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const X = x * CS, Y = y * CS;
      ctx.fillStyle = (x + y) % 2 ? '#5b3a24' : '#533420';
      ctx.fillRect(X, Y, CS, CS);
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X, Y + CS / 2); ctx.lineTo(X + CS, Y + CS / 2); ctx.stroke();
      const k = idx(x, y);
      if (R.wall[k]) {
        ctx.fillStyle = '#21150d'; rr(X + 2, Y + 2, CS - 4, CS - 4, 8); ctx.fill();
        emoji(R.furn[k], X + CS / 2, Y + CS / 2 + 1, 28);
      }
      if (R.squeak.has(k) && (showSq || R.revealed.has(k))) {
        const rev = R.revealed.has(k) && !showSq;
        ctx.fillStyle = rev ? 'rgba(255,120,40,.28)' : `rgba(255,140,40,${0.55 + 0.15 * Math.sin(now / 150)})`;
        ctx.fillRect(X + 3, Y + 3, CS - 6, CS - 6);
        ctx.strokeStyle = rev ? 'rgba(255,190,120,.6)' : '#fff1c9'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(X + 10, Y + 12); ctx.lineTo(X + 20, Y + 22); ctx.lineTo(X + 16, Y + 30); ctx.lineTo(X + 28, Y + 38);
        ctx.moveTo(X + 20, Y + 22); ctx.lineTo(X + 34, Y + 18);
        ctx.stroke();
        if (!rev) { ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('ギシ', X + CS / 2, Y + CS - 8); }
      }
    }
    // えんとつ
    {
      const c = R.chimney, X = c.x * CS, Y = c.y * CS;
      ctx.fillStyle = '#8b2e1f'; rr(X + 3, Y + 3, CS - 6, CS - 6, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(X + 3, Y + i * 11); ctx.lineTo(X + CS - 3, Y + i * 11); ctx.stroke(); }
      emoji('🔥', X + CS / 2, Y + CS / 2 + 4, 22);
      if (R.delivered === R.kids.length) {
        ctx.strokeStyle = `rgba(255,210,63,${0.6 + 0.4 * Math.sin(now / 120)})`; ctx.lineWidth = 3;
        rr(X + 1, Y + 1, CS - 2, CS - 2, 8); ctx.stroke();
      }
    }
    // 視線
    if (state !== 'memory') {
      for (const k of R.kids) {
        const ph = phase(k);
        if (ph === 'sleep') continue;
        for (const c of sightCells(R, k)) {
          const X = (c % COLS) * CS, Y = Math.floor(c / COLS) * CS;
          if (ph === 'look') {
            ctx.fillStyle = 'rgba(255,236,110,.42)'; ctx.fillRect(X, Y, CS, CS);
          } else {
            ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(255,236,110,.95)'; ctx.lineWidth = 2;
            ctx.strokeRect(X + 3, Y + 3, CS - 6, CS - 6); ctx.setLineDash([]);
          }
        }
      }
    }
    // くつした
    for (const k of R.kids) {
      const X = k.sx * CS, Y = k.sy * CS;
      if (!k.done) {
        ctx.strokeStyle = `rgba(120,220,255,${0.5 + 0.3 * Math.sin(now / 200)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X + CS / 2, Y + CS / 2, 18, 0, Math.PI * 2); ctx.stroke();
      }
      emoji(k.done ? '🎁' : '🧦', X + CS / 2, Y + CS / 2, 24);
    }
    // ベッドと子ども
    for (const k of R.kids) {
      const X = k.x * CS, Y = k.y * CS, ph = phase(k);
      ctx.fillStyle = '#e9e3d6'; rr(X + 4, Y + 4, CS - 8, CS - 8, 7); ctx.fill();
      ctx.fillStyle = '#3d6fd1'; rr(X + 4, Y + CS / 2, CS - 8, CS / 2 - 4, 6); ctx.fill();
      const face = k.shock > 0.3 ? '😲' : ph === 'look' ? '😳' : ph === 'warn' ? '🥱' : '😴';
      const wob = ph === 'warn' ? Math.sin(now / 60) * 2 : 0;
      emoji(face, X + CS / 2 + wob, Y + CS / 2 - 2, 24);
      // 向きの矢印
      if (ph !== 'sleep') {
        const d = DIRS[k.dir];
        ctx.fillStyle = '#ffec6e';
        const ax = X + CS / 2 + d[0] * 19, ay = Y + CS / 2 + d[1] * 19;
        ctx.beginPath();
        ctx.moveTo(ax + d[0] * 6, ay + d[1] * 6);
        ctx.lineTo(ax - d[1] * 5 - d[0] * 2, ay + d[0] * 5 - d[1] * 2);
        ctx.lineTo(ax + d[1] * 5 - d[0] * 2, ay - d[0] * 5 - d[1] * 2);
        ctx.fill();
      }
      // 💤ゲージ
      for (let i = 0; i < SLEEP; i++) {
        ctx.fillStyle = i < k.g ? '#8fd3ff' : 'rgba(255,255,255,.18)';
        ctx.beginPath(); ctx.arc(X + 14 + i * 10, Y + 7, 3.6, 0, Math.PI * 2); ctx.fill();
      }
      if (ph === 'sleep' && state !== 'memory') {
        ctx.fillStyle = 'rgba(200,230,255,.8)'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText('z', X + CS - 12, Y + 14 - (now / 300 % 1) * 6);
      }
    }
    // サンタ
    {
      const s = R.santa;
      const t = Math.min(1, s.t);
      const e = 1 - (1 - t) * (1 - t);
      const sx = (s.px + (s.x - s.px) * e) * CS + CS / 2;
      const sy = (s.py + (s.y - s.py) * e) * CS + CS / 2 - Math.sin(t * Math.PI) * 5;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 16, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
      emoji('🎅', sx, sy, 30);
    }
    // ポップ
    for (const p of pops) {
      ctx.globalAlpha = Math.max(0, 1 - p.t);
      ctx.fillStyle = p.color; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
      ctx.strokeText(p.text, p.x, p.y - 18 - p.t * 22);
      ctx.fillText(p.text, p.x, p.y - 18 - p.t * 22);
      ctx.globalAlpha = 1;
    }
    // 夜のくらさ
    {
      const s = R.santa;
      const g = ctx.createRadialGradient(s.x * CS + CS / 2, s.y * CS + CS / 2, 60, s.x * CS + CS / 2, s.y * CS + CS / 2, 360);
      g.addColorStop(0, 'rgba(8,6,26,0)'); g.addColorStop(1, 'rgba(8,6,26,.45)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (flash > 0) { ctx.fillStyle = `rgba(255,80,60,${flash * 0.5})`; ctx.fillRect(0, 0, W, H); }
    // おぼえるタイム(のこり時間バー)
    if (state === 'memory') {
      const left = Math.max(0, (memEnd - now) / memDur);
      ctx.fillStyle = 'rgba(10,8,30,.7)'; ctx.fillRect(0, 0, W, 6);
      ctx.fillStyle = '#ff9a3c'; ctx.fillRect(0, 0, W * left, 6);
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (R) {
      R.santa.t = Math.min(1, R.santa.t + dt / 0.14);
      for (const k of R.kids) k.shock = Math.max(0, k.shock - dt);
    }
    flash = Math.max(0, flash - dt);
    pops.forEach((p) => { p.t += dt / 0.9; });
    pops = pops.filter((p) => p.t < 1);
    if (state === 'memory' && now < memEnd) {
      setMsg(`へや${roomIdx + 1}「${R.def.name}」ギシギシ床をおぼえて! ${((memEnd - now) / 1000).toFixed(1)}`);
    }
    if (state === 'memory' && now >= memEnd) {
      state = 'play';
      setMsg('スタート!そーっと…🧦へプレゼントをとどけよう');
    }
    if (state === 'pause' && now >= pauseUntil && pauseThen) {
      const f = pauseThen; pauseThen = null; f();
    }
    draw(now);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---------- 入力 ----------
  function cellFromEvent(e) {
    const r = cv.getBoundingClientRect();
    return {
      x: Math.floor((e.clientX - r.left) / r.width * COLS),
      y: Math.floor((e.clientY - r.top) / r.height * ROWS),
      px: e.clientX, py: e.clientY,
    };
  }
  let down = null;
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); down = cellFromEvent(e); });
  cv.addEventListener('pointerup', (e) => {
    e.preventDefault();
    if (!down || state !== 'play') { down = null; return; }
    const up = cellFromEvent(e);
    const dx = up.px - down.px, dy = up.py - down.py;
    const st = down; down = null;
    if (Math.hypot(dx, dy) > 24) { // スワイプ
      if (Math.abs(dx) > Math.abs(dy)) act(Math.sign(dx), 0); else act(0, Math.sign(dy));
      return;
    }
    const s = R.santa;
    const ox = st.x - s.x, oy = st.y - s.y;
    if (ox === 0 && oy === 0) { act(0, 0); return; }
    // タップしたマスの方へ1マス(遠いほうの軸を優先、通れなければもう一方)
    const tryH = () => ox !== 0 && walkable(R, s.x + Math.sign(ox), s.y);
    const tryV = () => oy !== 0 && walkable(R, s.x, s.y + Math.sign(oy));
    if (Math.abs(ox) >= Math.abs(oy)) {
      if (tryH()) act(Math.sign(ox), 0); else if (tryV()) act(0, Math.sign(oy)); else sfx.bump();
    } else {
      if (tryV()) act(0, Math.sign(oy)); else if (tryH()) act(Math.sign(ox), 0); else sfx.bump();
    }
  });
  cv.addEventListener('pointercancel', () => { down = null; });

  const bind = (id, fn) => $(id).addEventListener('click', (e) => { e.preventDefault(); fn(); });
  bind('bU', () => act(0, -1));
  bind('bD', () => act(0, 1));
  bind('bL', () => act(-1, 0));
  bind('bR', () => act(1, 0));
  bind('bWait', () => act(0, 0));
  bind('bHint', useHint);
  bind('startBtn', startGame);
  bind('retryBtn', startGame);
  bind('nextBtn', nextRoom);

  window.addEventListener('keydown', (e) => {
    const k = e.key;
    const map = {
      ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
    };
    if (map[k]) { e.preventDefault(); act(...map[k]); return; }
    if (k === ' ' || k === '.') {
      e.preventDefault();
      act(0, 0);
      return;
    }
    if (k === 'h' || k === 'H') { useHint(); return; }
    if (k === 'Enter') {
      if (state === 'title') { e.preventDefault(); startGame(); }
      else if (state === 'clear') { e.preventDefault(); nextRoom(); }
      else if (state === 'over') { e.preventDefault(); startGame(); }
    }
  });

  updateHud();
  // テスト用フック
  window.__sneak = { get R() { return R; }, get state() { return state; }, ROOMS, buildRoom, sightCells, phase, walkable, idx };
})();
