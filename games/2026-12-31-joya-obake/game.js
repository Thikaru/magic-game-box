'use strict';
// ゴォーン!108のわがままおばけ — 落として合体 + 除夜の鐘で全部はねあげる
const $ = id => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d');
const W = 360, H = 500;
const L = 18, R = 342, FLOOR = 486, LINE = 140, HOLD_Y = 88;
const GOAL = 108, CHARGE = 8, START_BELL = CHARGE;
const RAD = [22, 30, 40, 52, 66, 81, 90];
const COL = ['#b9a7f0', '#ff9db0', '#8fd18a', '#f2643d', '#f7c531', '#4d8fe0', '#ffe9a0'];
const MAXL = 6;               // このレベルになったら ほとけになって消える
const PULL = 130, FORCE = 3500;    // かねの ひびきで ひきあう きょり・つよさ
const GRAV = 1500, SUB = 8;
const INK = '#14183f';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);

let state = 'intro';          // intro / play / clear / over / result
let bodies = [], parts = [], pops = [], rings = [];
let rest, shown, drops, charge, bells, gongT, chain, chainT, maxChain, gongChain;
let aim, held, next, cool, t = 0, shake = 0, slow = 0, bellAng = 0, bellVel = 0, logT = 9, endT = 0, popT = 0, danger = 0, dawn = 0;
let banner = null, keyL = false, keyR = false, uid = 0;

/* ---------- 音(すべて Web Audio で自前生成) ---------- */
let ac = null, master = null, muted = false, noiseBuf = null, bgmT = 0, bgmI = 0;
function initAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.7;
      master.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  } catch (_) { ac = null; }
}
function tone(f, dur, vol, type = 'sine', to = f, delay = 0) {
  if (!ac || muted) return;
  const s = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, s);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, s + dur);
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  o.connect(g); g.connect(master); o.start(s); o.stop(s + dur + 0.02);
}
function noise(dur, vol, freq) {
  if (!ac || muted) return;
  const s = ac.currentTime, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  n.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  n.connect(f); f.connect(g); g.connect(master); n.start(s); n.stop(s + dur);
}
function sfxGong() {
  noise(0.12, 0.7, 500);
  // 2本ずつ少しずらして「ウォンウォン」とうならせる
  [[1, .42, 4.5], [1.012, .3, 4.2], [2.02, .26, 3.2], [2.76, .16, 2.2], [3.02, .12, 1.7], [4.1, .08, 1.1], [5.4, .05, .6]]
    .forEach(([m, v, d]) => tone(98 * m, d, v));
}
const SCALE = [0, 2, 4, 7, 9];
const note = n => 392 * Math.pow(2, (SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);
function sfxMerge(n) { const f = note(Math.min(n - 1, 13)); tone(f, .22, .26, 'triangle'); tone(f * 2, .3, .1, 'sine', f * 2, .03); noise(.05, .16, 1800); }
function bgm(dt) {
  bgmT -= dt; if (bgmT > 0) return;
  bgmT = .55;
  const m = [0, -1, 2, 3, -1, 2, 1, -1, 0, -1, 3, 4, -1, 3, 2, -1][bgmI++ % 16];
  if (m >= 0) tone(note(m) / 2, .5, .055, 'triangle');
}

/* ---------- 進行 ---------- */
function pick() {
  const k = clamp(drops / 45, 0, 1), r = Math.random();
  const p0 = .42 - .14 * k, p1 = .36, p2 = .22;
  return r < p0 ? 0 : r < p0 + p1 ? 1 : r < p0 + p1 + p2 ? 2 : 3;
}
function add(lv, x, y) {
  const b = { id: ++uid, lv, x, y, px: x, py: y, vx: 0, vy: 0, r: RAD[lv], tr: RAD[lv], age: 0, over: 0, sq: 0, tilt: 0, dead: false, holy: 0, blink: rnd(0, 5) };
  bodies.push(b); return b;
}
function reset() {
  bodies = []; parts = []; pops = []; rings = [];
  rest = GOAL; shown = GOAL; drops = 0; charge = START_BELL; bells = 0; gongT = 0; chain = 0; chainT = 0; maxChain = 0; gongChain = 0;
  aim = W / 2; held = 1; next = pick(); cool = 0; shake = 0; slow = 0; endT = 0; popT = 0; danger = 0; dawn = 0; banner = null;
  keyL = keyR = false;
  // さいしょから「あと一押し」の盤面:かねを1回つくだけで れんさが見られる
  let x = L + 4;
  [0, 1, 0, 1, 2].forEach(l => { add(l, x + RAD[l], FLOOR - RAD[l]); x += RAD[l] * 2 + 8; });
  add(2, L + 60, FLOOR - 90);
  state = 'play'; bellUI();
}
function drop() {
  if (state !== 'play' || cool > 0) return;
  const r = RAD[held];
  const b = add(held, clamp(aim, L + r, R - r), HOLD_Y); b.vy = 260;
  drops++; cool = .42; held = next; next = pick();
  if (charge < CHARGE) { charge++; if (charge === CHARGE) { tone(784, .2, .16, 'triangle'); tone(1175, .3, .16, 'triangle', 1175, .1); } }
  tone(330, .1, .13, 'sine', 180); bellUI();
}
function ring() {
  if (state !== 'play') return;
  if (charge < CHARGE) { tone(150, .09, .12, 'square', 110); return; }
  charge = 0; bells++; gongT = 1.5; gongChain = 0; chain = 0; chainT = 0; logT = 0; bellVel = 5; shake = 13;
  sfxGong(); try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}
  for (let i = 0; i < 4; i++) rings.push({ x: W / 2, y: 330, r: -i * 45, a: 1 });
  for (const b of bodies) {
    b.vy -= rnd(560, 760); b.vx += rnd(-190, 190); b.sq = .35; b.over = 0;
  }
  bellUI();
}
function bellUI() {
  const ok = charge >= CHARGE;
  $('bellBtn').classList.toggle('ready', ok);
  $('bellFill').style.width = (charge / CHARGE * 100) + '%';
  $('bellTxt').textContent = ok ? '🔔 ゴォーン!' : 'かねまで あと ' + (CHARGE - charge) + 'こ';
}
function say(text, size, col, life = 1) { banner = { text, size, col, life, max: life }; }
function burst(x, y, col, n, sp) {
  for (let i = 0; i < n && parts.length < 260; i++) {
    const a = rnd(0, TAU), v = rnd(.3, 1) * sp;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: rnd(2, 5.5), col, life: rnd(.35, .75) });
  }
}
function harau(n, x, y) {
  rest = Math.max(0, rest - n);
  pops.push({ x: clamp(x, 40, W - 40), y, text: '-' + n, size: Math.min(20 + n * 3.5, 54), life: .9, col: n >= 5 ? '#ffe15c' : '#fff' });
}
function merge(a, b) {
  a.dead = b.dead = true;
  const lv = a.lv + 1, m = add(lv, (a.x + b.x) / 2, (a.y + b.y) / 2);
  m.vx = (a.vx + b.vx) / 2; m.vy = Math.min((a.vy + b.vy) / 2, 0) - 70;
  m.r = Math.max(a.r, b.r) * .95; m.sq = .4;
  chain++; chainT = .85; maxChain = Math.max(maxChain, chain);
  // かねの れんさだけ、つながるほど へる数が ふえる
  const bell = gongT > 0 || gongChain > 0;
  if (bell) { gongChain++; gongT = Math.max(gongT, .7); } // つながる かぎり ひびきつづける
  sfxMerge(chain); burst(m.x, m.y, COL[lv], 10 + chain * 2, 190 + chain * 12);
  burst(m.x, m.y, '#fff', 5, 150);
  shake = Math.max(shake, Math.min(2 + chain, 10));
  harau(bell ? gongChain : 1, m.x, m.y - m.tr - 8);
  if (chain >= 3) { say(chain + 'れんさ!', Math.min(30 + chain * 3, 58), chain >= 6 ? '#ffe15c' : '#fff'); slow = .06; }
  if (lv >= MAXL) { m.holy = .75; tone(523, .9, .16); tone(659, .9, .14, 'sine', 659, .1); tone(784, 1.1, .14, 'sine', 784, .2); say('ほとけさまに なった!', 27, '#ffe15c', 1.4); }
}

