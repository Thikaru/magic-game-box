'use strict';
// =====================================================================
//  おいこめ!トナカイまきば — ロジック
//  前半: シミュレーション(群れのうごき・ステージ定義。DOM 非依存で node でも読める)
//  後半: 描画・入力・画面遷移(ブラウザのみ)
// =====================================================================

const W = 360, H = 540;
const DEER_R = 9, DOG_R = 11, TREE_R = 14;
const DOG_SPEED = 175;
const FLEE_R = 85, LEADER_FLEE_R = 120;
const BARK_R = 150, BARK_CD = 2.5;

// ---------------- ステージ ----------------
// pen: さく(side=入口のある辺, g0..g1=入口の位置)
// herd: [x,y,数,ちらばり]  trees: [x,y]  ice: [x,y,rx,ry]  rudolph: [x,y]  sleepy: [[x,y]...]
const STAGES = [
  { name: 'はじめてのまきば', time: 60, dog: [180, 505],
    pen: { x: 120, y: 24, w: 120, h: 84, side: 'bottom', g0: 32, g1: 88 },
    herd: [[180, 370, 3, 30]], trees: [], ice: [], rudolph: null, sleepy: [],
    hint: '🐕がちかづくと🦌はにげるよ。<br>うしろからおして、さくの入口へおいこもう!' },
  { name: 'もみの木の森', time: 60, dog: [60, 505],
    pen: { x: 16, y: 24, w: 110, h: 96, side: 'right', g0: 28, g1: 82 },
    herd: [[250, 420, 5, 40]], trees: [[210, 190], [250, 300], [110, 270], [305, 130]], ice: [], rudolph: null, sleepy: [],
    hint: 'むれのうしろにまわりこむのがコツ。<br>ちかづきすぎるとバラバラになるよ' },
  { name: '赤はなのルドルフ', time: 70, dog: [40, 505],
    pen: { x: 236, y: 200, w: 108, h: 110, side: 'left', g0: 28, g1: 82 },
    herd: [[100, 95, 6, 40]], trees: [[150, 340], [200, 430], [70, 220]], ice: [], rudolph: [135, 120], sleepy: [],
    hint: '🔴ルドルフはこわがりで、とおくからにげる。<br>でも、みんなルドルフについていく!' },
  { name: 'ねぼすけとこおりのいけ', time: 75, dog: [30, 30],
    pen: { x: 120, y: 440, w: 120, h: 84, side: 'top', g0: 32, g1: 88 },
    herd: [[180, 110, 4, 40]], trees: [[40, 400], [320, 400]], ice: [[180, 275, 80, 48]], rudolph: null,
    sleepy: [[60, 260], [300, 320]],
    hint: '💤ねぼすけは「ワン!」でおこそう。<br>🧊こおりの上はつるつるすべるよ' },
  { name: 'ジグザグの森', time: 90, dog: [30, 505],
    pen: { x: 240, y: 20, w: 104, h: 96, side: 'bottom', g0: 24, g1: 80 },
    herd: [[200, 470, 8, 45]],
    trees: [[20, 230], [48, 230], [76, 230], [104, 230], [132, 230], [160, 230], [188, 230], [216, 230],
            [144, 380], [172, 380], [200, 380], [228, 380], [256, 380], [284, 380], [312, 380], [340, 380]],
    ice: [], rudolph: [230, 485], sleepy: [],
    hint: '木のかべをジグザグにぬけよう。<br>ルドルフをうまくみちびいて!' },
  { name: 'クリスマスイブのまきば', time: 100, dog: [340, 270],
    pen: { x: 20, y: 210, w: 100, h: 120, side: 'right', g0: 34, g1: 86 },
    herd: [[270, 70, 5, 40], [290, 470, 2, 25]], trees: [[175, 255], [175, 345], [305, 280]],
    ice: [[230, 150, 70, 42], [220, 410, 70, 40]], rudolph: [245, 95], sleepy: [[150, 120], [120, 460]],
    hint: 'さいごのまきば!ぜんいんあつめて、<br>イブのよるにまにあわせよう' },
];

