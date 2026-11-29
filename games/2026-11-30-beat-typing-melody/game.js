(() => {
  'use strict';

  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const $ = (id) => document.getElementById(id);
  const intro = $('intro'), result = $('result');
  const hudStage = $('hudStage'), hudCombo = $('hudCombo'), hudScore = $('hudScore');
  const padEl = $('pad'), padToggle = $('padToggle');

  // ===== ことば(ローマ字があいまいにならないものだけ:し/ち/つ/ふ/じ/ん/小さい字なし) =====
  const WORDS_A = [
    ['ねこ', 'ne-ko', '🐱'], ['ゆき', 'yu-ki', '❄️'], ['もも', 'mo-mo', '🍑'], ['たこ', 'ta-ko', '🐙'],
    ['かめ', 'ka-me', '🐢'], ['くま', 'ku-ma', '🐻'], ['かに', 'ka-ni', '🦀'], ['いか', 'i-ka', '🦑'],
    ['すいか', 'su-i-ka', '🍉'], ['いるか', 'i-ru-ka', '🐬'], ['さくら', 'sa-ku-ra', '🌸'], ['めがね', 'me-ga-ne', '👓'],
  ];
  const WORDS_B = [
    ['たぬき', 'ta-nu-ki', '🦝'], ['とまと', 'to-ma-to', '🍅'], ['ごりら', 'go-ri-ra', '🦍'], ['こあら', 'ko-a-ra', '🐨'],
    ['らくだ', 'ra-ku-da', '🐫'], ['ばなな', 'ba-na-na', '🍌'], ['たまご', 'ta-ma-go', '🥚'], ['きのこ', 'ki-no-ko', '🍄'],
    ['はなび', 'ha-na-bi', '🎆'], ['ひまわり', 'hi-ma-wa-ri', '🌻'], ['おにぎり', 'o-ni-gi-ri', '🍙'], ['からあげ', 'ka-ra-a-ge', '🍗'],
  ];
  const WORDS_C = [
    ['かみなり', 'ka-mi-na-ri', '⚡'], ['にわとり', 'ni-wa-to-ri', '🐔'], ['ゆきだるま', 'yu-ki-da-ru-ma', '⛄'],
    ['さかな', 'sa-ka-na', '🐟'], ['ひまわり', 'hi-ma-wa-ri', '🌻'], ['おにぎり', 'o-ni-gi-ri', '🍙'],
    ['たからばこ', 'ta-ka-ra-ba-ko', '🧰'], ['あさがお', 'a-sa-ga-o', '🌺'], ['とけい', 'to-ke-i', '⏰'],
    ['うさぎ', 'u-sa-gi', '🐰'], ['めだま', 'me-da-ma', '👁️'], ['なまこ', 'na-ma-ko', '🌊'],
  ];

  const STAGES = [
    { bpm: 92, words: 6, pool: WORDS_A, slot: () => 8, lead: 2.2, show: 'all',
      name: 'みえるおんぷ', intro: 'まずは文字を見ながら、ビートにあわせてうとう!' },
    { bpm: 108, words: 7, pool: WORDS_B, slot: () => 8, lead: 2.0, show: 'fade',
      name: 'きえるおんぷ', intro: 'おんぷの文字が<b>とちゅうできえる</b>!見えるうちにおぼえよう' },
    { bpm: 124, words: 8, pool: WORDS_C, slot: (n) => (n + 2) % 2 ? n + 3 : n + 2, lead: 1.8, show: 'none',
      name: 'ひらがなだけ', intro: 'おんぷはまっしろ!<b>ひらがなだけ</b>を見てローマ字をうとう' },
  ];
  const VOWELS = 'aiueo';
  const VOWEL_NOTE = { a: 523.25, i: 587.33, u: 659.25, e: 783.99, o: 880.0 }; // ドレミソラ
  const CHORDS = [[130.81, 164.81, 196.0], [110.0, 130.81, 164.81], [87.31, 110.0, 130.81], [98.0, 123.47, 146.83]];
  const HIT_X = 62, LANE_Y = 190;
  const W_PERFECT = 0.065, W_GOOD = 0.15;

  // ===== サウンド =====
  let actx = null, master = null, noiseBuf = null;
  function initAudio() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain(); master.gain.value = 0.9; master.connect(actx.destination);
        noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.3, actx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function tone(freq, at, dur, type = 'sine', vol = 0.08, slide = 0) {
    if (!actx) return;
    try {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), at + dur);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(vol, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g); g.connect(master);
      o.start(at); o.stop(at + dur + 0.02);
    } catch (e) { /* noop */ }
  }
  function noise(at, dur, vol, hp) {
    if (!actx) return;
    try {
      const s = actx.createBufferSource(); s.buffer = noiseBuf;
      const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
      const g = actx.createGain();
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(at); s.stop(at + dur + 0.02);
    } catch (e) { /* noop */ }
  }
  const nowA = () => (actx ? actx.currentTime : 0);
  const sKick = (at) => tone(120, at, 0.18, 'sine', 0.35, -80);
  const sSnare = (at) => { noise(at, 0.14, 0.18, 1500); tone(200, at, 0.08, 'triangle', 0.06); };
  const sHat = (at, v) => noise(at, 0.04, v, 7000);
  function sBass(at, f, dur) { tone(f / 2, at, dur, 'triangle', 0.12); }
  function sPad(at, chord, dur) { chord.forEach((f) => tone(f * 2, at, dur, 'sine', 0.018)); }
  function sVowel(ch, judge) {
    const at = nowA();
    tone(VOWEL_NOTE[ch], at, 0.28, 'square', judge === 'P' ? 0.05 : 0.035);
    tone(VOWEL_NOTE[ch] * 2, at, 0.18, 'sine', 0.025);
  }
  function sConso() { const at = nowA(); tone(1400, at, 0.04, 'square', 0.03); noise(at, 0.03, 0.05, 3000); }
  function sMiss() { tone(150, nowA(), 0.2, 'sawtooth', 0.06, -60); }
  function sBonus() { const at = nowA(); [783.99, 987.77, 1174.66].forEach((f, i) => tone(f, at + i * 0.06, 0.25, 'triangle', 0.05)); }
  function sFanfare(win) {
    const at = nowA();
    const seq = win ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    seq.forEach((f, i) => tone(f, at + i * 0.13, 0.3, 'triangle', 0.08));
  }

  // ===== 状態 =====
  let state = 'intro'; // intro / play / between / over
  let stageIdx = 0, score = 0, combo = 0, maxCombo = 0, voltage = 70;
  let notes = [], words = [], t0 = 0, perfT = 0, songEnd = 0, nextBeat = 0, totalBeats = 0;
  let cnt = { P: 0, G: 0, M: 0 }, stageCnt = { P: 0, G: 0, M: 0 };
  let pops = [], flashes = [], hitPulse = 0;
  let padOn = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // 曲の時刻(秒)。音の出力遅延ぶんだけ見た目と判定をうしろにずらす
  function songTime() {
    if (actx) {
      const lat = Math.min(0.1, actx.outputLatency || actx.baseLatency || 0);
      return actx.currentTime - t0 - lat;
    }
    return (performance.now() - perfT) / 1000;
  }

  function buildStage(i) {
    const st = STAGES[i];
    const beat = 60 / st.bpm;
    const picks = shuffle(st.pool.slice()).slice(0, st.words);
    notes = []; words = [];
    let b = 8; // 2小節のカウントイン
    picks.forEach(([kana, roma, emoji], wi) => {
      const syl = roma.split('-');
      const w = { kana, syl, emoji, start: b * beat, notes: [], miss: false, done: false };
      syl.forEach((s, si) => {
        const hasCons = s.length > 1;
        for (let ci = 0; ci < s.length; ci++) {
          const off = hasCons ? (ci === 0 ? 0 : 0.5) : 0;
          const n = { t: (b + si + off) * beat, ch: s[ci], w: wi, si, judged: false, res: null, vowel: VOWELS.includes(s[ci]) };
          notes.push(n); w.notes.push(n);
        }
      });
      words.push(w);
      b += st.slot(syl.length);
    });
    totalBeats = b + 2;
    songEnd = totalBeats * beat;
    buildPad(i);
  }

  function buildPad(i) {
    const set = new Set();
    STAGES[i].pool.forEach(([, r]) => r.replace(/-/g, '').split('').forEach((c) => set.add(c)));
    const vow = VOWELS.split('').filter((c) => set.has(c));
    const con = [...set].filter((c) => !VOWELS.includes(c)).sort();
    padEl.innerHTML = '';
    [...vow, ...con].forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = c; b.dataset.k = c;
      if (VOWELS.includes(c)) b.className = 'v';
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 90);
        press(c);
      });
      padEl.appendChild(b);
    });
    applyPad();
  }
  function applyPad() {
    padEl.classList.toggle('hidden', !padOn);
    padToggle.textContent = padOn ? '🎮 コントローラをかくす' : '🎮 コントローラ';
  }
  padToggle.addEventListener('click', () => { padOn = !padOn; applyPad(); });

  function startGame() {
    initAudio();
    stageIdx = 0; score = 0; combo = 0; maxCombo = 0; voltage = 70;
    cnt = { P: 0, G: 0, M: 0 };
    startStage(0);
  }
  function startStage(i) {
    initAudio();
    stageIdx = i;
    stageCnt = { P: 0, G: 0, M: 0 };
    voltage = Math.min(100, voltage + (i > 0 ? 20 : 0));
    pops = []; flashes = [];
    buildStage(i);
    t0 = nowA() + 0.15; perfT = performance.now() + 150;
    nextBeat = 0;
    intro.classList.add('hidden'); result.classList.add('hidden');
    state = 'play';
    updateHud();
  }

  // ===== ビートの先読みスケジュール =====
  function scheduleBeats() {
    if (!actx) return;
    const st = STAGES[stageIdx], beat = 60 / st.bpm;
    const horizon = actx.currentTime + 0.25;
    while (nextBeat < totalBeats && t0 + nextBeat * beat < horizon) {
      const at = t0 + nextBeat * beat;
      const inBar = nextBeat % 4;
      if (nextBeat < 8) { // カウントイン
        if (nextBeat >= 4) tone(inBar === 0 ? 1320 : 990, at, 0.06, 'square', 0.05);
        else sHat(at, 0.05);
      } else {
        const bar = Math.floor((nextBeat - 8) / 4);
        const chord = CHORDS[bar % 4];
        if (inBar === 0 || inBar === 2) sKick(at);
        if (inBar === 1 || inBar === 3) sSnare(at);
        sHat(at, 0.04); sHat(at + beat / 2, 0.025);
        sBass(at, inBar === 2 ? chord[2] : chord[0], beat * 0.8);
        if (inBar === 0) sPad(at, chord, beat * 3.8);
      }
      nextBeat++;
    }
  }

  // ===== 入力と判定 =====
  function firstOpen() { return notes.find((n) => !n.judged); }

  function press(ch) {
    if (state !== 'play') return;
    hitPulse = 1;
    const n = firstOpen();
    if (!n) return;
    const dt = songTime() - n.t;
    if (dt < -W_GOOD) return; // まだ遠い:無視
    if (ch !== n.ch) { judge(n, 'M', 'うちまちがい'); return; }
    judge(n, Math.abs(dt) <= W_PERFECT ? 'P' : 'G');
  }

  function judge(n, r, label) {
    n.judged = true; n.res = r;
    cnt[r]++; stageCnt[r]++;
    const w = words[n.w];
    if (r === 'M') {
      combo = 0; w.miss = true;
      voltage = Math.max(0, voltage - 11);
      sMiss();
      pushPop(label ? `${label} → ${n.ch}` : `MISS → ${n.ch}`, '#ff6b6b');
    } else {
      combo++; maxCombo = Math.max(maxCombo, combo);
      score += (r === 'P' ? 100 : 50) + Math.min(combo, 50) * 2;
      voltage = Math.min(100, voltage + (r === 'P' ? 3 : 1));
      if (n.vowel) sVowel(n.ch, r); else sConso();
      pushPop(r === 'P' ? 'PERFECT' : 'GOOD', r === 'P' ? '#ffe66d' : '#8ef0ff');
      flashes.push({ life: 1, vowel: n.vowel });
    }
    if (w.notes.every((x) => x.judged) && !w.done) {
      w.done = true;
      if (!w.miss) {
        score += 200 * (stageIdx + 1);
        sBonus();
        pops.push({ text: `${w.emoji} ノーミス +${200 * (stageIdx + 1)}`, color: '#ff9ad5', life: 1.4, y: 128, big: true });
      }
    }
    updateHud();
    if (voltage <= 0) endGame(false);
  }
  function pushPop(text, color) {
    pops = pops.filter((p) => p.big);
    pops.push({ text, color, life: 0.7, y: LANE_Y - 46 });
  }

  function updateHud() {
    hudStage.textContent = `ステージ${stageIdx + 1}/3`;
    hudCombo.textContent = `🔥 ${combo}`;
    hudScore.textContent = `⭐ ${score}`;
  }

  // ===== 進行 =====
  function update() {
    if (state !== 'play') return;
    scheduleBeats();
    const t = songTime();
    for (const n of notes) {
      if (n.judged) continue;
      if (t - n.t > W_GOOD) judge(n, 'M', 'おそい');
      else break;
      if (state !== 'play') return;
    }
    if (t > songEnd && notes.every((n) => n.judged)) endStage();
  }

  function acc(c) { const tot = c.P + c.G + c.M; return tot ? (c.P + c.G * 0.6) / tot : 0; }
  function rankOf(a) { return a >= 0.9 ? 'S' : a >= 0.75 ? 'A' : a >= 0.55 ? 'B' : 'C'; }

  function endStage() {
    if (stageIdx >= STAGES.length - 1) { endGame(true); return; }
    state = 'between';
    sFanfare(true);
    const nx = STAGES[stageIdx + 1];
    $('resultTitle').textContent = `ステージ${stageIdx + 1} クリア!`;
    $('resultBig').textContent = '🎉🎵';
    $('resultRank').innerHTML = `PERFECT ${stageCnt.P} / GOOD ${stageCnt.G} / MISS ${stageCnt.M}<br>せいかくさ ${Math.round(acc(stageCnt) * 100)}%`;
    $('resultText').innerHTML = `つぎは「${nx.name}」(BPM ${nx.bpm})<br>${nx.intro}<br>💗ボルテージが少し回復!`;
    $('nextBtn').classList.remove('hidden');
    $('retryBtn').classList.add('hidden');
    result.classList.remove('hidden');
  }

  function endGame(win) {
    state = 'over';
    sFanfare(win);
    const a = acc(cnt), rk = rankOf(a);
    $('resultTitle').textContent = win ? '全ステージクリア!' : 'ボルテージ切れ…';
    $('resultBig').textContent = win ? (rk === 'S' ? '🏆🎤✨' : '🎉🎤') : '😵🎵';
    $('resultRank').innerHTML = `⭐ スコア <b>${score}</b><br>🔥 さいだいコンボ ${maxCombo}<br>` +
      `PERFECT ${cnt.P} / GOOD ${cnt.G} / MISS ${cnt.M}<br>` +
      (win ? `ランク <b>${rk}</b>(せいかくさ ${Math.round(a * 100)}%)` : `ステージ${stageIdx + 1}「${STAGES[stageIdx].name}」でダウン`);
    $('resultText').innerHTML = win
      ? (rk === 'S' ? 'みごとなうたいっぷり!ひらがなだけでもバッチリ!' : 'ノーミスのことばをふやしてSランクをねらおう!')
      : 'ステージ3はひらがなだけ。ローマ字を頭の中でとなえながらうってみよう!';
    $('nextBtn').classList.add('hidden');
    $('retryBtn').classList.remove('hidden');
    result.classList.remove('hidden');
  }

  // ===== 描画 =====
  function currentWord(t) {
    const n = firstOpen();
    if (!n) return words[words.length - 1];
    const w = words[n.w];
    // 前のことばが終わっていて次がまだ遠いときも、次のことばを予告表示
    return w;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function draw(dtSec) {
    const st = STAGES[stageIdx];
    const t = state === 'play' ? songTime() : (state === 'intro' ? 0 : songTime());
    const beat = 60 / st.bpm;
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#24123f'); g.addColorStop(1, '#3b1d5e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // ビートにあわせて光る背景のスポットライト
    const ph = t > 0 ? 1 - ((t / beat) % 1) : 0;
    ctx.fillStyle = `rgba(255,95,162,${0.08 * ph})`;
    ctx.fillRect(0, 0, W, H);

    // ===== 上部:いまのことば =====
    if (words.length) {
      const w = currentWord(t);
      const open = firstOpen();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '40px sans-serif'; ctx.fillStyle = '#fff';
      ctx.fillText(w.emoji, 50, 52);
      // ひらがな(いまの音節をハイライト)
      const kana = w.kana.split('');
      ctx.font = 'bold 34px sans-serif';
      const kw = 38, kx0 = 200 - (kana.length - 1) * kw / 2;
      kana.forEach((k, i) => {
        const sylNotes = w.notes.filter((n) => n.si === i);
        const done = sylNotes.every((n) => n.judged);
        const bad = sylNotes.some((n) => n.res === 'M');
        const cur = open && open.w === words.indexOf(w) && open.si === i;
        ctx.fillStyle = bad ? '#ff8a8a' : done ? '#9cf29c' : cur ? '#ffe66d' : '#fff';
        ctx.fillText(k, kx0 + i * kw, 44);
      });
      // ローマ字(ステージ1・2のみ)
      if (st.show !== 'none') {
        ctx.font = 'bold 18px ui-monospace,Menlo,monospace';
        const letters = w.notes;
        const lw = 15, lx0 = 200 - (letters.length - 1) * lw / 2;
        letters.forEach((n, i) => {
          ctx.fillStyle = n.res === 'M' ? '#ff8a8a' : n.judged ? '#9cf29c' : n === open ? '#ffe66d' : 'rgba(255,255,255,.75)';
          ctx.fillText(n.ch, lx0 + i * lw, 84);
        });
      } else {
        ctx.font = '13px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fillText('ローマ字はかくれているよ', 200, 84);
      }
    }
    // ステージ名
    ctx.textAlign = 'left'; ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillText(`${st.name} ・ BPM ${st.bpm}`, 8, 112);

    // ===== レーン =====
    const speed = (W - HIT_X) / st.lead;
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(0, LANE_Y - 36, W, 72);
    // 小節線・拍線
    for (let b = Math.max(0, Math.floor(t / beat)); b < Math.floor(t / beat) + 12; b++) {
      const x = HIT_X + (b * beat - t) * speed;
      if (x < 0 || x > W) continue;
      ctx.strokeStyle = b % 4 === 0 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.12)';
      ctx.lineWidth = b % 4 === 0 ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x, LANE_Y - 36); ctx.lineTo(x, LANE_Y + 36); ctx.stroke();
    }
    // 判定まる
    const pr = 28 + hitPulse * 4;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(HIT_X, LANE_Y, pr, 0, Math.PI * 2); ctx.stroke();
    for (const f of flashes) {
      ctx.fillStyle = f.vowel ? `rgba(255,95,162,${f.life * 0.6})` : `rgba(80,220,255,${f.life * 0.6})`;
      ctx.beginPath(); ctx.arc(HIT_X, LANE_Y, 28 + (1 - f.life) * 20, 0, Math.PI * 2); ctx.fill();
    }
    // おんぷ(奥から描く)
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (n.judged && n.res !== 'M') continue;
      const x = HIT_X + (n.t - t) * speed;
      if (x > W + 30 || x < -30) continue;
      if (n.judged && n.res === 'M' && x < HIT_X - 40) continue;
      const r = n.vowel ? 22 : 16;
      ctx.globalAlpha = n.judged ? 0.35 : 1;
      ctx.fillStyle = n.judged ? '#777' : (n.vowel ? '#ff5fa2' : '#3cc8e8');
      ctx.beginPath(); ctx.arc(x, LANE_Y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      // 文字
      let la = 1;
      if (st.show === 'fade') la = Math.max(0, Math.min(1, (x - W * 0.42) / (W * 0.16)));
      else if (st.show === 'none') la = 0;
      if (n.judged) la = 1;
      if (la > 0) {
        ctx.globalAlpha = (n.judged ? 0.5 : 1) * la;
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${n.vowel ? 22 : 17}px ui-monospace,Menlo,monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(n.ch, x, LANE_Y + 1);
      }
      ctx.globalAlpha = 1;
    }

    // カウントイン表示
    if (state === 'play' && t < 8 * beat) {
      const left = Math.ceil(8 - t / beat);
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe66d'; ctx.font = 'bold 26px sans-serif';
      ctx.fillText(left > 4 ? 'よーい…' : String(left), W / 2 + 30, LANE_Y);
    }

    // ポップ
    for (const p of pops) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color; ctx.textAlign = 'center';
      ctx.font = p.big ? 'bold 18px sans-serif' : 'bold 16px sans-serif';
      ctx.fillText(p.text, p.big ? W / 2 : HIT_X + 40, p.y);
      ctx.globalAlpha = 1;
    }

    // ===== ボルテージ =====
    const gy = 262;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText('💗 ボルテージ', 10, gy);
    roundRect(110, gy - 9, 236, 18, 9); ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fill();
    const vw = 236 * voltage / 100;
    if (vw > 1) {
      roundRect(110, gy - 9, Math.max(18, vw), 18, 9);
      ctx.fillStyle = voltage < 30 ? '#ff6b6b' : voltage < 60 ? '#ffb347' : '#ff5fa2';
      ctx.fill();
    }
    // 進行バー
    const prog = Math.max(0, Math.min(1, t / songEnd));
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(10, 286, W - 20, 4);
    ctx.fillStyle = '#ffe66d'; ctx.fillRect(10, 286, (W - 20) * prog, 4);

    // アニメ更新
    hitPulse = Math.max(0, hitPulse - dtSec * 6);
    for (const f of flashes) f.life -= dtSec * 3;
    flashes = flashes.filter((f) => f.life > 0);
    for (const p of pops) { p.life -= dtSec; p.y -= dtSec * (p.big ? 10 : 24); }
    pops = pops.filter((p) => p.life > 0);
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update();
    draw(dt);
    requestAnimationFrame(loop);
  }

  // ===== イベント =====
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (state === 'intro') { e.preventDefault(); startGame(); }
      else if (state === 'between') { e.preventDefault(); startStage(stageIdx + 1); }
      else if (state === 'over') { e.preventDefault(); startGame(); }
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (/^[a-z]$/.test(k)) { e.preventDefault(); press(k); }
  });
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('nextBtn').addEventListener('click', () => startStage(stageIdx + 1));

  buildStage(0);
  notes = []; words = [];
  updateHud();
  requestAnimationFrame(loop);
})();
