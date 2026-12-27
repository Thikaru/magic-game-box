(() => {
'use strict';
// ===== 定数 =====
const W = 720, H = 1200;
const INK = '#2a2350', MOCHI = '#fffaf0', MOON = '#ffe9a8', PINK = '#ff7d9c', RED = '#e2345f';
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const P0 = 1.0, PMIN = 0.2;          // つく間かく(びょう)
const HAND_IN = 0.14;                // これより早い2度うちは むし
const BATCH = 10;                    // なん回ついたら なげるか
const TIERS = [                      // 1びょうに つく回数 → ばいりつ
  { r: 0,   m: 1,   name: '',              sky: ['#17153f', '#3d3478'] },
  { r: 1.5, m: 2,   name: 'いいかんじ!',    sky: ['#1a1850', '#5a3a94'] },
  { r: 2.2, m: 5,   name: 'はやい!',       sky: ['#2a1560', '#93408f'] },
  { r: 3.0, m: 20,  name: 'はやすぎ!!',    sky: ['#4a1262', '#d9485f'] },
  { r: 3.9, m: 100, name: 'うちゅうさいそく!!!', sky: ['#7a1048', '#ff9a3c'] },
];
const RANKS = [
  [0, 'うさぎの おやつ'], [150, 'むらじゅうに おとどけ'], [800, 'まちじゅうに おとどけ'],
  [3000, 'にほんじゅうに おとどけ'], [10000, 'せかいじゅうに おとどけ'],
  [30000, 'ちきゅうが おもちに!'], [100000, 'うちゅういち はやい もちつき!'],
];
// つくたびに1音すすむ オリジナルのメロディ(自分のテンポ=曲のテンポ)
const MELO = [0,2,4,7, 9,7,4,2, 4,7,9,12, 9,7,4,4, 2,4,7,9, 12,14,12,9, 7,9,7,4, 2,4,2,0];
const BASS = [0,0,-3,-3,-5,-5,0,0];

const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d'), dcv = $('demo'), dx = dcv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toLocaleString('ja-JP');

// ===== 音(Web Audio で自作) =====
let ac = null, out = null, muted = false, noiseBuf = null;
function initAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor();
      out = ac.createGain(); out.gain.value = muted ? 0 : 0.8;
      out.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state !== 'running') ac.resume();
  } catch (e) { ac = null; }
}
function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function noise(freq, dur, vol) {
  if (!ac || muted) return;
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
}
const note = n => 293.66 * Math.pow(2, n / 12);
const sfx = {
  pound(i, tier) {
    tone(170, 55, 0.13, 0.7); noise(900, 0.06, 0.4);
    const n = MELO[i % MELO.length];
    tone(note(n), note(n), 0.22, 0.24, 'triangle');
    if (tier >= 2) tone(note(n + 12), note(n + 12), 0.14, 0.08, 'square');
  },
  hai(i) {                              // あいかたの「はいっ」
    tone(620, 880, 0.07, 0.12, 'square');
    const b = BASS[(i >> 2) % BASS.length]; tone(note(b - 12), note(b - 12), 0.12, 0.2, 'triangle');
  },
  ouch() { tone(900, 260, 0.3, 0.35, 'sawtooth'); noise(300, 0.15, 0.5); },
  clang() { tone(1250, 1180, 0.35, 0.25, 'square'); tone(1870, 1800, 0.3, 0.15); },
  toss() { tone(300, 1300, 0.45, 0.2); },
  don() { tone(120, 32, 0.5, 1); noise(400, 0.35, 0.8); [0, 4, 7, 12].forEach((n, i) => tone(note(n), note(n), 0.35, 0.18, 'triangle', i * 0.04)); },
  tier(k) { [0, 4, 7, 12, 16].slice(0, k + 1).forEach((n, i) => tone(note(n + 12), note(n + 12), 0.16, 0.14, 'square', i * 0.05)); },
  cold() { tone(2200, 2100, 0.7, 0.3); tone(3150, 3000, 0.5, 0.18); noise(3000, 0.2, 0.4); },
  end() { [7, 4, 2, 0].forEach((n, i) => tone(note(n), note(n), 0.3, 0.22, 'triangle', i * 0.16)); },
};

