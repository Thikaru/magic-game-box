(() => {
  'use strict';
  const N = 9, CELL = 40, BAR_H = 64;
  const W = N * CELL, H = N * CELL + BAR_H;
  const cv = document.getElementById('game');
  const cx = cv.getContext('2d');
  cv.width = W; cv.height = H;
  const $ = (id) => document.getElementById(id);

  const FLOORS = [
    { bpm: 92, trees: 8, enemies: ['p', 'p', 's'], key: 0 },
    { bpm: 100, trees: 10, enemies: ['p', 's', 's', 'm'], key: 2 },
    { bpm: 108, trees: 11, enemies: ['p', 'p', 's', 'm', 'm'], key: 5 },
    { bpm: 116, trees: 12, enemies: ['s', 's', 'm', 'm', 'b'], key: 7 }
  ];
  const ETYPES = {
    p: { emoji: '🐧', hp: 1, period: 2, ai: 'chase', pts: 10 },
    s: { emoji: '❄️', hp: 1, period: 1, ai: 'wander', pts: 15 },
    m: { emoji: '⛄', hp: 2, period: 2, ai: 'chase', pts: 25 },
    b: { emoji: '🐻‍❄️', hp: 3, period: 2, ai: 'chase', pts: 50 }
  };
  const COUNT_IN = 4;
  const START = { x: 4, y: 8 };
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // ---------- state ----------
  let state = 'intro'; // intro | play | upgrade | over
  let floorIdx = 0;
  let pl, walls, stairs, gifts, enemies, texts;
  let actx = null, master = null, noiseBuf = null;
  let startT = 0, spb = 0.6, nextResolve = 0, movedBeat = -1, nextSched = 0;
  let hurtFlash = 0, missFlash = 0;

  function newPlayer() {
    return { x: START.x, y: START.y, hp: 3, maxHp: 3, atk: 1, win: 0.13, shield: 0, combo: 0, maxCombo: 0, score: 0, gifts: 0, kills: 0, perfect: 0 };
  }

  // ---------- audio ----------
  function initAudio() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      master = actx.createGain();
      master.gain.value = 0.5;
      master.connect(actx.destination);
      noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.3, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
  }
  function tone(freq, t, dur, type, vol, slideTo) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t, dur, vol, hp) {
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp || 6000;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.02);
  }
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // original 16-beat loop (C major pentatonic), 4 bars
  const MELODY = [0, 4, 7, 9, 7, 4, 2, null, 0, 4, 7, 12, 9, 7, 4, null];
  const ROOTS = [0, -3, 5, 7];
  function scheduleBeat(n) {
    const t = beatTime(n);
    if (n < COUNT_IN) { tone(n === COUNT_IN - 1 ? 1568 : 1046, t, 0.08, 'square', 0.12); return; }
    const k = FLOORS[floorIdx].key;
    const m = n - COUNT_IN;
    tone(150, t, 0.16, 'sine', 0.9, 45); // kick
    noise(t + spb / 2, 0.05, 0.12); // off-beat hihat
    const root = 48 + k + ROOTS[Math.floor(m / 4) % 4];
    if (m % 2 === 0) tone(midi(root), t, spb * 0.9, 'triangle', 0.28);
    const note = MELODY[m % 16];
    if (note !== null) tone(midi(72 + k + note), t, spb * 0.7, 'square', 0.05);
  }
  function sfx(kind) {
    if (!actx) return;
    const t = actx.currentTime + 0.005;
    if (kind === 'hit') { tone(660, t, 0.08, 'square', 0.12, 330); noise(t, 0.06, 0.15, 2000); }
    else if (kind === 'kill') { tone(880, t, 0.07, 'square', 0.1); tone(1320, t + 0.07, 0.1, 'square', 0.1); }
    else if (kind === 'gift') { tone(1046, t, 0.08, 'triangle', 0.25); tone(1318, t + 0.07, 0.08, 'triangle', 0.25); tone(1568, t + 0.14, 0.14, 'triangle', 0.25); }
    else if (kind === 'hurt') { tone(300, t, 0.25, 'sawtooth', 0.18, 90); }
    else if (kind === 'miss') { noise(t, 0.12, 0.25, 300); }
    else if (kind === 'stairs') { [0, 4, 7, 12].forEach((s, i) => tone(midi(72 + s), t + i * 0.08, 0.16, 'triangle', 0.25)); }
    else if (kind === 'shield') { tone(1200, t, 0.18, 'sine', 0.2, 600); }
    else if (kind === 'bump') { tone(120, t, 0.06, 'sine', 0.25); }
  }

  // ---------- timing ----------
  const now = () => actx.currentTime;
  const beatTime = (n) => startT + n * spb;
  const winSec = () => Math.min(pl.win, spb * 0.42);

  // ---------- floor ----------
  const key = (x, y) => y * N + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const rnd = (n) => Math.floor(Math.random() * n);
  function genFloor() {
    const F = FLOORS[floorIdx];
    for (let tries = 0; tries < 200; tries++) {
      walls = new Array(N * N).fill(false);
      let placed = 0;
      while (placed < F.trees) {
        const x = rnd(N), y = rnd(N);
        if (walls[key(x, y)] || (Math.abs(x - START.x) + Math.abs(y - START.y) <= 1)) continue;
        walls[key(x, y)] = true; placed++;
      }
      const dist = bfs(START.x, START.y);
      const free = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!walls[key(x, y)]) free.push({ x, y, d: dist[key(x, y)] });
      if (free.some((c) => c.d < 0)) continue;
      const far = free.filter((c) => c.d >= 7);
      if (!far.length) continue;
      const used = new Set([key(START.x, START.y)]);
      const pick = (list) => {
        const l = list.filter((c) => !used.has(key(c.x, c.y)));
        if (!l.length) return null;
        const c = l[rnd(l.length)]; used.add(key(c.x, c.y)); return { x: c.x, y: c.y };
      };
      stairs = pick(far);
      gifts = [];
      for (let i = 0; i < 3; i++) gifts.push(pick(free.filter((c) => c.d >= 3)));
      enemies = [];
      for (const t of F.enemies) {
        const c = pick(free.filter((c2) => c2.d >= 4));
        if (!c) break;
        const T = ETYPES[t];
        enemies.push({ x: c.x, y: c.y, t, hp: T.hp, maxHp: T.hp, period: T.period, phase: rnd(T.period), hitT: 0 });
      }
      if (gifts.some((g) => !g) || enemies.length < F.enemies.length) continue;
      return;
    }
  }
  function bfs(sx, sy) {
    const d = new Array(N * N).fill(-1);
    const q = [[sx, sy]]; d[key(sx, sy)] = 0;
    while (q.length) {
      const [x, y] = q.shift();
      for (const k in DIRS) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (inside(nx, ny) && !walls[key(nx, ny)] && d[key(nx, ny)] < 0) { d[key(nx, ny)] = d[key(x, y)] + 1; q.push([nx, ny]); }
      }
    }
    return d;
  }
  const enemyAt = (x, y) => enemies.find((e) => e.x === x && e.y === y);

  function startFloor() {
    genFloor();
    pl.x = START.x; pl.y = START.y; pl.gifts = 0;
    texts = [];
    spb = 60 / FLOORS[floorIdx].bpm;
    startT = actx.currentTime + 0.4;
    nextResolve = 0; nextSched = 0; movedBeat = -1;
    state = 'play';
    updateHud();
  }

  function resetGame() {
    pl = newPlayer();
    floorIdx = 0;
    hurtFlash = 0; missFlash = 0;
    startFloor();
  }

  // ---------- rules ----------
  const mult = () => Math.min(4, 1 + Math.floor(pl.combo / 10));
  function addText(x, y, s, color) { texts.push({ x, y, s, color: color || '#fff', t0: performance.now() }); }

  function input(dir) {
    if (state !== 'play') return;
    const t = now();
    const n = Math.round((t - startT) / spb);
    if (n === movedBeat) return; // double press in the same window: ignore
    const diff = t - beatTime(n);
    if (n < COUNT_IN) { addText(pl.x, pl.y, 'まだだよ', '#9fb3d6'); return; }
    if (n < nextResolve || Math.abs(diff) > winSec()) {
      addText(pl.x, pl.y, 'ずれた!', '#ff7b7b');
      pl.combo = 0; missFlash = performance.now(); sfx('miss');
      updateHud();
      return;
    }
    movedBeat = n;
    pl.combo++; pl.maxCombo = Math.max(pl.maxCombo, pl.combo);
    if (Math.abs(diff) < winSec() * 0.4) pl.perfect++;
    doMove(dir);
    updateHud();
  }

  function doMove(dir) {
    const [dx, dy] = DIRS[dir];
    const tx = pl.x + dx, ty = pl.y + dy;
    if (!inside(tx, ty) || walls[key(tx, ty)]) { sfx('bump'); return; }
    const e = enemyAt(tx, ty);
    if (e) {
      e.hp -= pl.atk; e.hitT = performance.now();
      if (e.hp <= 0) {
        enemies = enemies.filter((o) => o !== e);
        const pts = ETYPES[e.t].pts * mult();
        pl.score += pts; pl.kills++;
        addText(tx, ty, '+' + pts, '#ffd23f'); sfx('kill');
      } else { sfx('hit'); addText(tx, ty, 'ポカッ', '#fff'); }
      return;
    }
    pl.x = tx; pl.y = ty;
    const gi = gifts.findIndex((g) => g.x === tx && g.y === ty);
    if (gi >= 0) {
      gifts.splice(gi, 1); pl.gifts++;
      const pts = 50 * mult(); pl.score += pts;
      addText(tx, ty, '🎁+' + pts, '#7fffb0'); sfx('gift');
    }
    if (tx === stairs.x && ty === stairs.y) {
      if (pl.gifts >= 3) floorClear();
      else addText(tx, ty, '🎁があと' + (3 - pl.gifts) + 'こ', '#9fe3ff');
    }
  }

  function resolveBeat(n) {
    if (n < COUNT_IN) return;
    if (movedBeat !== n && pl.combo > 0) { pl.combo = 0; addText(pl.x, pl.y, 'リズムがとぎれた', '#9fb3d6'); updateHud(); }
    if (n === COUNT_IN) return; // first real beat: give the player a free step
    for (const e of enemies.slice()) {
      if ((n + e.phase) % e.period !== 0) continue;
      enemyAct(e);
      if (state !== 'play') return;
    }
  }
  function enemyAct(e) {
    const T = ETYPES[e.t];
    let opts;
    if (T.ai === 'chase') {
      const dx = pl.x - e.x, dy = pl.y - e.y;
      const hx = [Math.sign(dx), 0], vy = [0, Math.sign(dy)];
      opts = Math.abs(dx) >= Math.abs(dy) ? [hx, vy] : [vy, hx];
      opts = opts.filter((o) => o[0] || o[1]);
    } else {
      const adj = Math.abs(pl.x - e.x) + Math.abs(pl.y - e.y) === 1;
      if (adj) opts = [[Math.sign(pl.x - e.x), Math.sign(pl.y - e.y)]];
      else { if (Math.random() < 0.25) return; opts = Object.values(DIRS).sort(() => Math.random() - 0.5); }
    }
    for (const [dx, dy] of opts) {
      const tx = e.x + dx, ty = e.y + dy;
      if (tx === pl.x && ty === pl.y) { hurtPlayer(e); return; }
      if (!inside(tx, ty) || walls[key(tx, ty)] || enemyAt(tx, ty)) continue;
      e.x = tx; e.y = ty; return;
    }
  }
  function hurtPlayer(e) {
    e.hitT = performance.now();
    if (pl.shield > 0) { pl.shield--; addText(pl.x, pl.y, '🛡️ガード!', '#9fe3ff'); sfx('shield'); updateHud(); return; }
    pl.hp--; hurtFlash = performance.now(); sfx('hurt');
    addText(pl.x, pl.y, 'いたっ!', '#ff7b7b');
    updateHud();
    if (pl.hp <= 0) gameOver(false);
  }

  // ---------- floor end / upgrades ----------
  const UPGRADES = [
    { id: 'heal', name: '❤️ ホットココア', desc: 'HPを2かいふく', ok: () => pl.hp < pl.maxHp, apply: () => { pl.hp = Math.min(pl.maxHp, pl.hp + 2); } },
    { id: 'max', name: '💖 あったかマフラー', desc: 'さいだいHP+1(HPも1かいふく)', ok: () => pl.maxHp < 6, apply: () => { pl.maxHp++; pl.hp++; } },
    { id: 'win', name: '🎯 メトロノームぼうし', desc: 'ビートのはんていがゆるくなる', ok: () => pl.win < 0.21, apply: () => { pl.win += 0.04; } },
    { id: 'atk', name: '⚔️ つららのつるぎ', desc: 'こうげき力+1', ok: () => pl.atk < 3, apply: () => { pl.atk++; } },
    { id: 'shield', name: '🛡️ ゆきのバリア', desc: 'つぎにうけるダメージを1回ふせぐ(かさねがけOK)', ok: () => true, apply: () => { pl.shield++; } },
    { id: 'coin', name: '💰 ちょきんばこ', desc: 'すぐに 150てん もらえる', ok: () => true, apply: () => { pl.score += 150; } }
  ];
  function floorClear() {
    const bonus = 100 * (floorIdx + 1) + pl.hp * 20;
    pl.score += bonus;
    sfx('stairs');
    updateHud();
    if (floorIdx >= FLOORS.length - 1) { gameOver(true); return; }
    state = 'upgrade';
    $('upTitle').textContent = 'B' + (floorIdx + 1) + 'F クリア!';
    $('upInfo').textContent = 'クリアボーナス +' + bonus + 'てん(のこりHP×20こみ)';
    const pool = UPGRADES.filter((u) => u.ok()).sort(() => Math.random() - 0.5).slice(0, 3);
    const box = $('choices'); box.innerHTML = '';
    pool.forEach((u, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'choice';
      b.innerHTML = (i + 1) + '. ' + u.name + '<small>' + u.desc + '</small>';
      b.addEventListener('click', () => chooseUpgrade(u));
      box.appendChild(b);
    });
    upgradeChoices = pool;
    $('upgrade').classList.remove('hidden');
  }
  let upgradeChoices = [];
  function chooseUpgrade(u) {
    if (state !== 'upgrade') return;
    initAudio();
    u.apply();
    $('upgrade').classList.add('hidden');
    floorIdx++;
    startFloor();
  }

  function gameOver(win) {
    state = 'over';
    let best = 0;
    try { best = +localStorage.getItem('beat-snow-dungeon-best') || 0; } catch (e) { /* ignore */ }
    const isBest = pl.score > best;
    if (isBest) { best = pl.score; try { localStorage.setItem('beat-snow-dungeon-best', String(best)); } catch (e) { /* ignore */ } }
    setTimeout(() => {
      $('resTitle').textContent = win ? '🎉 ダンジョンせいは!' : '💫 ゲームオーバー(B' + (floorIdx + 1) + 'F)';
      $('resScore').textContent = pl.score + 'てん';
      $('resInfo').innerHTML = '🎁 あつめた数:' + (floorIdx * 3 + pl.gifts) + ' / ⚔️ たおしたてき:' + pl.kills +
        '<br>🔥 さいだいコンボ:' + pl.maxCombo + ' / 🎯 ピッタリ:' + pl.perfect;
      $('resBest').textContent = isBest ? '🏆 ハイスコアこうしん!' : 'ハイスコア:' + best + 'てん';
      $('result').classList.remove('hidden');
    }, win ? 500 : 700);
  }

  // ---------- HUD ----------
  function updateHud() {
    $('hudFloor').textContent = 'B' + (floorIdx + 1) + 'F';
    $('hudHp').textContent = '❤️'.repeat(Math.max(0, pl.hp)) + '🤍'.repeat(Math.max(0, pl.maxHp - pl.hp)) + (pl.shield ? '🛡️' + pl.shield : '');
    $('hudGift').textContent = '🎁 ' + pl.gifts + '/3';
    $('hudCombo').textContent = 'コンボ ' + pl.combo + (mult() > 1 ? ' ×' + mult() : '');
    $('hudScore').textContent = pl.score + 'てん';
  }

  // ---------- drawing ----------
  function emoji(s, x, y, size) {
    cx.font = size + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillStyle = '#000';
    cx.fillText(s, x, y);
  }
  function draw() {
    const t = actx ? now() : 0;
    const playing = pl && (state === 'play' || state === 'over' || state === 'upgrade');
    let phase = 1, pulse = 0;
    if (playing && actx) {
      const b = (t - startT) / spb;
      phase = b - Math.floor(b);
      pulse = b >= 0 ? Math.max(0, 1 - phase * 4) : 0;
    }
    // floor
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      cx.fillStyle = (x + y) % 2 ? '#dfeeff' : '#c9e0fb';
      cx.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
    if (pulse > 0) { cx.fillStyle = 'rgba(127,212,255,' + (0.18 * pulse) + ')'; cx.fillRect(0, 0, W, N * CELL); }
    if (!pl || !walls) { drawBar(t, 0); return; }
    const sc = 1 + 0.12 * pulse;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (walls[key(x, y)]) emoji('🌲', x * CELL + 20, y * CELL + 21, 30);
    // stairs
    const open = pl.gifts >= 3;
    cx.fillStyle = open ? 'rgba(255,210,63,' + (0.45 + 0.3 * pulse) + ')' : 'rgba(40,60,100,.35)';
    cx.fillRect(stairs.x * CELL + 2, stairs.y * CELL + 2, CELL - 4, CELL - 4);
    emoji('🪜', stairs.x * CELL + 20, stairs.y * CELL + 21, 26);
    if (!open) emoji('🔒', stairs.x * CELL + 31, stairs.y * CELL + 30, 13);
    for (const g of gifts) emoji('🎁', g.x * CELL + 20, g.y * CELL + 21, 24 * sc);
    // enemies
    const pnow = performance.now();
    for (const e of enemies) {
      const ex = e.x * CELL + 20, ey = e.y * CELL + 21;
      const shake = pnow - e.hitT < 180 ? (Math.random() - 0.5) * 5 : 0;
      cx.fillStyle = 'rgba(30,50,100,.55)';
      cx.beginPath(); cx.arc(ex, ey, 16, 0, Math.PI * 2); cx.fill();
      emoji(ETYPES[e.t].emoji, ex + shake, ey, 27 * sc);
      if (e.maxHp > 1) {
        for (let i = 0; i < e.maxHp; i++) {
          cx.fillStyle = i < e.hp ? '#e8414f' : 'rgba(0,0,0,.25)';
          cx.fillRect(e.x * CELL + 6 + i * 10, e.y * CELL + 35, 8, 3);
        }
      }
      if (state === 'play' && nextResolve > COUNT_IN && (nextResolve + e.phase) % e.period === 0) {
        cx.fillStyle = '#e8414f';
        cx.beginPath(); cx.arc(e.x * CELL + 33, e.y * CELL + 7, 7, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = '#fff'; cx.font = 'bold 11px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText('!', e.x * CELL + 33, e.y * CELL + 8);
      }
    }
    // player
    const hurt = pnow - hurtFlash < 400;
    if (!(hurt && Math.floor(pnow / 70) % 2)) emoji('🎅', pl.x * CELL + 20, pl.y * CELL + 21, 28 * sc);
    if (pl.shield > 0) {
      cx.strokeStyle = 'rgba(127,212,255,.8)'; cx.lineWidth = 2;
      cx.beginPath(); cx.arc(pl.x * CELL + 20, pl.y * CELL + 20, 18, 0, Math.PI * 2); cx.stroke();
    }
    // texts
    texts = texts.filter((o) => pnow - o.t0 < 800);
    for (const o of texts) {
      const k = (pnow - o.t0) / 800;
      cx.globalAlpha = 1 - k;
      cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      const tx = Math.min(W - 40, Math.max(40, o.x * CELL + 20)), ty = o.y * CELL + 4 - k * 18;
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.7)'; cx.strokeText(o.s, tx, Math.max(10, ty));
      cx.fillStyle = o.color; cx.fillText(o.s, tx, Math.max(10, ty));
      cx.globalAlpha = 1;
    }
    if (hurt) { cx.fillStyle = 'rgba(232,65,79,' + (0.3 * (1 - (pnow - hurtFlash) / 400)) + ')'; cx.fillRect(0, 0, W, N * CELL); }
    // count-in
    if (state === 'play' && actx) {
      const n = Math.floor((t - startT) / spb);
      if (n < COUNT_IN) {
        const label = n < 0 ? 'B' + (floorIdx + 1) + 'F' : (n < COUNT_IN - 1 ? String(COUNT_IN - 1 - n) : 'GO!');
        cx.fillStyle = 'rgba(10,20,45,.55)'; cx.fillRect(0, N * CELL / 2 - 34, W, 68);
        cx.fillStyle = '#ffd23f'; cx.font = 'bold 40px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText(label, W / 2, N * CELL / 2);
      }
    }
    drawBar(t, pulse);
  }
  function drawBar(t, pulse) {
    const y0 = N * CELL, cy = y0 + BAR_H / 2;
    cx.fillStyle = '#0e1a33'; cx.fillRect(0, y0, W, BAR_H);
    const PX = 70; // pixels per beat
    if (pl && actx && state === 'play') {
      const w = winSec() / spb * PX;
      const missing = performance.now() - missFlash < 250;
      cx.fillStyle = missing ? 'rgba(232,65,79,.35)' : 'rgba(127,212,255,.18)';
      cx.fillRect(W / 2 - w, y0 + 8, w * 2, BAR_H - 16);
      const first = Math.max(0, Math.floor((t - startT) / spb) - 1);
      for (let n = first; n < first + 6; n++) {
        const off = (beatTime(n) - t) / spb * PX;
        if (off < -w - 4) continue;
        const a = Math.max(0.15, 1 - Math.abs(off) / (PX * 3));
        cx.fillStyle = n < COUNT_IN ? 'rgba(255,255,255,' + a + ')' : 'rgba(127,212,255,' + a + ')';
        const done = n === movedBeat;
        if (done) cx.fillStyle = 'rgba(127,255,176,' + a + ')';
        cx.fillRect(W / 2 - off - 3, y0 + 12, 6, BAR_H - 24);
        cx.fillRect(W / 2 + off - 3, y0 + 12, 6, BAR_H - 24);
      }
    }
    emoji('❤️', W / 2, cy + 1, 28 * (1 + 0.25 * pulse));
  }

  function loop() {
    if (state === 'play' && actx) {
      const t = now();
      while (nextSched * spb + startT < t + 0.2) { scheduleBeat(nextSched); nextSched++; }
      while (state === 'play' && t > beatTime(nextResolve) + winSec()) { resolveBeat(nextResolve); nextResolve++; }
    }
    draw();
    requestAnimationFrame(loop);
  }

  // ---------- input ----------
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
  document.addEventListener('keydown', (ev) => {
    const d = KEYMAP[ev.key];
    if (d) { ev.preventDefault(); if (!ev.repeat) input(d); return; }
    if (ev.key === 'Enter' || ev.key === ' ') {
      if (state === 'intro') { ev.preventDefault(); $('startBtn').click(); }
      else if (state === 'over' && !$('result').classList.contains('hidden')) { ev.preventDefault(); $('retryBtn').click(); }
    }
    if (state === 'upgrade' && /^[123]$/.test(ev.key)) {
      const u = upgradeChoices[+ev.key - 1];
      if (u) chooseUpgrade(u);
    }
  });
  cv.addEventListener('pointerdown', (ev) => {
    if (state !== 'play') return;
    ev.preventDefault();
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    const dx = x - (pl.x * CELL + 20), dy = Math.min(y, N * CELL) - (pl.y * CELL + 20);
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
  document.querySelectorAll('#pad button').forEach((b) => {
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120);
      input(b.dataset.d);
    });
  });
  const pad = $('pad');
  let padOn = false;
  try { padOn = window.matchMedia('(pointer: coarse)').matches; } catch (e) { padOn = false; }
  const setPad = (on) => { padOn = on; pad.classList.toggle('hidden', !on); };
  setPad(padOn);
  $('padToggle').addEventListener('click', () => setPad(!padOn));

  $('startBtn').addEventListener('click', () => {
    initAudio();
    $('intro').classList.add('hidden');
    resetGame();
  });
  $('retryBtn').addEventListener('click', () => {
    initAudio();
    $('result').classList.add('hidden');
    resetGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (!actx) return;
    if (document.hidden) actx.suspend();
    else actx.resume();
  });

  requestAnimationFrame(loop);
})();
