// かぜをよめ!プレゼントつみクレーン
(() => {
  'use strict';
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const $ = (id) => document.getElementById(id);
  const intro = $('intro'), result = $('result');

  const BOX_H = 26;
  const BASE_W = 140;
  const GROUND_SY = 500;   // 地面のスクリーンY(cam=0のとき)
  const HANG = 160;        // 落下開始の高さ(タワー上面から)
  const GRAV = 1500;
  const PERFECT = 5;
  const COLORS = ['#e8414f', '#3fa7e0', '#5cc46a', '#f2a33a', '#b067d8', '#ef6fa8'];
  const RIBBON = ['#ffd23f', '#fffdf5', '#ffd23f', '#e8414f', '#ffd23f', '#fffdf5'];

  // ステージ設定:goal=つむ数, spd=クレーン角速度, amp=ゆれ幅, wind=かぜのタイプ
  const STAGES = [
    { goal: 8,  spd: 2.0, amp: 105, wind: 'none',  name: 'むかぜのよる' },
    { goal: 10, spd: 2.4, amp: 115, wind: 'fixed', name: 'いっていのかぜ' },
    { goal: 12, spd: 2.8, amp: 120, wind: 'gusty', name: 'きまぐれふぶき' },
  ];

  let state = 'intro'; // intro | swing | fall | settle | clear | over
  let stageIdx, lives, score, combo, perfectRun;
  let tower, hook, falling, debris, cam, camTarget, t, swingPhase, wind, stageWind;
  let popups, settleTimer, flash, snow;
  let audio = null;

  // ---------- サウンド ----------
  function initAudio() {
    if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
  }
  function beep(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    const st = audio.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, st);
    g.gain.setValueAtTime(vol, st);
    g.gain.exponentialRampToValueAtTime(0.001, st + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(st); o.stop(st + dur + 0.02);
  }
  const sfx = {
    drop: () => beep(520, 0.08, 'triangle', 0.1),
    land: () => beep(180, 0.12, 'square', 0.08),
    cut: () => beep(120, 0.15, 'sawtooth', 0.06),
    perfect: (n) => { beep(784 + n * 60, 0.12, 'triangle', 0.14); beep(1046 + n * 60, 0.16, 'triangle', 0.12, 0.08); },
    grow: () => [660, 880, 1175].forEach((f, i) => beep(f, 0.12, 'square', 0.07, i * 0.07)),
    miss: () => { beep(300, 0.2, 'sawtooth', 0.1); beep(200, 0.3, 'sawtooth', 0.1, 0.15); },
    clear: () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.18, 'triangle', 0.13, i * 0.12)),
  };

  // ---------- 初期化 ----------
  function initSnow() {
    snow = [];
    for (let i = 0; i < 50; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2, v: 20 + Math.random() * 30 });
  }

  function startGame() {
    initAudio();
    stageIdx = 0; lives = 3; score = 0;
    intro.classList.add('hidden'); result.classList.add('hidden');
    startStage();
  }

  function startStage() {
    const st = STAGES[stageIdx];
    tower = [{ x: W / 2, w: BASE_W, c: 0 }];
    combo = 0; perfectRun = 0;
    debris = []; popups = []; falling = null; flash = 0;
    cam = 0; camTarget = 0; t = 0;
    if (st.wind === 'fixed') {
      const sgn = Math.random() < 0.5 ? -1 : 1;
      stageWind = sgn * (150 + Math.random() * 50);
    } else stageWind = 0;
    popups.push({ text: `ステージ${stageIdx + 1}「${st.name}」`, x: W / 2, y: 120, life: 1.8, color: '#ffd23f', size: 20, screen: true });
    if (st.wind !== 'none') popups.push({ text: '🚩 はたの向きにながされるよ', x: W / 2, y: 150, life: 1.8, color: '#fffdf5', size: 15, screen: true });
    newHook();
    updateHud();
  }

  function topY() { return tower.length * BOX_H; } // タワー上面のワールドY
  function topBox() { return tower[tower.length - 1]; }

  function newHook() {
    const st = STAGES[stageIdx];
    swingPhase = Math.random() * Math.PI * 2;
    t = 0;
    hook = { w: topBox().w, c: tower.length % COLORS.length };
    if (st.wind === 'gusty') {
      const r = Math.random();
      wind = r < 0.15 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 180);
    } else wind = stageWind;
    state = 'swing';
  }

  function hookX() {
    const st = STAGES[stageIdx];
    return W / 2 + Math.sin(t * st.spd + swingPhase) * st.amp;
  }

  // ---------- 入力 ----------
  function drop() {
    if (state !== 'swing') return;
    initAudio();
    falling = { x: hookX(), y: topY() + HANG, vx: 0, vy: 0, w: hook.w, c: hook.c };
    state = 'fall';
    sfx.drop();
  }

  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); drop(); });
  $('dropBtn').addEventListener('click', drop);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
      if (state === 'intro' || state === 'over') return; // ボタン操作に任せる
      e.preventDefault();
      if (!e.repeat) drop();
    }
  });
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);

  // ---------- 着地判定 ----------
  function land() {
    const tb = topBox();
    const f = falling;
    falling = null;
    let dx = f.x - tb.x;
    const left = Math.max(f.x - f.w / 2, tb.x - tb.w / 2);
    const right = Math.min(f.x + f.w / 2, tb.x + tb.w / 2);
    let ow = right - left;
    const yTop = topY();

    if (ow < 6) {
      // のらなかった
      debris.push({ x: f.x, y: yTop, w: f.w, c: f.c, vx: f.vx + (dx >= 0 ? 60 : -60), vy: -40, rot: 0, vr: dx >= 0 ? 3 : -3 });
      lives--; combo = 0; perfectRun = 0; flash = 0.35;
      sfx.miss();
      popups.push({ text: 'のらなかった…💔', x: W / 2, y: 200, life: 1.2, color: '#ff8a8a', size: 20, screen: true });
      updateHud();
      if (lives <= 0) { state = 'settle'; settleTimer = 1.0; return endGame(false); }
      state = 'settle'; settleTimer = 0.5;
      return;
    }

    let nx, nw = ow;
    if (Math.abs(dx) <= PERFECT) {
      nx = tb.x; nw = Math.min(f.w, tb.w);
      perfectRun++; combo++;
      let gain = 20 + 10 * Math.min(combo, 5);
      if (perfectRun >= 3) {
        perfectRun = 0;
        nw = Math.min(BASE_W, nw + 14);
        sfx.grow();
        popups.push({ text: 'ひろがった!↔', x: nx, y: yTop + BOX_H + 30, life: 1.0, color: '#7fe0c2', size: 18 });
      } else sfx.perfect(combo);
      score += gain;
      popups.push({ text: `パーフェクト! +${gain}`, x: nx, y: yTop + BOX_H + 8, life: 0.9, color: '#ffd23f', size: 17 });
    } else {
      nx = (left + right) / 2;
      combo = 0; perfectRun = 0;
      score += 10;
      // はみ出し部分を切り落とす
      const cutW = f.w - ow;
      if (cutW > 0.5) {
        const cutX = dx > 0 ? right + cutW / 2 : left - cutW / 2;
        debris.push({ x: cutX, y: yTop, w: cutW, c: f.c, vx: (dx > 0 ? 50 : -50) + f.vx * 0.5, vy: 0, rot: 0, vr: dx > 0 ? 4 : -4 });
        sfx.cut();
      } else sfx.land();
      popups.push({ text: '+10', x: nx, y: yTop + BOX_H + 8, life: 0.7, color: '#fffdf5', size: 15 });
    }
    tower.push({ x: nx, w: nw, c: f.c });
    updateHud();

    const st = STAGES[stageIdx];
    if (tower.length - 1 >= st.goal) {
      const bonus = Math.round(nw) * 2 + lives * 30;
      score += bonus;
      updateHud();
      sfx.clear();
      popups.push({ text: `ステージクリア!🎉`, x: W / 2, y: 180, life: 2.0, color: '#ffd23f', size: 24, screen: true });
      popups.push({ text: `ボーナス +${bonus}`, x: W / 2, y: 212, life: 2.0, color: '#7fe0c2', size: 17, screen: true });
      state = 'clear'; settleTimer = 2.0;
      return;
    }
    state = 'settle'; settleTimer = 0.35;
  }

  function endGame(won) {
    state = 'over';
    let best = 0;
    try { best = +localStorage.getItem('present-crane-best') || 0; } catch (e) { /* noop */ }
    const isBest = score > best;
    if (isBest) { best = score; try { localStorage.setItem('present-crane-best', String(best)); } catch (e) { /* noop */ } }
    setTimeout(() => {
      $('resultTitle').textContent = won ? '🎄 ぜんぶつみあげた!' : '💔 ゲームオーバー';
      const reached = won ? 3 : stageIdx + 1;
      $('resultMsg').textContent = won
        ? `のこり❤️${lives}つで、3ステージをクリア!かぜをよみきったね。`
        : `ステージ${reached}で ちからつきた…。かぜしもを先よみしてみよう!`;
      $('resultScore').textContent = `${score}てん`;
      $('resultBest').textContent = isBest ? '🏆 ベストきろく こうしん!' : `ベスト:${best}てん`;
      result.classList.remove('hidden');
    }, won ? 600 : 1100);
  }

  function updateHud() {
    $('hudStage').textContent = `ステージ ${stageIdx + 1}/3`;
    $('hudLife').textContent = '❤️'.repeat(Math.max(0, lives)) + '🤍'.repeat(Math.max(0, 3 - lives));
    $('hudScore').textContent = `${score}てん`;
  }

  // ---------- 更新 ----------
  function update(dt) {
    for (const s of snow) {
      s.y += s.v * dt; s.x += ((state === 'swing' || state === 'fall') ? wind : 0) * dt * 0.25;
      if (s.y > H) { s.y = -4; s.x = Math.random() * W; }
      if (s.x < 0) s.x += W; if (s.x > W) s.x -= W;
    }
    if (state === 'intro') return;

    if (state === 'swing') t += dt;
    if (state === 'fall' && falling) {
      falling.vy += GRAV * dt;
      falling.vx += wind * dt;
      falling.x += falling.vx * dt;
      falling.y -= falling.vy * dt;
      if (falling.y <= topY()) { falling.y = topY(); land(); }
    }
    if (state === 'settle' || state === 'clear') {
      settleTimer -= dt;
      if (settleTimer <= 0) {
        if (state === 'clear') {
          stageIdx++;
          if (stageIdx >= STAGES.length) { stageIdx = STAGES.length - 1; endGame(true); }
          else startStage();
        } else newHook();
      }
    }

    for (const d of debris) {
      d.vy += GRAV * 0.7 * dt; d.x += d.vx * dt; d.y -= d.vy * dt; d.rot += d.vr * dt;
    }
    debris = debris.filter((d) => d.y > cam - 200);
    for (const p of popups) { p.life -= dt; if (!p.screen) p.y += 30 * dt; }
    popups = popups.filter((p) => p.life > 0);
    if (flash > 0) flash -= dt;

    camTarget = Math.max(0, topY() - 170);
    cam += (camTarget - cam) * Math.min(1, dt * 5);
  }

  // ---------- 描画 ----------
  const sy = (wy) => GROUND_SY - (wy - cam);

  function drawBox(x, yBottom, w, c, rot = 0) {
    const yTopS = sy(yBottom + BOX_H);
    ctx.save();
    ctx.translate(x, yTopS + BOX_H / 2);
    if (rot) ctx.rotate(rot);
    ctx.fillStyle = COLORS[c];
    ctx.fillRect(-w / 2, -BOX_H / 2, w, BOX_H);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(-w / 2, -BOX_H / 2, w, 5);
    ctx.fillStyle = RIBBON[c];
    if (w > 10) ctx.fillRect(-3, -BOX_H / 2, 6, BOX_H);
    ctx.fillRect(-w / 2, -2, w, 4);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2 + .5, -BOX_H / 2 + .5, w - 1, BOX_H - 1);
    ctx.restore();
  }

  function drawWindFlag() {
    const x = W - 64, y = 70;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - 50, y - 40, 104, 62, 10) : ctx.rect(x - 50, y - 40, 104, 62); ctx.fill();
    ctx.fillStyle = '#fffdf5'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('かぜ', x, y - 24);
    // ポール
    ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 16); ctx.stroke();
    const strength = Math.abs(wind) / 270;
    if (wind === 0) {
      ctx.fillStyle = '#e8414f';
      ctx.fillRect(x - 3, y - 14, 6, 18);
      ctx.fillStyle = '#fffdf5'; ctx.fillText('なし', x + 30, y + 2);
    } else {
      const dir = Math.sign(wind);
      const len = 14 + strength * 34;
      const wav = Math.sin(performance.now() / 90) * (2 + strength * 3);
      ctx.fillStyle = '#e8414f';
      ctx.beginPath();
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x + dir * len, y - 9 + wav);
      ctx.lineTo(x, y - 2);
      ctx.closePath(); ctx.fill();
      // 強さゲージ
      const lv = Math.max(1, Math.min(3, Math.ceil(strength * 3)));
      ctx.fillStyle = '#ffd23f';
      ctx.fillText((dir > 0 ? '→' : '←').repeat(lv), x, y + 16);
    }
  }

  function draw() {
    // 空
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1838'); g.addColorStop(1, '#2a3f78');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 星
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 30; i++) {
      const x = (i * 97) % W, y = ((i * 53) % 400 + cam * 0.2) % H;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    // 雪
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (const s of snow) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }

    if (state === 'intro') { drawGroundOnly(); return; }

    // 地面
    const gy = sy(0);
    if (gy < H) {
      ctx.fillStyle = '#e9f1ff'; ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = '#c4d4f0'; ctx.fillRect(0, gy, W, 4);
    }

    // ゴールライン
    const st = STAGES[stageIdx];
    const goalY = sy((st.goal + 1) * BOX_H);
    if (goalY > -10 && goalY < H) {
      ctx.setLineDash([8, 6]); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, goalY); ctx.lineTo(W, goalY); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '22px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('⭐', 6, goalY - 4);
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('ゴール', 32, goalY - 8);
    }

    // タワー
    tower.forEach((b, i) => {
      if (i === 0) {
        // 土台(そり)
        const y = sy(BOX_H);
        ctx.fillStyle = '#8a4b2a'; ctx.fillRect(b.x - b.w / 2, y, b.w, BOX_H - 6);
        ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(b.x - b.w / 2 - 10, y + BOX_H - 2); ctx.lineTo(b.x + b.w / 2 + 6, y + BOX_H - 2);
        ctx.quadraticCurveTo(b.x + b.w / 2 + 20, y + BOX_H - 2, b.x + b.w / 2 + 18, y + 6); ctx.stroke();
      } else drawBox(b.x, i * BOX_H, b.w, b.c);
    });
    // 次の箱のめやす(タワー上面の幅を薄く強調)
    if (state === 'swing') {
      const tb = topBox();
      ctx.fillStyle = 'rgba(255,210,63,.18)';
      ctx.fillRect(tb.x - tb.w / 2, 0, tb.w, sy(topY()));
    }

    // 破片
    for (const d of debris) drawBox(d.x, d.y, d.w, d.c, d.rot);

    // クレーン
    const railY = 22;
    ctx.fillStyle = '#556'; ctx.fillRect(0, railY - 6, W, 8);
    if (state === 'swing') {
      const hx = hookX();
      const by = sy(topY() + HANG + BOX_H);
      ctx.strokeStyle = '#aab'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(hx, railY); ctx.lineTo(hx, by); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(hx - 12, railY - 8, 24, 12);
      drawBox(hx, topY() + HANG, hook.w, hook.c);
    } else {
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(W / 2 - 12, railY - 8, 24, 12);
    }
    if (falling) drawBox(falling.x, falling.y, falling.w, falling.c);

    // ポップアップ
    ctx.textAlign = 'center';
    for (const p of popups) {
      const y = p.screen ? p.y : sy(p.y);
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `bold ${p.size}px sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;

    // 情報
    ctx.textAlign = 'left'; ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#fffdf5';
    ctx.fillText(`🎁 ${tower.length - 1} / ${st.goal}`, 10, 52);
    if (combo >= 2) { ctx.fillStyle = '#ffd23f'; ctx.fillText(`✨ ${combo}れんぞく`, 10, 72); }
    if (perfectRun > 0) {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < perfectRun ? '#7fe0c2' : 'rgba(255,255,255,.25)';
        ctx.beginPath(); ctx.arc(16 + i * 14, 86, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    drawWindFlag();

    if (flash > 0) { ctx.fillStyle = `rgba(255,60,60,${flash})`; ctx.fillRect(0, 0, W, H); }
  }

  function drawGroundOnly() {
    ctx.fillStyle = '#e9f1ff'; ctx.fillRect(0, GROUND_SY, W, H - GROUND_SY);
    ctx.font = '60px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🎄', W / 2, GROUND_SY - 10);
  }

  // ---------- ループ ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  initSnow();
  wind = 0;
  requestAnimationFrame(loop);
})();
