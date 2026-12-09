'use strict';
// =====================================================================
//  えがいてすべれ!ゆきみちソリ便 — ロジック
//  前半: 物理エンジン・ステージ定義(DOM 非依存。node でも読み込める)
//  後半: 描画・入力・画面遷移(ブラウザのみ)
// =====================================================================

const W = 360, H = 540;
const GRAV = 900;          // px/s^2
const SLED_R = 9;          // ソリの当たり半径
const LINE_HALF = 2.5;     // ゆきの線の半分の太さ
const ROCK_HALF = 4;       // いわの半分の太さ
const DROP_IMPACT = 380;   // これ以上の強さでぶつかるとプレゼントが落ちる
const MAX_SPEED = 1000;
const RUN_LIMIT = 15;      // 1回のすべりの最大秒数
const STEP = 1 / 240;

// ---------------- ステージ ----------------
// seg: [x1,y1,x2,y2]  rocks=ふつうの地面 / bouncy=ぽよんこおり
// noDraw: [x,y,w,h]  fires: [x,y,r]  stars: [x,y]  goal: [x,y,w,h]
const STAGES = [
  { name: 'はじめのさか', ink: 520, start: [45, 88], ledge: [20, 100, 85, 112],
    goal: [262, 440, 80, 56], stars: [[170, 260]], fires: [], rocks: [], bouncy: [], noDraw: [],
    hint: 'ソリの下から🏠まで、ゆきの線でさかみちをかこう' },
  { name: 'たきびをとびこえて', ink: 460, start: [45, 88], ledge: [20, 100, 85, 112],
    goal: [268, 290, 76, 56], stars: [[175, 330]], fires: [[175, 505, 24], [230, 505, 24], [120, 505, 24]],
    rocks: [[262, 346, 344, 346]], bouncy: [], noDraw: [],
    hint: 'したには🔥!いきおいをつけて、のぼりざかで🏠へ' },
  { name: 'ひだりへUターン', ink: 680, start: [245, 78], ledge: [220, 88, 285, 100],
    goal: [18, 440, 80, 56], stars: [[290, 250]], fires: [[180, 520, 22]], rocks: [[18, 496, 98, 496]], bouncy: [], noDraw: [],
    hint: 'いちどみぎへすべってから、おりかえそう' },
  { name: 'かいちゃダメゾーン', ink: 640, start: [45, 80], ledge: [20, 92, 85, 104],
    goal: [270, 450, 76, 56], stars: [[60, 360]], fires: [[180, 520, 22]],
    rocks: [[270, 506, 346, 506]], bouncy: [], noDraw: [[95, 150, 175, 250]],
    hint: '🚫のなかには線がかけない。まわりみちしよう' },
  { name: 'いわかべジャンプ', ink: 480, start: [45, 88], ledge: [20, 100, 85, 112],
    goal: [262, 448, 80, 56], stars: [[200, 250]], fires: [[150, 515, 22]],
    rocks: [[205, 330, 205, 540], [205, 504, 345, 504]], bouncy: [], noDraw: [[205, 330, 155, 100]],
    hint: 'いわかべのむこうへ、ジャンプだいでとびこえろ' },
  { name: 'ぽよんとこおり', ink: 380, start: [45, 88], ledge: [20, 100, 85, 112],
    goal: [268, 170, 76, 56], stars: [[228, 395]], fires: [[165, 515, 24], [70, 515, 22]],
    rocks: [], bouncy: [[210, 485, 330, 485]], noDraw: [[100, 40, 170, 140]],
    hint: '🧊ぽよんこおりではねる!はねたあとの行き先にもかべをかこう' },
  { name: 'ほのおのすきま', ink: 560, start: [180, 64], ledge: [150, 82, 210, 72],
    goal: [140, 466, 80, 56], stars: [[105, 330]], fires: [[30, 230, 22], [175, 240, 22], [320, 230, 22], [180, 395, 24], [290, 430, 22]],
    rocks: [[140, 522, 220, 522]], bouncy: [], noDraw: [],
    hint: 'こんどはひだりへすべりだす。🔥と🔥のあいだをぬけよう' },
  { name: 'さいごのえんとつ', ink: 520, start: [45, 80], ledge: [20, 92, 85, 104],
    goal: [272, 150, 72, 56], stars: [[180, 470]], fires: [[110, 525, 20], [250, 525, 20]],
    rocks: [[230, 206, 345, 206], [230, 206, 230, 330]], bouncy: [[150, 500, 210, 500]], noDraw: [[95, 40, 120, 210]],
    hint: 'ぽよんでたかくはねて、えんとつの🏠へ!' },
];