// ===== ゲームの状態(説明画面のデモも同じしくみで動く) =====
function newState(demo) {
  return {
    demo, mode: 'ready', t: 0, play: 0, P: P0, last: -9, handSaid: true, pounds: 0, cnt: 0,
    batch: 0, score: 0, shown: 0, heat: 100, tier: 0, maxRate: 0, ouch: 0, chain: 0,
    stun: 0, tossT: 0, air: 1, landed: true, swing: -9, clangLock: 0, ouchT: -9,
    squash: 0, squashV: 0, shake: 0, flash: 0, tierT: -9, coldT: 0, coldHit: false,
    pops: [], parts: [], fly: [], bubble: null, dead: false,
  };
}
let G = newState(false), DM = newState(true);
const snd = (S, k, ...a) => { if (!S.demo) sfx[k](...a); };
const handOut = S => 0.58 + 0.12 * clamp(S.play / 80, 0, 1);   // 手がどく わりあい
const tierOf = r => { let k = 0; TIERS.forEach((x, i) => { if (r >= x.r) k = i; }); return k; };
const ready = S => S.stun <= 0 && (S.mode === 'ready' || (S.mode === 'beat' && S.t - S.last >= handOut(S) * S.P) || (S.mode === 'toss' && S.landed));

function pop(S, x, y, text, size, color) {
  S.pops.push({ x, y, text, size, color, t: 0 });
  if (S.pops.length > 8) S.pops.shift();
}
function burst(S, n, color, pow) {
  for (let i = 0; i < n && S.parts.length < 160; i++) {
    const a = rnd(-Math.PI, 0);
    S.parts.push({ x: 360 + rnd(-50, 50), y: 770, vx: Math.cos(a) * rnd(80, pow), vy: Math.sin(a) * rnd(80, pow) - 60, r: rnd(4, 12), c: color, t: 0, life: rnd(0.4, 0.9) });
  }
}
function setTempo(S, P) {
  S.P = clamp(P, PMIN, P0);
  const k = tierOf(1 / S.P);
  S.maxRate = Math.max(S.maxRate, 1 / S.P);
  if (k > S.tier) { S.tierT = S.t; S.flash = 0.5; snd(S, 'tier', k); }
  S.tier = k;
}
function deliver(S, mult) {
  const n = S.batch * mult;
  S.score += n; S.batch = 0; S.cnt = 0;
  const k = clamp(4 + S.tier * 7, 4, 30);
  for (let i = 0; i < k; i++) S.fly.push({ t: -i * 0.03, sx: 360 + rnd(-40, 40), mx: rnd(120, 640), my: rnd(330, 520), ex: 560 + rnd(-55, 55), ey: 250 + rnd(-55, 55), r: rnd(10, 18) });
  return n;
}

function tap(S) {
  if (S.dead || S.mode === 'cold' || S.stun > 0) return;
  const dt = S.t - S.last;
  if (S.mode === 'toss') {
    if (!S.landed) {
      const left = S.air - (S.t - S.tossT);
      if (left > 0.07) {                           // からぶり
        if (S.t < S.clangLock || S.t - S.tossT < 0.12) return;
        S.clangLock = S.t + 0.3; S.swing = S.t; S.heat -= 7; S.shake = 8; S.chain = 0;
        pop(S, 360, 660, 'からぶり!', 46, '#bcd3ff'); snd(S, 'clang');
        return;
      }
    }
    const late = S.t - S.tossT - S.air, big = late < 0.32;
    S.batch += TIERS[S.tier].m * 3;
    const n = deliver(S, big ? 3 : 1);
    S.heat = Math.min(100, S.heat + (big ? 14 : 5));
    pop(S, 330, 510, big ? 'ドーン!' : 'ぺったん', big ? 100 : 50, MOON);
    pop(S, 330, 610, '+' + fmt(n) + 'こ', big ? 62 : 44, '#fff');
    burst(S, big ? 40 : 14, MOCHI, 560); S.shake = big ? 24 : 10; S.flash = big ? 0.55 : 0;
    snd(S, big ? 'don' : 'pound', S.pounds, S.tier);
    S.squashV = -22; S.swing = S.t; S.last = S.t; S.mode = 'beat'; S.handSaid = false; S.pounds++; S.bubble = null;
    return;
  }
  if (S.mode === 'beat') {
    if (dt < Math.max(HAND_IN * S.P, 0.045)) return;
    const h = handOut(S);
    if (dt < (h - 0.05) * S.P) {                   // 手を ついちゃった
      S.ouch++; S.chain = 0; S.stun = 0.7; S.ouchT = S.t; S.swing = S.t; S.heat -= lerp(3, 16, clamp(S.play / 25, 0, 1));   // さいしょは やさしく
      S.shake = 16;
      setTempo(S, S.P * 1.35);
      pop(S, 470, 640, 'いてっ!', 76, PINK); snd(S, 'ouch');
      return;
    }
    if (dt < 1.18 * S.P) {
      S.chain++;
      const giri = dt < (h + 0.04) * S.P;
      setTempo(S, S.P * 0.98);
      if (giri) { S.batch += TIERS[S.tier].m; pop(S, 360, 650, 'ギリギリ!', 48, '#9dffe0'); }
      S.heat += 6;
    } else { S.chain = 0; setTempo(S, S.P * 1.04); S.heat += 4; }
  } else { S.mode = 'beat'; }
  // ぺったん!
  S.batch += TIERS[S.tier].m;
  S.heat = Math.min(100, S.heat);
  S.cnt++; snd(S, 'pound', S.pounds, S.tier); S.pounds++;
  S.last = S.swing = S.t; S.handSaid = false;
  S.squashV = -13; S.shake = Math.max(S.shake, 2 + S.tier * 2);
  burst(S, 4 + S.tier * 3, S.tier >= 3 ? MOON : MOCHI, 260 + S.tier * 80);
  pop(S, 300 + rnd(-50, 50), 640 + rnd(-20, 20), '+' + TIERS[S.tier].m, 34 + S.tier * 6, '#fff');
  if (S.cnt === BATCH - 2) S.bubble = 'なげるよ〜';
  if (S.cnt >= BATCH) {
    S.mode = 'toss'; S.tossT = S.t; S.landed = false;
    S.air = rnd(1.0, 1.3) + (S.play > 30 ? rnd(-0.15, 0.35) : 0);
    S.bubble = 'それっ!'; snd(S, 'toss');
  }
}

