(() => {
  'use strict';

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const $ = (id) => document.getElementById(id);
  const intro = $('intro'), result = $('result');
  const hudStage = $('hudStage'), hudLeft = $('hudLeft'), hudLife = $('hudLife'), hudScore = $('hudScore');
  const msgEl = $('msg');

  // ===== 色(色+マークで色覚にもやさしく) =====
  const COLORS = [
    { fill: '#e53935', mark: '●', name: 'あか' },
    { fill: '#1e88e5', mark: '▲', name: 'あお' },
    { fill: '#43a047', mark: '■', name: 'みどり' },
    { fill: '#fbc02d', mark: '★', name: 'きいろ' },
    { fill: '#fb8c00', mark: '♥', name: 'オレンジ' },
    { fill: '#00acc1', mark: '◆', name: 'みずいろ' },
  ];

  const STATION_Y = 486;
  const ENTRY = { x: 180, y: -30 };

  // ===== 線路レイアウト =====
  // sw: ポイント(kids=[左,右])、st: 駅(c=色番号)
  function layout4() {
    return [
      { t: 'sw', x: 180, y: 140, kids: [1, 2] },
      { t: 'sw', x: 95, y: 280, kids: [3, 4] },
      { t: 'sw', x: 265, y: 280, kids: [5, 6] },
      { t: 'st', x: 48, y: STATION_Y, c: 0 },
      { t: 'st', x: 140, y: STATION_Y, c: 1 },
      { t: 'st', x: 220, y: STATION_Y, c: 2 },
      { t: 'st', x: 312, y: STATION_Y, c: 3 },
    ];
  }
  function layout6() {
    return [
      { t: 'sw', x: 180, y: 115, kids: [1, 2] },    // 0
      { t: 'sw', x: 105, y: 215, kids: [3, 4] },    // 1
      { t: 'sw', x: 255, y: 215, kids: [5, 6] },    // 2
      { t: 'sw', x: 62, y: 335, kids: [7, 8] },     // 3
      { t: 'st', x: 150, y: STATION_Y, c: 2 },      // 4
      { t: 'st', x: 210, y: STATION_Y, c: 3 },      // 5
      { t: 'sw', x: 298, y: 335, kids: [9, 10] },   // 6
      { t: 'st', x: 32, y: STATION_Y, c: 0 },       // 7
      { t: 'st', x: 91, y: STATION_Y, c: 1 },       // 8
      { t: 'st', x: 269, y: STATION_Y, c: 4 },      // 9
      { t: 'st', x: 328, y: STATION_Y, c: 5 },      // 10
    ];
  }

  const STAGES = [
    { layout: layout4, flips: [], count: 10, interval: 3.3, speed: 72, colors: 4,
      intro: 'まずはふつうのポイントでれんしゅう!' },
    { layout: layout4, flips: [1, 2], count: 12, interval: 2.9, speed: 80, colors: 4,
      intro: '下の2つが🔄パタンポイントに!通るたびに向きがかわるよ' },
    { layout: layout6, flips: [0, 3, 6], count: 15, interval: 2.5, speed: 88, colors: 6,
      intro: '駅が6つに!いちばん上も🔄パタンポイントだ' },
  ];

  // ===== サウンド =====
  let actx = null;
  function initAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function beep(freq, dur, type = 'sine', vol = 0.08, delay = 0, slide = 0) {
    if (!actx) return;
    try {
      const t0 = actx.currentTime + delay;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* noop */ }
  }
  const sfx = {
    toggle: () => beep(520, 0.06, 'square', 0.05),
    flip: () => { beep(700, 0.05, 'triangle', 0.05); beep(460, 0.06, 'triangle', 0.05, 0.05); },
    ok: (combo) => { const b = 520 + Math.min(combo, 8) * 40; beep(b, 0.1, 'triangle', 0.08); beep(b * 1.5, 0.14, 'triangle', 0.07, 0.08); },
    ng: () => { beep(200, 0.3, 'sawtooth', 0.07, 0, -80); },
    whistle: () => { beep(880, 0.18, 'sine', 0.04); beep(990, 0.18, 'sine', 0.035, 0.02); },
    clear: () => { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.18, 'triangle', 0.08, i * 0.12)); },
    over: () => { [440, 349, 262].forEach((f, i) => beep(f, 0.25, 'sawtooth', 0.06, i * 0.18)); },
  };

  // ===== 状態 =====
  let nodes = [], switches = [], trains = [], popups = [], queue = [];
  let stageIdx = 0, lives = 3, score = 0, combo = 0, maxCombo = 0;
  let spawned = 0, finished = 0, okCount = 0, totalOk = 0, totalTrains = 0;
  let spawnTimer = 0, running = false, lastT = 0, bannerT = 0, bannerText = '';
  let stageDone = false;

  // ===== 経路ヘルパー =====
  function edgePts(a, b) {
    const bend = b.t === 'st' ? 46 : 26;
    return [[a.x, a.y], [a.x, a.y + 16], [b.x, b.y - bend], [b.x, b.y]];
  }
  function makePath(pts) {
    const segs = []; let len = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const l = Math.hypot(x2 - x1, y2 - y1);
      if (l > 0) { segs.push({ x1, y1, x2, y2, l, s: len }); len += l; }
    }
    return { pts, segs, len };
  }
  function pointAt(path, d) {
    for (const s of path.segs) {
      if (d <= s.s + s.l) {
        const k = (d - s.s) / s.l;
        return { x: s.x1 + (s.x2 - s.x1) * k, y: s.y1 + (s.y2 - s.y1) * k, a: Math.atan2(s.y2 - s.y1, s.x2 - s.x1) };
      }
    }
    const s = path.segs[path.segs.length - 1];
    return { x: s.x2, y: s.y2, a: Math.atan2(s.y2 - s.y1, s.x2 - s.x1) };
  }

  // ===== ステージ準備 =====
  function setupStage() {
    const st = STAGES[stageIdx];
    nodes = st.layout().map((n) => ({ ...n }));
    switches = [];
    nodes.forEach((n, i) => {
      if (n.t === 'sw') {
        n.dir = Math.random() < 0.5 ? 0 : 1;
        n.flip = st.flips.includes(i);
        n.key = switches.length + 1;
        n.pulse = 0;
        switches.push(n);
      } else {
        n.flash = 0; n.flashOk = true;
      }
    });
    // 列車の色の順番(同じ色が3連続にならない)
    queue = [];
    for (let i = 0; i < st.count; i++) {
      let c;
      do { c = Math.floor(Math.random() * st.colors); }
      while (i >= 2 && queue[i - 1] === c && queue[i - 2] === c);
      queue.push(c);
    }
    trains = []; popups = [];
    spawned = 0; finished = 0; okCount = 0;
    spawnTimer = 1.6;
    stageDone = false;
    bannerText = `ステージ${stageIdx + 1}:${st.intro}`;
    bannerT = 3.2;
    updateHud();
  }

  function spawnTrain() {
    const st = STAGES[stageIdx];
    const c = queue[spawned++];
    trains.push({
      c, to: 0, path: makePath([[ENTRY.x, ENTRY.y], [nodes[0].x, nodes[0].y]]),
      d: 0, speed: st.speed, done: false, fade: 0,
    });
    sfx.whistle();
    updateHud();
  }

  function toggleSwitch(n) {
    n.dir = 1 - n.dir;
    n.pulse = 0.25;
    sfx.toggle();
  }

  function arrive(tr) {
    const n = nodes[tr.to];
    if (n.t === 'sw') {
      const next = n.kids[n.dir];
      if (n.flip) { n.dir = 1 - n.dir; n.pulse = 0.35; sfx.flip(); }
      tr.to = next;
      tr.path = makePath(edgePts(n, nodes[next]));
      tr.d = 0;
      return;
    }
    // 駅に到着
    tr.done = true; tr.fade = 0.5;
    finished++;
    const ok = n.c === tr.c;
    n.flash = 0.6; n.flashOk = ok;
    if (ok) {
      combo++; maxCombo = Math.max(maxCombo, combo);
      okCount++; totalOk++;
      const pts = 100 + (combo - 1) * 20;
      score += pts;
      popups.push({ x: n.x, y: n.y - 50, text: combo > 1 ? `+${pts} ${combo}コンボ!` : `+${pts}`, col: '#1b5e20', t: 1 });
      sfx.ok(combo);
    } else {
      combo = 0;
      lives--;
      popups.push({ x: n.x, y: n.y - 50, text: 'ちがう駅!❤️-1', col: '#c62828', t: 1.1 });
      sfx.ng();
    }
    totalTrains++;
    updateHud();
  }

  // ===== 更新 =====
  function update(dt) {
    if (bannerT > 0) bannerT -= dt;
    switches.forEach((s) => { if (s.pulse > 0) s.pulse -= dt; });
    nodes.forEach((n) => { if (n.flash > 0) n.flash -= dt; });

    if (!stageDone) {
      const st = STAGES[stageIdx];
      if (spawned < st.count) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) { spawnTrain(); spawnTimer = st.interval; }
      }
      for (const tr of trains) {
        if (tr.done) continue;
        tr.d += tr.speed * dt;
        let guard = 0;
        while (!tr.done && tr.d >= tr.path.len && guard++ < 5) {
          const over = tr.d - tr.path.len;
          arrive(tr);
          if (!tr.done) tr.d = over;
        }
      }
      if (lives <= 0) { endStage(false); return; }
      if (finished >= st.count) { endStage(true); return; }
    }
    trains.forEach((t) => { if (t.done) t.fade -= dt; });
    trains = trains.filter((t) => !t.done || t.fade > 0);
    popups.forEach((p) => { p.t -= dt; p.y -= 26 * dt; });
    popups = popups.filter((p) => p.t > 0);
  }

  // ===== 描画 =====
  function drawBg() {
    ctx.fillStyle = '#cfe8b8';
    ctx.fillRect(0, 0, W, H);
    // 草のてんてん
    ctx.fillStyle = 'rgba(80,140,60,.18)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 97) % W, y = (i * 53 + 30) % (STATION_Y - 40);
      ctx.fillRect(x, y, 4, 2);
    }
    // トンネル
    ctx.fillStyle = '#6d5f53';
    ctx.beginPath(); ctx.ellipse(ENTRY.x, 0, 40, 34, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#2b2420';
    ctx.beginPath(); ctx.ellipse(ENTRY.x, 0, 28, 24, 0, 0, Math.PI); ctx.fill();
    // ホーム
    ctx.fillStyle = '#d9c7a7';
    ctx.fillRect(0, STATION_Y + 10, W, H - STATION_Y - 10);
  }

  function strokePts(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  function drawRail(pts, active) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (active) {
      ctx.strokeStyle = '#6d4c41'; ctx.lineWidth = 12; ctx.setLineDash([]); strokePts(pts);
      ctx.strokeStyle = '#bcaaa4'; ctx.lineWidth = 4; ctx.setLineDash([8, 6]); strokePts(pts);
    } else {
      ctx.strokeStyle = 'rgba(120,110,100,.35)'; ctx.lineWidth = 8; ctx.setLineDash([6, 6]); strokePts(pts);
    }
    ctx.setLineDash([]);
  }

  function drawTracks() {
    // 入口からいちばん上のポイントまで(いつも通る)
    drawRail([[ENTRY.x, 0], [nodes[0].x, nodes[0].y]], true);
    // まず非アクティブ、つぎにアクティブを上にかさねる
    for (const pass of [false, true]) {
      nodes.forEach((n) => {
        if (n.t !== 'sw') return;
        n.kids.forEach((k, i) => {
          const active = n.dir === i;
          if (active === pass) drawRail(edgePts(n, nodes[k]), active);
        });
      });
    }
  }

  function drawStations() {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    nodes.forEach((n) => {
      if (n.t !== 'st') return;
      const col = COLORS[n.c];
      const w = 46, h = 40, x = n.x - w / 2, y = n.y;
      // 屋根
      ctx.fillStyle = col.fill;
      ctx.beginPath(); ctx.moveTo(x - 4, y + 12); ctx.lineTo(n.x, y - 6); ctx.lineTo(x + w + 4, y + 12); ctx.closePath(); ctx.fill();
      // 建物
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(x, y + 12, w, h);
      ctx.strokeStyle = col.fill; ctx.lineWidth = 3; ctx.strokeRect(x, y + 12, w, h);
      ctx.fillStyle = col.fill;
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(col.mark, n.x, y + 33);
      if (n.flash > 0) {
        ctx.globalAlpha = Math.min(1, n.flash / 0.3);
        ctx.font = '26px system-ui, sans-serif';
        ctx.fillText(n.flashOk ? '⭕' : '❌', n.x, y - 20);
        ctx.globalAlpha = 1;
      }
    });
  }

  function drawSwitches() {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    switches.forEach((n) => {
      const r = 21 + (n.pulse > 0 ? n.pulse * 14 : 0);
      ctx.fillStyle = n.flip ? '#f3e5f5' : '#ffffff';
      ctx.strokeStyle = n.flip ? '#8e24aa' : '#33691e';
      ctx.lineWidth = n.flip ? 5 : 4;
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 進む方向の矢印
      const k = nodes[n.kids[n.dir]];
      const tx = n.dir === 0 ? -1 : 1;
      const ang = Math.atan2(1, tx * Math.max(0.6, Math.abs(k.x - n.x) / 80));
      ctx.save();
      ctx.translate(n.x, n.y); ctx.rotate(ang);
      ctx.fillStyle = n.flip ? '#6a1b9a' : '#2e7d32';
      ctx.beginPath();
      ctx.moveTo(13, 0); ctx.lineTo(-3, -9); ctx.lineTo(-3, -4); ctx.lineTo(-11, -4);
      ctx.lineTo(-11, 4); ctx.lineTo(-3, 4); ctx.lineTo(-3, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      // キー番号
      ctx.fillStyle = '#37474f';
      ctx.beginPath(); ctx.arc(n.x - 20, n.y - 18, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(String(n.key), n.x - 20, n.y - 18);
      if (n.flip) {
        ctx.font = '15px system-ui, sans-serif';
        ctx.fillText('🔄', n.x + 21, n.y - 18);
      }
    });
  }

  function drawTrain(tr) {
    const p = pointAt(tr.path, Math.min(tr.d, tr.path.len));
    const col = COLORS[tr.c];
    ctx.save();
    ctx.globalAlpha = tr.done ? Math.max(0, tr.fade / 0.5) : 1;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a - Math.PI / 2);
    // 車体(進行方向が+y)
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    roundRect(-13, -17, 28, 38, 7); ctx.fill();
    ctx.fillStyle = col.fill;
    roundRect(-14, -19, 28, 38, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    roundRect(-9, 6, 18, 9, 3); ctx.fill();   // 前のまど
    ctx.rotate(-(p.a - Math.PI / 2));
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(col.mark, 0, -4);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawNext() {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    roundRect(6, 6, 116, 40, 8); ctx.fill();
    ctx.fillStyle = '#37474f'; ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('つぎ', 12, 26);
    const st = STAGES[stageIdx];
    for (let i = 0; i < 3; i++) {
      const idx = spawned + i;
      const x = 52 + i * 24, y = 26;
      if (idx >= st.count) {
        ctx.fillStyle = '#bbb'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(i === 0 ? '🏁' : '', x, y);
        continue;
      }
      const col = COLORS[queue[idx]];
      ctx.globalAlpha = i === 0 ? 1 : 0.6;
      ctx.fillStyle = col.fill;
      roundRect(x - 10, y - 12, 20, 24, 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(col.mark, x, y + 1);
      ctx.globalAlpha = 1;
    }
    // コンボ
    if (combo >= 2) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      roundRect(W - 100, 6, 94, 30, 8); ctx.fill();
      ctx.fillStyle = '#e65100'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`🔥 ${combo}コンボ`, W - 53, 21);
    }
  }

  function drawBanner() {
    if (bannerT <= 0) return;
    ctx.globalAlpha = Math.min(1, bannerT / 0.4);
    ctx.fillStyle = 'rgba(29,94,58,.92)';
    roundRect(14, 380, W - 28, 50, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    wrapText(bannerText, W / 2, 405, W - 50, 17);
    ctx.globalAlpha = 1;
  }
  function wrapText(text, x, y, maxW, lh) {
    const lines = []; let line = '';
    for (const ch of text) {
      if (ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ch; } else line += ch;
    }
    lines.push(line);
    const y0 = y - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => ctx.fillText(l, x, y0 + i * lh));
  }

  function drawPopups() {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 14px system-ui, sans-serif';
    popups.forEach((p) => {
      ctx.globalAlpha = Math.min(1, p.t / 0.4);
      const x = Math.max(60, Math.min(W - 60, p.x));
      ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(p.text, x, p.y);
      ctx.fillStyle = p.col; ctx.fillText(p.text, x, p.y);
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    drawBg();
    if (!nodes.length) return;
    drawTracks();
    drawStations();
    trains.forEach(drawTrain);
    drawSwitches();
    drawNext();
    drawPopups();
    drawBanner();
  }

  function loop(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0);
    lastT = t;
    if (running) update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // ===== HUD・画面 =====
  function updateHud() {
    const st = STAGES[stageIdx];
    hudStage.textContent = `ステージ${stageIdx + 1}/3`;
    hudLeft.textContent = `🚃 のこり ${Math.max(0, st.count - finished)}`;
    hudLife.textContent = lives > 0 ? '❤️'.repeat(lives) + '🤍'.repeat(Math.max(0, 3 - lives)) : '🤍🤍🤍';
    hudScore.textContent = `⭐ ${score}`;
  }

  function rankOf(rate) {
    if (rate >= 0.95) return 'S';
    if (rate >= 0.85) return 'A';
    if (rate >= 0.7) return 'B';
    return 'C';
  }

  function endStage(cleared) {
    stageDone = true;
    running = false;
    const st = STAGES[stageIdx];
    $('nextBtn').classList.add('hidden');
    $('retryBtn').classList.add('hidden');
    if (!cleared) {
      sfx.over();
      $('resultTitle').textContent = '💥 うんてん中止…';
      $('resultBig').textContent = '🚃💦';
      $('resultRank').innerHTML = `ステージ${stageIdx + 1}で ❤️ がなくなった!<br>⭐ スコア:<b>${score}</b><br>🔥 さいだいコンボ:${maxCombo}`;
      $('resultText').textContent = '🔄パタンポイントは「通ったあと」の向きを先によんでおこう。';
      $('retryBtn').classList.remove('hidden');
      msgEl.textContent = '';
    } else if (stageIdx < STAGES.length - 1) {
      sfx.clear();
      const healed = lives < 3;
      if (healed) lives++;
      $('resultTitle').textContent = `🎉 ステージ${stageIdx + 1} クリア!`;
      $('resultBig').textContent = '🚃✨🏠';
      $('resultRank').innerHTML = `✅ せいかい:${okCount} / ${st.count}<br>⭐ スコア:<b>${score}</b>${healed ? '<br>❤️ が1つ回復!' : ''}`;
      $('resultText').textContent = `つぎは:${STAGES[stageIdx + 1].intro}`;
      $('nextBtn').classList.remove('hidden');
    } else {
      sfx.clear();
      const total = STAGES.reduce((a, s) => a + s.count, 0);
      const rank = rankOf(totalOk / total);
      $('resultTitle').textContent = '🏆 ぜんステージ クリア!';
      $('resultBig').textContent = `ランク ${rank}`;
      $('resultRank').innerHTML = `✅ せいかい:${totalOk} / ${total}<br>⭐ スコア:<b>${score}</b><br>🔥 さいだいコンボ:${maxCombo}`;
      $('resultText').textContent = rank === 'S' ? 'かんぺきな運行!きみは名人しれいいんだ!' : 'ミスなしでSランクをめざそう!';
      $('retryBtn').classList.remove('hidden');
    }
    updateHud();
    result.classList.remove('hidden');
  }

  function startGame() {
    initAudio();
    stageIdx = 0; lives = 3; score = 0; combo = 0; maxCombo = 0; totalOk = 0; totalTrains = 0;
    intro.classList.add('hidden');
    result.classList.add('hidden');
    setupStage();
    msgEl.textContent = 'ポイントをタップしてきりかえよう!';
    running = true;
  }
  function nextStage() {
    initAudio();
    stageIdx++;
    combo = 0;
    result.classList.add('hidden');
    setupStage();
    running = true;
  }

  // ===== 入力 =====
  cv.addEventListener('pointerdown', (e) => {
    if (!running) return;
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * (W / r.width);
    const y = (e.clientY - r.top) * (H / r.height);
    let best = null, bd = 40;
    switches.forEach((s) => {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    });
    if (best) toggleSwitch(best);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (!intro.classList.contains('hidden')) { e.preventDefault(); startGame(); return; }
      if (!result.classList.contains('hidden')) {
        e.preventDefault();
        if (!$('nextBtn').classList.contains('hidden')) nextStage(); else startGame();
        return;
      }
    }
    if (!running) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= switches.length) { e.preventDefault(); toggleSwitch(switches[n - 1]); }
  });

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('nextBtn').addEventListener('click', nextStage);

  // 説明画面のうしろに1ステージ目の線路を見せておく
  setupStage();
  updateHud();
  requestAnimationFrame(loop);
})();