// 線分の一覧を作る(type: 0=ゆきの線 1=いわ 2=ぽよん)
function buildSegments(stage, strokes) {
  const segs = [];
  const l = stage.ledge;
  segs.push({ x1: l[0], y1: l[1], x2: l[2], y2: l[3], half: ROCK_HALF, type: 1 });
  for (const r of stage.rocks) segs.push({ x1: r[0], y1: r[1], x2: r[2], y2: r[3], half: ROCK_HALF, type: 1 });
  for (const b of stage.bouncy) segs.push({ x1: b[0], y1: b[1], x2: b[2], y2: b[3], half: ROCK_HALF + 1, type: 2 });
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      segs.push({ x1: s[i - 1][0], y1: s[i - 1][1], x2: s[i][0], y2: s[i][1], half: LINE_HALF, type: 0 });
    }
  }
  return segs;
}

function newSim(stage, strokes) {
  return {
    x: stage.start[0], y: stage.start[1], vx: 0, vy: 0, t: 0,
    gifts: 3, stars: stage.stars.map(() => false), segs: buildSegments(stage, strokes),
    stillT: 0, cool: 0, result: null, angle: 0, events: [],
  };
}

function inRect(x, y, r) { return x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]; }

// 1ステップ進める。イベント(gift/star/bounce)は sim.events に積む
function stepSim(sim, stage) {
  if (sim.result) return;
  const dt = STEP;
  sim.t += dt;
  if (sim.cool > 0) sim.cool -= dt;
  sim.vy += GRAV * dt;
  sim.x += sim.vx * dt;
  sim.y += sim.vy * dt;
  let maxImpact = 0, touching = false, bounced = false, tx = 0, ty = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of sim.segs) {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
      const len2 = dx * dx + dy * dy;
      let u = len2 > 0 ? ((sim.x - s.x1) * dx + (sim.y - s.y1) * dy) / len2 : 0;
      u = Math.max(0, Math.min(1, u));
      const qx = s.x1 + dx * u, qy = s.y1 + dy * u;
      let nx = sim.x - qx, ny = sim.y - qy;
      const dist = Math.hypot(nx, ny);
      const rr = SLED_R + s.half;
      if (dist >= rr) continue;
      if (dist < 1e-6) { nx = 0; ny = -1; } else { nx /= dist; ny /= dist; }
      sim.x = qx + nx * rr; sim.y = qy + ny * rr;
      const vn = sim.vx * nx + sim.vy * ny;
      touching = true;
      tx = -ny; ty = nx;
      if (vn < 0) {
        if (s.type === 2) {
          const e = 0.92;
          sim.vx -= (1 + e) * vn * nx; sim.vy -= (1 + e) * vn * ny;
          if (-vn > 120) bounced = true;
        } else {
          sim.vx -= (1 + 0.05) * vn * nx; sim.vy -= (1 + 0.05) * vn * ny;
          if (-vn > maxImpact) maxImpact = -vn;
        }
      }
    }
  }
  if (touching) {
    const k = 1 - 0.12 * dt;
    sim.vx *= k; sim.vy *= k;
    sim.angle = Math.atan2(ty, tx);
  }
  const sp = Math.hypot(sim.vx, sim.vy);
  if (sp > MAX_SPEED) { sim.vx *= MAX_SPEED / sp; sim.vy *= MAX_SPEED / sp; }
  if (bounced) sim.events.push({ type: 'bounce' });
  if (maxImpact > DROP_IMPACT && sim.cool <= 0) {
    sim.gifts--; sim.cool = 0.3;
    sim.events.push({ type: 'gift', x: sim.x, y: sim.y, vx: sim.vx });
    if (sim.gifts <= 0) { sim.result = { ok: false, why: 'プレゼントがぜんぶおちちゃった' }; return; }
  }
  stage.stars.forEach((st, i) => {
    if (!sim.stars[i] && Math.hypot(st[0] - sim.x, st[1] - sim.y) < SLED_R + 13) {
      sim.stars[i] = true; sim.events.push({ type: 'star', x: st[0], y: st[1] });
    }
  });
  for (const f of stage.fires) {
    if (Math.hypot(f[0] - sim.x, f[1] - sim.y) < f[2] * 0.75 + SLED_R) {
      sim.result = { ok: false, why: 'あちち!たきびにつっこんだ' }; return;
    }
  }
  if (inRect(sim.x, sim.y, stage.goal)) { sim.result = { ok: true }; return; }
  if (sim.y > H + 30 || sim.x < -30 || sim.x > W + 30 || sim.y < -300) {
    sim.result = { ok: false, why: 'がめんのそとへとんでいった' }; return;
  }
  if (sp < 12) sim.stillT += dt; else sim.stillT = 0;
  if (sim.stillT > 1.2) { sim.result = { ok: false, why: 'とまっちゃった' }; return; }
  if (sim.t > RUN_LIMIT) { sim.result = { ok: false, why: 'じかんぎれ' }; }
}