/* ---------- 物理(位置ベース。マスはなく、丸どうしが おしあう) ---------- */
function physics(h) {
  const n = bodies.length;
  for (const b of bodies) {
    b.vy += (gongT > .5 ? GRAV * .62 : GRAV) * h;
    if (b.holy) { b.vy = -40; b.vx *= .9; }
  }
  // かねが ひびいている間は おなじおばけが ひきあう(共鳴)
  if (gongT > 0) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = bodies[i], b = bodies[j];
    if (a.lv !== b.lv || a.holy || b.holy) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    if (d > a.r * 2 + PULL) continue;
    const f = FORCE * h / d;
    a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
  }
  for (const b of bodies) {
    b.vx = clamp(b.vx, -900, 900); b.vy = clamp(b.vy, -900, 1100);
    b.px = b.x; b.py = b.y; b.x += b.vx * h; b.y += b.vy * h;
    b.r += (b.tr - b.r) * Math.min(1, h * 16);
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = bodies[i], b = bodies[j];
    if (a.dead || b.dead) continue;
    const dx = b.x - a.x, dy = b.y - a.y, s = a.r + b.r, d2 = dx * dx + dy * dy;
    const same = a.lv === b.lv && !a.holy && !b.holy, lim = s + (same ? 1.5 : 0);
    if (d2 >= lim * lim) continue;
    if (same && a.age > .06 && b.age > .06 && state === 'play') { merge(a, b); continue; }
    if (d2 >= s * s) continue;
    const d = Math.sqrt(d2) || .01, ov = (s - d) * .7, nx = dx / d, ny = dy / d;
    const ma = a.r * a.r, mb = b.r * b.r, ka = mb / (ma + mb), kb = 1 - ka;
    a.x -= nx * ov * ka; a.y -= ny * ov * ka; b.x += nx * ov * kb; b.y += ny * ov * kb;
    // まさつ:接線方向のずれを少し戻す
    const tx = -ny, ty = nx, rel = ((b.x - b.px) - (a.x - a.px)) * tx + ((b.y - b.py) - (a.y - a.py)) * ty;
    const fr = rel * .12;
    a.x += tx * fr * ka; a.y += ty * fr * ka; b.x -= tx * fr * kb; b.y -= ty * fr * kb;
  }
  for (const b of bodies) {
    if (b.x < L + b.r) b.x = L + b.r; else if (b.x > R - b.r) b.x = R - b.r;
    if (b.y > FLOOR - b.r) { b.y = FLOOR - b.r; b.x -= (b.x - b.px) * .08; }
    if (b.y < b.r - 20) b.y = b.r - 20;
    const vy0 = b.vy;
    // おしのけられた勢いは ほどほどに抑える(めりこみの反動で飛ばない)
    b.vx = (b.x - b.px) / h * .999; b.vy = (b.y - b.py) / h * .999;
    if (vy0 > 0 && b.vy < -160) b.vy = -160;
    if (vy0 - b.vy > 260 && b.sq < .1) b.sq = Math.min(.3, (vy0 - b.vy) / 2600);
  }
  if (bodies.some(b => b.dead)) bodies = bodies.filter(b => !b.dead);
}