function rnd(seed) { // 再現できる乱数(ステージごとに同じならび)
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function penSegments(p) {
  const L = p.x, T = p.y, R = p.x + p.w, B = p.y + p.h;
  const sides = {
    top: [L, T, R, T], bottom: [L, B, R, B], left: [L, T, L, B], right: [R, T, R, B],
  };
  const segs = [];
  for (const k in sides) {
    const s = sides[k];
    if (k !== p.side) { segs.push(s); continue; }
    if (k === 'top' || k === 'bottom') {
      segs.push([s[0], s[1], L + p.g0, s[1]], [L + p.g1, s[1], s[2], s[3]]);
    } else {
      segs.push([s[0], s[1], s[0], T + p.g0], [s[0], T + p.g1, s[2], s[3]]);
    }
  }
  return segs;
}

function gateSegment(p) { // 入口(犬だけがとおれない見えないかべ)
  if (p.side === 'top') return [p.x + p.g0, p.y, p.x + p.g1, p.y];
  if (p.side === 'bottom') return [p.x + p.g0, p.y + p.h, p.x + p.g1, p.y + p.h];
  if (p.side === 'left') return [p.x, p.y + p.g0, p.x, p.y + p.g1];
  return [p.x + p.w, p.y + p.g0, p.x + p.w, p.y + p.g1];
}

function newWorld(idx) {
  const st = STAGES[idx];
  const r = rnd(1234 + idx * 77);
  const deer = [];
  const mk = (x, y, extra) => Object.assign({ x, y, vx: 0, vy: 0, in: false, leader: false, sleep: false,
    face: r() < 0.5 ? 1 : -1, wa: r() * 6.28, alarm: 0, bob: r() * 6.28 }, extra || {});
  for (const g of st.herd) {
    for (let i = 0; i < g[2]; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * g[3];
      deer.push(mk(g[0] + Math.cos(a) * d, g[1] + Math.sin(a) * d));
    }
  }
  if (st.rudolph) deer.push(mk(st.rudolph[0], st.rudolph[1], { leader: true }));
  for (const s of st.sleepy) deer.push(mk(s[0], s[1], { sleep: true }));
  return {
    st, deer, fences: penSegments(st.pen), gate: gateSegment(st.pen),
    dog: { x: st.dog[0], y: st.dog[1], vx: 0, vy: 0, face: -1 },
    time: st.time, penned: 0, barkCd: 0, events: [],
  };
}

function inIce(w, x, y) {
  for (const e of w.st.ice) {
    const dx = (x - e[0]) / e[2], dy = (y - e[1]) / e[3];
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

function pushOutSeg(e, r, s) {
  const px = s[2] - s[0], py = s[3] - s[1];
  const L2 = px * px + py * py || 1;
  let t = ((e.x - s[0]) * px + (e.y - s[1]) * py) / L2;
  t = Math.max(0, Math.min(1, t));
  const cx = s[0] + px * t, cy = s[1] + py * t;
  const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
  if (d < r && d > 1e-4) {
    const nx = dx / d, ny = dy / d;
    e.x = cx + nx * r; e.y = cy + ny * r;
    const vn = e.vx * nx + e.vy * ny;
    if (vn < 0) { e.vx -= vn * nx; e.vy -= vn * ny; }
  }
}

function pushOutCircle(e, r, cx, cy, cr) {
  const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy), m = r + cr;
  if (d < m && d > 1e-4) {
    const nx = dx / d, ny = dy / d;
    e.x = cx + nx * m; e.y = cy + ny * m;
    const vn = e.vx * nx + e.vy * ny;
    if (vn < 0) { e.vx -= vn * nx; e.vy -= vn * ny; }
  }
}

function collideWorld(w, e, r, isDog) {
  for (const t of w.st.trees) pushOutCircle(e, r, t[0], t[1], TREE_R);
  for (const s of w.fences) pushOutSeg(e, r, s);
  if (isDog) pushOutSeg(e, r, w.gate); // 犬はさくの中に入れない
  if (e.x < r) { e.x = r; if (e.vx < 0) e.vx = -e.vx * 0.3; }
  if (e.x > W - r) { e.x = W - r; if (e.vx > 0) e.vx = -e.vx * 0.3; }
  if (e.y < r) { e.y = r; if (e.vy < 0) e.vy = -e.vy * 0.3; }
  if (e.y > H - r) { e.y = H - r; if (e.vy > 0) e.vy = -e.vy * 0.3; }
}

function bark(w) {
  if (w.barkCd > 0) return false;
  w.barkCd = BARK_CD;
  const dog = w.dog;
  for (const d of w.deer) {
    if (d.in) continue;
    const dx = d.x - dog.x, dy = d.y - dog.y, dist = Math.hypot(dx, dy) || 1;
    if (dist < BARK_R) {
      if (d.sleep) { d.sleep = false; w.events.push({ t: 'wake', x: d.x, y: d.y }); }
      const k = 170 * (1 - dist / BARK_R) + 40;
      d.vx += dx / dist * k; d.vy += dy / dist * k; d.alarm = 1;
    }
  }
  w.events.push({ t: 'bark', x: dog.x, y: dog.y });
  return true;
}

// dir: {x,y} 正規化前の入力方向(長さ0ならとまる)。target: {x,y}|null
function stepWorld(w, dt, input) {
  const dog = w.dog, p = w.st.pen;
  w.barkCd = Math.max(0, w.barkCd - dt);
  // ---- 犬 ----
  let wx = 0, wy = 0;
  if (input.target) {
    const dx = input.target.x - dog.x, dy = input.target.y - dog.y, d = Math.hypot(dx, dy);
    if (d > 3) { const sp = Math.min(DOG_SPEED, d * 7); wx = dx / d * sp; wy = dy / d * sp; }
  } else if (input.dir && (input.dir.x || input.dir.y)) {
    const d = Math.hypot(input.dir.x, input.dir.y);
    wx = input.dir.x / d * DOG_SPEED; wy = input.dir.y / d * DOG_SPEED;
  }
  const acc = inIce(w, dog.x, dog.y) ? 2.5 : 14;
  const k = Math.min(1, acc * dt);
  dog.vx += (wx - dog.vx) * k; dog.vy += (wy - dog.vy) * k;
  dog.x += dog.vx * dt; dog.y += dog.vy * dt;
  if (dog.vx > 8) dog.face = 1; else if (dog.vx < -8) dog.face = -1;
  collideWorld(w, dog, DOG_R, true);

  // ---- トナカイ ----
  const leader = w.deer.find(d => d.leader);
  for (const d of w.deer) {
    let ax = 0, ay = 0;
    d.alarm = Math.max(0, d.alarm - dt * 1.5);
    if (d.in) {
      d.wa += (Math.random() - 0.5) * 3 * dt;
      ax += Math.cos(d.wa) * 12; ay += Math.sin(d.wa) * 12;
    } else if (!d.sleep) {
      // にげる
      const R = d.leader ? LEADER_FLEE_R : FLEE_R;
      const dx = d.x - dog.x, dy = d.y - dog.y, dist = Math.hypot(dx, dy) || 1;
      if (dist < R) {
        const f = (1 - dist / R);
        let fx = dx / dist * f * 650, fy = dy / dist * f * 650;
        // かべぎわでは、かべにそってすりぬける(すみっこでかたまらない)
        const wm = 30;
        if ((d.x < wm && fx < 0) || (d.x > W - wm && fx > 0)) { fy += (fy >= 0 ? 1 : -1) * Math.abs(fx); fx *= -0.2; }
        if ((d.y < wm && fy < 0) || (d.y > H - wm && fy > 0)) { fx += (fx >= 0 ? 1 : -1) * Math.abs(fy); fy *= -0.2; }
        ax += fx; ay += fy;
        if (f > 0.35) d.alarm = Math.max(d.alarm, f);
      }
      // むれ(あつまる・そろえる)
      let cx = 0, cy = 0, avx = 0, avy = 0, n = 0;
      for (const o of w.deer) {
        if (o === d || o.sleep) continue;
        const ox = o.x - d.x, oy = o.y - d.y;
        if (ox * ox + oy * oy < 100 * 100) { cx += o.x; cy += o.y; avx += o.vx; avy += o.vy; n++; }
      }
      if (n) {
        const coh = d.leader ? 0.3 : 1.1;
        ax += (cx / n - d.x) * coh; ay += (cy / n - d.y) * coh;
        ax += (avx / n - d.vx) * 0.7; ay += (avy / n - d.vy) * 0.7;
      }
      // ルドルフについていく
      if (leader && !d.leader) {
        const lx = leader.x - d.x, ly = leader.y - d.y, L = Math.hypot(lx, ly);
        if (L < 230 && L > 28) { ax += lx / L * 150; ay += ly / L * 150; }
      }
      // ふらふら
      d.wa += (Math.random() - 0.5) * 2.5 * dt;
      ax += Math.cos(d.wa) * 28; ay += Math.sin(d.wa) * 28;
      // 画面のはしは少しいや
      const m = 26;
      if (d.x < m) ax += (m - d.x) * 14; if (d.x > W - m) ax -= (d.x - (W - m)) * 14;
      if (d.y < m) ay += (m - d.y) * 14; if (d.y > H - m) ay -= (d.y - (H - m)) * 14;
    }
    // ぶつからない(ねぼすけも押される)
    for (const o of w.deer) {
      if (o === d || o.in !== d.in) continue;
      const ox = d.x - o.x, oy = d.y - o.y, dd = Math.hypot(ox, oy);
      if (dd < 20 && dd > 1e-3) { ax += ox / dd * (20 - dd) * 45; ay += oy / dd * (20 - dd) * 45; }
    }
    const ice = !d.in && inIce(w, d.x, d.y);
    const fr = d.sleep ? 6 : (ice ? 0.35 : 3);
    d.vx += ax * dt; d.vy += ay * dt;
    const damp = Math.exp(-fr * dt);
    d.vx *= damp; d.vy *= damp;
    const max = d.in ? 30 : (d.leader ? 135 : 118);
    const sp = Math.hypot(d.vx, d.vy);
    if (sp > max) { d.vx *= max / sp; d.vy *= max / sp; }
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.vx > 6) d.face = 1; else if (d.vx < -6) d.face = -1;

    if (d.in) {
      d.x = Math.max(p.x + 10, Math.min(p.x + p.w - 10, d.x));
      d.y = Math.max(p.y + 10, Math.min(p.y + p.h - 10, d.y));
      continue;
    }
    // 犬にぶつかったら押される
    pushOutCircle(d, DEER_R, dog.x, dog.y, DOG_R);
    collideWorld(w, d, DEER_R);
    // さくに入った?
    if (d.x > p.x + 5 && d.x < p.x + p.w - 5 && d.y > p.y + 5 && d.y < p.y + p.h - 5) {
      d.in = true; d.sleep = false; d.vx *= 0.3; d.vy *= 0.3; w.penned++;
      w.events.push({ t: 'pen', x: d.x, y: d.y, leader: d.leader });
    }
  }
  w.time = Math.max(0, w.time - dt);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { STAGES, newWorld, stepWorld, bark, W, H, FLEE_R };
}

// =====================================================================
//  ここからブラウザ側
// =====================================================================
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  const hud = { stage: $('hudStage'), time: $('hudTime'), count: $('hudCount'), score: $('hudScore') };
  const msg = $('msg'), barkBtn = $('barkBtn');

  let state = 'intro';      // intro / ready / play / cleared / over
  let stageIdx = 0, score = 0, world = null, readyT = 0, clearT = 0;
  let pointer = null;       // {x,y}
  const keys = new Set();
  const fx = [];            // 演出(リング・文字)
  let lastTick = -1, last = performance.now();

  // ---------- 背景の雪(ランダムな点) ----------
  const flakes = [];
  { const r = rnd(42); for (let i = 0; i < 70; i++) flakes.push([r() * W, r() * H, r() * 1.6 + 0.6]); }

  // ---------- サウンド ----------
  let ac = null;
  function audioInit() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(f, dur, type, vol, f2, delay) {
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(vol || 0.15, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    bark() { tone(420, 0.09, 'square', 0.12, 220); tone(460, 0.1, 'square', 0.11, 240, 0.13); },
    pen(lead) { tone(lead ? 1046 : 1318, 0.25, 'sine', 0.13); tone(lead ? 1568 : 1760, 0.3, 'sine', 0.1, null, 0.08); },
    wake() { tone(300, 0.15, 'triangle', 0.12, 600); },
    tick() { tone(880, 0.05, 'square', 0.05); },
    clear() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, null, i * 0.1)); },
    over() { [523, 440, 349, 262].forEach((f, i) => tone(f, 0.28, 'sawtooth', 0.07, null, i * 0.16)); },
  };

  // ---------- 画面遷移 ----------
  function show(id, on) { $(id).classList.toggle('hidden', !on); }

  function startGame() {
    audioInit();
    score = 0; stageIdx = 0;
    show('intro', false); show('result', false); show('clear', false);
    startStage();
  }

  function startStage() {
    world = newWorld(stageIdx);
    fx.length = 0; pointer = null; lastTick = -1;
    state = 'ready'; readyT = 3;
    msg.innerHTML = `ステージ${stageIdx + 1}「${world.st.name}」<br>${world.st.hint}<br><small>(タップでスタート)</small>`;
    msg.classList.remove('hidden');
    updateHud();
  }

  function beginPlay() {
    if (state !== 'ready') return;
    state = 'play';
    msg.classList.add('hidden');
  }

  function stageCleared() {
    state = 'cleared'; clearT = 1;
    sfx.clear();
  }

  function showClear() {
    const bonus = Math.ceil(world.time) * 10;
    score += bonus;
    updateHud();
    const lastStage = stageIdx === STAGES.length - 1;
    if (lastStage) { finish(true); return; }
    $('clrTitle').textContent = `ステージ${stageIdx + 1} クリア!`;
    $('clrInfo').innerHTML = `🦌 ぜんいん さくに入った!<br>のこりじかん ${Math.ceil(world.time)}びょう × 10 = <b>+${bonus}てん</b><br>いまのとくてん: <b>${score}てん</b>`;
    show('clear', true);
  }

  function nextStage() {
    audioInit();
    show('clear', false);
    stageIdx++;
    startStage();
  }

  function rankOf(s) { return s >= 6500 ? 'S' : s >= 5500 ? 'A' : s >= 3500 ? 'B' : 'C'; }

  function finish(allClear) {
    state = 'over';
    let best = 0;
    try { best = Number(localStorage.getItem('reindeer-herding-best') || 0); } catch (e) { /* noop */ }
    const isBest = score > best;
    if (isBest) { best = score; try { localStorage.setItem('reindeer-herding-best', String(score)); } catch (e) { /* noop */ } }
    $('resTitle').textContent = allClear ? '🎄 ぜんステージクリア!' : '⏰ じかんぎれ…';
    $('resScore').textContent = `${score}てん`;
    $('resInfo').innerHTML = allClear
      ? `トナカイたちはぶじにイブのよるへ!<br>ランク <b>${rankOf(score)}</b>`
      : `ステージ${stageIdx + 1}で ${world.penned}/${world.deer.length}とう まで あつめた!<br>ランク <b>${rankOf(score)}</b>`;
    $('resBest').textContent = isBest ? '🏆 じこベスト こうしん!' : `じこベスト: ${best}てん`;
    show('result', true);
  }

  function updateHud() {
    if (!world) return;
    hud.stage.textContent = `ステージ ${stageIdx + 1}/${STAGES.length}`;
    const t = Math.ceil(world.time);
    hud.time.textContent = `⏱️ ${t}`;
    hud.time.classList.toggle('warn', t <= 10 && state === 'play');
    hud.count.textContent = `🦌 ${world.penned}/${world.deer.length}`;
    hud.score.textContent = `${score}てん`;
    const cd = world.barkCd;
    barkBtn.disabled = cd > 0;
    barkBtn.textContent = cd > 0 ? `🐶 ${cd.toFixed(1)}` : '🐶 ワン!';
  }

  function doBark() {
    if (state === 'ready') beginPlay();
    if (state !== 'play') return;
    if (bark(world)) sfx.bark();
  }

  // ---------- ループ ----------
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (state === 'ready') {
      readyT -= dt;
      if (readyT <= 0) beginPlay();
    }
    if (state === 'play' || state === 'cleared') {
      const dir = { x: 0, y: 0 };
      if (keys.has('left')) dir.x -= 1; if (keys.has('right')) dir.x += 1;
      if (keys.has('up')) dir.y -= 1; if (keys.has('down')) dir.y += 1;
      if (state === 'cleared') { world.time += dt; } // クリア演出中は時間をとめる
      stepWorld(world, dt, { target: state === 'play' ? pointer : null, dir: state === 'play' ? dir : null });
      for (const e of world.events) {
        if (e.t === 'pen') {
          score += e.leader ? 200 : 100;
          fx.push({ k: 'txt', x: e.x, y: e.y, s: e.leader ? '+200' : '+100', t: 1 });
          sfx.pen(e.leader);
        } else if (e.t === 'bark') {
          fx.push({ k: 'ring', x: e.x, y: e.y, t: 1 });
        } else if (e.t === 'wake') {
          fx.push({ k: 'txt', x: e.x, y: e.y - 10, s: '❗', t: 1 });
          sfx.wake();
        }
      }
      world.events.length = 0;
      if (state === 'play') {
        if (world.penned === world.deer.length) stageCleared();
        else {
          const s = Math.ceil(world.time);
          if (s <= 10 && s !== lastTick && s > 0) { lastTick = s; sfx.tick(); }
          if (world.time <= 0) { sfx.over(); finish(false); }
        }
      } else {
        clearT -= dt;
        if (clearT <= 0) { state = 'over-wait'; showClear(); }
      }
    }
    for (let i = fx.length - 1; i >= 0; i--) { fx[i].t -= dt * 1.4; if (fx[i].t <= 0) fx.splice(i, 1); }
    draw(now / 1000);
    updateHud();
    requestAnimationFrame(frame);
  }

  // ---------- 描画 ----------
  function emoji(ch, x, y, size, flip) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }

  function draw(t) {
    // 雪原
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#eef6ff'); g.addColorStop(1, '#d6e6f7');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(160,190,225,.45)';
    for (const f of flakes) { ctx.beginPath(); ctx.arc(f[0], f[1], f[2], 0, 7); ctx.fill(); }
    if (!world) return;
    const st = world.st, p = st.pen;

    // こおり
    for (const e of st.ice) {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(e[0], e[1], e[2], e[3], 0, 0, 7);
      const ig = ctx.createRadialGradient(e[0] - e[2] * 0.3, e[1] - e[3] * 0.3, 4, e[0], e[1], e[2]);
      ig.addColorStop(0, '#e9fbff'); ig.addColorStop(1, '#8fd3f0');
      ctx.fillStyle = ig; ctx.fill();
      ctx.strokeStyle = '#6bb7dc'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(e[0] - e[2] * 0.4, e[1] - e[3] * 0.1); ctx.lineTo(e[0] - e[2] * 0.15, e[1] - e[3] * 0.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e[0] + e[2] * 0.1, e[1] + e[3] * 0.35); ctx.lineTo(e[0] + e[2] * 0.35, e[1] + e[3] * 0.05); ctx.stroke();
      ctx.restore();
    }

    // さく(なか)
    ctx.fillStyle = 'rgba(214,176,110,.35)';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = 'rgba(140,100,50,.25)';
    for (let i = 0; i < 8; i++) ctx.fillRect(p.x + 8 + (i * 37) % (p.w - 20), p.y + 10 + (i * 23) % (p.h - 18), 10, 2);
    // 入口の矢印
    const gx = (p.side === 'top' || p.side === 'bottom') ? p.x + (p.g0 + p.g1) / 2 : (p.side === 'left' ? p.x : p.x + p.w);
    const gy = (p.side === 'left' || p.side === 'right') ? p.y + (p.g0 + p.g1) / 2 : (p.side === 'top' ? p.y : p.y + p.h);
    const off = 14 + Math.sin(t * 4) * 3;
    const ax = { top: 0, bottom: 0, left: -off, right: off }[p.side], ay = { top: -off, bottom: off, left: 0, right: 0 }[p.side];
    const arrow = { top: '⬇️', bottom: '⬆️', left: '➡️', right: '⬅️' }[p.side];
    ctx.globalAlpha = 0.85; emoji(arrow, gx + ax, gy + ay, 16, false); ctx.globalAlpha = 1;
    // 柵
    ctx.lineCap = 'round';
    for (const s of world.fences) {
      ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
      ctx.strokeStyle = '#b97a3f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
      const len = Math.hypot(s[2] - s[0], s[3] - s[1]), n = Math.max(1, Math.round(len / 22));
      ctx.fillStyle = '#5e3818';
      for (let i = 0; i <= n; i++) {
        const x = s[0] + (s[2] - s[0]) * i / n, y = s[1] + (s[3] - s[1]) * i / n;
        ctx.fillRect(x - 3, y - 4, 6, 8);
      }
    }
    ctx.fillStyle = 'rgba(94,56,24,.8)';
    ctx.font = 'bold 11px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('まきば', p.x + p.w / 2, p.y + p.h / 2);

    // 犬のこわいはんい
    const dog = world.dog;
    if (state === 'play' || state === 'ready') {
      ctx.strokeStyle = 'rgba(232,65,79,.22)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(dog.x, dog.y, FLEE_R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    // ゆびのいち
    if (pointer && state === 'play') {
      ctx.strokeStyle = 'rgba(232,65,79,.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 7, 0, 7); ctx.stroke();
    }

    // y順に描く(木・トナカイ・犬)
    const objs = [];
    for (const tr of st.trees) objs.push({ y: tr[1], f: () => emoji('🎄', tr[0], tr[1] - 6, 32, false) });
    for (const d of world.deer) objs.push({ y: d.y, f: () => drawDeer(d, t) });
    objs.push({ y: dog.y, f: () => {
      ctx.fillStyle = 'rgba(40,60,90,.18)'; ctx.beginPath(); ctx.ellipse(dog.x, dog.y + 10, 11, 4, 0, 0, 7); ctx.fill();
      emoji('🐕', dog.x, dog.y - 2 + (Math.hypot(dog.vx, dog.vy) > 20 ? Math.sin(t * 22) * 1.5 : 0), 26, dog.face > 0);
    } });
    objs.sort((a, b) => a.y - b.y);
    for (const o of objs) o.f();

    // 演出
    for (const f of fx) {
      if (f.k === 'ring') {
        ctx.strokeStyle = `rgba(255,140,40,${f.t})`; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(f.x, f.y, BARK_R * (1 - f.t * 0.85), 0, 7); ctx.stroke();
        ctx.globalAlpha = f.t; emoji('💢', f.x + 14, f.y - 20, 18, false); ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = Math.min(1, f.t * 1.5);
        ctx.fillStyle = '#e8414f'; ctx.font = 'bold 15px system-ui,sans-serif'; ctx.textAlign = 'center';
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
        const y = f.y - 18 - (1 - f.t) * 24;
        if (f.s.startsWith('+')) { ctx.strokeText(f.s, f.x, y); ctx.fillText(f.s, f.x, y); }
        else emoji(f.s, f.x, y, 16, false);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawDeer(d, t) {
    const moving = Math.hypot(d.vx, d.vy) > 15;
    const hop = moving ? Math.abs(Math.sin(t * 14 + d.bob)) * 3 : 0;
    ctx.fillStyle = 'rgba(40,60,90,.18)';
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 10, 10, 3.5, 0, 0, 7); ctx.fill();
    if (d.leader) {
      ctx.strokeStyle = 'rgba(255,200,40,.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(d.x, d.y + 10, 14, 5, 0, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = d.sleep ? 0.75 : 1;
    const flip = d.face > 0;
    emoji('🦌', d.x, d.y - hop, d.leader ? 27 : 24, flip);
    ctx.globalAlpha = 1;
    if (d.leader) { // 赤いはな
      const nx = d.x + (flip ? 1 : -1) * 10, ny = d.y - hop - 1;
      ctx.fillStyle = 'rgba(255,60,60,.35)'; ctx.beginPath(); ctx.arc(nx, ny, 7 + Math.sin(t * 6) * 1.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff2a2a'; ctx.beginPath(); ctx.arc(nx, ny, 3.5, 0, 7); ctx.fill();
    }
    if (d.sleep) emoji('💤', d.x + 10, d.y - 16 + Math.sin(t * 2 + d.bob) * 2, 13, false);
    else if (d.alarm > 0.5 && !d.in) {
      ctx.fillStyle = '#e8414f'; ctx.font = 'bold 13px system-ui,sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('!', d.x, d.y - 18 - hop);
    }
  }

  // ---------- 入力 ----------
  function toLocal(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (state === 'ready') beginPlay();
    if (state !== 'play') return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    pointer = toLocal(e);
  });
  cv.addEventListener('pointermove', e => { if (pointer && state === 'play') pointer = toLocal(e); });
  const up = () => { pointer = null; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  barkBtn.addEventListener('click', doBark);

  const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down', A: 'left', D: 'right', W: 'up', S: 'down' };
  window.addEventListener('keydown', e => {
    const visible = ['intro', 'clear', 'result'].find(id => !$(id).classList.contains('hidden'));
    if (visible && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      ({ intro: $('startBtn'), clear: $('nextBtn'), result: $('retryBtn') })[visible].click();
      return;
    }
    if (KEYMAP[e.key]) {
      e.preventDefault(); keys.add(KEYMAP[e.key]);
      if (state === 'ready') beginPlay();
      pointer = null;
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault(); doBark();
    }
  });
  window.addEventListener('keyup', e => { if (KEYMAP[e.key]) keys.delete(KEYMAP[e.key]); });
  window.addEventListener('blur', () => { keys.clear(); pointer = null; });

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('nextBtn').addEventListener('click', nextStage);

  world = newWorld(0);
  requestAnimationFrame(frame);
}