function strokeLen(s) {
  let L = 0;
  for (let i = 1; i < s.length; i++) L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return L;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { STAGES, newSim, stepSim, strokeLen, W, H };
}

// =====================================================================
//  ブラウザ部分
// =====================================================================
if (typeof document !== 'undefined') (function () {
  const $ = (id) => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  const hudStage = $('hudStage'), hudHp = $('hudHp'), hudScore = $('hudScore');
  const inkFill = $('inkFill'), inkText = $('inkText'), msg = $('msg');
  const undoBtn = $('undoBtn'), clearBtn = $('clearBtn'), goBtn = $('goBtn');

  let state = 'intro';  // intro / draw / run / wait / over
  let stageIdx = 0, hp = 3, score = 0, strokes = [], cur = null, inkUsed = 0;
  let sim = null, particles = [], msgTimer = 0, totalStars = 0, totalGifts = 0, misses = 0;
  let trail = [];
  let snow = [];
  for (let i = 0; i < 50; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, s: 0.5 + Math.random() * 1.5 });

  // ---------- サウンド ----------
  let ac = null;
  function initAudio() {
    try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; }
  }
  function tone(freq, dur, type, vol, slide) {
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    star() { tone(1320, 0.12, 'triangle', 0.15); setTimeout(() => tone(1760, 0.15, 'triangle', 0.13), 70); },
    gift() { tone(300, 0.25, 'square', 0.1, 120); },
    bounce() { tone(420, 0.18, 'sine', 0.18, 880); },
    go() { tone(660, 0.08, 'triangle', 0.12); setTimeout(() => tone(990, 0.12, 'triangle', 0.12), 80); },
    clear() { [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.14), i * 90)); },
    fail() { tone(400, 0.35, 'sawtooth', 0.08, 110); },
  };

  // ---------- 便利 ----------
  const stage = () => STAGES[stageIdx];
  function inkLeft() { return Math.max(0, stage().ink - inkUsed); }
  function updateHud() {
    hudStage.textContent = 'ステージ ' + (stageIdx + 1) + '/' + STAGES.length;
    hudHp.textContent = '❤️'.repeat(hp) + '🤍'.repeat(Math.max(0, 3 - hp));
    hudScore.textContent = score + 'てん';
    const r = inkLeft() / stage().ink;
    inkFill.style.width = (r * 100).toFixed(1) + '%';
    inkFill.style.background = r < 0.2 ? '#ff6b7a' : '#6fb8ec';
    inkText.textContent = 'ゆき のこり ' + Math.round(r * 100) + '%';
    const drawing = state === 'draw';
    undoBtn.disabled = !drawing || strokes.length === 0;
    clearBtn.disabled = !drawing || strokes.length === 0;
    goBtn.disabled = !(drawing || state === 'run');
    goBtn.textContent = state === 'run' ? '⏹ とめる' : '🛷 すべる!';
  }
  function showMsg(text, sec) { msg.textContent = text; msg.classList.remove('hidden'); msgTimer = sec || 2; }

  function canDrawAt(x, y) {
    if (x < 2 || x > W - 2 || y < 2 || y > H - 2) return false;
    for (const r of stage().noDraw) if (inRect(x, y, r)) return false;
    if (Math.hypot(x - stage().start[0], y - stage().start[1]) < 16) return false;
    return true;
  }

  // ---------- 入力(線をかく) ----------
  function toLocal(e) {
    const b = cv.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H];
  }
  function addPoint(p) {
    if (!canDrawAt(p[0], p[1])) { endStroke(); return; }
    if (!cur) { cur = [p]; strokes.push(cur); return; }
    const last = cur[cur.length - 1];
    let d = Math.hypot(p[0] - last[0], p[1] - last[1]);
    if (d < 6) return;
    const left = inkLeft();
    if (left <= 0) { endStroke(); showMsg('ゆきがなくなった!', 1.2); return; }
    if (d > left) {
      p = [last[0] + (p[0] - last[0]) * left / d, last[1] + (p[1] - last[1]) * left / d];
      d = left;
    }
    cur.push(p); inkUsed += d; updateHud();
  }
  function endStroke() {
    if (cur && cur.length < 2) strokes.splice(strokes.indexOf(cur), 1);
    cur = null; updateHud();
  }
  let pointerDown = false;
  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'draw') return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    pointerDown = true; cur = null; addPoint(toLocal(e));
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pointerDown || state !== 'draw') return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) addPoint(toLocal(ev));
  });
  const up = () => { if (pointerDown) { pointerDown = false; endStroke(); } };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);

  function recomputeInk() { inkUsed = strokes.reduce((a, s) => a + strokeLen(s), 0); }
  function undo() { if (state !== 'draw' || !strokes.length) return; strokes.pop(); recomputeInk(); updateHud(); }
  function clearAll() { if (state !== 'draw') return; strokes = []; inkUsed = 0; updateHud(); }
  undoBtn.addEventListener('click', undo);
  clearBtn.addEventListener('click', clearAll);
  goBtn.addEventListener('click', () => { if (state === 'draw') go(); else if (state === 'run') stopRun(); });

  document.addEventListener('keydown', (e) => {
    if (state === 'draw' || state === 'run') {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (state === 'draw') go(); else stopRun(); }
      else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') { e.preventDefault(); undo(); }
      else if (e.key === 'Delete' || e.key === 'x' || e.key === 'X') { e.preventDefault(); clearAll(); }
    }
  });

  // ---------- 進行 ----------
  function go() {
    if (state !== 'draw') return;
    endStroke(); pointerDown = false;
    sim = newSim(stage(), strokes);
    trail = []; particles = [];
    state = 'run'; sfx.go(); msg.classList.add('hidden'); updateHud();
  }
  function stopRun() { if (state === 'run' && sim && !sim.result) sim.result = { ok: false, why: 'とちゅうでとめた' }; }

  function finishRun() {
    const r = sim.result;
    if (r.ok) {
      const stCount = sim.stars.filter(Boolean).length;
      const inkBonus = Math.round(inkLeft() / stage().ink * 100);
      const gain = sim.gifts * 100 + stCount * 50 + inkBonus;
      score += gain; totalStars += stCount; totalGifts += sim.gifts;
      sfx.clear();
      state = 'wait';
      updateHud();
      const last = stageIdx === STAGES.length - 1;
      $('clrTitle').textContent = 'ステージ ' + (stageIdx + 1) + ' クリア!';
      $('clrInfo').innerHTML = '🎁 ' + sim.gifts + 'こ ×100 = ' + sim.gifts * 100 + '<br>⭐ ' + stCount + 'こ ×50 = ' + stCount * 50 +
        '<br>❄️ のこりゆき ボーナス ' + inkBonus + '<br><b>+' + gain + 'てん</b>' + (hp < 3 && !last ? '<br>❤️ 1かいふく!' : '');
      $('nextBtn').textContent = last ? 'けっかへ' : 'つぎのステージへ';
      setTimeout(() => $('clear').classList.remove('hidden'), 650);
    } else {
      sfx.fail(); hp--; misses++;
      updateHud();
      if (hp <= 0) {
        state = 'wait';
        setTimeout(() => endGame(false), 900);
        showMsg('💥 ' + r.why, 3);
      } else {
        state = 'wait';
        showMsg('💥 ' + r.why + ' — 線をなおしてもういちど!', 2.6);
        setTimeout(() => { state = 'draw'; sim = null; updateHud(); }, 900);
      }
    }
  }

  $('nextBtn').addEventListener('click', () => {
    $('clear').classList.add('hidden');
    if (stageIdx === STAGES.length - 1) { endGame(true); return; }
    if (hp < 3) hp++;
    stageIdx++; loadStage();
  });

  function loadStage() {
    strokes = []; cur = null; inkUsed = 0; sim = null; particles = []; trail = [];
    state = 'draw'; updateHud();
    showMsg('ステージ' + (stageIdx + 1) + '「' + stage().name + '」 ' + stage().hint, 4);
  }

  function endGame(cleared) {
    state = 'over';
    if (cleared && misses === 0) score += 300;
    let best = 0;
    try { best = +(localStorage.getItem('snowLineSledBest') || 0); } catch (e) {}
    const isBest = score > best;
    if (isBest) { try { localStorage.setItem('snowLineSledBest', String(score)); } catch (e) {} best = score; }
    const rank = !cleared ? '' : score >= 3000 ? 'S' : score >= 2500 ? 'A' : score >= 1900 ? 'B' : 'C';
    $('resTitle').textContent = cleared ? '🎅 ぜんぶとどけた!クリア!' : '😢 ゲームオーバー';
    $('resScore').textContent = score + 'てん';
    $('resInfo').innerHTML = (cleared ? 'ランク <b style="font-size:1.4rem;color:#ffd23f">' + rank + '</b><br>' : 'ステージ ' + (stageIdx + 1) + ' まで すすんだ<br>') +
      'とどけた🎁 ' + totalGifts + 'こ / あつめた⭐ ' + totalStars + 'こ / ミス ' + misses + 'かい' +
      (cleared && misses === 0 ? '<br>ノーミスボーナス +300!' : '');
    $('resBest').textContent = isBest ? '🏆 じこベスト こうしん!' : 'じこベスト ' + best + 'てん';
    $('result').classList.remove('hidden');
    updateHud();
  }

  function startGame() {
    initAudio();
    stageIdx = 0; hp = 3; score = 0; totalStars = 0; totalGifts = 0; misses = 0;
    $('intro').classList.add('hidden'); $('result').classList.add('hidden'); $('clear').classList.add('hidden');
    loadStage();
  }
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);

  // ---------- 描画 ----------
  function drawBg() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1838'); g.addColorStop(1, '#2a4a80');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (const f of snow) { ctx.beginPath(); ctx.arc(f.x, f.y, f.s, 0, 7); ctx.fill(); }
  }
  function emoji(ch, x, y, size) {
    ctx.font = size + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ch, x, y);
  }
  function seg(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

  function drawStage(t) {
    const s = stage();
    // かいちゃダメゾーン
    for (const r of s.noDraw) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,80,100,.12)'; ctx.fillRect(r[0], r[1], r[2], r[3]);
      ctx.beginPath(); ctx.rect(r[0], r[1], r[2], r[3]); ctx.clip();
      ctx.strokeStyle = 'rgba(255,110,130,.35)'; ctx.lineWidth = 2;
      for (let k = -r[3]; k < r[2]; k += 14) seg(r[0] + k, r[1] + r[3], r[0] + k + r[3], r[1]);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,110,130,.8)'; ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
      ctx.strokeRect(r[0], r[1], r[2], r[3]); ctx.setLineDash([]);
      ctx.globalAlpha = 0.8; emoji('🚫', r[0] + r[2] / 2, r[1] + r[3] / 2, 22); ctx.globalAlpha = 1;
    }
    // ゴール
    const gz = s.goal;
    ctx.fillStyle = 'rgba(255,210,63,' + (0.15 + 0.08 * Math.sin(t * 4)) + ')';
    ctx.fillRect(gz[0], gz[1], gz[2], gz[3]);
    ctx.strokeStyle = '#ffd23f'; ctx.setLineDash([5, 4]); ctx.lineWidth = 2;
    ctx.strokeRect(gz[0], gz[1], gz[2], gz[3]); ctx.setLineDash([]);
    emoji('🏠', gz[0] + gz[2] / 2, gz[1] + gz[3] / 2 + 2, 30);
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ゴール', gz[0] + gz[2] / 2, gz[1] - 7);
    // いわ
    ctx.lineCap = 'round';
    const l = s.ledge;
    ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = ROCK_HALF * 2;
    seg(l[0], l[1], l[2], l[3]);
    for (const r of s.rocks) seg(r[0], r[1], r[2], r[3]);
    // ぽよんこおり
    for (const b of s.bouncy) {
      ctx.strokeStyle = '#4fd0ff'; ctx.lineWidth = (ROCK_HALF + 1) * 2 + 2; seg(b[0], b[1], b[2], b[3]);
      ctx.strokeStyle = '#d8f6ff'; ctx.lineWidth = 3; seg(b[0], b[1], b[2], b[3]);
      emoji('🧊', (b[0] + b[2]) / 2, (b[1] + b[3]) / 2 + 18, 16);
    }
    // たきび
    for (const f of s.fires) {
      const gr = ctx.createRadialGradient(f[0], f[1], 2, f[0], f[1], f[2] * 1.6);
      gr.addColorStop(0, 'rgba(255,150,40,.55)'); gr.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f[0], f[1], f[2] * 1.6, 0, 7); ctx.fill();
      emoji('🔥', f[0], f[1] - 2 + Math.sin(t * 9 + f[0]) * 1.5, f[2] * 1.5);
    }
    // ほし
    s.stars.forEach((st, i) => {
      if (sim && sim.stars[i]) return;
      emoji('⭐', st[0], st[1] + Math.sin(t * 3 + i) * 2, 22);
    });
  }

  function drawStrokes() {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? '#ffffff' : '#7fb8e8';
      ctx.lineWidth = pass ? LINE_HALF * 2 : LINE_HALF * 2 + 3;
      for (const s of strokes) {
        if (s.length < 2) continue;
        ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]);
        for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
        ctx.stroke();
      }
    }
  }

  function drawSled(x, y, ang, facingLeft, gifts) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    if (facingLeft) ctx.scale(-1, 1);
    // プレゼント
    const cols = ['#e8414f', '#3fbf6a', '#ffd23f'];
    const gp = [[-14, -13], [-7, -13], [-10.5, -20]];
    for (let i = 0; i < gifts; i++) {
      ctx.fillStyle = cols[i]; ctx.fillRect(gp[i][0], gp[i][1], 7, 7);
      ctx.fillStyle = '#fff'; ctx.fillRect(gp[i][0] + 2.7, gp[i][1], 1.6, 7);
    }
    // サンタ
    emoji('🎅', 5, -12, 16);
    // ソリ本体
    ctx.fillStyle = '#c0392b'; ctx.fillRect(-13, -6, 24, 6);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, 3); ctx.lineTo(12, 3); ctx.quadraticCurveTo(18, 3, 16, -4); ctx.stroke();
    seg(-8, 0, -8, 3); seg(6, 0, 6, 3);
    ctx.restore();
  }

  let lastT = performance.now(), acc = 0, facingLeft = false;
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    const t = now / 1000;
    for (const f of snow) { f.y += f.s * 18 * dt; f.x += Math.sin(t + f.y * 0.02) * 0.2; if (f.y > H) { f.y = -3; f.x = Math.random() * W; } }
    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) msg.classList.add('hidden'); }

    if (state === 'run' && sim) {
      acc += dt;
      while (acc >= STEP && !sim.result) {
        stepSim(sim, stage()); acc -= STEP;
        for (const ev of sim.events) {
          if (ev.type === 'star') { sfx.star(); for (let k = 0; k < 10; k++) particles.push({ x: ev.x, y: ev.y, vx: (Math.random() - .5) * 200, vy: (Math.random() - .5) * 200, life: 0.6, ch: '✨' }); }
          else if (ev.type === 'gift') { sfx.gift(); particles.push({ x: ev.x, y: ev.y - 14, vx: -ev.vx * 0.3 + (Math.random() - .5) * 80, vy: -260, life: 1.6, ch: '🎁', g: true }); showMsg('ドスン!🎁がおちた!(なめらかにちゃくちしよう)', 1.6); }
          else if (ev.type === 'bounce') sfx.bounce();
        }
        sim.events.length = 0;
      }
      if (Math.abs(sim.vx) > 15) facingLeft = sim.vx < 0;
      if (trail.length === 0 || Math.hypot(trail[trail.length - 1][0] - sim.x, trail[trail.length - 1][1] - sim.y) > 5) { trail.push([sim.x, sim.y]); if (trail.length > 60) trail.shift(); }
      if (sim.result) { acc = 0; finishRun(); }
    } else acc = 0;
    for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += GRAV * dt; }
    particles = particles.filter((p) => p.life > 0);

    drawBg();
    if (state !== 'intro') {
      drawStage(t);
      drawStrokes();
      if (trail.length > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(trail[0][0], trail[0][1]);
        for (const p of trail) ctx.lineTo(p[0], p[1]); ctx.stroke();
      }
      const s = stage();
      if (sim) {
        drawSled(sim.x, sim.y, sim.angle, facingLeft, sim.gifts);
      } else {
        const l = s.ledge;
        drawSled(s.start[0], s.start[1], Math.atan2(l[3] - l[1], l[2] - l[0]), l[3] < l[1], 3);
      }
      for (const p of particles) { ctx.globalAlpha = Math.min(1, p.life * 2); emoji(p.ch, p.x, p.y, 16); }
      ctx.globalAlpha = 1;
      if (state === 'draw' && strokes.length === 0) {
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('👆 ドラッグして ゆきの線をかこう', W / 2, H - 14);
      }
    }
    requestAnimationFrame(loop);
  }
  updateHud();
  requestAnimationFrame(loop);
})();
