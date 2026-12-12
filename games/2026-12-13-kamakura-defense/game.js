(() => {
  'use strict';

  // ===== 定数 =====
  const COLS = 8, ROWS = 12, CELL = 45;
  const W = COLS * CELL, H = ROWS * CELL; // 360 x 540
  const MAX_WAVE = 8;
  const FIELD_MAX = 1, PATH_MAX = 3;
  const SLOW = [1, 0.68, 0.48, 0.34]; // つもり段数ごとの速度倍率
  const HP_GROW = 0.4;
  const WAVE_BONUS = 4;
  const BEST_KEY = 'kamakura-defense-best';

  // みちのウェイポイント(マス座標)。(-1,1) は画面外の出現地点
  const WAYPOINTS = [[-1, 1], [5, 1], [5, 4], [2, 4], [2, 7], [6, 7], [6, 10], [3, 10], [3, 11]];
  const PATH = [];
  (function buildPath() {
    for (let i = 0; i < WAYPOINTS.length - 1; i++) {
      const [x0, y0] = WAYPOINTS[i], [x1, y1] = WAYPOINTS[i + 1];
      const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
      let x = x0, y = y0;
      if (i === 0) PATH.push([x, y]);
      while (x !== x1 || y !== y1) { x += dx; y += dy; PATH.push([x, y]); }
    }
  })();
  const GOAL = PATH[PATH.length - 1];
  const isPathCell = new Set(PATH.filter(p => p[0] >= 0).map(p => p[0] + ',' + p[1]));

  const ENEMY = {
    fire:  { emo: '🔥', hp: 4,  spd: 1.05, melt: 1, dmg: 1, pts: 10, r: 15 },
    chili: { emo: '🌶️', hp: 2,  spd: 1.75, melt: 1, dmg: 1, pts: 12, r: 13 },
    onsen: { emo: '♨️', hp: 13, spd: 0.62, melt: 2, dmg: 2, pts: 30, r: 17 },
    sun:   { emo: '☀️', hp: 90, spd: 0.42, melt: 3, dmg: 6, pts: 200, r: 22 }
  };

  // ウェーブ構成: [種類, 数, 出現間隔(秒)] を順に
  const WAVES = [
    [['fire', 6, 1.4]],
    [['fire', 6, 1.1], ['chili', 4, 0.9]],
    [['fire', 8, 0.9], ['onsen', 2, 2.0]],
    [['chili', 10, 0.6], ['fire', 6, 0.8]],
    [['onsen', 4, 1.6], ['fire', 8, 0.7]],
    [['chili', 12, 0.5], ['onsen', 3, 1.4]],
    [['onsen', 5, 1.3], ['fire', 10, 0.6], ['chili', 8, 0.45]],
    [['fire', 8, 0.6], ['sun', 1, 2.5], ['onsen', 4, 1.3], ['chili', 10, 0.4]]
  ];

  const TOWER = {
    snowman: { emo: '⛄', cost: 5, up: [7, 10],
      lv: [ { dmg: 1, cd: 0.85, range: 1.6 }, { dmg: 2, cd: 0.72, range: 1.85 }, { dmg: 3, cd: 0.6, range: 2.15 } ] },
    cloud: { emo: '🌨️', cost: 7, up: [6, 9],
      lv: [ { period: 3.6, range: 1.5 }, { period: 2.8, range: 2.05 }, { period: 2.1, range: 2.6 } ] }
  };

  // ===== DOM =====
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / W, canvas.height / H);
  const $ = id => document.getElementById(id);
  const hudWave = $('hudWave'), hudHp = $('hudHp'), hudSnow = $('hudSnow'), hudScore = $('hudScore');
  const intro = $('intro'), result = $('result');
  const toolBtns = [$('tool0'), $('tool1'), $('tool2')];
  const waveBtn = $('waveBtn'), waveSub = $('waveSub'), waveIc = $('waveIc');

  // ===== サウンド =====
  let actx = null;
  function initAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.12, slide = 0, delay = 0) {
    if (!actx) return;
    const t = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.1, hp = 1500) {
    if (!actx) return;
    const len = Math.floor(actx.sampleRate * dur);
    const buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(actx.destination); s.start();
  }
  const sfx = {
    scoop: () => noise(0.08, 0.08, 2500),
    build: () => { tone(520, 0.08, 'triangle', 0.12); tone(780, 0.12, 'triangle', 0.12, 0, 0.07); },
    up: () => { tone(600, 0.08, 'square', 0.07); tone(900, 0.08, 'square', 0.07, 0, 0.07); tone(1200, 0.12, 'square', 0.07, 0, 0.14); },
    throw: () => tone(880, 0.04, 'sine', 0.03, -300),
    hit: () => noise(0.05, 0.05, 3000),
    kill: () => { tone(300, 0.15, 'sine', 0.1, -200); noise(0.12, 0.06, 800); },
    hurt: () => { tone(200, 0.3, 'sawtooth', 0.12, -120); },
    nope: () => tone(160, 0.12, 'square', 0.06),
    wave: () => { tone(660, 0.1, 'triangle', 0.1); tone(880, 0.16, 'triangle', 0.1, 0, 0.1); },
    snowfall: () => tone(1500, 0.1, 'sine', 0.025, 400),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, 0, i * 0.13)),
    lose: () => [400, 330, 260, 200].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.08, 0, i * 0.16))
  };

  // ===== 状態 =====
  let S = null;
  let running = false, lastT = 0;

  function newState() {
    const depth = [];
    for (let y = 0; y < ROWS; y++) {
      depth.push([]);
      for (let x = 0; x < COLS; x++) {
        const p = isPathCell.has(x + ',' + y);
        depth[y].push(p ? 1 : (Math.random() < 0.45 ? 1 : 0));
      }
    }
    depth[GOAL[1]][GOAL[0]] = 0;
    return {
      depth, towers: [], enemies: [], shots: [], fx: [], flakes: [],
      snow: 12, hp: 10, maxHp: 10, score: 0, kills: 0,
      wave: 0, phase: 'build', countdown: 0, spawnQ: [], spawnT: 0,
      tool: 0, cur: { x: 3, y: 6 }, snowT: 0, time: 0, over: false
    };
  }

  const inGrid = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  const maxDepth = (x, y) => isPathCell.has(x + ',' + y) ? PATH_MAX : FIELD_MAX;
  const towerAt = (x, y) => S.towers.find(t => t.x === x && t.y === y);
  const isGoal = (x, y) => x === GOAL[0] && y === GOAL[1];
  function getDepth(x, y) { return inGrid(x, y) ? S.depth[y][x] : 0; }

  function addFx(x, y, text, color = '#fff', size = 15) {
    S.fx.push({ x, y, text, color, size, t: 0, life: 0.9 });
  }

  // ===== ウェーブ =====
  function startWave() {
    if (S.phase !== 'build' || S.over) return;
    S.wave++;
    S.phase = 'wave';
    S.spawnQ = [];
    let t = 0.3;
    const scale = 1 + HP_GROW * (S.wave - 1);
    for (const [type, n, gap] of WAVES[S.wave - 1]) {
      for (let i = 0; i < n; i++) { S.spawnQ.push({ type, at: t, scale }); t += gap; }
      t += 0.8;
    }
    S.spawnT = 0;
    sfx.wave();
    addFx(W / 2, H / 2, 'ウェーブ ' + S.wave + (S.wave === MAX_WAVE ? ' さいご!' : ''), '#ffd23f', 26);
    updateHud();
  }

  function spawn(item) {
    const d = ENEMY[item.type];
    const hp = Math.round(d.hp * item.scale);
    S.enemies.push({ type: item.type, hp, maxHp: hp, seg: 0, t: 0, curIdx: 0, dead: false, wob: Math.random() * 6 });
  }

  function enemyPos(e) {
    const a = PATH[e.seg], b = PATH[Math.min(e.seg + 1, PATH.length - 1)];
    const x = a[0] + (b[0] - a[0]) * e.t, y = a[1] + (b[1] - a[1]) * e.t;
    return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL, gx: x, gy: y };
  }

  function damageEnemy(e, dmg) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.12;
    if (e.hp <= 0) {
      e.dead = true;
      const d = ENEMY[e.type];
      S.kills++;
      S.score += d.pts;
      const p = enemyPos(e);
      addFx(p.x, p.y - 10, '+' + d.pts, '#ffe27a', 14);
      for (let i = 0; i < 6; i++) S.flakes.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 120, t: 0, steam: true });
      sfx.kill();
      updateHud();
    } else sfx.hit();
  }

  // ===== 更新 =====
  function update(dt) {
    S.time += dt;

    // 自然のゆき:ときどき数マスに1段つもる
    S.snowT += dt;
    if (S.snowT >= 2.4) {
      S.snowT = 0;
      for (let i = 0; i < 3; i++) {
        const x = Math.floor(Math.random() * COLS), y = Math.floor(Math.random() * ROWS);
        if (towerAt(x, y) || isGoal(x, y)) continue;
        if (S.depth[y][x] < maxDepth(x, y)) { S.depth[y][x]++; S.fx.push({ x: (x + .5) * CELL, y: (y + .5) * CELL, ring: true, t: 0, life: 0.5 }); }
      }
    }

    // ふりつづく雪の粒(見た目)
    if (Math.random() < dt * 14) S.flakes.push({ x: Math.random() * W, y: -4, vx: (Math.random() - 0.5) * 12, vy: 26 + Math.random() * 20, t: 0 });

    if (S.phase === 'build') {
      if (S.wave > 0) {
        S.countdown -= dt;
        if (S.countdown <= 0) startWave();
      }
    } else if (S.phase === 'wave') {
      S.spawnT += dt;
      while (S.spawnQ.length && S.spawnQ[0].at <= S.spawnT) spawn(S.spawnQ.shift());
    }

    // てきの移動
    for (const e of S.enemies) {
      if (e.dead) continue;
      const d = ENEMY[e.type];
      const tile = e.t < 0.5 ? PATH[e.seg] : PATH[Math.min(e.seg + 1, PATH.length - 1)];
      const dep = getDepth(tile[0], tile[1]);
      e.slow = dep;
      let move = d.spd * SLOW[dep] * dt;
      e.t += move;
      while (e.t >= 1 && e.seg < PATH.length - 1) { e.t -= 1; e.seg++; }
      if (e.flash) e.flash = Math.max(0, e.flash - dt);
      // いまいるマスが変わったら、前のマスのゆきをとかす
      const nowIdx = e.t < 0.5 ? e.seg : e.seg + 1;
      if (nowIdx !== e.curIdx) {
        const [px, py] = PATH[e.curIdx];
        if (inGrid(px, py) && S.depth[py][px] > 0) {
          S.depth[py][px] = Math.max(0, S.depth[py][px] - d.melt);
          S.flakes.push({ x: (px + .5) * CELL, y: (py + .5) * CELL, vx: 0, vy: -40, t: 0, steam: true });
        }
        e.curIdx = nowIdx;
      }
      if (e.seg >= PATH.length - 1) {
        e.dead = true; e.reached = true;
        S.hp -= d.dmg;
        addFx((GOAL[0] + .5) * CELL, GOAL[1] * CELL, '-' + d.dmg, '#ff6b6b', 20);
        S.shake = 0.3;
        sfx.hurt();
        updateHud();
        if (S.hp <= 0) { S.hp = 0; endGame(false); return; }
      }
    }
    S.enemies = S.enemies.filter(e => !e.dead);

    // タワー
    for (const t of S.towers) {
      const L = TOWER[t.kind].lv[t.lv];
      t.cd -= dt;
      if (t.anim) t.anim = Math.max(0, t.anim - dt);
      if (t.kind === 'snowman') {
        if (t.cd > 0) continue;
        let best = null, bestProg = -1;
        for (const e of S.enemies) {
          const p = enemyPos(e);
          const dx = p.gx - t.x, dy = p.gy - t.y;
          if (dx * dx + dy * dy <= L.range * L.range) {
            const prog = e.seg + e.t;
            if (prog > bestProg) { bestProg = prog; best = e; }
          }
        }
        if (best) {
          t.cd = L.cd;
          t.anim = 0.15;
          S.shots.push({ x: (t.x + .5) * CELL, y: (t.y + .5) * CELL - 8, target: best, dmg: L.dmg, big: t.lv });
          sfx.throw();
        }
      } else if (t.kind === 'cloud') {
        if (t.cd > 0) continue;
        t.cd = L.period;
        t.anim = 0.4;
        let any = false;
        for (const key of isPathCell) {
          const [x, y] = key.split(',').map(Number);
          if (isGoal(x, y)) continue;
          const dx = x - t.x, dy = y - t.y;
          if (dx * dx + dy * dy <= L.range * L.range && S.depth[y][x] < PATH_MAX) {
            S.depth[y][x]++; any = true;
            S.fx.push({ x: (x + .5) * CELL, y: (y + .5) * CELL, ring: true, t: 0, life: 0.5 });
          }
        }
        if (any) sfx.snowfall();
      }
    }

    // ゆきだま
    for (const s of S.shots) {
      if (s.target.dead && !s.done) { s.done = true; continue; }
      const p = enemyPos(s.target);
      const dx = p.x - s.x, dy = p.y - s.y, dist = Math.hypot(dx, dy);
      const v = 430 * dt;
      if (dist <= v + 6) { s.done = true; damageEnemy(s.target, s.dmg); }
      else { s.x += dx / dist * v; s.y += dy / dist * v; }
    }
    S.shots = S.shots.filter(s => !s.done);
    S.enemies = S.enemies.filter(e => !e.dead);

    // エフェクト
    for (const f of S.fx) f.t += dt;
    S.fx = S.fx.filter(f => f.t < f.life);
    for (const f of S.flakes) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    S.flakes = S.flakes.filter(f => f.steam ? f.t < 0.6 : f.y < H + 5);
    if (S.shake) S.shake = Math.max(0, S.shake - dt);

    // ウェーブ終了
    if (S.phase === 'wave' && !S.spawnQ.length && !S.enemies.length) {
      if (S.wave >= MAX_WAVE) { endGame(true); return; }
      S.phase = 'build';
      S.countdown = 7;
      const bonus = WAVE_BONUS;
      S.snow += bonus;
      S.score += 50;
      addFx(W / 2, H / 2, 'ウェーブクリア! +❄️' + bonus, '#9ff0b8', 20);
      sfx.wave();
      updateHud();
    }
  }

  // ===== 操作 =====
  function act(x, y) {
    if (!S || S.over || !running) return;
    if (!inGrid(x, y)) return;
    S.cur = { x, y };
    const cx = (x + .5) * CELL, cy = (y + .5) * CELL;
    const t = towerAt(x, y);
    if (t) { // つよくする
      const def = TOWER[t.kind];
      if (t.lv >= 2) { addFx(cx, cy, 'MAX', '#ffd23f'); sfx.nope(); return; }
      const cost = def.up[t.lv];
      if (S.snow < cost) { addFx(cx, cy, '❄️' + cost + 'ひつよう', '#ff9a9a', 12); sfx.nope(); return; }
      S.snow -= cost; t.lv++; t.anim = 0.3;
      addFx(cx, cy - 10, 'Lv' + (t.lv + 1) + '!', '#ffd23f', 16);
      sfx.up(); updateHud(); return;
    }
    if (isGoal(x, y)) return;
    const onPath = isPathCell.has(x + ',' + y);
    if (!onPath && S.tool > 0) { // たてる
      const kind = S.tool === 1 ? 'snowman' : 'cloud';
      const cost = TOWER[kind].cost;
      if (S.snow < cost) { addFx(cx, cy, '❄️' + cost + 'ひつよう', '#ff9a9a', 12); sfx.nope(); return; }
      S.snow -= cost;
      const got = S.depth[y][x];
      S.depth[y][x] = 0;
      S.snow += got;
      S.towers.push({ kind, x, y, lv: 0, cd: 0.3, anim: 0.3 });
      addFx(cx, cy - 10, TOWER[kind].emo + ' -' + cost, '#fff', 14);
      sfx.build(); updateHud(); return;
    }
    // すくう
    if (S.depth[y][x] > 0) {
      S.depth[y][x]--;
      S.snow++;
      addFx(cx, cy - 6, '+❄️', '#ffffff', 14);
      sfx.scoop(); updateHud();
    } else {
      addFx(cx, cy, 'ゆきがない', '#c9d9ee', 11);
    }
  }

  function setTool(i) {
    if (!S) return;
    S.tool = i;
    toolBtns.forEach((b, j) => b.classList.toggle('on', j === i));
  }

  function canvasCell(ev) {
    const r = canvas.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    return { x: Math.floor(x / CELL), y: Math.floor(y / CELL) };
  }
  canvas.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    const c = canvasCell(ev);
    act(c.x, c.y);
  });
  canvas.addEventListener('pointermove', ev => {
    if (!S || ev.pointerType !== 'mouse') return;
    const c = canvasCell(ev);
    if (inGrid(c.x, c.y)) S.cur = c;
  });
  toolBtns.forEach((b, i) => b.addEventListener('click', () => setTool(i)));
  waveBtn.addEventListener('click', () => { if (running) startWave(); });

  window.addEventListener('keydown', ev => {
    if (!running || !S) return;
    const k = ev.key;
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] }[k];
    if (mv) {
      ev.preventDefault();
      S.cur = { x: Math.max(0, Math.min(COLS - 1, S.cur.x + mv[0])), y: Math.max(0, Math.min(ROWS - 1, S.cur.y + mv[1])) };
    } else if (k === ' ' || k === 'Enter') { ev.preventDefault(); act(S.cur.x, S.cur.y); }
    else if (k === '1' || k === '2' || k === '3') setTool(+k - 1);
    else if (k === 'n' || k === 'N') startWave();
  });

  // ===== HUD =====
  function updateHud() {
    hudWave.textContent = 'ウェーブ ' + S.wave + '/' + MAX_WAVE;
    hudHp.textContent = '🏠 ' + S.hp;
    hudSnow.textContent = '❄️ ' + S.snow;
    hudScore.textContent = S.score + 'てん';
  }
  function updateWaveBtn() {
    if (!S) return;
    if (S.phase === 'build') {
      waveBtn.disabled = false;
      waveIc.textContent = S.wave === 0 ? '▶' : '⏩';
      waveSub.textContent = S.wave === 0 ? 'スタート' : 'はやく ' + Math.ceil(S.countdown);
    } else {
      waveBtn.disabled = true;
      waveIc.textContent = '⚔️';
      waveSub.textContent = 'のこり ' + (S.spawnQ.length + S.enemies.length);
    }
  }

  // ===== 描画 =====
  function drawKamakura(cx, cy) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#9cb8d6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy + 14, 24, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    // ブロックの線
    ctx.beginPath(); ctx.arc(cx, cy + 14, 16, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath(); ctx.arc(cx, cy + 14, 8, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,90,.8)';
    ctx.beginPath(); ctx.arc(cx, cy + 14, 4, Math.PI, 0); ctx.closePath(); ctx.fill();
    // HP
    const r = S.hp / S.maxHp;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(cx - 20, cy - 20, 40, 6);
    ctx.fillStyle = r > 0.5 ? '#4cd17a' : r > 0.25 ? '#f6c344' : '#ff5a5a';
    ctx.fillRect(cx - 20, cy - 20, 40 * r, 6);
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (S.shake) ctx.translate((Math.random() - .5) * 8 * S.shake, (Math.random() - .5) * 8 * S.shake);
    ctx.fillStyle = '#cfe3f5'; ctx.fillRect(-10, -10, W + 20, H + 20);

    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const px = x * CELL, py = y * CELL, d = S.depth[y][x];
      const onPath = isPathCell.has(x + ',' + y);
      if (onPath) {
        ctx.fillStyle = '#5d7391';
        ctx.fillRect(px, py, CELL, CELL);
        if (d > 0) {
          ctx.fillStyle = ['', 'rgba(205,228,250,.45)', 'rgba(215,235,255,.7)', 'rgba(240,248,255,.92)'][d];
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
        }
        // 段数のつぶ
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i < d ? '#2a6fb8' : 'rgba(255,255,255,.25)';
          ctx.beginPath(); ctx.arc(px + 9 + i * 7, py + CELL - 7, 2.6, 0, 7); ctx.fill();
        }
      } else {
        ctx.fillStyle = (x + y) % 2 ? '#e3eefa' : '#d9e7f6';
        ctx.fillRect(px, py, CELL, CELL);
        if (d > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.ellipse(px + CELL / 2, py + CELL - 12, 15, 8, 0, Math.PI, 0); ctx.fill();
          ctx.beginPath(); ctx.ellipse(px + CELL / 2 - 4, py + CELL - 15, 7, 5, 0, 0, 7); ctx.fill();
        }
      }
    }
    // 出現口
    ctx.fillStyle = '#ff7a59'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('▶', 2, 1.5 * CELL);

    drawKamakura((GOAL[0] + .5) * CELL, (GOAL[1] + .5) * CELL);

    // カーソルと射程
    const c = S.cur;
    if (c && inGrid(c.x, c.y)) {
      const t = towerAt(c.x, c.y);
      let range = 0;
      if (t) range = TOWER[t.kind].lv[t.lv].range;
      else if (S.tool > 0 && !isPathCell.has(c.x + ',' + c.y)) range = TOWER[S.tool === 1 ? 'snowman' : 'cloud'].lv[0].range;
      if (range) {
        ctx.fillStyle = 'rgba(42,111,184,.13)'; ctx.strokeStyle = 'rgba(42,111,184,.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc((c.x + .5) * CELL, (c.y + .5) * CELL, range * CELL, 0, 7); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
      ctx.strokeRect(c.x * CELL + 2, c.y * CELL + 2, CELL - 4, CELL - 4);
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // タワー
    for (const t of S.towers) {
      const cx = (t.x + .5) * CELL, cy = (t.y + .5) * CELL;
      const s = 1 + (t.anim || 0) * 0.6;
      ctx.fillStyle = t.kind === 'snowman' ? 'rgba(70,120,190,.35)' : 'rgba(120,90,190,.3)';
      ctx.beginPath(); ctx.arc(cx, cy, 19, 0, 7); ctx.fill();
      ctx.font = Math.round(28 * s) + 'px sans-serif';
      ctx.fillText(TOWER[t.kind].emo, cx, cy - 2);
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#1c1c28';
      ctx.fillText('★'.repeat(t.lv + 1), cx, cy + 17);
    }
    // てき
    for (const e of S.enemies) {
      const p = enemyPos(e), d = ENEMY[e.type];
      const bob = Math.sin(S.time * 8 + e.wob) * 2;
      ctx.globalAlpha = e.flash ? 0.5 : 1;
      ctx.font = (d.r * 1.8) + 'px sans-serif';
      ctx.fillText(d.emo, p.x, p.y + bob);
      ctx.globalAlpha = 1;
      if (e.slow) {
        ctx.font = 'bold 9px sans-serif'; ctx.fillStyle = '#2a6fb8';
        ctx.fillText('❄'.repeat(e.slow), p.x, p.y + d.r + 4);
      }
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(p.x - 14, p.y - d.r - 6, 28, 4);
      ctx.fillStyle = '#ff6b4a'; ctx.fillRect(p.x - 14, p.y - d.r - 6, 28 * Math.max(0, e.hp / e.maxHp), 4);
    }
    // ゆきだま
    for (const s of S.shots) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#8fb3d9'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(s.x, s.y, 4 + s.big, 0, 7); ctx.fill(); ctx.stroke();
    }
    // 雪・湯気
    for (const f of S.flakes) {
      if (f.steam) { ctx.fillStyle = 'rgba(255,255,255,' + (0.7 - f.t) + ')'; ctx.beginPath(); ctx.arc(f.x, f.y, 3 + f.t * 8, 0, 7); ctx.fill(); }
      else { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(f.x, f.y, 1.8, 0, 7); ctx.fill(); }
    }
    // エフェクト
    for (const f of S.fx) {
      const a = 1 - f.t / f.life;
      if (f.ring) {
        ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(f.x, f.y, 6 + f.t * 30, 0, 7); ctx.stroke();
        continue;
      }
      ctx.globalAlpha = a;
      ctx.font = 'bold ' + f.size + 'px sans-serif';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,30,60,.8)';
      ctx.strokeText(f.text, f.x, f.y - f.t * 26);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - f.t * 26);
      ctx.globalAlpha = 1;
    }
    // 準備中の表示
    if (S.phase === 'build') {
      ctx.fillStyle = 'rgba(20,40,80,.75)';
      ctx.fillRect(W / 2 - 110, 4, 220, 24);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif';
      ctx.fillText(S.wave === 0 ? 'じゅんび中:▶スタートでウェーブ1' : 'つぎのウェーブまで ' + Math.ceil(S.countdown) + 'びょう', W / 2, 16);
    }
    ctx.restore();
  }

  // ===== ループ =====
  function loop(ts) {
    if (!running) return;
    const dt = Math.min(0.05, (ts - lastT) / 1000 || 0);
    lastT = ts;
    update(dt);
    if (!running) { draw(); return; }
    draw();
    updateWaveBtn();
    requestAnimationFrame(loop);
  }

  function startGame() {
    initAudio();
    S = newState();
    setTool(0);
    intro.classList.add('hidden');
    result.classList.add('hidden');
    updateHud(); updateWaveBtn();
    running = true;
    lastT = performance.now();
    requestAnimationFrame(loop);
  }

  function endGame(win) {
    if (S.over) return;
    S.over = true;
    running = false;
    let final = S.score;
    if (win) final += S.hp * 100 + S.snow * 2;
    S.score = final;
    updateHud();
    let best = 0;
    try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) {}
    const isBest = final > best;
    if (isBest) { try { localStorage.setItem(BEST_KEY, String(final)); } catch (e) {} best = final; }
    $('resTitle').textContent = win ? '🎉 かまくらをまもりきった!' : '💧 かまくらがとけちゃった…';
    $('resScore').textContent = final + 'てん';
    let rank;
    if (win) rank = S.hp >= 10 ? '🏆 ノーダメージ!ゆきの守護神' : S.hp >= 6 ? '🥇 たよれるゆきだるま隊長' : '🥈 ぎりぎりセーフ!';
    else rank = S.wave >= 7 ? '🥉 あとすこし!ボスはもうすぐ' : S.wave >= 4 ? '⛄ いいかんじ!ゆきだるまをふやそう' : '❄️ みちのゆきを のこしてみよう';
    $('resRank').textContent = rank;
    $('resInfo').textContent = 'ウェーブ ' + S.wave + '/' + MAX_WAVE + '・けした🔥 ' + S.kills + '・のこり🏠 ' + S.hp;
    $('resBest').textContent = isBest ? '✨ じこベスト こうしん!' : 'じこベスト: ' + best + 'てん';
    setTimeout(() => result.classList.remove('hidden'), 500);
    win ? sfx.win() : sfx.lose();
  }

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);

  // 初期表示用の背景
  S = newState();
  draw();
  updateHud();
  updateWaveBtn();

  // テスト用フック
  window.__kd = { get S() { return S; }, act, setTool, startWave, update };
})();
