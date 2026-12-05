'use strict';
(() => {
  // ===== データ =====
  const POOL = [
    ['🦌', 'トナカイ'], ['🐧', 'ペンギン'], ['🐻‍❄️', 'シロクマ'], ['🦊', 'キツネ'],
    ['🐰', 'ウサギ'], ['🦉', 'フクロウ'], ['🐿️', 'リス'], ['⛄', 'ゆきだるま'],
  ];
  const ITEMS = [['🍪', 'クッキー'], ['🍰', 'ケーキ'], ['🍬', 'キャンディ'], ['🍩', 'ドーナツ'], ['🍫', 'チョコ'], ['🧁', 'カップケーキ']];
  const STAGES = [
    { n: 3, rule: 'R1', rounds: 3, time: 45, name: 'ステージ1',
      ruleShort: 'はんにんだけがうそつき',
      ruleText: '<b>はんにんだけがうそをつく</b>。ほかのみんなはほんとうのことを言うよ。' },
    { n: 4, rule: 'R2', rounds: 3, time: 60, name: 'ステージ2',
      ruleShort: 'うそつきは1ぴき(はんにんとはかぎらない)',
      ruleText: 'うそつきは<b>1ぴきだけ</b>。でも、<b>はんにんがうそつきとはかぎらない</b>!しょうじきなはんにんもいるよ。' },
    { n: 4, rule: 'R3', rounds: 2, time: 70, name: 'ステージ3',
      ruleShort: 'うそつきは2ひき',
      ruleText: 'うそつきは<b>2ひき</b>。はんにんはうそつきかもしれないし、しょうじきかもしれない。' },
    { n: 5, rule: 'R4', rounds: 2, time: 80, name: 'ステージ4',
      ruleShort: 'はんにんはうそつき+なかまがいるかも',
      ruleText: 'はんにんは<b>かならずうそつき</b>。でも<b>ほかにもうそつきがいるかも</b>(なんびきかはひみつ)!' },
  ];
  const TOTAL_ROUNDS = STAGES.reduce((a, s) => a + s.rounds, 0);

  // ===== DOM =====
  const $ = (id) => document.getElementById(id);
  const el = {
    stage: $('hudStage'), life: $('hudLife'), time: $('hudTime'), score: $('hudScore'),
    sceneIcon: $('sceneIcon'), sceneText: $('sceneText'), ruleChip: $('ruleChip'),
    cards: $('cards'), panel: $('panel'), panelMsg: $('panelMsg'), nextBtn: $('nextBtn'),
    intro: $('intro'), startBtn: $('startBtn'),
    stageOv: $('stageOv'), stageTitle: $('stageTitle'), stageRule: $('stageRule'), stageGo: $('stageGo'),
    result: $('result'), resultTitle: $('resultTitle'), resultMsg: $('resultMsg'), resultScore: $('resultScore'),
    resultRank: $('resultRank'), resultBest: $('resultBest'), retryBtn: $('retryBtn'),
  };

  // ===== サウンド =====
  let actx = null;
  function initAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.12, delay = 0) {
    if (!actx) return;
    const t = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    ask() { tone(660, 0.08, 'triangle', 0.1); tone(880, 0.1, 'triangle', 0.08, 0.07); },
    arm() { tone(440, 0.08, 'square', 0.06); },
    ok() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.12, i * 0.09)); },
    ng() { tone(220, 0.25, 'sawtooth', 0.1); tone(160, 0.35, 'sawtooth', 0.09, 0.18); },
    tick() { tone(1200, 0.04, 'square', 0.04); },
    stage() { [392, 523, 659].forEach((f, i) => tone(f, 0.14, 'triangle', 0.1, i * 0.1)); },
  };

  // ===== 推理パズル生成 =====
  const rnd = (n) => Math.floor(Math.random() * n);
  const bit = (L, i) => (L >> i) & 1;
  const popcount = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };

  function ruleOK(rule, c, L) {
    switch (rule) {
      case 'R1': return L === (1 << c);
      case 'R2': return popcount(L) === 1;
      case 'R3': return popcount(L) === 2;
      case 'R4': return bit(L, c) === 1;
    }
    return false;
  }

  // 発言が「世界(c=はんにん, L=うそつき集合)」で真か
  function evalStmt(st, c, L) {
    switch (st.type) {
      case 'accuse': return c === st.t;
      case 'deny': return c !== st.t;
      case 'liar': return bit(L, st.t) === 1;
      case 'honest': return bit(L, st.t) === 0;
      case 'above': return c < st.s;
      case 'below': return c > st.s;
      case 'near': return Math.abs(c - st.s) === 1;
    }
    return false;
  }

  function randomStmt(s, n) {
    const others = [];
    for (let i = 0; i < n; i++) if (i !== s) others.push(i);
    const t = others[rnd(others.length)];
    const types = ['accuse', 'accuse', 'deny', 'deny', 'liar', 'liar', 'honest', 'near'];
    if (s > 0) types.push('above');
    if (s < n - 1) types.push('below');
    const type = types[rnd(types.length)];
    if (type === 'deny') return { type, s, t: Math.random() < 0.35 ? s : t };
    return { type, s, t };
  }

  function worldsOf(rule, n, stmts) {
    const res = [];
    for (let c = 0; c < n; c++) {
      for (let L = 0; L < (1 << n); L++) {
        if (!ruleOK(rule, c, L)) continue;
        let ok = true;
        for (const st of stmts) {
          if (evalStmt(st, c, L) !== (bit(L, st.s) === 0)) { ok = false; break; }
        }
        if (ok) res.push({ c, L });
      }
    }
    return res;
  }

  function generate(stage) {
    const { n, rule } = stage;
    let fallback = null;
    for (let tries = 0; tries < 4000; tries++) {
      const c = rnd(n);
      let L;
      if (rule === 'R1') L = 1 << c;
      else if (rule === 'R2') L = 1 << rnd(n);
      else if (rule === 'R3') { const a = rnd(n); let b; do { b = rnd(n); } while (b === a); L = (1 << a) | (1 << b); }
      else { L = 1 << c; for (let i = 0; i < n; i++) if (i !== c && Math.random() < 0.4) L |= 1 << i; }

      const stmts = [];
      const used = new Set();
      for (let s = 0; s < n; s++) {
        const wantTrue = bit(L, s) === 0;
        let st = null;
        for (let k = 0; k < 80; k++) {
          const cand = randomStmt(s, n);
          const key = cand.type + ':' + cand.t;
          if (evalStmt(cand, c, L) === wantTrue && !(used.has(key) && k < 60)) { st = cand; used.add(key); break; }
        }
        if (!st) break;
        stmts.push(st);
      }
      if (stmts.length !== n) continue;

      const ws = worldsOf(rule, n, stmts);
      if (ws.length !== 1) continue;
      // どの発言も、ひとつだけではんにんが決まらないこと(ききこみの読み合いのため)
      let trivial = false;
      for (const st of stmts) {
        const cs = new Set(worldsOf(rule, n, [st]).map((w) => w.c));
        if (cs.size <= 1) { trivial = true; break; }
      }
      if (trivial) { fallback = fallback || { c, L, stmts }; continue; }
      return { c, L, stmts };
    }
    return fallback;
  }

  // ===== テキスト =====
  function stmtText(st, names) {
    const T = names[st.t];
    switch (st.type) {
      case 'accuse': return `${T}がこっそりたべてるのを見たよ!`;
      case 'deny': return st.t === st.s ? 'ぼくはたべてないよ!' : `${T}はたべてないよ。ずっといっしょだったもん。`;
      case 'liar': return `${T}はうそつきだよ!`;
      case 'honest': return `${T}はほんとうのことを言ってるよ。`;
      case 'above': return 'はんにんは、ぼくより<b>上</b>のならびにいるよ。';
      case 'below': return 'はんにんは、ぼくより<b>下</b>のならびにいるよ。';
      case 'near': return 'はんにんは、ぼくの<b>すぐとなり</b>(1つ上か下)にいるよ。';
    }
    return '';
  }

  // ===== 状態 =====
  let st = null; // ゲーム状態
  let timerId = null;
  let best = 0;
  try { best = Number(localStorage.getItem('cookie-culprit-best')) || 0; } catch (e) { best = 0; }

  function stageOfRound(r) {
    let acc = 0;
    for (let i = 0; i < STAGES.length; i++) {
      if (r < acc + STAGES[i].rounds) return { idx: i, first: r === acc };
      acc += STAGES[i].rounds;
    }
    return { idx: STAGES.length - 1, first: false };
  }

  function updateHud() {
    if (!st) return;
    const si = stageOfRound(Math.min(st.round, TOTAL_ROUNDS - 1)).idx;
    el.stage.textContent = `${STAGES[si].name} ・ じけん ${Math.min(st.round + 1, TOTAL_ROUNDS)}/${TOTAL_ROUNDS}`;
    el.life.textContent = '❤️'.repeat(st.hearts) + '🤍'.repeat(Math.max(0, 3 - st.hearts));
    el.time.textContent = `⏱ ${Math.ceil(st.timeLeft)}`;
    el.time.classList.toggle('low', st.phase === 'play' && st.timeLeft <= 10);
    el.score.textContent = `${st.score}てん`;
  }

  function startGame() {
    initAudio();
    st = { round: 0, hearts: 3, score: 0, correct: 0, phase: 'idle', timeLeft: 0, puzzle: null, sel: 0, armed: -1, armTimer: null };
    el.intro.classList.add('hidden');
    el.result.classList.add('hidden');
    beginRound();
  }

  function beginRound() {
    const { idx, first } = stageOfRound(st.round);
    const stage = STAGES[idx];
    st.stage = stage;
    const puzzle = generate(stage);
    // キャラクターとおかしをえらぶ
    const pool = POOL.slice();
    const chars = [];
    for (let i = 0; i < stage.n; i++) chars.push(pool.splice(rnd(pool.length), 1)[0]);
    const item = ITEMS[rnd(ITEMS.length)];
    st.puzzle = { ...puzzle, chars, names: chars.map((c) => c[1]), item, heard: new Array(stage.n).fill(false) };
    st.timeLeft = stage.time;
    st.sel = 0; st.armed = -1;
    el.sceneIcon.textContent = item[0];
    el.sceneText.innerHTML = `サンタさんの<b>${item[1]}</b>がきえた!<br>たべちゃったのはだれ?`;
    el.ruleChip.innerHTML = `📜 ${stage.ruleShort}`;
    el.panel.classList.add('hidden');
    renderCards();
    updateHud();
    if (first) {
      st.phase = 'stageIntro';
      el.stageTitle.textContent = `${stage.name}(${stage.n}ひき)`;
      el.stageRule.innerHTML = stage.ruleText;
      el.stageOv.classList.remove('hidden');
      sfx.stage();
    } else {
      startPlay();
    }
  }

  function startPlay() {
    el.stageOv.classList.add('hidden');
    st.phase = 'play';
    st.last = performance.now();
    clearInterval(timerId);
    timerId = setInterval(tickTimer, 100);
    renderCards();
    updateHud();
  }

  function tickTimer() {
    if (!st || st.phase !== 'play') return;
    const now = performance.now();
    const before = Math.ceil(st.timeLeft);
    st.timeLeft = Math.max(0, st.timeLeft - (now - st.last) / 1000);
    st.last = now;
    if (Math.ceil(st.timeLeft) !== before && st.timeLeft <= 5 && st.timeLeft > 0) sfx.tick();
    updateHud();
    if (st.timeLeft <= 0) finishRound(-1);
  }

  function renderCards() {
    const p = st.puzzle;
    const review = st.phase === 'review';
    el.cards.innerHTML = '';
    p.chars.forEach((ch, i) => {
      const card = document.createElement('div');
      card.className = 'card';
      if (st.phase === 'play' && st.sel === i) card.classList.add('sel');
      const liar = bit(p.L, i) === 1;
      if (review) {
        card.classList.add(liar ? 'liar' : 'honest');
        if (i === p.c) card.classList.add('culprit');
        if (i === st.picked && i !== p.c) card.classList.add('wrongpick');
      }
      const who = document.createElement('div');
      who.className = 'who';
      who.innerHTML = `<span class="num">${i + 1}</span><span class="face">${ch[0]}</span><span class="nm">${ch[1]}</span>`;
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      if (p.heard[i] || review) {
        bubble.innerHTML = `「${stmtText(p.stmts[i], p.names)}」`;
        if (!p.heard[i]) bubble.classList.add('unheard');
        if (review) {
          const tag = document.createElement('div');
          tag.className = 'tag';
          tag.innerHTML = (liar ? '❌ うそ' : '⭕ ほんとう') + (i === p.c ? ` ・ <b>${p.item[0]} はんにん!</b>` : '');
          bubble.appendChild(tag);
        }
      } else {
        bubble.classList.add('hiddenSt');
        bubble.textContent = '……(まだきいていない)';
      }
      const btns = document.createElement('div');
      btns.className = 'cbtns';
      if (!review) {
        const ask = document.createElement('button');
        ask.type = 'button';
        ask.className = 'ask';
        ask.textContent = p.heard[i] ? '✔ きいた' : '💬 きく';
        ask.disabled = p.heard[i] || st.phase !== 'play';
        ask.addEventListener('click', () => { st.sel = i; doAsk(i); });
        const acc = document.createElement('button');
        acc.type = 'button';
        acc.className = 'acc' + (st.armed === i ? ' armed' : '');
        acc.textContent = st.armed === i ? 'ほんとに?' : '👉 はんにん';
        acc.disabled = st.phase !== 'play';
        acc.addEventListener('click', () => { st.sel = i; doAccuse(i); });
        btns.append(ask, acc);
      }
      card.append(who, bubble, btns);
      el.cards.appendChild(card);
    });
  }

  function doAsk(i) {
    if (!st || st.phase !== 'play' || st.puzzle.heard[i]) return;
    st.puzzle.heard[i] = true;
    st.armed = -1;
    sfx.ask();
    renderCards();
  }

  function doAccuse(i) {
    if (!st || st.phase !== 'play') return;
    if (st.armed !== i) {
      st.armed = i;
      sfx.arm();
      clearTimeout(st.armTimer);
      st.armTimer = setTimeout(() => { if (st && st.armed === i && st.phase === 'play') { st.armed = -1; renderCards(); } }, 2500);
      renderCards();
      return;
    }
    finishRound(i);
  }

  function finishRound(pick) {
    clearInterval(timerId);
    clearTimeout(st.armTimer);
    st.armed = -1;
    const p = st.puzzle;
    st.picked = pick;
    st.phase = 'review';
    let msg;
    if (pick === p.c) {
      const unheard = p.heard.filter((h) => !h).length;
      const tb = Math.ceil(st.timeLeft) * 2;
      const gain = 100 + unheard * 40 + tb;
      st.score += gain;
      st.correct++;
      msg = `<span class="good">🎉 せいかい!</span> はんにんは ${p.chars[p.c][0]}${p.names[p.c]}!<br>` +
        `+100 / きかずに当てた ${unheard}こ ×40 / のこり時間 +${tb} → <b>+${gain}てん</b>`;
      sfx.ok();
    } else {
      st.hearts--;
      msg = (pick < 0 ? '<span class="bad">⏰ 時間ぎれ…</span>' : `<span class="bad">💦 ざんねん!</span> ${p.chars[pick][0]}${p.names[pick]}はちがったよ。`) +
        `<br>ほんとうのはんにんは ${p.chars[p.c][0]}<b>${p.names[p.c]}</b>。❤️-1`;
      sfx.ng();
    }
    msg += '<br><small>⭕=ほんとうを言った ❌=うそをついた</small>';
    const over = st.hearts <= 0 || st.round + 1 >= TOTAL_ROUNDS;
    el.panelMsg.innerHTML = msg;
    el.nextBtn.textContent = over ? 'けっかを見る' : 'つぎのじけんへ ▶';
    el.panel.classList.remove('hidden');
    renderCards();
    updateHud();
    el.panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function next() {
    if (!st || st.phase !== 'review') return;
    st.round++;
    if (st.hearts <= 0 || st.round >= TOTAL_ROUNDS) endGame();
    else beginRound();
  }

  function endGame() {
    st.phase = 'over';
    el.panel.classList.add('hidden');
    const cleared = st.hearts > 0;
    if (cleared) st.score += st.hearts * 100;
    const s = st.score;
    let rank = 'C', comment = 'まずは「ききこみ」をぜんぶして、じっくり考えてみよう。';
    if (cleared && s >= 2600) { rank = 'S'; comment = 'きかずに見ぬく、伝説の名たんてい!'; }
    else if (cleared && s >= 2000) { rank = 'A'; comment = 'すばらしい推理!あと少しで伝説級!'; }
    else if (cleared) { rank = 'B'; comment = 'ぜんぶのじけんをかいけつ!つぎは少ないききこみで当ててみよう。'; }
    if (s > best) { best = s; try { localStorage.setItem('cookie-culprit-best', String(best)); } catch (e) { /* ignore */ } }
    el.resultTitle.textContent = cleared ? '🕵️ ぜんじけんかいけつ!' : '🍪 じけんはめいきゅういり…';
    el.resultMsg.innerHTML = `かいけつ ${st.correct}/${TOTAL_ROUNDS} じけん` + (cleared ? `<br>のこり❤️ボーナス +${st.hearts * 100}` : '');
    el.resultScore.textContent = `${s}てん`;
    el.resultRank.innerHTML = `ランク <b>${rank}</b> ― ${comment}`;
    el.resultBest.textContent = `ベスト:${best}てん`;
    el.result.classList.remove('hidden');
    updateHud();
  }

  // ===== 入力 =====
  el.startBtn.addEventListener('click', startGame);
  el.retryBtn.addEventListener('click', startGame);
  el.stageGo.addEventListener('click', () => { initAudio(); if (st && st.phase === 'stageIntro') startPlay(); });
  el.nextBtn.addEventListener('click', next);

  document.addEventListener('keydown', (e) => {
    const k = e.key;
    if (!el.intro.classList.contains('hidden')) {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); startGame(); }
      return;
    }
    if (!el.result.classList.contains('hidden')) {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); startGame(); }
      return;
    }
    if (!st) return;
    if (st.phase === 'stageIntro') {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); startPlay(); }
      return;
    }
    if (st.phase === 'review') {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); next(); }
      return;
    }
    if (st.phase !== 'play') return;
    const n = st.puzzle.chars.length;
    if (/^[1-9]$/.test(k) && Number(k) <= n) { st.sel = Number(k) - 1; st.armed = -1; renderCards(); return; }
    if (k === 'ArrowUp') { e.preventDefault(); st.sel = (st.sel + n - 1) % n; st.armed = -1; renderCards(); }
    else if (k === 'ArrowDown') { e.preventDefault(); st.sel = (st.sel + 1) % n; st.armed = -1; renderCards(); }
    else if (k === ' ' || k === 'k' || k === 'K') { e.preventDefault(); doAsk(st.sel); }
    else if (k === 'Enter') { e.preventDefault(); doAccuse(st.sel); }
  });

  // テスト用に公開(ゲームには影響しない)
  window.__cookieCulprit = { generate, worldsOf, STAGES, get state() { return st; } };
})();