function step(S, dt) {
  S.t += dt;
  if (S.mode !== 'ready' && S.mode !== 'cold') {
    S.play += dt;
    // だんだん ひえやすくなる → はやく つかないと もたない
    const decay = (3.4 + S.play * 0.14 + S.play * S.play * 0.0009) * (S.mode === 'toss' && !S.landed ? 0.45 : 1);
    S.heat -= decay * dt;
    if (S.stun > 0) { S.stun -= dt; if (S.stun <= 0) { S.last = S.t - S.P * 0.4; S.handSaid = false; } }
    if (S.mode === 'beat' && S.stun <= 0 && !S.handSaid && S.t - S.last >= handOut(S) * S.P) { S.handSaid = true; snd(S, 'hai', S.pounds); }
    if (S.mode === 'toss' && !S.landed && S.t - S.tossT >= S.air) { S.landed = true; S.squashV = -9; S.bubble = 'いま!'; }
    if (S.heat <= 0) {
      S.heat = 0; S.mode = 'cold'; S.coldT = S.t; S.bubble = null; S.swing = -9;
      if (S.batch) deliver(S, 1);
    }
  }
  if (S.mode === 'cold') {
    if (!S.coldHit && S.t - S.coldT > 0.75) { S.coldHit = true; S.swing = S.t; S.shake = 26; pop(S, 360, 620, 'カチーン!', 92, '#bfeaff'); snd(S, 'cold'); burst(S, 24, '#bfeaff', 420); }
    if (!S.dead && S.t - S.coldT > 2.4) { S.dead = true; if (!S.demo) showResult(); }
  }
  S.squashV += (-S.squash * 420 - S.squashV * 16) * dt; S.squash = clamp(S.squash + S.squashV * dt, -0.55, 0.5);
  S.shake *= Math.exp(-9 * dt); S.flash = Math.max(0, S.flash - dt * 1.8);
  S.shown = Math.abs(S.score - S.shown) < 1 ? S.score : lerp(S.shown, S.score, 1 - Math.exp(-7 * dt));
  for (const p of S.pops) p.t += dt;
  S.pops = S.pops.filter(p => p.t < 0.9);
  for (const p of S.parts) { p.t += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  S.parts = S.parts.filter(p => p.t < p.life);
  for (const f of S.fly) f.t += dt * 1.25;
  S.fly = S.fly.filter(f => f.t < 1);
}

// ===== 絵 =====
const STARS = Array.from({ length: 60 }, (_, i) => [(i * 137.5) % W, (i * 89.3) % 640, 1 + (i % 3), i]);
function blob(c, x, y, rx, ry, fill, line = 6) {
  c.beginPath(); c.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), 0, 0, 7); c.fillStyle = fill; c.fill();
  if (line) { c.lineWidth = line; c.strokeStyle = INK; c.stroke(); }
}
function label(c, s, x, y, size, color, align = 'center', edge = INK) {
  c.font = `900 ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = Math.max(6, size * 0.2); c.strokeStyle = edge; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y);
}
function drawSky(c, S) {
  const s = TIERS[S.tier].sky, g = c.createLinearGradient(0, 0, 0, 900);
  g.addColorStop(0, s[0]); g.addColorStop(1, s[1]); c.fillStyle = g; c.fillRect(-40, -40, W + 80, H + 80);
  for (const [x, y, r, i] of STARS) { c.globalAlpha = 0.45 + 0.5 * Math.sin(S.t * 2 + i); c.fillStyle = MOON; c.fillRect(x, y, r * 2, r * 2); }
  c.globalAlpha = 1;
  if (S.tier >= 2) {                                // しゅうちゅうせん
    c.strokeStyle = 'rgba(255,255,255,' + (0.05 + S.tier * 0.05) + ')'; c.lineWidth = 7;
    const seed = Math.floor(S.t * 18);
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * 6.283 + ((seed * 7 + i * 13) % 10) * 0.02, r = 430 + ((seed + i * 31) % 7) * 25;
      c.beginPath(); c.moveTo(360 + Math.cos(a) * r, 740 + Math.sin(a) * r); c.lineTo(360 + Math.cos(a) * 1100, 740 + Math.sin(a) * 1100); c.stroke();
    }
  }
}
function drawEarth(c, S) {
  const x = 560, y = 250, R = 104 + (S.fly.some(f => f.t > 0.85) ? 5 : 0);
  c.save(); blob(c, x, y, R, R, '#4fb3e8', 7); c.clip();
  c.fillStyle = '#6fcf7c';
  [[-60, -50, 50, 34], [10, 10, 38, 50], [70, -40, 40, 50], [-70, 50, 44, 26], [60, 70, 50, 24]].forEach(([a, b, w, h]) => { c.beginPath(); c.ellipse(x + a, y + b, w, h, 0.3, 0, 7); c.fill(); });
  // とどいた おもちで だんだん まっしろに
  const cover = clamp(Math.log10(S.shown + 1) / 4.6, 0, 1), n = Math.floor(cover * 34);
  c.fillStyle = MOCHI;
  for (let i = 0; i < n; i++) { const a = i * 2.4, r = Math.sqrt((34 - i) / 34) * 100; c.beginPath(); c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 27, 0, 7); c.fill(); }
  c.restore();
  c.fillStyle = INK; const b = Math.sin(S.t * 1.7) > 0.97 ? 1 : 10;
  c.beginPath(); c.ellipse(x - 30, y - 2, 8, b, 0, 0, 7); c.ellipse(x + 30, y - 2, 8, b, 0, 0, 7); c.fill();
  c.fillStyle = PINK; c.beginPath(); c.ellipse(x - 52, y + 20, 13, 8, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(x + 52, y + 20, 13, 8, 0, 0, 7); c.fill();
  c.lineWidth = 6; c.strokeStyle = INK; c.lineCap = 'round'; c.beginPath(); c.arc(x, y + 14, 13, 0.2, 2.9); c.stroke();
}
function drawMoonGround(c) {
  c.beginPath(); c.moveTo(-60, 960); c.quadraticCurveTo(360, 840, 780, 960); c.lineTo(780, 1300); c.lineTo(-60, 1300); c.closePath();
  c.fillStyle = MOON; c.fill(); c.lineWidth = 7; c.strokeStyle = INK; c.stroke();
  [[90, 1070, 60, 20], [610, 1100, 80, 26], [330, 1150, 50, 15], [680, 985, 30, 10]].forEach(([x, y, a, b]) => { blob(c, x, y, a, b, '#e8c877', 0); });
}
// うさぎ: mood = 0 にこにこ / 1 しんけん / 2 いたい / 3 ふるえ
function drawRabbit(c, x, y, o) {
  c.save(); c.translate(x, y); c.scale(o.flip ? -1 : 1, 1); c.rotate(o.lean || 0);
  c.lineJoin = c.lineCap = 'round';
  blob(c, -20, 122, 36, 18, o.body); blob(c, 32, 122, 36, 18, o.body);      // あし
  blob(c, -62, 80, 20, 20, o.body);                                        // しっぽ
  blob(c, 0, 62, 66, 66, o.body);
  c.save(); c.beginPath(); c.ellipse(0, 62, 63, 63, 0, 0, 7); c.clip(); c.fillStyle = o.cloth; c.fillRect(-80, 50, 160, 90); c.fillStyle = MOON; c.fillRect(-80, 62, 160, 14); c.restore();
  const er = Math.sin(o.t * 5) * 0.06 + (o.ear || 0);
  [[-24, -0.18], [22, 0.12]].forEach(([ex, a]) => {
    c.save(); c.translate(ex, -72); c.rotate(a - er); blob(c, 0, -50, 19, 58, o.body); blob(c, 0, -46, 8, 38, PINK, 0); c.restore();
  });
  blob(c, 0, -30, 72, 60, o.body);
  c.fillStyle = o.band; c.strokeStyle = INK; c.lineWidth = 5;                // はちまき
  c.beginPath(); c.moveTo(-63, -62); c.quadraticCurveTo(0, -84, 63, -62); c.lineTo(68, -44); c.quadraticCurveTo(0, -66, -68, -44); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-64, -54); c.lineTo(-98, -66 + er * 60); c.lineTo(-92, -40 + er * 60); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 6; c.fillStyle = INK;
  if (o.mood === 2) {
    [[4, 1], [46, -1]].forEach(([a, d]) => { c.beginPath(); c.moveTo(a - 9 * d, -34); c.lineTo(a + 7 * d, -26); c.lineTo(a - 9 * d, -18); c.stroke(); });
    blob(c, 25, 4, 9, 11, RED, 5);
  } else if (o.mood === 3) {
    blob(c, 4, -26, 13, 13, '#fff', 5); blob(c, 46, -26, 13, 13, '#fff', 5); blob(c, 4, -26, 3, 3, INK, 0); blob(c, 46, -26, 3, 3, INK, 0);
    c.beginPath(); c.moveTo(8, 2); for (let i = 1; i < 6; i++) c.lineTo(8 + i * 7, i % 2 ? -4 : 4); c.stroke();
  } else {
    const bl = Math.sin(o.t * 1.3 + x) > 0.98 ? 2 : 12;
    blob(c, 4, -26, 8, bl, INK, 0); blob(c, 46, -26, 8, bl, INK, 0); blob(c, 7, -31, 3, 3, '#fff', 0); blob(c, 49, -31, 3, 3, '#fff', 0);
    if (o.mood === 1) { c.beginPath(); c.moveTo(-8, -48); c.lineTo(12, -40); c.moveTo(58, -48); c.lineTo(38, -40); c.stroke(); blob(c, 25, 2, 10, 8, RED, 5); }
    else { c.beginPath(); c.arc(25, -8, 9, 0.2, 2.9); c.stroke(); }
  }
  blob(c, -14, -6, 11, 7, PINK, 0); blob(c, 60, -6, 8, 7, PINK, 0);
  c.restore();
}
function drawMortar(c, S) {
  c.beginPath(); c.moveTo(232, 800); c.quadraticCurveTo(250, 900, 292, 920); c.lineTo(276, 985); c.lineTo(444, 985); c.lineTo(428, 920); c.quadraticCurveTo(470, 900, 488, 800); c.closePath();
  c.fillStyle = '#b97a4b'; c.fill(); c.lineWidth = 7; c.strokeStyle = INK; c.stroke();
  c.strokeStyle = '#8f5832'; c.lineWidth = 5; c.beginPath(); c.moveTo(268, 850); c.quadraticCurveTo(360, 880, 452, 850); c.stroke();
  const ok = ready(S) && S.mode !== 'cold';
  blob(c, 360, 800, 130, 34, ok ? '#fff3b8' : '#8f5832', 7);
  if (ok) { c.lineWidth = 10; c.strokeStyle = '#7dffcf'; c.beginPath(); c.ellipse(360, 800, 138, 41, 0, 0, 7); c.stroke(); }
}
function mochiPos(S) {
  if (S.mode === 'toss' && !S.landed) { const k = clamp((S.t - S.tossT) / S.air, 0, 1); return -4 * k * (1 - k) * (330 + S.air * 60); }
  return 0;
}
function drawMochi(c, S) {
  const g = S.cnt / BATCH, up = mochiPos(S), cold = S.mode === 'cold';
  const w = (84 + g * 44) * (1 - S.squash * 0.7), h = (32 + g * 46) * (1 + S.squash);
  const y = 800 + up, wob = cold ? 0 : Math.sin(S.t * 9) * 3;
  if (up < -5) blob(c, 360, 800, 70 * (1 + up / 700), 16, 'rgba(42,35,80,.45)', 0);
  c.save(); c.translate(360, y); if (up) c.rotate(Math.sin((S.t - S.tossT) * 9) * 0.25);
  c.beginPath(); c.moveTo(-w, 4); c.bezierCurveTo(-w - 8, -h * 1.1, -w * 0.45 + wob, -h * 1.45, 0, -h * 1.3); c.bezierCurveTo(w * 0.45 + wob, -h * 1.45, w + 8, -h * 1.1, w, 4);
  c.quadraticCurveTo(0, up ? 34 : 26, -w, 4); c.closePath();
  c.fillStyle = cold ? '#b9d4e6' : MOCHI; c.fill(); c.lineWidth = 6; c.strokeStyle = INK; c.stroke();
  c.fillStyle = cold ? '#e8f6ff' : '#fff'; c.beginPath(); c.ellipse(-w * 0.45, -h * 0.75, w * 0.18, h * 0.14, -0.4, 0, 7); c.fill();
  if (cold) { c.strokeStyle = '#6f93ab'; c.lineWidth = 4; c.beginPath(); c.moveTo(10, -h); c.lineTo(-6, -h * 0.6); c.lineTo(12, -h * 0.35); c.stroke(); }
  else { c.fillStyle = INK; c.beginPath(); c.arc(-15, -h * 0.45, 4.5, 0, 7); c.arc(15, -h * 0.45, 4.5, 0, 7); c.fill(); blob(c, -28, -h * 0.3, 7, 4, PINK, 0); blob(c, 28, -h * 0.3, 7, 4, PINK, 0); }
  c.restore();
  if (!cold && S.heat > 25) {                        // ゆげ
    c.strokeStyle = 'rgba(255,255,255,' + S.heat / 260 + ')'; c.lineWidth = 9; c.lineCap = 'round';
    for (let i = -1; i <= 1; i++) { const k = (S.t * 0.7 + i * 0.3 + 1) % 1; c.beginPath(); c.moveTo(360 + i * 62, y - h * 1.5 - k * 70); c.quadraticCurveTo(360 + i * 62 + 18, y - h * 1.5 - 22 - k * 70, 360 + i * 62, y - h * 1.5 - 44 - k * 70); c.stroke(); }
  }
}
function kineAngle(S) {
  const d = S.t - S.swing, back = Math.min(0.42, S.P * 0.55), up = -1.25;
  if (S.mode === 'cold' && S.coldHit) return -0.12 + Math.sin(S.t * 70) * 0.1 * Math.exp(-(S.t - S.swing) * 1.6);
  if (S.mode === 'cold') return up;
  if (d < 0.035) return lerp(-0.5, 0, d / 0.035);
  if (d < 0.07) return 0;
  return lerp(0, up, ease((d - 0.07) / back)) + Math.sin(S.t * 4) * 0.03;
}
function drawKine(c, S, a, alpha) {
  const py = 722 - S.cnt * 3;
  c.save(); c.globalAlpha = alpha; c.translate(178, py); c.rotate(a); c.lineJoin = 'round';
  c.fillStyle = '#d9a066'; c.strokeStyle = INK; c.lineWidth = 6;
  c.beginPath(); c.rect(-44, -9, 230, 18); c.fill(); c.stroke();
  c.fillStyle = S.tier >= 3 ? '#ff9a5c' : '#c98a55'; c.beginPath(); c.roundRect(150, -66, 64, 132, 14); c.fill(); c.stroke();
  c.fillStyle = RED; c.fillRect(153, 26, 58, 12);
  blob(c, 6, 4, 22, 20, '#fffdf8'); blob(c, 52, 4, 22, 20, '#fffdf8');
  c.restore();
}
function handPos(S) {                                 // 0 = そと / 1 = うすの中
  if (S.stun > 0) return 0.45;
  if (S.mode === 'toss') return S.landed ? 0 : 1 - ease((S.t - S.tossT - 0.08) / 0.2);
  if (S.mode !== 'beat') return 0;
  const k = (S.t - S.last) / S.P, h = handOut(S);
  if (k < 0.24) return ease((k - 0.04) / 0.18);
  return 1 - ease((k - (h - 0.14)) / 0.14);
}
function drawPartnerArm(c, S) {
  const p = handPos(S), k = (S.t - S.last) / S.P, hurt = S.stun > 0;
  const hx = lerp(520, 398, p), hy = lerp(730, 772, p) - S.cnt * 2.4 * p + (p > 0.9 ? Math.sin(k * 24) * 7 : 0) - (hurt ? 40 : 0);
  c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 42; c.beginPath(); c.moveTo(540, 800); c.lineTo(hx, hy); c.stroke();
  c.strokeStyle = '#ffc7d3'; c.lineWidth = 30; c.stroke();
  const r = hurt ? 40 + Math.sin(S.t * 30) * 3 : 28;
  blob(c, hx, hy, r, r * 0.9, hurt ? '#ff5d6c' : '#ffc7d3');
}
function drawScene(c, S) {
  c.save();
  if (S.shake > 0.5) c.translate(rnd(-1, 1) * S.shake, rnd(-1, 1) * S.shake);
  drawSky(c, S); drawEarth(c, S); drawMoonGround(c);
  const a = kineAngle(S), lean = clamp(a + 1.25, 0, 1.25) * 0.14, cold = S.mode === 'cold';
  drawRabbit(c, 130, 810, { body: '#fffdf8', cloth: '#3f6fd1', band: RED, lean, t: S.t, ear: lean * 1.5, mood: cold ? 3 : S.tier >= 2 ? 1 : 0 });
  drawRabbit(c, 598, 820, { body: '#ffc7d3', cloth: '#2fa58a', band: '#fff', flip: true, lean: handPos(S) * 0.1, t: S.t + 1, mood: S.stun > 0 ? 2 : cold ? 3 : S.tier >= 3 ? 1 : 0 });
  drawMortar(c, S); drawMochi(c, S); drawPartnerArm(c, S);
  if (S.tier >= 2 && !cold && S.t - S.swing < 0.2) { drawKine(c, S, a - 0.3, 0.3); drawKine(c, S, a - 0.6, 0.15); }
  drawKine(c, S, a, 1);
  for (const p of S.parts) { c.globalAlpha = 1 - p.t / p.life; blob(c, p.x, p.y, p.r, p.r, p.c, 0); }
  c.globalAlpha = 1;
  for (const f of S.fly) if (f.t > 0) {
    const t = f.t, u = 1 - t, x = u * u * f.sx + 2 * u * t * f.mx + t * t * f.ex, y = u * u * 760 + 2 * u * t * f.my + t * t * f.ey;
    blob(c, x, y, f.r * (1.4 - t * 0.7), f.r * (1.1 - t * 0.55), MOCHI, 4);
  }
  c.restore();
}
function drawPops(c, S) {
  for (const p of S.pops) {
    const s = p.t < 0.1 ? lerp(0.5, 1.15, p.t / 0.1) : 1;
    c.globalAlpha = clamp((0.9 - p.t) * 4, 0, 1); label(c, p.text, clamp(p.x, 110, 610), p.y - p.t * 70, p.size * s, p.color);
  }
  c.globalAlpha = 1;
}
function drawHud(c, S) {
  // あつあつゲージ
  const low = S.heat < 30, w = 560 * S.heat / 100;
  c.fillStyle = 'rgba(20,16,50,.6)'; c.beginPath(); c.roundRect(108, 24, 588, 44, 22); c.fill();
  const g = c.createLinearGradient(120, 0, 680, 0); g.addColorStop(0, '#ff4d5e'); g.addColorStop(1, '#ffc93c');
  if (w > 4) { c.fillStyle = low && Math.sin(S.t * 18) > 0 ? '#8fd3ff' : g; c.beginPath(); c.roundRect(122, 32, w, 28, Math.min(14, w / 2)); c.fill(); }
  c.save(); c.translate(64, 50); const f = 0.75 + S.heat / 300 + Math.sin(S.t * 12) * 0.05; c.scale(f, f);
  c.beginPath(); c.moveTo(0, -40); c.bezierCurveTo(12, -18, 32, -8, 26, 14); c.bezierCurveTo(20, 36, -20, 36, -26, 14); c.bezierCurveTo(-30, -6, -10, -12, 0, -40); c.closePath();
  c.fillStyle = low ? '#8fd3ff' : '#ff6a3c'; c.fill(); c.lineWidth = 6; c.strokeStyle = INK; c.stroke(); blob(c, 0, 14, 11, 13, MOON, 0); c.restore();
  if (low && S.mode !== 'cold') label(c, 'ひえちゃう!', 400, 100, 36, '#bfeaff');
  label(c, 'とどけた おもち', 34, 150, 30, '#e8defc', 'left');
  let size = 74; const s = fmt(S.shown); if (s.length > 6) size = 60; if (s.length > 8) size = 48;
  label(c, s, 32, 212, size, '#fff', 'left');
  if (S.batch) label(c, 'つくりちゅう ' + fmt(S.batch), 34, 278, 30, MOON, 'left');
  const T = TIERS[S.tier];
  if (S.mode !== 'ready' && S.mode !== 'cold') {
    const k = S.t - S.tierT, z = k < 0.35 ? 1.5 - k * 1.4 : 1;
    label(c, '×' + T.m, 34, 385, (58 + S.tier * 14) * z, MOON, 'left');
    label(c, '1びょうに ' + (1 / S.P).toFixed(1) + 'かい', 34, 452, 28, '#e8defc', 'left');
    if (T.name && k < 1.3) label(c, T.name, 360, 520, (S.tier === 4 ? 56 : 68) * z, '#fff', 'center', RED);
  }
  if (S.mode === 'ready') label(c, 'タップで ぺったん!', 360, 560, 58 + Math.sin(S.t * 5) * 3, '#fff');
}
function drawHints(c, S) {
  // あいかたの ふきだし
  let b = S.bubble;
  if (!b && S.mode === 'beat' && S.pounds < 14 && S.stun <= 0) b = ready(S) ? 'はいっ!' : 'まって';
  if (b) {
    c.fillStyle = b === 'いま!' || b === 'はいっ!' ? '#c9ffe9' : '#fff'; c.strokeStyle = INK; c.lineWidth = 6;
    c.beginPath(); c.roundRect(494, 560, 204, 72, 30); c.fill(); c.stroke();
    c.font = `900 34px ${FONT}`; c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b, 596, 598);
  }
  if (S.pounds < 14 && S.mode !== 'cold' || S.demo) {
    const ok = ready(S);
    label(c, ok ? 'ぺったん!' : 'まって', 360, 1060, ok ? 60 : 44, ok ? '#7dffcf' : '#ffd0da');
  }
}
function render() {
  cx.setTransform(1, 0, 0, 1, 0, 0);
  drawScene(cx, G); drawHints(cx, G); drawHud(cx, G); drawPops(cx, G);
  if (G.flash > 0) { cx.fillStyle = `rgba(255,255,255,${G.flash * 0.7})`; cx.fillRect(0, 0, W, H); }
}
function renderDemo() {
  dx.setTransform(640 / 720, 0, 0, 640 / 720, 0, -535 * 640 / 720);
  drawScene(dx, DM); drawHints(dx, DM); drawPops(dx, DM);
}
function demoBot() {
  if (DM.mode === 'ready') { if (DM.t > 0.6) tap(DM); }
  else if (DM.mode === 'beat') { if (DM.t - DM.last > DM.P * 0.92) tap(DM); }
  else if (DM.mode === 'toss' && DM.landed && DM.t - DM.tossT > DM.air + 0.05) tap(DM);
  DM.heat = 90; DM.play = 0;
  if (DM.P < 0.42) DM = newState(true);
}

// ===== 進行 =====
let screen = 'intro', prev = 0;
const now = () => performance.now() / 1000;
function advance() {                                  // タップの瞬間まで時間をすすめて正確に判定
  const n = now(); let dt = clamp(n - prev, 0, 0.1); prev = n;
  if (screen === 'intro') { step(DM, dt); demoBot(); }
  else if (screen === 'play') step(G, dt);
}
function loop() { advance(); if (screen === 'intro') renderDemo(); render(); requestAnimationFrame(loop); }
function start() {
  initAudio(); G = newState(false); screen = 'play'; prev = now();
  $('intro').classList.add('hidden'); $('result').classList.add('hidden');
}
function press() { if (screen !== 'play') return; initAudio(); advance(); tap(G); }

const KEY = 'mochi-speed-best';
let best = 0, shareText = '';
try { best = Number(localStorage.getItem(KEY)) || 0; } catch (e) { /* 保存なしでも遊べる */ }
function showResult() {
  screen = 'result'; snd(G, 'end');
  let k = 0; RANKS.forEach((r, i) => { if (G.score >= r[0]) k = i; });
  const isBest = G.score > best;
  $('resTitle').textContent = RANKS[k][1];
  $('resScore').textContent = fmt(G.score);
  $('resInfo').textContent = `さいこう 1びょうに ${G.maxRate.toFixed(1)}かい\n${G.pounds}かい ぺったん・いてっ! ${G.ouch}かい`;
  $('resOshii').textContent = RANKS[k + 1] ? `「${RANKS[k + 1][1]}」まで\nあと ${fmt(RANKS[k + 1][0] - G.score)}こ` : 'これいじょうは ない!でんせつの うさぎ!';
  $('resBest').textContent = isBest ? '🎉 じこベスト こうしん!' : `じこベスト ${fmt(best)}こ`;
  if (isBest) { best = G.score; try { localStorage.setItem(KEY, best); } catch (e) { /* 同上 */ } }
  shareText = `🐰🌕 月うさぎのもちつき\n${'🍡'.repeat(k + 1)}${'▫️'.repeat(RANKS.length - 1 - k)}\n${fmt(G.score)}こ とどけた!(さいこう 1びょうに ${G.maxRate.toFixed(1)}かい)`;
  $('shareBtn').textContent = 'けっかを コピー';
  retryAt = now() + 0.35;                             // れんだの いきおいで おしてしまうのを ふせぐ
  $('result').classList.remove('hidden');
}
let retryAt = 0;
cv.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
addEventListener('keydown', e => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (e.target.closest && e.target.closest('a,button')) return;   // ボタンは ふつうに うごかす
  e.preventDefault();
  if (e.repeat) return;
  if (screen === 'play') press();
  else if (screen === 'intro') start();
  else if (now() > retryAt) start();
});
$('startBtn').addEventListener('click', () => { $('startBtn').blur(); start(); });
$('retryBtn').addEventListener('click', () => { if (now() < retryAt) return; $('retryBtn').blur(); start(); });
$('muteBtn').addEventListener('click', () => {
  muted = !muted; if (out) out.gain.value = muted ? 0 : 0.8;
  $('muteBtn').textContent = muted ? '🔇' : '🔊'; $('muteBtn').setAttribute('aria-label', muted ? '音を出す' : '音を消す'); $('muteBtn').blur();
});
$('shareBtn').addEventListener('click', async () => {
  let ok = false;
  try { await navigator.clipboard.writeText(shareText); ok = true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = shareText; ta.style.position = 'fixed'; document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove();
  }
  $('shareBtn').textContent = ok ? 'コピーしたよ!' : 'コピーできなかった';
});
prev = now(); loop();
})();
