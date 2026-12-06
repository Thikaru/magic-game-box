// とりかえっこ!ハンドベルせいかたい
// リズム×記憶:じぶんのベルの音だけをならす。🎁でベルがとりかえっこ、きょく3はベルがかくれる。
(() => {
  'use strict';

  // ---------- データ ----------
  //<data>
  const LANE_NAMES = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ'];
  const LANE_COLORS = ['#e8414f', '#f08a2c', '#d9b21c', '#3fae6a', '#3c7fe0', '#9a5be0'];
  const LANE_FREQ = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0];
  const ANIMALS = ['🐻', '🐰', '🦊', '🐧'];
  // 楽譜:音(c d e f g a / - は休み)+ 長さ(8分音符の数)。ジングルベルは1857年作のパブリックドメイン曲。
  const SONGS = [
    { name: 'ゆきのよるのワルツ', bpm: 96, hidden: false, hands: { L: 2, R: 4 }, swaps: [],
      score: 'c2 e2 g4 | e2 g2 a4 | g2 e2 d2 c2 | d6 -2 | e2 e2 g4 | a2 g2 e4 | d2 f2 e2 d2 | e6 -2 | g2 a2 g2 e2 | f2 e2 d4 | e2 f2 g2 a2 | g6 -2 | c2 e2 g4 | a2 g2 e2 c2 | d2 f2 e2 d2 | c6 -2' },
    { name: 'ジングルベル', bpm: 112, hidden: false, hands: { L: 2, R: 1 },
      swaps: [{ beat: 14, hand: 'R', lane: 3 }, { beat: 46, hand: 'L', lane: 4 }],
      score: 'e2 e2 e4 | e2 e2 e4 | e2 g2 c3 d1 | e6 -2 | f2 f2 f3 f1 | f2 e2 e2 e1 e1 | e2 d2 d2 e2 | d4 g4 | e2 e2 e4 | e2 e2 e4 | e2 g2 c3 d1 | e6 -2 | f2 f2 f2 f2 | f2 e2 e2 e1 e1 | g2 g2 f2 d2 | c6 -2' },
    { name: 'ほしふるよるのマーチ', bpm: 116, hidden: true, hands: { L: 4, R: 2 },
      swaps: [{ beat: 14.5, hand: 'R', lane: 3 }, { beat: 39, hand: 'L', lane: 1 }, { beat: 47, hand: 'R', lane: 4 }],
      score: 'c2 d2 e2 g2 | a4 g4 | e2 g2 a2 g2 | e6 -2 | f2 a2 g2 f2 | e2 d2 c4 | d2 e2 f2 e2 | d6 -2 | g2 g2 a2 a2 | g2 e2 c4 | f2 f2 e2 e2 | d2 e2 d2 -2 | c2 e2 g2 a2 | g2 a2 g2 e2 | d2 f2 e2 d2 | c6 -2' },
  ];
  const LETTERS = 'cdefga';

  function parseScore(score) {
    const notes = [];
    let beat = 0;
    for (const tok of score.split(/\s+/)) {
      if (!tok || tok === '|') continue;
      const m = tok.match(/^([a-g-]+)(\d+)$/);
      if (!m) continue;
      if (m[1] !== '-') for (const ch of m[1]) notes.push({ beat, lane: LETTERS.indexOf(ch) });
      beat += Number(m[2]) / 2;
    }
    return { notes, beats: beat };
  }

  // 曲データから「どのノートをだれがならすか」を決める(こうかんを時間順にシミュレート)
  function buildSong(def) {
    const { notes, beats } = parseScore(def.score);
    const spb = 60 / def.bpm;
    const holder = [0, 1, 2, 3, 4, 5].map(() => null);
    holder[def.hands.L] = 'L';
    holder[def.hands.R] = 'R';
    let a = 0;
    for (let i = 0; i < 6; i++) if (holder[i] === null) holder[i] = a++;
    const initHolder = holder.slice();
    const swaps = def.swaps.map(s => ({ ...s, t: s.beat * spb })).sort((x, y) => x.beat - y.beat);
    const hands = { ...def.hands };
    const out = notes.map(n => ({ lane: n.lane, beat: n.beat, t: n.beat * spb, hand: null, judged: false, rung: false }));
    let si = 0;
    for (const n of out) {
      while (si < swaps.length && swaps[si].beat <= n.beat) {
        const s = swaps[si];
        s.from = hands[s.hand];
        const other = holder[s.lane];
        holder[s.from] = other;
        holder[s.lane] = s.hand;
        hands[s.hand] = s.lane;
        si++;
      }
      const h = holder[n.lane];
      n.hand = (h === 'L' || h === 'R') ? h : null;
    }
    while (si < swaps.length) { // 残りのこうかん(from をうめる)
      const s = swaps[si];
      s.from = hands[s.hand];
      const other = holder[s.lane];
      holder[s.from] = other; holder[s.lane] = s.hand; hands[s.hand] = s.lane;
      si++;
    }
    return { def, spb, notes: out, swaps, initHolder, endT: beats * spb };
  }
  //</data>

  // ---------- DOM ----------
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const $ = id => document.getElementById(id);
  const introEl = $('intro'), betweenEl = $('between'), resultEl = $('result');
  const padL = $('padL'), padR = $('padR');

  const LANE_W = W / 6;
  const JUDGE_Y = 392;
  const SPEED = 230; // px/秒
  const HOLDER_Y = 458;
  const PERFECT = 0.065, GOOD = 0.13, MISS = 0.17;

  // ---------- オーディオ ----------
  let actx = null, master = null;
  function initAudio() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain();
        master.gain.value = 0.5;
        master.connect(actx.destination);
      }
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function bell(lane, when, vol = 1) {
    if (!actx) return;
    const t = Math.max(when, actx.currentTime);
    const f = LANE_FREQ[lane];
    // ハンドベルらしい「キーン」:基音+非整数倍音を減衰させる
    const parts = [[1, 0.32, 1.6], [2.0, 0.12, 1.0], [2.76, 0.08, 0.6], [5.4, 0.04, 0.3]];
    for (const [mul, v, dec] of parts) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * mul, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + dec + 0.05);
    }
  }
  let noiseBuf = null;
  function noise(when, dur, vol, hp) {
    if (!actx) return;
    if (!noiseBuf) {
      noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.5, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = Math.max(when, actx.currentTime);
    const s = actx.createBufferSource(); s.buffer = noiseBuf;
    const fl = actx.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = hp;
    const g = actx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(master);
    s.start(t); s.stop(t + dur + 0.02);
  }
  function sleigh(when, strong) { noise(when, strong ? 0.12 : 0.07, strong ? 0.16 : 0.08, 6000); }
  function bass(lane, when, dur) {
    if (!actx) return;
    const t = Math.max(when, actx.currentTime);
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(LANE_FREQ[lane] / 4, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function clank() {
    if (!actx) return;
    const t = actx.currentTime;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.15);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + 0.2);
    noise(t, 0.08, 0.1, 1500);
  }
  function chime(seq) {
    if (!actx) return;
    seq.forEach((lane, i) => bell(lane, actx.currentTime + i * 0.12, 0.8));
  }

  // ---------- 状態 ----------
  let state = 'intro'; // intro | play | between | over
  let stageIdx = 0, song = null, songStart = 0;
  let holder = [], hands = { L: 2, R: 4 };
  let swapIdx = 0, swapAnim = null, revealUntil = -99;
  let score = 0, combo = 0, maxCombo = 0, gauge = 100;
  let stats = { perfect: 0, good: 0, miss: 0, wrong: 0, total: 0 };
  let popups = [], flashes = [], beatSched = 0, bounce = [0, 0, 0, 0, 0, 0];
  let banner = null;
  const snow = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2, v: 12 + Math.random() * 20 }));

  function now() { return actx ? actx.currentTime - songStart : (performance.now() / 1000 - songStart); }
  function clockAbs() { return actx ? actx.currentTime : performance.now() / 1000; }

  function isHidden(t) {
    if (!song || !song.def.hidden) return false;
    if (t < 0) return false;
    return t > revealUntil;
  }

  function updateHud() {
    $('hudStage').textContent = `きょく ${stageIdx + 1}/3`;
    $('hudScore').textContent = `${score}てん`;
    $('gaugeBar').style.width = Math.max(0, gauge) + '%';
  }
  function updatePads() {
    const hid = state === 'play' && isHidden(now());
    for (const [hand, el, label] of [['L', padL, '🫲 ひだり'], ['R', padR, 'みぎ 🫱']]) {
      const lane = hands[hand];
      if (hid) {
        el.style.background = '#6b6680';
        el.firstChild.textContent = label;
        el.querySelector('small').textContent = '🧤 ?';
      } else {
        el.style.background = LANE_COLORS[lane];
        el.firstChild.textContent = label;
        el.querySelector('small').textContent = `🔔 ${LANE_NAMES[lane]}`;
      }
    }
  }

  // ---------- 進行 ----------
  function startGame() {
    initAudio();
    stageIdx = 0; score = 0; combo = 0; maxCombo = 0; gauge = 100;
    stats = { perfect: 0, good: 0, miss: 0, wrong: 0, total: 0 };
    introEl.classList.add('hidden'); resultEl.classList.add('hidden'); betweenEl.classList.add('hidden');
    startStage();
  }
  function startStage() {
    initAudio();
    song = buildSong(SONGS[stageIdx]);
    holder = song.initHolder.slice();
    hands = { ...song.def.hands };
    swapIdx = 0; swapAnim = null; revealUntil = -99;
    popups = []; flashes = []; bounce = [0, 0, 0, 0, 0, 0];
    combo = 0;
    songStart = clockAbs() + 0.3 + 4 * song.spb;
    beatSched = -4;
    banner = { text: `♪ ${song.def.name}`, until: 0 };
    state = 'play';
    updateHud(); updatePads();
  }
  function endStage() {
    const bonus = Math.round(gauge) * 5;
    score += bonus;
    updateHud();
    if (stageIdx >= SONGS.length - 1) { finish(true); return; }
    state = 'between';
    stageIdx++;
    gauge = Math.min(100, gauge + 30);
    chime([0, 2, 4, 5]);
    const next = SONGS[stageIdx];
    $('betweenTitle').textContent = `🎉 きょく${stageIdx}クリア!(+${bonus})`;
    $('betweenMsg').innerHTML = stageIdx === 1
      ? `つぎは「<b>${next.name}</b>」。<br>🎁<b>こうかん</b>のリボンが線にとどくと、あなたのベルとどうぶつのベルが<b>とりかえっこ</b>!<br>ボタンの色と「左/右」マークがかわるのを見のがさないで。<br>ハーモニーが少しかいふくしたよ。`
      : `さいごは「<b>${next.name}</b>」。<br>🧤 えんそうがはじまると<b>ベルがかくれる</b>!<br>はじまる前と🎁こうかんの一しゅんだけ見えるので、<b>左手と右手の音をおぼえて</b>ならそう。<br>おんぷにも「左/右」マークは出ないよ。`;
    betweenEl.classList.remove('hidden');
    updateHud();
  }
  function finish(clear) {
    state = 'over';
    const acc = stats.total ? (stats.perfect + stats.good * 0.6) / stats.total : 0;
    let rank = 'C';
    if (clear) rank = acc >= 0.9 ? 'S' : acc >= 0.78 ? 'A' : acc >= 0.6 ? 'B' : 'C';
    $('resultTitle').textContent = clear ? `🎄 えんそうかんりょう!ランク ${rank}` : '🔕 ハーモニーがくずれちゃった…';
    $('resultMsg').textContent = clear
      ? (rank === 'S' ? 'すばらしいハーモニー!どうぶつたちも大よろこび!' : 'ぜんきょくえんそうできた!つぎはランクSをねらおう。')
      : `「${song.def.name}」のとちゅうでおわり。とりかえっこのあとの音をよく見よう!`;
    $('resultScore').textContent = `${score}てん`;
    $('resultDetail').textContent = `ぴったり ${stats.perfect} / いいね ${stats.good} / ミス ${stats.miss} / まちがい ${stats.wrong}・さいだいコンボ ${maxCombo}`;
    let best = 0;
    try { best = Number(localStorage.getItem('handbell-swap-best') || 0); } catch (e) { /* noop */ }
    if (score > best) {
      try { localStorage.setItem('handbell-swap-best', String(score)); } catch (e) { /* noop */ }
      $('resultBest').textContent = best > 0 ? '🏆 じこベストこうしん!' : '';
    } else {
      $('resultBest').textContent = `じこベスト:${best}てん`;
    }
    if (clear) chime([0, 2, 4, 5, 4, 5]); else clank();
    resultEl.classList.remove('hidden');
  }

  function addPopup(text, lane, color) {
    const x = lane < 0 ? W / 2 : lane * LANE_W + LANE_W / 2;
    popups.push({ text, x, y: JUDGE_Y - 34, color, born: performance.now() });
  }
  function damage(v) {
    gauge = Math.max(0, gauge - v);
    combo = 0;
    updateHud();
    if (gauge <= 0 && state === 'play') finish(false);
  }

  function press(hand) {
    const el = hand === 'L' ? padL : padR;
    el.classList.add('on');
    setTimeout(() => el.classList.remove('on'), 90);
    if (state !== 'play') return;
    const t = now();
    if (t < -0.5) return;
    let best = null, bestDt = 99;
    for (const n of song.notes) {
      if (n.judged || n.hand !== hand) continue;
      const dt = Math.abs(n.t - t);
      if (dt < bestDt) { bestDt = dt; best = n; }
      if (n.t - t > MISS) break;
    }
    if (best && bestDt <= MISS) {
      best.judged = true;
      stats.total++;
      bell(best.lane, clockAbs());
      flashes.push({ lane: best.lane, born: performance.now() });
      bounce[best.lane] = performance.now();
      if (bestDt <= PERFECT) {
        stats.perfect++; combo++; score += 100 + Math.min(combo, 30) * 3;
        gauge = Math.min(100, gauge + 1.5);
        addPopup('ぴったり!', best.lane, '#ffd23f');
      } else {
        stats.good++; combo++; score += 60 + Math.min(combo, 30) * 2;
        addPopup('いいね', best.lane, '#9ff0c8');
      }
      maxCombo = Math.max(maxCombo, combo);
      updateHud();
      return;
    }
    // もう片方の手の音がちかい → 手をまちがえた
    const other = hand === 'L' ? 'R' : 'L';
    const near = song.notes.find(n => !n.judged && n.hand === other && Math.abs(n.t - t) <= MISS);
    const lane = hands[hand];
    const pl = isHidden(t) ? -1 : lane; // かくれている時は場所でバレないよう中央に出す
    if (near) {
      stats.wrong++;
      clank();
      addPopup('てがちがう!', pl, '#ff8a8a');
      damage(7);
    } else {
      // 合わない所でならした → 音はなるが「はずれ」
      bell(lane, clockAbs(), 0.45);
      clank();
      stats.wrong++;
      addPopup('はずれ', pl, '#ff8a8a');
      damage(5);
    }
  }

  // ---------- 更新 ----------
  function update() {
    if (state !== 'play') return;
    const t = now();
    const abs = clockAbs();
    // ビート(すず)とベースのスケジュール
    while (beatSched * song.spb < t + 0.2 && beatSched * song.spb <= song.endT - song.spb) {
      const when = songStart + beatSched * song.spb;
      sleigh(when, beatSched % 4 === 0);
      if (beatSched >= 0 && beatSched % 2 === 0) {
        // ふきんの音からベースを作る(さいしょに見つかった音)
        const n = song.notes.find(x => x.beat >= beatSched && x.beat < beatSched + 2);
        if (n) bass(n.lane, when, song.spb * 1.8);
      }
      if (beatSched < 0) {
        const c = -beatSched;
        setTimeout(() => { if (state === 'play') banner = { text: c === 1 ? 'スタート!' : String(c - 1 || ''), until: performance.now() + 500, small: false }; }, Math.max(0, (when - abs) * 1000));
      }
      beatSched++;
    }
    // どうぶつのベル(自動)
    for (const n of song.notes) {
      if (n.hand !== null || n.rung) continue;
      if (n.t - t < 0.12) {
        n.rung = true;
        bell(n.lane, songStart + n.t, 0.85);
        const delay = Math.max(0, (songStart + n.t - abs) * 1000);
        setTimeout(() => { flashes.push({ lane: n.lane, born: performance.now(), auto: true }); bounce[n.lane] = performance.now(); }, delay);
      }
    }
    // ミス判定
    for (const n of song.notes) {
      if (n.hand === null || n.judged) continue;
      if (t - n.t > MISS) {
        n.judged = true;
        stats.miss++; stats.total++;
        addPopup('ミス', n.lane, '#ff8a8a');
        damage(10);
        if (state !== 'play') return;
      }
    }
    // こうかん
    while (swapIdx < song.swaps.length && song.swaps[swapIdx].t <= t) {
      const s = song.swaps[swapIdx];
      const from = hands[s.hand];
      const other = holder[s.lane];
      holder[from] = other;
      holder[s.lane] = s.hand;
      hands[s.hand] = s.lane;
      swapAnim = { from, to: s.lane, hand: s.hand, other, born: performance.now() };
      revealUntil = t + 1.7;
      banner = { text: `🎁 ${s.hand === 'L' ? '🫲ひだり' : 'みぎ🫱'} ⇄ ${LANE_NAMES[s.lane]}!`, until: performance.now() + 1500, small: true };
      chime([s.lane, from]);
      swapIdx++;
    }
    updatePads();
    if (t > song.endT + 1.2) endStage();
  }

  // ---------- 描画 ----------
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawBell(x, y, r, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.9, y + r * 0.7);
    ctx.quadraticCurveTo(x - r * 0.8, y - r * 0.9, x, y - r);
    ctx.quadraticCurveTo(x + r * 0.8, y - r * 0.9, x + r * 0.9, y + r * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(x - r * 0.15, y - r * 1.35, r * 0.3, r * 0.4);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.2, r * 0.15, r * 0.4, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c2';
    ctx.beginPath(); ctx.arc(x, y + r * 0.85, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(dtSec) {
    const pnow = performance.now();
    const t = state === 'play' || state === 'between' || state === 'over' ? (song ? now() : 0) : 0;
    // 背景
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#221d4a'); g.addColorStop(1, '#3a2a5e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of snow) {
      s.y += s.v * dtSec; if (s.y > H) { s.y = -4; s.x = Math.random() * W; }
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    const hid = state === 'play' && isHidden(t);
    // レーン
    for (let i = 0; i < 6; i++) {
      const x = i * LANE_W;
      const mine = !hid && (holder[i] === 'L' || holder[i] === 'R');
      ctx.fillStyle = mine ? hexA(LANE_COLORS[i], 0.2) : (i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.06)');
      ctx.fillRect(x, 0, LANE_W, JUDGE_Y + 30);
      ctx.fillStyle = hexA(LANE_COLORS[i], 0.9);
      ctx.fillRect(x + 4, 0, LANE_W - 8, 4);
    }
    // 判定ライン
    ctx.strokeStyle = 'rgba(255,240,200,.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, JUDGE_Y); ctx.lineTo(W, JUDGE_Y); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const cx = i * LANE_W + LANE_W / 2;
      ctx.strokeStyle = hexA(LANE_COLORS[i], 0.9); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, JUDGE_Y, 17, 0, Math.PI * 2); ctx.stroke();
    }
    // フラッシュ
    flashes = flashes.filter(f => pnow - f.born < 300);
    for (const f of flashes) {
      const k = 1 - (pnow - f.born) / 300;
      const cx = f.lane * LANE_W + LANE_W / 2;
      ctx.fillStyle = hexA(LANE_COLORS[f.lane], 0.5 * k);
      ctx.fillRect(f.lane * LANE_W, JUDGE_Y - 120 * k, LANE_W, 120 * k);
      ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, JUDGE_Y, 17 + (1 - k) * 18, 0, Math.PI * 2); ctx.stroke();
    }
    if (song && (state === 'play' || state === 'between' || state === 'over')) {
      // こうかんリボン
      for (let i = swapIdx; i < song.swaps.length; i++) {
        const s = song.swaps[i];
        const y = JUDGE_Y - (s.t - t) * SPEED;
        if (y < -20 || y > JUDGE_Y + 10) continue;
        ctx.strokeStyle = '#ff6b8a'; ctx.lineWidth = 6; ctx.setLineDash([10, 6]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ff6b8a';
        roundRect(W / 2 - 62, y - 14, 124, 28, 10); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🎁 こうかん!', W / 2, y + 1);
      }
      // ノート
      for (const n of song.notes) {
        if (n.judged) continue;
        if (n.hand === null && n.t < t - 0.05) continue;
        const y = JUDGE_Y - (n.t - t) * SPEED;
        if (y < -30 || y > H) continue;
        const cx = n.lane * LANE_W + LANE_W / 2;
        const hideMark = song.def.hidden;
        if (n.hand && !hideMark) {
          ctx.fillStyle = 'rgba(255,255,255,.95)';
          ctx.beginPath(); ctx.arc(cx, y, 19, 0, Math.PI * 2); ctx.fill();
          drawBell(cx, y + 1, 13, LANE_COLORS[n.lane]);
          ctx.fillStyle = '#1c1c28'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = n.hand === 'L' ? '#ff4f7a' : '#2f7bff';
          roundRect(cx + 8, y - 22, 18, 16, 5); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillText(n.hand === 'L' ? '左' : '右', cx + 17, y - 14);
        } else if (hideMark) {
          drawBell(cx, y, 14, LANE_COLORS[n.lane], 0.95);
        } else {
          drawBell(cx, y, 10, LANE_COLORS[n.lane], 0.45);
        }
      }
    }
    // ホルダー(だれがどのベルをもっているか)
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(0, JUDGE_Y + 30, W, H - JUDGE_Y - 30);
    for (let i = 0; i < 6; i++) {
      const cx = i * LANE_W + LANE_W / 2;
      ctx.fillStyle = LANE_COLORS[i]; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(LANE_NAMES[i], cx, JUDGE_Y + 42);
      const hv = holder[i];
      const bob = Math.max(0, 1 - (pnow - bounce[i]) / 200) * 6;
      const anim = swapAnim && pnow - swapAnim.born < 600 && (i === swapAnim.from || i === swapAnim.to);
      if (hid) {
        ctx.font = '26px sans-serif';
        ctx.fillText('🧤', cx, HOLDER_Y + 10);
        continue;
      }
      if (hv === null || hv === undefined) continue;
      if (anim) continue;
      drawBell(cx, HOLDER_Y - bob, 11, LANE_COLORS[i]);
      ctx.font = '24px sans-serif';
      const who = hv === 'L' ? '🫲' : hv === 'R' ? '🫱' : ANIMALS[hv];
      ctx.fillText(who, cx, HOLDER_Y + 28);
      if (hv === 'L' || hv === 'R') {
        ctx.fillStyle = hv === 'L' ? '#ff4f7a' : '#2f7bff';
        roundRect(cx - 22, HOLDER_Y + 44, 44, 16, 6); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif';
        ctx.fillText(hv === 'L' ? 'あなた左' : 'あなた右', cx, HOLDER_Y + 52);
      }
    }
    // こうかんアニメ(もち手がいれかわる)
    if (swapAnim && pnow - swapAnim.born < 600) {
      const k = (pnow - swapAnim.born) / 600;
      const x1 = swapAnim.from * LANE_W + LANE_W / 2, x2 = swapAnim.to * LANE_W + LANE_W / 2;
      const arc = Math.sin(k * Math.PI) * 36;
      ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(swapAnim.hand === 'L' ? '🫲' : '🫱', x1 + (x2 - x1) * k, HOLDER_Y + 28 - arc);
      if (typeof swapAnim.other === 'number') ctx.fillText(ANIMALS[swapAnim.other], x2 + (x1 - x2) * k, HOLDER_Y + 28 + arc * 0.4);
      for (const ln of [swapAnim.from, swapAnim.to]) drawBell(ln * LANE_W + LANE_W / 2, HOLDER_Y, 11, LANE_COLORS[ln]);
    }
    // ポップアップ
    popups = popups.filter(p => pnow - p.born < 650);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of popups) {
      const k = (pnow - p.born) / 650;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = p.color; ctx.font = 'bold 16px sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
      ctx.strokeText(p.text, p.x, p.y - k * 24);
      ctx.fillText(p.text, p.x, p.y - k * 24);
      ctx.globalAlpha = 1;
    }
    // コンボ
    if (state === 'play' && combo >= 5) {
      ctx.fillStyle = 'rgba(255,210,63,.9)'; ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`${combo} コンボ`, W / 2, 26);
    }
    if (state === 'play' && hid) {
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🧤 ベルはかくれている…おぼえた音をならそう', W / 2, 48);
    }
    // バナー
    if (state === 'play' && banner) {
      const active = t < 0 || pnow < banner.until;
      if (active) {
        const txt = banner.text;
        ctx.fillStyle = 'rgba(16,13,40,.8)';
        roundRect(30, 150, W - 60, 56, 14); ctx.fill();
        ctx.fillStyle = '#ffd23f'; ctx.font = `bold ${banner.small ? 19 : 24}px sans-serif`;
        ctx.fillText(txt, W / 2, 178);
        if (t < 0 && song.def.hidden) {
          ctx.fillStyle = 'rgba(16,13,40,.85)';
          roundRect(20, 214, W - 40, 40, 12); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
          ctx.fillText(`いまのうちにおぼえて!🫲${LANE_NAMES[hands.L]}・${LANE_NAMES[hands.R]}🫱`, W / 2, 234);
        }
      }
    }
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  let last = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    update();
    draw(dt);
    requestAnimationFrame(loop);
  }

  // ---------- 入力 ----------
  function bindPad(el, hand) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); press(hand); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  bindPad(padL, 'L');
  bindPad(padR, 'R');
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (state !== 'play') return;
    const r = cv.getBoundingClientRect();
    press(e.clientX - r.left < r.width / 2 ? 'L' : 'R');
  });
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'f' || k === 'arrowleft' || k === 'a' || k === 'd') { e.preventDefault(); press('L'); }
    else if (k === 'j' || k === 'arrowright' || k === 'k' || k === 'l') { e.preventDefault(); press('R'); }
    else if ((k === 'enter' || k === ' ') && state !== 'play') {
      e.preventDefault();
      if (state === 'intro') startGame();
      else if (state === 'between') { betweenEl.classList.add('hidden'); startStage(); }
      else if (state === 'over') startGame();
    }
  });
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('nextBtn').addEventListener('click', () => { betweenEl.classList.add('hidden'); startStage(); });

  // 初期表示用
  song = buildSong(SONGS[0]);
  holder = song.initHolder.slice();
  hands = { ...SONGS[0].hands };
  song = null;
  updateHud(); updatePads();
  requestAnimationFrame(loop);
})();