function step(dt) {
  t += dt;
  bellVel += (-bellAng * 60 - bellVel * 1.6) * dt; bellAng += bellVel * dt;
  logT += dt; shake = Math.max(0, shake - dt * 22);
  shown += (rest - shown) * Math.min(1, dt * 9); if (Math.abs(rest - shown) < .4) shown = rest;
  for (const p of parts) { p.life -= dt; p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  parts = parts.filter(p => p.life > 0);
  for (const p of pops) { p.life -= dt; p.y -= 42 * dt; }
  pops = pops.filter(p => p.life > 0);
  for (const r of rings) { r.r += 620 * dt; if (r.r > 0) r.a -= dt * 1.5; }
  rings = rings.filter(r => r.a > 0);
  if (banner && (banner.life -= dt) <= 0) banner = null;
  if (state === 'intro' || state === 'result') return;

  if (state === 'play') {
    bgm(dt);
    if (keyL) aim -= 270 * dt; if (keyR) aim += 270 * dt;
    aim = clamp(aim, L + RAD[held], R - RAD[held]);
    cool = Math.max(0, cool - dt);
    if (gongT > 0) gongT = Math.max(0, gongT - dt);
    if (chainT > 0 && (chainT -= dt) <= 0) chain = 0;
    if (gongT <= 0 && chainT <= 0 && bells) {
      if (logT < 9 && gongChain === 0) say('しーん…', 30, '#c9d0f0');
      logT = 9; gongChain = 0;
    }
  }
  const h = dt / SUB;
  if (state !== 'over') for (let i = 0; i < SUB; i++) physics(h);
  danger = 0;
  for (const b of bodies) {
    b.age += dt; b.sq *= Math.exp(-dt * 7);
    b.tilt += (clamp(b.vx / 500, -.45, .45) - b.tilt) * Math.min(1, dt * 9);
    if (b.holy && (b.holy -= dt) <= 0) {
      b.dead = true; burst(b.x, b.y, '#ffe15c', 40, 330); rings.push({ x: b.x, y: b.y, r: 0, a: 1 });
      if (state === 'play') { harau(10, b.x, b.y); shake = 9; tone(1046, .6, .2, 'triangle'); noise(.2, .3, 900); }
    }
    if (state === 'play' && b.age > 1 && gongT <= 0 && !b.holy && b.y - b.r < LINE) b.over += dt; else b.over = Math.max(0, b.over - dt * 3);
    danger = Math.max(danger, b.over / 2);
  }
  bodies = bodies.filter(b => !b.dead);

  if (state === 'play') {
    if (rest <= 0) {
      state = 'clear'; endT = 2.6; popT = .35; slow = .15; shake = 14; sfxGong(); logT = 0; bellVel = 6; bellUI();
      say('108 はらった!', 42, '#ffe15c', 2.6);
    } else if (danger >= 1) {
      state = 'over'; endT = 1.5; shake = 14; say('あふれた〜!', 44, '#ff8a72', 1.5);
      tone(330, .7, .25, 'sawtooth', 80); noise(.3, .4, 400);
    }
  } else if (state === 'clear') {
    dawn = Math.min(1, dawn + dt * .7);
    if ((popT -= dt) <= 0 && bodies.length) {
      popT = .09; const b = bodies.pop(); burst(b.x, b.y, COL[b.lv], 16, 260); sfxMerge(12 - Math.min(11, bodies.length));
    }
    if ((endT -= dt) <= 0 && !bodies.length) finish(true);
  } else if (state === 'over' && (endT -= dt) <= 0) finish(false);
}

/* ---------- 結果 ---------- */
const KEY = 'joya-obake-best';
let shareText = '';
function finish(ok) {
  state = 'result';
  let best = {}; try { best = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { best = {}; }
  const done = GOAL - rest;
  let isNew = false;
  if (ok) { if (!best.clear || drops < best.clear) { best.clear = drops; isNew = true; } }
  else if (!best.clear && done > (best.done || 0)) { best.done = done; isNew = true; }
  try { localStorage.setItem(KEY, JSON.stringify(best)); } catch (_) {}
  $('resTitle').textContent = ok ? '🌅 あけまして おめでとう!' : '👻 わがままが あふれた!';
  $('resBig').innerHTML = ok ? drops + '<small>こで 108 はらった!</small>' : '<small>あと</small> ' + rest;
  const rank = drops <= 40 ? 'かねつき名人' : drops <= 52 ? 'りっぱな おしょうさん' : drops <= 66 ? 'いちにんまえの こぞう' : 'みならい こぞう';
  $('resInfo').textContent = (ok ? '【' + rank + '】\n' : done + 'の わがままを はらったよ\n') + '🔔 ' + bells + 'かい  ⛓️ さいだい ' + maxChain + 'れんさ';
  let tip;
  if (!ok && charge >= CHARGE) tip = 'かねが のこってた!\nあふれる まえに ゴォーン!';
  else if (!ok) tip = rest <= 25 ? 'おしい!あと 大れんさ 1かい!' : 'おなじ おばけを ちかくに あつめてから\nゴォーン!と つこう';
  else if (drops > 40) tip = 'つぎは ' + (drops <= 52 ? 40 : drops <= 66 ? 52 : 66) + 'こ いないを めざそう!\nためてから つくほど 大れんさ!';
  else tip = 'すごい!もう わがまま ゼロ!';
  $('resOshii').textContent = tip;
  $('resBest').textContent = (isNew ? '🎉 しんきろく! ' : '') + 'じこベスト: ' + (best.clear ? best.clear + 'こで クリア' : (best.done || 0) + ' / 108');
  shareText = '🔔ゴォーン!108のわがままおばけ\n' + (ok ? '🌅 ' + drops + 'こで 108 はらった!【' + rank + '】' : '👻 あと ' + rest + ' で あふれた…') + '\n⛓️ さいだい ' + maxChain + 'れんさ';
  $('shareBtn').textContent = 'けっかを コピー';
  $('result').classList.remove('hidden'); setTimeout(() => { if (state === 'result') $('retryBtn').focus({ preventScroll: true }); }, 500);
}

/* ---------- 絵 ---------- */
function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
// おばけ1ぴき。原点中心・半径1 の世界で描いて拡大する
function drawObake(c, lv, x, y, r, o = {}) {
  const sq = o.sq || 0, tm = o.t || 0, bob = Math.sin(tm * 3 + lv) * .02;
  c.save(); c.translate(x, y); c.rotate(o.tilt || 0);
  const wob = sq * Math.cos(tm * 38);
  c.scale(r * (1 + wob * .5 + bob), r * (1 - wob * .5 - bob));
  c.lineCap = c.lineJoin = 'round';
  const line = Math.max(.055, 1.7 / r);
  const ink = () => { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); };
  if (lv === 6) { // 後光
    c.fillStyle = 'rgba(255,225,92,.55)'; c.save(); c.rotate(tm);
    for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(-.12, -.9); c.lineTo(0, -1.4); c.lineTo(.12, -.9); c.fill(); }
    c.restore();
  }
  const g = c.createRadialGradient(-.35, -.45, .1, 0, 0, 1);
  g.addColorStop(0, '#fff'); g.addColorStop(.32, COL[lv]); g.addColorStop(1, COL[lv]);
  c.fillStyle = g; circle(c, 0, 0, .96); c.fill(); ink();
  // おなか下の影とほっぺ
  c.fillStyle = 'rgba(20,24,63,.13)'; c.beginPath(); c.arc(0, 0, .93, .25, Math.PI - .25); c.quadraticCurveTo(0, .75, .9, .23); c.fill();
  c.fillStyle = 'rgba(255,90,110,.4)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * .6, .22, .16, .1, 0, 0, TAU); c.fill(); }
  const eye = (rr, py, lid) => { for (const s of [-1, 1]) {
    c.fillStyle = '#fff'; circle(c, s * .33, -.08, rr); c.fill(); ink();
    c.fillStyle = INK; circle(c, s * .33 + (o.look || 0), py, rr * .52); c.fill();
    if (lid) { c.fillStyle = COL[lv]; c.beginPath(); c.arc(s * .33, -.08, rr * 1.06, Math.PI, 0); c.fill(); c.beginPath(); c.moveTo(s * .33 - rr, -.08); c.lineTo(s * .33 + rr, -.08); ink(); }
  } };
  const shut = (o.blink || 0) % 4 > 3.85;
  const closed = up => { for (const s of [-1, 1]) { c.beginPath(); c.arc(s * .33, -.08, .15, up ? Math.PI : 0, up ? 0 : Math.PI); ink(); } };
  if (lv === 0) { // ねむねむ:ナイトキャップ
    closed(false); c.fillStyle = INK; c.beginPath(); c.ellipse(0, .33, .1, .13 + Math.sin(tm * 2) * .03, 0, 0, TAU); c.fill();
    c.fillStyle = '#5b4bb0'; c.beginPath(); c.moveTo(-.72, -.55); c.quadraticCurveTo(-.1, -1.5, .92, -.95); c.quadraticCurveTo(.6, -.85, .66, -.6); c.quadraticCurveTo(0, -.85, -.72, -.55); c.fill(); ink();
    c.fillStyle = '#fff'; circle(c, .92, -.9, .16); c.fill(); ink();
  } else if (lv === 1) { // おやつ:ペロッと舌、うずまきあめ
    shut ? closed(true) : eye(.19, -.06);
    c.fillStyle = '#c22d4b'; c.beginPath(); c.arc(0, .22, .27, 0, Math.PI); c.closePath(); c.fill(); ink();
    c.fillStyle = '#ff7b95'; c.beginPath(); c.ellipse(.12, .46, .13, .17, 0, 0, TAU); c.fill(); ink();
    c.fillStyle = '#fff'; circle(c, .5, -.72, .27); c.fill(); ink();
    c.strokeStyle = '#d8402b'; c.lineWidth = .08; c.beginPath(); for (let a = 0; a < 11; a += .4) c.lineTo(.5 + Math.cos(a) * a * .019, -.72 + Math.sin(a) * a * .019); c.stroke();
  } else if (lv === 2) { // だらだら:半目とよだれ、葉っぱ
    eye(.21, -.02, true); c.beginPath(); c.moveTo(-.26, .33); c.quadraticCurveTo(0, .42, .26, .3); ink();
    c.fillStyle = '#bfeaff'; c.beginPath(); c.moveTo(.2, .33); c.quadraticCurveTo(.06, .62, .2, .64); c.quadraticCurveTo(.34, .62, .2, .33); c.fill(); ink();
    c.fillStyle = '#3f9a52'; c.beginPath(); c.moveTo(0, -.9); c.quadraticCurveTo(.1, -1.4, .55, -1.2); c.quadraticCurveTo(.45, -.85, 0, -.9); c.fill(); ink();
  } else if (lv === 3) { // ぷんぷん:つの、まゆ
    c.fillStyle = '#ffe15c'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * .3, -.88); c.lineTo(s * .56, -1.26); c.lineTo(s * .7, -.62); c.closePath(); c.fill(); ink(); }
    eye(.19, -.03); c.lineWidth = .13; c.strokeStyle = INK; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * .62, -.46); c.lineTo(s * .14, -.26); c.stroke(); }
    c.beginPath(); c.moveTo(-.3, .48); c.lineTo(-.15, .34); c.lineTo(0, .46); c.lineTo(.15, .34); c.lineTo(.3, .48); ink();
  } else if (lv === 4) { // よくばり:小判の目、歯ならび
    for (const s of [-1, 1]) { c.fillStyle = '#fff2a8'; c.beginPath(); c.ellipse(s * .34, -.14, .19, .26, 0, 0, TAU); c.fill(); ink(); c.beginPath(); c.moveTo(s * .34, -.27); c.lineTo(s * .34, -.01); ink(); }
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-.48, .22); c.lineTo(.48, .22); c.quadraticCurveTo(.4, .68, 0, .68); c.quadraticCurveTo(-.4, .68, -.48, .22); c.fill(); ink();
    c.beginPath(); for (const v of [-.2, 0, .2]) { c.moveTo(v, .23); c.lineTo(v, .65); } ink();
    c.fillStyle = '#d8402b'; c.beginPath(); c.moveTo(-.86, -.42); c.quadraticCurveTo(0, -.82, .86, -.42); c.lineTo(.76, -.62); c.quadraticCurveTo(0, -1, -.76, -.62); c.closePath(); c.fill(); ink();
  } else if (lv === 5) { // いばりんぼ:かんむり、ひげ
    c.fillStyle = '#f6b93b'; c.beginPath(); c.moveTo(-.52, -.74); c.lineTo(-.62, -1.2); c.lineTo(-.27, -1); c.lineTo(0, -1.3); c.lineTo(.27, -1); c.lineTo(.62, -1.2); c.lineTo(.52, -.74); c.quadraticCurveTo(0, -.94, -.52, -.74); c.fill(); ink();
    eye(.18, -.13, true); c.fillStyle = '#fff'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, .2); c.quadraticCurveTo(s * .3, .1, s * .62, .3); c.quadraticCurveTo(s * .3, .5, 0, .32); c.fill(); ink(); }
    c.beginPath(); c.arc(0, .46, .13, 0, Math.PI); ink();
  } else { // ほとけさま
    closed(false); c.fillStyle = '#d8402b'; circle(c, 0, -.45, .08); c.fill();
    c.beginPath(); c.arc(0, .18, .24, .3, Math.PI - .3); ink();
    c.fillStyle = '#3a3f86'; for (let i = -3; i <= 3; i++) { circle(c, i * .2, -.86 + i * i * .035, .13); c.fill(); }
  }
  c.restore();
}
// かね(緑青のつりがね)。x,y=つり元
function drawBell(c, x, y, s, ang) {
  c.save(); c.translate(x, y); c.rotate(ang); c.scale(s, s);
  c.lineWidth = 3; c.strokeStyle = '#0f3a3c'; c.lineJoin = 'round';
  c.strokeStyle = '#0f3a3c'; c.beginPath(); c.arc(0, 8, 12, Math.PI, 0); c.lineWidth = 8; c.stroke(); c.lineWidth = 3;
  const g = c.createLinearGradient(-90, 0, 90, 0); g.addColorStop(0, '#1d4d4e'); g.addColorStop(.35, '#4f9b8c'); g.addColorStop(1, '#1c4749');
  c.fillStyle = g; c.beginPath(); c.moveTo(-62, 40); c.quadraticCurveTo(-56, 10, 0, 10); c.quadraticCurveTo(56, 10, 62, 40);
  c.lineTo(76, 200); c.quadraticCurveTo(82, 222, 90, 232); c.quadraticCurveTo(0, 252, -90, 232); c.quadraticCurveTo(-82, 222, -76, 200); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); for (const v of [86, 96, 186, 200]) { const w = 62 + (v - 40) * .088; c.moveTo(-w, v); c.quadraticCurveTo(0, v + 13, w, v); }
  c.moveTo(-11, 98); c.lineTo(-12, 194); c.moveTo(11, 98); c.lineTo(12, 194); c.stroke();
  c.fillStyle = '#8cc9b4'; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const u = (i - 2.5) * 20; circle(c, u, 38 + j * 16 + (1 - Math.abs(u) / 60) * 7, 4); c.fill(); }
  c.fillStyle = '#f6b93b'; circle(c, 0, 172, 17); c.fill(); c.stroke();
  c.restore();
}
function drawMonk(c, x, y, tm) { // 雲にのった こぞう
  c.save(); c.translate(x, y + Math.sin(tm * 3) * 2); c.strokeStyle = INK; c.lineWidth = 2; c.lineJoin = 'round';
  c.fillStyle = '#d8402b'; c.beginPath(); c.moveTo(-13, 10); c.quadraticCurveTo(0, -14, 13, 10); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#ffd9b8'; circle(c, 0, -10, 11); c.fill(); c.stroke();
  c.fillStyle = INK; circle(c, -4, -9, 1.5); c.fill(); circle(c, 4, -9, 1.5); c.fill();
  c.beginPath(); c.arc(0, -6, 2.6, 0, Math.PI); c.stroke();
  c.fillStyle = '#fff4da'; c.beginPath(); c.moveTo(-22, 16); c.arc(-15, 11, 7, 2.4, 5); c.arc(0, 9, 8, 3.6, 5.9); c.arc(14, 11, 7, 4.4, .8); c.closePath(); c.fill(); c.stroke();
  c.restore();
}
// 動かない背景は1回だけ描く
let bg = null;
function makeBg() {
  bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height;
  const c = bg.getContext('2d'); c.scale(cv.width / W, cv.width / W);
  const hill = (col, base, amp, f, p) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 6) c.lineTo(x, base - Math.sin(x * f + p) * amp - Math.sin(x * f * 2.3) * amp * .4); c.lineTo(W, H); c.fill(); };
  hill('#262c66', 215, 26, .018, 1); hill('#1d2257', 255, 18, .026, 3);
  // お寺の屋根(遠くの町あかり)
  c.fillStyle = '#10143a';
  for (const [x, y, s] of [[52, 226, 1], [312, 236, .8]]) { c.beginPath(); c.moveTo(x - 50 * s, y + 24 * s); c.quadraticCurveTo(x - 18 * s, y + 14 * s, x - 12 * s, y); c.lineTo(x + 12 * s, y); c.quadraticCurveTo(x + 18 * s, y + 14 * s, x + 50 * s, y + 24 * s); c.lineTo(x + 34 * s, y + 24 * s); c.lineTo(x + 34 * s, 330); c.lineTo(x - 34 * s, 330); c.lineTo(x - 34 * s, y + 24 * s); c.fill(); }
  c.fillStyle = '#f6b93b'; for (const x of [34, 58, 300, 318]) c.fillRect(x, 262, 10, 13);
  hill('#e8ecff', 330, 7, .03, 0); 
}
const stars = Array.from({ length: 38 }, () => [rnd(0, W), rnd(0, 210), rnd(.6, 1.7), rnd(0, 6)]);
const snow = Array.from({ length: 26 }, () => [rnd(0, W), rnd(0, H), rnd(1, 2.6), rnd(14, 34)]);

