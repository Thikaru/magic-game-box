// だしあいカード!そりグランプリ — レース×カード
(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);

  // ---- コース定義 ----
  const COLS = 8, ROWS = 5, N = COLS * ROWS; // 0..39
  const GOAL = N - 1;
  const CW = 42, CH = 52, OX = 12, OY = 4;
  const CORNER = {};
  [[7, 8, 3], [15, 16, 2], [23, 24, 4], [31, 32, 3]].forEach(([a, b, lim]) => { CORNER[a] = lim; CORNER[b] = lim; });
  const GIFTS = new Set([4, 19, 28]);

  function cellXY(i) {
    const r = Math.floor(i / COLS);
    const k = i % COLS;
    const c = r % 2 === 0 ? k : COLS - 1 - k;
    return { x: OX + c * CW + CW / 2, y: OY + r * CH + CH / 2 };
  }
  function posXY(p) {
    p = Math.max(0, Math.min(GOAL, p));
    const a = Math.floor(p), b = Math.min(GOAL, a + 1), t = p - a;
    const A = cellXY(a), B = cellXY(b);
    return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t };
  }

  // ---- カード ----
  const BASE_DECK = [1, 2, 2, 3, 3, 4, 4, 5, 5, 6];
  const mkCard = (v, kind = 'n') => ({ v, kind });
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function cardLabel(c) { return c.kind === 'junk' ? '😵1' : c.kind === 'drift' ? '⛸4' : (c.v === 6 ? '🥕6' : String(c.v)); }

  // ---- 状態 ----
  let racers = [];
  let turn = 1;
  let state = 'intro'; // intro | select | resolve | over
  let sel = -1;
  let runId = 0;
  let finishSeq = 0;

  function makeRacer(name, emoji, color, isPlayer, pos, noise) {
    return { name, emoji, color, isPlayer, pos, dp: pos, noise,
      deck: shuffle(BASE_DECK.map((v) => mkCard(v))), discard: [], hand: [],
      finished: false, finishKey: 0, played: null, flash: '' };
  }

  function refill(r) {
    while (r.hand.length < 3) {
      if (!r.deck.length) {
        if (!r.discard.length) break;
        r.deck = shuffle(r.discard); r.discard = [];
      }
      r.hand.push(r.deck.pop());
    }
    if (r.isPlayer) r.hand.sort((a, b) => a.v - b.v || (a.kind > b.kind ? 1 : -1));
  }

  // 他のソリを無視した着地予測
  function simulate(pos, card) {
    const v = card.v;
    for (let i = pos + 1; i <= pos + v; i++) {
      if (i > GOAL) break;
      if (card.kind !== 'drift' && CORNER[i] !== undefined && v > CORNER[i]) return { to: i, slip: true };
    }
    return { to: pos + v, slip: false };
  }

  function occupied(i, except) {
    if (i >= GOAL) return false;
    return racers.some((o) => o !== except && !o.finished && o.pos === i);
  }

  // ---- CPU ----
  function aiPick(r) {
    let best = 0, bestScore = -Infinity;
    r.hand.forEach((c, idx) => {
      const s = simulate(r.pos, c);
      let score = s.to - r.pos;
      if (s.slip) score -= 4.5;
      if (c.kind === 'junk') score += 1.2; // 早めにすてたい
      if (c.kind === 'drift') {
        // コーナーが近いときに使いたい
        let near = false;
        for (let i = r.pos + 1; i <= r.pos + 4; i++) if (CORNER[i] !== undefined) near = true;
        score += near ? 1.5 : -1.5;
      }
      score += (Math.random() - 0.5) * r.noise;
      if (score > bestScore) { bestScore = score; best = idx; }
    });
    return best;
  }

  // ---- 進行 ----
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

  function startGame() {
    runId++;
    turn = 1; sel = -1; finishSeq = 0;
    racers = [
      makeRacer('あなた', '🦌', '#e8414f', true, 2, 0),
      makeRacer('ペンギン', '🐧', '#3c7fe0', false, 3, 1.3),
      makeRacer('キツネ', '🦊', '#f08a2c', false, 1, 2.8),
      makeRacer('クマ', '🐻', '#7a5230', false, 0, 2.0),
    ];
    racers.forEach(refill);
    $('intro').classList.add('hidden');
    $('result').classList.add('hidden');
    $('reveal').innerHTML = '';
    setMsg('カードをえらんでね。コーナーのせいげん速度に気をつけて!');
    state = 'select';
    renderHand(); updateHud();
  }

  function setMsg(t) { $('msg').textContent = t; }

  function playerRankNow() {
    const me = racers[0];
    const val = (r) => (r.finished ? 1e6 - r.finishKey : r.pos);
    return 1 + racers.filter((r) => r !== me && val(r) > val(me)).length;
  }

  function updateHud() {
    const me = racers[0];
    $('hudTurn').textContent = 'ターン ' + turn;
    $('hudRank').textContent = 'いま ' + playerRankNow() + 'い';
    $('hudLeft').textContent = 'ゴールまで ' + Math.max(0, GOAL - me.pos);
    $('pile').textContent = '山札 ' + me.deck.length + 'まい / すて札 ' + me.discard.length + 'まい';
  }

  function renderHand() {
    const me = racers[0];
    const box = $('hand');
    box.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const c = me.hand[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card';
      if (!c) { b.classList.add('empty'); box.appendChild(b); continue; }
      if (c.kind !== 'n') b.classList.add(c.kind);
      if (i === sel) b.classList.add('sel');
      b.disabled = state !== 'select';
      const s = simulate(me.pos, c);
      const sub = c.kind === 'junk' ? 'つかうと消える' : c.kind === 'drift' ? 'スリップしない' : (s.slip ? '⚠スリップ!' : (i + 1) + 'キー');
      b.innerHTML = '<span class="n">' + cardLabel(c) + '</span><small>' + sub + '</small>';
      b.addEventListener('click', () => choose(i));
      box.appendChild(b);
    }
    const go = $('goBtn');
    go.disabled = state !== 'select' || sel < 0;
    go.textContent = state !== 'select' ? 'すすみちゅう…' : (sel < 0 ? 'カードをえらんでね' : cardLabel(me.hand[sel]) + ' ですすむ!');
  }

  function choose(i) {
    if (state !== 'select') return;
    const me = racers[0];
    if (!me.hand[i]) return;
    if (sel === i) { confirm(); return; }
    sel = i;
    const s = simulate(me.pos, me.hand[i]);
    if (s.slip) setMsg('⚠ このカードだとコーナー(せいげん' + CORNER[s.to] + ')でスリップしちゃう!');
    else setMsg('🦌 ' + cardLabel(me.hand[i]) + ' マスすすむ予定。小さい数字の人が先にうごくよ。');
    renderHand();
  }

  function takeCard(r, idx) {
    const c = r.hand.splice(idx, 1)[0];
    if (c.kind === 'n') r.discard.push(c);
    return c;
  }

  async function confirm() {
    if (state !== 'select' || sel < 0) return;
    state = 'resolve';
    const my = runId;
    const active = racers.filter((r) => !r.finished);
    active.forEach((r) => { r.played = takeCard(r, r.isPlayer ? sel : aiPick(r)); });
    sel = -1;
    renderHand();
    showReveal(active);
    setMsg('オープン!小さい数字からすすむよ');
    await sleep(800); if (my !== runId) return;

    const order = active.slice().sort((a, b) => a.played.v - b.played.v || b.pos - a.pos);
    for (const r of order) {
      await moveRacer(r, my);
      if (my !== runId) return;
      await sleep(250); if (my !== runId) return;
    }

    // スリップストリーム(前から順に)
    const byPos = racers.filter((r) => !r.finished).sort((a, b) => b.pos - a.pos);
    for (const r of byPos) {
      const ahead2 = r.pos + 2;
      if (ahead2 < GOAL && occupied(ahead2, r) && !occupied(r.pos + 1, r)) {
        setMsg('💨 ' + r.emoji + ' ' + r.name + ' スリップストリーム!+1マス');
        r.flash = '💨';
        await animateTo(r, r.pos + 1, my); if (my !== runId) return;
        checkGift(r);
        await sleep(350); if (my !== runId) return;
        r.flash = '';
      }
    }

    racers.forEach(refill);
    turn++;
    updateHud();

    const me = racers[0];
    const cpuDone = racers.filter((r) => !r.isPlayer && r.finished).length;
    if (me.finished || cpuDone === 3) { endGame(); return; }
    state = 'select';
    renderHand();
    if (!$('msg').textContent.startsWith('💨')) setMsg('つぎのカードをえらんでね');
  }

  function showReveal(active) {
    const box = $('reveal');
    box.innerHTML = '';
    racers.forEach((r) => {
      const d = document.createElement('div');
      if (r.isPlayer) d.className = 'me';
      d.style.color = '#fff';
      d.textContent = r.emoji + ' ' + (active.includes(r) ? cardLabel(r.played) : '🏁');
      box.appendChild(d);
    });
  }

  async function animateTo(r, to, my) {
    const from = r.pos;
    const steps = Math.max(1, Math.abs(Math.min(to, GOAL) - from));
    const dur = 110 * steps;
    const t0 = performance.now();
    while (true) {
      const t = Math.min(1, (performance.now() - t0) / dur);
      r.dp = from + (Math.min(to, GOAL) - from) * t;
      await sleep(16);
      if (my !== runId) return;
      if (t >= 1) break;
    }
    r.pos = to;
    r.dp = Math.min(to, GOAL);
  }

  function checkGift(r) {
    if (GIFTS.has(r.pos)) {
      r.discard.push(mkCard(4, 'drift'));
      if (r.isPlayer) setMsg('🎁 ⛸ドリフトカードをゲット!(すて札に入ったよ)');
      return true;
    }
    return false;
  }

  async function moveRacer(r, my) {
    const card = r.played;
    const sim = simulate(r.pos, card);
    let target = sim.to;
    let blocked = false;
    if (target < GOAL) {
      while (target > r.pos && occupied(target, r)) { target--; blocked = true; }
    }
    let text = r.emoji + ' ' + r.name + ' ' + cardLabel(card) + 'マス';
    if (sim.slip) text = '💥 ' + r.emoji + ' ' + r.name + ' スピードオーバーでスリップ!😵がまざった';
    else if (blocked) text = '🚧 ' + r.emoji + ' ' + r.name + ' つまった!手前でストップ';
    setMsg(text);
    r.flash = sim.slip ? '💥' : blocked ? '🚧' : '';
    await animateTo(r, target, my); if (my !== runId) return;
    if (sim.slip) r.deck.push(mkCard(1, 'junk'));
    if (r.pos >= GOAL) {
      r.finished = true;
      // 同じターンなら、カード上どこまで行けたか(オーバーした分)で順位
      r.finishKey = turn * 1000 - (sim.to - GOAL) * 10 + (finishSeq++ * 0.01);
      setMsg('🏁 ' + r.emoji + ' ' + r.name + ' ゴール!');
    } else if (checkGift(r) && !r.isPlayer) {
      setMsg(text + '(🎁ゲット)');
    }
    updateHud();
    await sleep(150);
    r.flash = '';
  }

  // ---- 終了 ----
  function endGame() {
    state = 'over';
    const me = racers[0];
    const rankVal = (r) => (r.finished ? -1e6 + r.finishKey : -r.pos);
    const ranked = racers.slice().sort((a, b) => rankVal(a) - rankVal(b));
    const myRank = ranked.indexOf(me) + 1;
    const titles = ['🏆 ゆうしょう!', '🥈 おしい!2い', '🥉 3い', '😢 4い…'];
    $('resultTitle').textContent = titles[myRank - 1];
    $('resultRank').textContent = myRank + 'い';
    $('resultList').innerHTML = ranked.map((r, i) =>
      (i + 1) + 'い ' + r.emoji + ' ' + r.name + (r.finished ? ' 🏁' : '(のこり' + (GOAL - r.pos) + 'マス)')).join('<br>');
    const turns = turn - 1;
    $('resultDetail').textContent = me.finished ? turns + 'ターンでゴール!' : 'つぎはコーナーまえに小さいカードをのこしておこう。';
    let best = null;
    try { best = JSON.parse(localStorage.getItem('card-sled-gp-best') || 'null'); } catch (e) { best = null; }
    const cur = { rank: myRank, turns: me.finished ? turns : null };
    let isNew = false;
    if (!best || myRank < best.rank || (myRank === best.rank && me.finished && (best.turns == null || turns < best.turns))) {
      best = cur; isNew = true;
      try { localStorage.setItem('card-sled-gp-best', JSON.stringify(best)); } catch (e) { /* ignore */ }
    }
    $('resultBest').textContent = (isNew ? '✨ じこベスト!' : 'じこベスト: ') + best.rank + 'い' + (best.turns != null ? ' / ' + best.turns + 'ターン' : '');
    renderHand();
    setTimeout(() => { if (state === 'over') $('result').classList.remove('hidden'); }, 700);
  }

  // ---- 描画 ----
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#eaf4ff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 道
    ctx.strokeStyle = '#b7cbe3'; ctx.lineWidth = 30; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < N; i++) { const p = cellXY(i); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
    ctx.stroke();

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < N; i++) {
      const p = cellXY(i);
      const isC = CORNER[i] !== undefined;
      ctx.fillStyle = i === GOAL ? '#fff' : isC ? '#ffb347' : GIFTS.has(i) ? '#ffe9f0' : '#ffffff';
      roundRect(p.x - 18, p.y - 22, 36, 44, 7); ctx.fill();
      ctx.strokeStyle = isC ? '#d9731a' : '#9fb3cc'; ctx.lineWidth = isC ? 2 : 1; ctx.stroke();
      if (i === GOAL) {
        for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 3; xx++) {
          if ((xx + yy) % 2) { ctx.fillStyle = '#333'; ctx.fillRect(p.x - 18 + xx * 12, p.y - 22 + yy * 11, 12, 11); }
        }
      } else if (isC) {
        ctx.fillStyle = '#7a3a00'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('⚠' + CORNER[i], p.x, p.y - 13);
      } else if (GIFTS.has(i)) {
        ctx.font = '12px sans-serif'; ctx.fillText('🎁', p.x, p.y - 12);
      } else {
        ctx.fillStyle = '#9fb3cc'; ctx.font = '9px sans-serif'; ctx.fillText(String(i), p.x, p.y - 14);
      }
    }

    // 選択中カードのゴースト
    const me = racers[0];
    if (state === 'select' && sel >= 0 && me && me.hand[sel]) {
      const s = simulate(me.pos, me.hand[sel]);
      const p = cellXY(Math.min(GOAL, s.to));
      ctx.setLineDash([4, 3]); ctx.lineWidth = 3;
      ctx.strokeStyle = s.slip ? '#e8414f' : '#2e9e5a';
      ctx.beginPath(); ctx.arc(p.x, p.y + 4, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (s.slip) { ctx.font = '16px sans-serif'; ctx.fillText('💥', p.x + 14, p.y - 16); }
    }

    // ソリ
    const finishedList = racers.filter((r) => r.finished);
    racers.forEach((r) => {
      let p = posXY(r.dp);
      if (r.finished && r.dp >= GOAL) {
        const k = finishedList.indexOf(r);
        p = { x: p.x - 10 + (k % 2) * 20, y: p.y - 10 + Math.floor(k / 2) * 20 };
      }
      const size = r.finished ? 16 : 24;
      ctx.fillStyle = r.color;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 12, size * 0.6, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.font = size + 'px sans-serif';
      ctx.fillText(r.emoji, p.x, p.y + 3);
      if (r.isPlayer && !r.finished) {
        ctx.fillStyle = '#e8414f'; ctx.font = 'bold 9px sans-serif'; ctx.fillText('YOU', p.x, p.y - 15);
      }
      if (r.flash) { ctx.font = '14px sans-serif'; ctx.fillText(r.flash, p.x + 14, p.y - 14); }
    });

    requestAnimationFrame(draw);
  }

  // ---- 入力 ----
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('goBtn').addEventListener('click', confirm);
  window.addEventListener('keydown', (e) => {
    if (state === 'intro' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); startGame(); return; }
    if (state === 'over' && !$('result').classList.contains('hidden') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); startGame(); return;
    }
    if (state !== 'select') return;
    if (e.key === '1' || e.key === '2' || e.key === '3') { choose(Number(e.key) - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); confirm(); }
  });

  // 初期表示(説明画面の裏にコースを描く)
  racers = [
    makeRacer('あなた', '🦌', '#e8414f', true, 2, 0),
    makeRacer('ペンギン', '🐧', '#3c7fe0', false, 3, 0),
    makeRacer('キツネ', '🦊', '#f08a2c', false, 1, 0),
    makeRacer('クマ', '🐻', '#7a5230', false, 0, 0),
  ];
  updateHud();
  requestAnimationFrame(draw);
})();