function text(c, s, x, y, size, col, align = 'center', out = 5) {
  c.font = '900 ' + size + 'px system-ui,-apple-system,"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif';
  c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
  if (out) { c.strokeStyle = INK; c.lineWidth = out; c.strokeText(s, x, y); }
  c.fillStyle = col; c.fillText(s, x, y);
}
function render() {
  if (!bg) makeBg();
  const k = cv.width / W; ctx.setTransform(k, 0, 0, k, 0, 0);
  // 空:のこりが へるほど 夜が 明けていく
  const day = clamp(Math.pow((GOAL - (shown || 0)) / GOAL, 2) * .45 * (state === 'intro' ? 0 : 1) + dawn, 0, 1);
  let g = ctx.createLinearGradient(0, 0, 0, 330); g.addColorStop(0, '#0d1036'); g.addColorStop(1, '#343a86'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; for (const s of stars) { ctx.globalAlpha = (.5 + .5 * Math.sin(t * 2 + s[3])) * (1 - day); circle(ctx, s[0], s[1], s[2]); ctx.fill(); }
  ctx.globalAlpha = day; g = ctx.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#4b6fc4'); g.addColorStop(.55, '#f79a6b'); g.addColorStop(1, '#ffe08a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (dawn > 0) { ctx.globalAlpha = 1; ctx.fillStyle = '#ff5a36'; circle(ctx, W / 2, 300 - dawn * 125, 52); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.save(); ctx.translate(rnd(-shake, shake) * .5, rnd(-shake, shake) * .5);
  ctx.drawImage(bg, 0, 0, W, H);
  if (state !== 'clear' && !(state === 'result' && dawn)) drawBell(ctx, W / 2, 132, 1.42, bellAng * .16);
  // しゅもく(かねをつく木)
  if (logT < .5) { const p = logT < .08 ? logT / .08 : 1 - (logT - .08) / .42; ctx.fillStyle = '#9a6236'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.rect(W - 10 - p * 62, 392, 130, 26); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#fff'; for (const s of snow) { ctx.globalAlpha = .7; circle(ctx, (s[0] + Math.sin(t + s[3]) * 9 + W) % W, (s[1] + t * s[3]) % H, s[2]); ctx.fill(); }
  ctx.globalAlpha = 1;
  // 箱
  ctx.fillStyle = 'rgba(13,16,54,.42)'; ctx.fillRect(L, LINE, R - L, FLOOR - LINE);
  ctx.fillStyle = '#8c4a2f'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  for (const [x, y, w, h] of [[-12, LINE - 12, L + 12, H - LINE + 30], [R, LINE - 12, W - R + 12, H - LINE + 30], [-12, FLOOR, W + 24, 40]]) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 5) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke(); }
  // しめなわ=あふれライン
  const hot = danger > 0 || bodies.some(b => b.age > 1 && b.y - b.r < LINE + 26);
  ctx.setLineDash([9, 5]); ctx.lineWidth = 6; ctx.strokeStyle = hot && Math.sin(t * 16) > 0 ? '#ff4d3a' : '#e9cf8e'; ctx.beginPath(); ctx.moveTo(L, LINE); ctx.lineTo(R, LINE); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff'; for (let i = 1; i < 5; i++) { const x = L + (R - L) * i / 5; ctx.beginPath(); ctx.moveTo(x - 4, LINE + 3); ctx.lineTo(x + 5, LINE + 3); ctx.lineTo(x + 1, LINE + 10); ctx.lineTo(x + 7, LINE + 10); ctx.lineTo(x - 3, LINE + 20); ctx.lineTo(x, LINE + 12); ctx.lineTo(x - 6, LINE + 12); ctx.fill(); }

  if (state === 'play') {
    const r = RAD[held], x = clamp(aim, L + r, R - r);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 8]); ctx.beginPath(); ctx.moveTo(x, HOLD_Y + r); ctx.lineTo(x, FLOOR); ctx.stroke(); ctx.setLineDash([]);
    const pp = 1 - cool / .42;
    drawObake(ctx, held, x, HOLD_Y + 6 * pp, r * (.4 + .6 * pp), { t, blink: t });
    drawMonk(ctx, x, HOLD_Y - r - 10, t);
  }
  for (const b of bodies) {
    drawObake(ctx, b.lv, b.x + (b.over > .1 ? Math.sin(t * 60) * 2 : 0), b.y, b.r, { t: t + b.id, sq: b.sq, tilt: b.tilt, blink: t + b.blink });
    if (b.over > .1) { ctx.fillStyle = 'rgba(255,50,30,' + (.25 + .2 * Math.sin(t * 16)) + ')'; circle(ctx, b.x, b.y, b.r); ctx.fill(); }
  }
  for (const r of rings) if (r.r > 0) { ctx.globalAlpha = r.a; ctx.strokeStyle = '#ffe15c'; ctx.lineWidth = 7 * r.a + 1; circle(ctx, r.x, r.y, r.r); ctx.stroke(); }
  ctx.globalAlpha = 1;
  for (const p of parts) { ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.col; circle(ctx, p.x, p.y, p.r); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (const p of pops) { ctx.globalAlpha = Math.min(1, p.life * 3); text(ctx, p.text, p.x, p.y, p.size * (1 + Math.max(0, p.life - .75) * 3), p.col); }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (state !== 'intro') {
    const n = Math.round(shown), grow = clamp((shown - rest) * .06, 0, .4);
    text(ctx, 'のこり', 12, 17, 12, '#ffe9b0', 'left', 4);
    text(ctx, String(n), 12, 44, 36 * (1 + grow), grow > .05 ? '#ffe15c' : '#fff', 'left', 6);
    text(ctx, 'つぎ', W - 30, 12, 12, '#ffe9b0', 'center', 4);
    if (state === 'play') drawObake(ctx, next, W - 30, 41, Math.min(17, RAD[next] * .6), { t });
  }
  if (state === 'play' && bells === 0) {
    const a = Math.sin(t * 6) * 5;
    text(ctx, 'かねを ならそう!', W / 2, 218, 28, '#ffe15c', 'center', 7);
    ctx.fillStyle = '#ffe15c'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W / 2 - 16, 246 + a); ctx.lineTo(W / 2 + 16, 246 + a); ctx.lineTo(W / 2, 270 + a); ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  if (banner) { const p = banner.max - banner.life; ctx.globalAlpha = Math.min(1, banner.life * 4); text(ctx, banner.text, W / 2, 168, banner.size * (p < .12 ? 1.5 - p * 4 : 1), banner.col, 'center', 9); ctx.globalAlpha = 1; }
}
/* 説明画面のお手本アニメ */
const dc = $('demo').getContext('2d');
function renderDemo() {
  const c = dc; c.setTransform(2, 0, 0, 2, 0, 0); const p = t % 3;
  const g = c.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, '#0d1036'); g.addColorStop(1, '#3d4391'); c.fillStyle = g; c.fillRect(0, 0, 320, 150);
  const hit = p > .8 && p < 1.3 ? Math.sin((p - .8) * 26) * .12 * (1.3 - p) * 2 : 0;
  drawBell(c, 248, 8, .5, hit);
  const lx = p < .8 ? 318 - Math.max(0, p - .65) / .15 * 28 : 290 + Math.min(1, (p - .8) * 2) * 28;
  c.fillStyle = '#9a6236'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.rect(lx, 86, 40, 12); c.fill(); c.stroke();
  if (p > .8) { c.strokeStyle = '#ffe15c'; for (let i = 0; i < 3; i++) { const r = (p - .8) * 260 - i * 26; if (r > 0) { c.globalAlpha = clamp(1.2 - (p - .8) * 1.3, 0, 1); c.lineWidth = 4; circle(c, 248, 76, r); c.stroke(); } } c.globalAlpha = 1; }
  const u = clamp((p - .8) / .6, 0, 1), y = 118 - Math.sin(u * Math.PI / 2) * 46;
  if (u < 1) { drawObake(c, 1, 38 + u * 50, y, 24, { t }); drawObake(c, 2, 92, 114 - Math.sin(u * Math.PI) * 5, 30, { t }); drawObake(c, 1, 148 - u * 36, y, 24, { t }); }
  else { const v = p - 1.4; if (v < .35) { drawObake(c, 2, 92, 114, 30, { t }); drawObake(c, 2, 98, 66 + v * 30, 30, { t, sq: .3 }); text(c, '-1', 98, 28, 22, '#fff'); }
    else { drawObake(c, 3, 92, 96, 42, { t, sq: Math.max(0, .75 - v) }); text(c, '-2', 160, 50, 32, '#ffe15c'); } }
}

/* ---------- ループと入力 ---------- */
let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (slow > 0) { slow -= dt; dt *= .25; }
  acc += dt;
  while (acc >= 1 / 60) { step(1 / 60); acc -= 1 / 60; }
  render(); if (state === 'intro') renderDemo();
}
function start() {
  initAudio(); $('intro').classList.add('hidden'); $('result').classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
  reset();
}
$('startBtn').onclick = start; $('retryBtn').onclick = start;
const toX = e => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) / r.width * W; };
let dragId = null;
cv.addEventListener('pointerdown', e => { if (dragId !== null || state !== 'play') return; dragId = e.pointerId; aim = toX(e); try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
cv.addEventListener('pointermove', e => { if (state === 'play' && (dragId === e.pointerId || (dragId === null && e.pointerType === 'mouse'))) aim = toX(e); });
cv.addEventListener('pointerup', e => { if (dragId !== e.pointerId) return; dragId = null; if (state === 'play') { aim = toX(e); drop(); } });
cv.addEventListener('pointercancel', e => { if (dragId === e.pointerId) dragId = null; });
// かねは おした瞬間に ならす(キーボード操作は keydown 側で処理)
$('bellBtn').addEventListener('pointerdown', e => { e.preventDefault(); ring(); });
$('bellBtn').addEventListener('click', e => { if (e.detail === 0) ring(); }); // 読み上げソフトなど
addEventListener('keydown', e => {
  if (state !== 'play') return;
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a') keyL = true;
  else if (k === 'ArrowRight' || k === 'd') keyR = true;
  else if (k === ' ' || k === 'ArrowDown') { if (!e.repeat) drop(); }
  else if (k === 'Enter' || k === 'ArrowUp') { if (e.target !== document.body && e.target !== $('bellBtn')) return; if (!e.repeat) ring(); }
  else return;
  e.preventDefault();
});
addEventListener('keyup', e => {
  if (e.key === 'ArrowLeft' || e.key === 'a') keyL = false;
  if (e.key === 'ArrowRight' || e.key === 'd') keyR = false;
});
addEventListener('blur', () => { keyL = keyR = false; });
$('muteBtn').onclick = () => { muted = !muted; if (master) master.gain.value = muted ? 0 : .7; $('muteBtn').textContent = muted ? '🔇' : '🔊'; $('muteBtn').blur(); };
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
$('shareBtn').onclick = async () => {
  const b = $('shareBtn');
  try { await navigator.clipboard.writeText(shareText); b.textContent = 'コピーしたよ!'; }
  catch (_) {
    const ta = document.createElement('textarea'); ta.value = shareText; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_2) { ok = false; }
    ta.remove(); b.textContent = ok ? 'コピーしたよ!' : 'コピーできなかった';
  }
};
requestAnimationFrame(frame);
