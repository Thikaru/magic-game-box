'use strict';
/* あわあわジャーッ!まねきねこ大そうじ
 * なぞる=あわをつける / はなす=いっきに洗いながす。
 * 像は Canvas に描いた絵そのものを 10px マスに読みとって「よごれマップ」にしている。 */
(() => {
  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d'), W = 720, H = 1200, TAU = Math.PI * 2;
  const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
  const C = { ink: '#23404a', teal: '#1d8a99', gold: '#ffc531', goldD: '#d9901a', red: '#e4503a', foam: '#f7feff', mud: '#7a4f8f', mudD: '#4b2b5e' };
  const HI_KEY = 'dg-2026-12-26-awaawa-osouji';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------- ちょうせい用の数字 ---------- */
  const R = {
    TIME: 60, BONUS: 18, BONUS_DOWN: 3, BONUS_MIN: 6,   // せいげん時間と、ピカピカボーナス
    BRUSH: 50, SPEED: 660,                              // ブラシの大きさ・はやさ
    MULT_STEP: 0.05,                                    // 像の5%をあわにするごとに +1倍
    DONE: 0.94, STUN: 0.7,
    MUD_R: 30, MUD_SPEED: 62, MUD_UP: 11, MUD_MAX: 6, MUD_BACK: 5
  };
  const CELL = 10, GW = W / CELL, GH = H / CELL;
  const NONE = 0, DIRTY = 1, FOAM = 2, CLEAN = 3;

  /* ===================== 絵 ===================== */
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function shape(g, fill, fn, lw = 9) {
    g.beginPath(); fn(g); g.fillStyle = fill; g.fill();
    if (lw) { g.lineWidth = lw; g.strokeStyle = C.ink; g.lineJoin = g.lineCap = 'round'; g.stroke(); }
  }
  const ell = (x, y, a, b, r = 0) => g => g.ellipse(x, y, a, b, r, 0, TAU);
  const poly = pts => g => { pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
  function line(g, col, lw, fn) { g.beginPath(); fn(g); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = g.lineJoin = 'round'; g.stroke(); }
  function grad(g, a, b, y0 = 230, y1 = 1100) { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); return q; }
  function shine(g, x, y, a, b, r) { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x, y, a, b, r, 0, TAU); g.fill(); }
  function smileEye(g, x, y, s) { line(g, C.ink, 11, q => q.arc(x, y, s, Math.PI * 1.1, Math.PI * 1.9)); }

  function drawCat(g) {
    const gold = grad(g, '#ffdf6b', '#f2a51f');
    shape(g, gold, ell(505, 1030, 60, 44));                                    // しっぽ
    shape(g, gold, q => { q.moveTo(180, 1090); q.bezierCurveTo(100, 820, 190, 640, 360, 640); q.bezierCurveTo(530, 640, 620, 820, 540, 1090); q.closePath(); });
    shape(g, gold, q => { q.moveTo(500, 760); q.bezierCurveTo(640, 720, 620, 520, 590, 430); q.bezierCurveTo(570, 370, 660, 350, 676, 420); q.bezierCurveTo(712, 590, 690, 800, 540, 860); q.closePath(); });
    shape(g, gold, poly([[165, 420], [170, 225], [320, 310]]));
    shape(g, gold, poly([[555, 420], [550, 225], [400, 310]]));
    shape(g, '#ff9f8c', poly([[197, 360], [198, 275], [262, 312]]), 0);
    shape(g, '#ff9f8c', poly([[523, 360], [522, 275], [458, 312]]), 0);
    shape(g, gold, ell(360, 470, 225, 185));
    smileEye(g, 262, 470, 36); smileEye(g, 458, 470, 36);
    shape(g, C.red, ell(360, 505, 17, 12), 0);
    line(g, C.ink, 9, q => { q.moveTo(318, 530); q.quadraticCurveTo(340, 560, 360, 530); q.quadraticCurveTo(380, 560, 402, 530); });
    for (const s of [-1, 1]) for (const d of [0, 32]) line(g, C.ink, 6, q => { q.moveTo(360 + s * 140, 520 + d); q.lineTo(360 + s * 196, 512 + d * 1.4); });
    shape(g, C.red, q => q.roundRect(205, 635, 310, 44, 22));
    shape(g, '#fff3b0', ell(360, 690, 40, 38));
    line(g, C.ink, 8, q => { q.moveTo(325, 692); q.lineTo(395, 692); q.moveTo(360, 700); q.lineTo(360, 722); });
    shape(g, '#fff3b0', ell(360, 890, 92, 125));
    g.fillStyle = C.ink; g.font = `900 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('福', 360, 895);
    shape(g, gold, ell(262, 850, 44, 74, 0.7));
    shape(g, gold, ell(240, 1070, 76, 38)); shape(g, gold, ell(480, 1070, 76, 38));
    shine(g, 230, 380, 50, 22, -0.6); shine(g, 195, 860, 16, 70, 0.12);
  }
  function drawDaruma(g) {
    const red = grad(g, '#ff7a5c', '#c93325');
    shape(g, red, q => { q.moveTo(360, 240); q.bezierCurveTo(640, 240, 700, 560, 670, 820); q.bezierCurveTo(650, 1030, 540, 1095, 360, 1095); q.bezierCurveTo(180, 1095, 70, 1030, 50, 820); q.bezierCurveTo(20, 560, 80, 240, 360, 240); });
    shape(g, '#ffe9c9', q => { q.moveTo(360, 400); q.bezierCurveTo(430, 330, 590, 350, 590, 520); q.bezierCurveTo(590, 680, 480, 710, 360, 710); q.bezierCurveTo(240, 710, 130, 680, 130, 520); q.bezierCurveTo(130, 350, 290, 330, 360, 400); });
    for (const x of [248, 472]) { shape(g, '#fff', ell(x, 545, 62, 62)); shape(g, C.ink, ell(x + (x < 360 ? 10 : -10), 548, 30, 30), 0); shine(g, x + 2, 534, 10, 10, 0); }
    line(g, C.ink, 26, q => { q.moveTo(180, 450); q.quadraticCurveTo(250, 400, 318, 462); });
    line(g, C.ink, 26, q => { q.moveTo(540, 450); q.quadraticCurveTo(470, 400, 402, 462); });
    shape(g, '#ffb39a', ell(360, 600, 28, 20), 6);
    line(g, C.ink, 14, q => { q.moveTo(290, 655); q.quadraticCurveTo(360, 690, 430, 655); });
    for (const s of [-1, 1]) for (const k of [0, 1, 2]) line(g, C.gold, 14, q => { q.moveTo(360 + s * (170 + k * 42), 770 + k * 6); q.quadraticCurveTo(360 + s * (250 + k * 32), 890, 360 + s * (160 + k * 34), 1000 - k * 22); });
    shape(g, C.gold, ell(360, 885, 105, 120));
    g.fillStyle = C.ink; g.font = `900 100px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('笑', 360, 890);
    shine(g, 170, 340, 60, 24, -0.7);
  }
  function drawOwl(g) {
    const bl = grad(g, '#6fd0d6', '#1d7f95');
    shape(g, C.gold, ell(275, 1075, 70, 32)); shape(g, C.gold, ell(445, 1075, 70, 32));
    shape(g, bl, poly([[130, 420], [130, 225], [310, 300]])); shape(g, bl, poly([[590, 420], [590, 225], [410, 300]]));
    shape(g, bl, q => { q.moveTo(360, 270); q.bezierCurveTo(600, 270, 640, 480, 625, 740); q.bezierCurveTo(610, 990, 500, 1070, 360, 1070); q.bezierCurveTo(220, 1070, 110, 990, 95, 740); q.bezierCurveTo(80, 480, 120, 270, 360, 270); });
    shape(g, '#eafcf6', ell(360, 840, 180, 200));
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4 - (j % 2); i++) line(g, C.teal, 9, q => q.arc(360 - (3 - (j % 2)) * 41 + i * 82, 740 + j * 66, 24, 0.15, Math.PI - 0.15));
    for (const s of [-1, 1]) shape(g, '#2f9fb0', q => { q.moveTo(360 + s * 262, 640); q.bezierCurveTo(360 + s * 340, 760, 360 + s * 310, 940, 360 + s * 215, 985); q.bezierCurveTo(360 + s * 165, 880, 360 + s * 180, 720, 360 + s * 262, 640); });
    for (const x of [250, 470]) { shape(g, '#fff', ell(x, 500, 112, 112)); shape(g, C.gold, ell(x, 500, 72, 72), 7); shape(g, C.ink, ell(x, 500, 42, 42), 0); shine(g, x - 16, 484, 15, 15, 0); }
    shape(g, C.red, poly([[325, 565], [395, 565], [360, 640]]));
  }
  function drawMochi(g) {
    const wood = '#e0a45c';
    shape(g, wood, poly([[170, 1095], [200, 940], [520, 940], [550, 1095]]));
    shape(g, '#b8743a', ell(360, 1025, 46, 40), 7);
    shape(g, wood, q => q.roundRect(70, 895, 580, 70, 16));
    shape(g, C.red, poly([[130, 895], [590, 895], [500, 975], [360, 900], [220, 975]]));
    shape(g, grad(g, '#ffe9f0', '#ffc6d3', 640, 900), ell(360, 780, 275, 140));
    shape(g, grad(g, '#fffaf0', '#f3ddb8', 440, 680), ell(360, 580, 205, 122));
    for (const s of [-1, 1]) shape(g, '#4aa56a', ell(360 + s * 88, 318, 82, 32, s * -0.3));
    shape(g, grad(g, '#ffc04a', '#f08a1d', 320, 480), ell(360, 402, 100, 88));
    shape(g, '#4aa56a', ell(360, 322, 24, 16), 7);
    smileEye(g, 295, 570, 24); smileEye(g, 425, 570, 24);
    shape(g, '#ff9f8c', ell(245, 605, 26, 17), 0); shape(g, '#ff9f8c', ell(475, 605, 26, 17), 0);
    line(g, C.ink, 10, q => q.arc(360, 588, 24, 0.2, Math.PI - 0.2));
    shine(g, 190, 735, 56, 20, -0.4); shine(g, 325, 370, 26, 13, -0.6);
  }
  function drawSheep(g) {
    const wool = grad(g, '#fffdf2', '#ffd3dc');
    for (const x of [215, 315, 405, 505]) shape(g, C.goldD, q => q.roundRect(x - 34, 900, 68, 195, 24));
    const puff = [];
    for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; puff.push([360 + Math.cos(a) * 225, 750 + Math.sin(a) * 170]); }
    for (const p of puff) shape(g, wool, ell(p[0], p[1], 80, 76));
    shape(g, wool, ell(360, 750, 238, 184), 0);
    for (const [x, y] of [[215, 790], [300, 870], [430, 860], [515, 780], [360, 790]]) line(g, '#eaa6b5', 9, q => q.arc(x, y, 30, 0.3, Math.PI * 1.35));
    for (const s of [-1, 1]) {
      shape(g, C.gold, q => { q.moveTo(360 + s * 95, 380); q.bezierCurveTo(360 + s * 200, 250, 360 + s * 330, 340, 360 + s * 290, 480); q.bezierCurveTo(360 + s * 270, 540, 360 + s * 190, 520, 360 + s * 205, 460); q.bezierCurveTo(360 + s * 225, 410, 360 + s * 170, 400, 360 + s * 120, 470); q.closePath(); });
    }
    shape(g, '#ffe2c2', ell(360, 510, 132, 158));
    for (const [x, y, r] of [[275, 385, 54], [360, 345, 66], [445, 385, 54]]) shape(g, wool, ell(x, y, r, r));
    shape(g, wool, ell(360, 380, 72, 48), 0);
    smileEye(g, 300, 520, 25); smileEye(g, 420, 520, 25);
    shape(g, '#ff9f8c', ell(272, 565, 24, 16), 0); shape(g, '#ff9f8c', ell(448, 565, 24, 16), 0);
    line(g, C.ink, 9, q => { q.moveTo(345, 575); q.lineTo(360, 590); q.lineTo(375, 575); q.moveTo(360, 590); q.lineTo(360, 606); q.moveTo(332, 612); q.quadraticCurveTo(360, 634, 388, 612); });
    shape(g, C.red, q => q.roundRect(255, 655, 210, 34, 17), 8); shape(g, C.gold, ell(360, 700, 34, 34), 8);
  }
  function drawTai(g) {
    const p = grad(g, '#ff8f80', '#e2453c');
    shape(g, p, q => { q.moveTo(330, 400); q.bezierCurveTo(280, 330, 190, 240, 90, 270); q.bezierCurveTo(130, 340, 110, 400, 60, 450); q.bezierCurveTo(150, 480, 240, 470, 300, 470); q.closePath(); });
    shape(g, p, q => { q.moveTo(400, 420); q.quadraticCurveTo(600, 360, 672, 560); q.lineTo(640, 700); q.closePath(); });
    shape(g, p, q => { q.moveTo(250, 400); q.bezierCurveTo(480, 330, 680, 560, 665, 830); q.bezierCurveTo(655, 1010, 520, 1100, 370, 1092); q.bezierCurveTo(150, 1070, 90, 720, 250, 400); });
    shape(g, '#ffe2cf', q => { q.moveTo(205, 610); q.bezierCurveTo(260, 830, 330, 960, 440, 1080); q.bezierCurveTo(230, 1100, 140, 820, 205, 610); }, 0);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) line(g, '#ffd0b8', 9, q => q.arc(300 + i * 72 + j * 18, 545 + j * 74 + i * 14, 27, 0.1, Math.PI - 0.1));
    shape(g, C.gold, q => { q.moveTo(330, 760); q.quadraticCurveTo(230, 800, 190, 900); q.quadraticCurveTo(300, 920, 385, 840); q.closePath(); });
    line(g, C.ink, 10, q => { q.moveTo(405, 930); q.quadraticCurveTo(480, 830, 640, 850); });
    shape(g, '#fff', ell(530, 930, 46, 46)); shape(g, C.ink, ell(536, 934, 23, 23), 0); shine(g, 528, 924, 8, 8, 0);
    line(g, C.ink, 11, q => { q.moveTo(470, 1040); q.quadraticCurveTo(540, 1050, 585, 1015); });
    shape(g, '#ffb39a', ell(465, 985, 26, 17), 0); shine(g, 530, 560, 18, 62, -0.6);
  }
  const STATUES = [
    { n: 'まねきねこ', f: drawCat }, { n: 'だるま', f: drawDaruma }, { n: 'ふくろう', f: drawOwl },
    { n: 'かがみもち', f: drawMochi }, { n: 'ひつじ', f: drawSheep }, { n: 'たい', f: drawTai }
  ];

  function makeStatue(def) {
    const clean = mk(W, H), dirt = mk(W, H);
    def.f(clean.getContext('2d'));
    const d = dirt.getContext('2d');
    d.drawImage(clean, 0, 0);
    const mask = new Uint8Array(GW * GH);
    const px = d.getImageData(0, 0, W, H).data;
    let total = 0;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++)
      if (px[((y * CELL + 5) * W + x * CELL + 5) * 4 + 3] > 128) { mask[y * GW + x] = DIRTY; total++; }
    d.globalCompositeOperation = 'source-atop';
    d.fillStyle = 'rgba(112,92,70,.86)'; d.fillRect(0, 0, W, H);
    for (let i = 0; i < 230; i++) {
      d.fillStyle = i % 3 ? 'rgba(66,52,42,.22)' : 'rgba(160,140,96,.25)';
      d.beginPath(); d.ellipse(rnd(30, 690), rnd(210, 1110), rnd(8, 52), rnd(6, 30), rnd(0, 3), 0, TAU); d.fill();
    }
    return { clean, dirt, dctx: d, mask, total, name: def.n };
  }

  function makeBg() {
    const c = mk(W, H), g = c.getContext('2d');
    const q = g.createLinearGradient(0, 0, 0, 1000); q.addColorStop(0, '#8fdbe6'); q.addColorStop(1, '#e9fbf6'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff8d8'; g.beginPath(); g.arc(590, 270, 70, 0, TAU); g.fill();
    g.fillStyle = '#a9dbe3'; g.beginPath(); g.moveTo(-20, 760); g.lineTo(210, 420); g.lineTo(290, 420); g.lineTo(560, 780); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(155, 502); g.lineTo(210, 420); g.lineTo(290, 420); g.lineTo(350, 500); g.lineTo(300, 480); g.lineTo(250, 520); g.lineTo(205, 480); g.fill();
    g.fillStyle = '#7fc4b8'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(i * 95 - 20, 900, 90, 100 + (i % 3) * 32, 0, 0, TAU); g.fill(); }
    // 竹の足場
    for (const x of [22, 698]) { g.fillStyle = '#8fbf5a'; g.fillRect(x - 11, 150, 22, 960); g.fillStyle = '#6d9a3d'; for (let y = 210; y < 1100; y += 130) g.fillRect(x - 14, y, 28, 8); }
    g.fillStyle = '#d99a5b'; g.fillRect(0, 1072, W, 128);
    g.fillStyle = '#b97a40'; for (let i = 0; i < 5; i++) g.fillRect(0, 1072 + i * 32, W, 5);
    g.fillStyle = 'rgba(35,64,74,.2)'; g.beginPath(); g.ellipse(360, 1098, 300, 30, 0, 0, TAU); g.fill();
    return c;
  }
  const PUFF = (() => {
    const c = mk(80, 80), g = c.getContext('2d');
    const q = g.createRadialGradient(32, 28, 4, 40, 40, 36); q.addColorStop(0, '#fff'); q.addColorStop(.65, '#f3fdff'); q.addColorStop(1, '#b5e3ee');
    g.fillStyle = q; g.beginPath(); g.arc(40, 40, 36, 0, TAU); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(29,138,153,.28)'; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(28, 25, 9, 6, -.6, 0, TAU); g.fill();
    return c;
  })();
  function drawPuff(g, p, x = p.x, y = p.y) {
    const a = Math.min(1, p.a / 0.22), s = p.r * 2.2 * (a < 1 ? a * (1.6 - 0.6 * a) : 1 + Math.sin(p.a * 4 + p.x) * 0.04);
    g.drawImage(PUFF, x - s / 2, y - s / 2, s, s);
  }
  // しゅじんこう:あらいぐまの「アラちゃん」とブラシ
  function drawRaccoon(g, x, y, t, on, stun) {
    g.save(); g.translate(x, y + (on ? Math.sin(t * 34) * 4 : Math.sin(t * 4) * 5)); g.rotate(on ? Math.sin(t * 26) * 0.12 : Math.sin(t * 3) * 0.04);
    shape(g, '#e8b36a', q => q.roundRect(-46, 18, 92, 24, 10), 6);
    line(g, '#fff', 7, q => { for (let i = -36; i <= 36; i += 12) { q.moveTo(i, 46); q.lineTo(i, 56); } });
    for (const s of [-1, 1]) { shape(g, '#8b98a0', ell(s * 29, -38, 14, 15), 6); shape(g, '#ffd7c9', ell(s * 29, -36, 6, 7), 0); }
    shape(g, '#a9b5bb', ell(0, -8, 44, 37), 6);
    for (const s of [-1, 1]) shape(g, '#4a5a63', ell(s * 20, -9, 16, 12, s * 0.35), 0);
    shape(g, '#fff', ell(0, 9, 19, 13), 0); shape(g, C.ink, ell(0, 2, 6, 5), 0);
    if (stun) for (const s of [-1, 1]) line(g, '#fff', 4, q => { q.moveTo(s * 20 - 6, -15); q.lineTo(s * 20 + 6, -3); q.moveTo(s * 20 + 6, -15); q.lineTo(s * 20 - 6, -3); });
    else for (const s of [-1, 1]) { shape(g, '#fff', ell(s * 18, -10, 7, 8), 0); shape(g, C.ink, ell(s * 17, -9, 4, 5), 0); }
    line(g, C.ink, 4, q => q.arc(0, 9, 7, 0.3, Math.PI - 0.3));
    for (const s of [-1, 1]) shape(g, '#8b98a0', ell(s * 34, 22, 12, 11), 5);
    g.restore();
  }
  // てき:どろの どろぼう「ドロぼう」
  function drawMud(g, m, t) {
    g.save(); g.translate(m.x, m.y);
    const wob = Math.sin(t * 7 + m.id) * 0.09, hot = m.near;
    g.scale(1 + wob, 1 - wob);
    if (m.wait > 1.2) { g.restore(); return; }
    if (m.wait > 0) { g.globalAlpha = 0.35 + 0.25 * Math.sin(t * 18); g.scale(.8, .8); }
    shape(g, m.wait > 0 ? '#b79ac4' : C.mud, q => { q.moveTo(-34, 24); q.quadraticCurveTo(-40, -28, 0, -34); q.quadraticCurveTo(40, -28, 34, 24); q.quadraticCurveTo(25, 36, 17, 25); q.quadraticCurveTo(8, 38, 0, 26); q.quadraticCurveTo(-9, 38, -17, 25); q.quadraticCurveTo(-26, 36, -34, 24); }, 6);
    shape(g, '#5bc0a4', q => { q.moveTo(-33, -8); q.quadraticCurveTo(-26, -40, 0, -41); q.quadraticCurveTo(26, -40, 33, -8); q.quadraticCurveTo(0, -24, -33, -8); }, 5);
    line(g, '#fff', 3, q => { q.moveTo(-12, -32); q.lineTo(-9, -26); q.moveTo(2, -34); q.lineTo(5, -28); q.moveTo(15, -30); q.lineTo(18, -24); });
    shape(g, '#5bc0a4', poly([[0, -40], [-14, -53], [14, -53]]), 4);
    const lx = clamp(m.vx / 40, -1, 1) * 4, ly = clamp(m.vy / 40, -1, 1) * 3;
    for (const s of [-1, 1]) { shape(g, '#fff', ell(s * 13, -1, hot ? 11 : 9, hot ? 12 : 9), 0); shape(g, C.ink, ell(s * 13 + lx, -1 + ly, 4.5, 5), 0); }
    if (hot) shape(g, C.red, ell(0, 17, 9, 6), 0); else line(g, C.mudD, 4, q => q.arc(0, 12, 8, 0.2, Math.PI - 0.2));
    g.restore();
    if (hot && m.wait <= 0) txt(g, '!', m.x, m.y - 72 + Math.sin(t * 20) * 4, 52, C.red);
  }
  function txt(g, s, x, y, size, col, edge = '#fff', lw = 0.2) {
    g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (edge) { g.lineWidth = size * lw; g.strokeStyle = edge; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function star(g, x, y, r, col) {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * 0.28 : r; g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } g.fill();
  }

  /* ===================== 音(すべて Web Audio で合成) ===================== */
  let ac = null, master, noiseBuf, muted = false;
  function initAudio() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      ac = new A(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  }
  function tone(f, dur, { type = 'sine', v = 0.2, to = f, at = 0 } = {}) {
    if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function hiss(dur, f0, f1, v, q = 1) {
    if (!ac) return; const t = ac.currentTime, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b).connect(g).connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const SC = [0, 2, 4, 7, 9], note = n => 392 * Math.pow(2, (SC[n % 5] + 12 * Math.floor(n / 5)) / 12);

  /* ===================== ゲーム ===================== */
  let G = null;
  const ptr = { held: false, x: 360, y: 700, id: null }, keys = {};
  function newGame() {
    G = {
      phase: 'play', pt: 0, t: 0, time: R.TIME, stage: 0, score: 0, shown: 0, bestMult: 0, done: 0, washedMud: 0,
      bx: 360, by: 1010, stun: 0, foam: [], foamN: 0, path: [], puffs: [], washes: [], muds: [], parts: [], pops: [],
      shake: 0, scrubT: 0, mult: 0, multPop: 0, cleanN: 0, st: null, mudId: 0, lastSec: 99, slide: 0
    };
    ptr.held = false; for (const k in keys) keys[k] = false;
    loadStage();
  }
  function loadStage() {
    G.st = makeStatue(STATUES[G.stage % STATUES.length]);
    G.cleanN = 0; resetFoam(); G.washes = []; G.slide = 1;
    G.muds = [];
    const n = Math.min(R.MUD_MAX, 1 + G.stage);
    for (let i = 0; i < n; i++) spawnMud(G.stage ? 1.2 + i * 1.2 : 7);   // 1たいめは なれるまで でてこない
  }
  function resetFoam() { G.foam = []; G.foamN = 0; G.path = []; G.puffs = []; G.mult = 0; }
  const cellAt = (x, y) => { const cx = x / CELL | 0, cy = y / CELL | 0; return x < 0 || y < 0 || cx >= GW || cy >= GH ? -1 : cy * GW + cx; };
  const onStatue = (x, y) => { const c = cellAt(x, y); return c >= 0 && G.st.mask[c] !== NONE; };

  function placeMud(m) {      // ブラシから遠いところに出す
    let best = -1;
    for (let i = 0; i < 60; i++) {
      const x = rnd(60, 660), y = rnd(260, 1060); if (!onStatue(x, y)) continue;
      let d = Math.hypot(x - G.bx, y - G.by) * 0.6;
      for (const o of G.muds) if (o !== m) d = Math.min(d, Math.hypot(x - o.x, y - o.y));
      if (d > best) { best = d; m.x = x; m.y = y; }
    }
    const a = rnd(0, TAU); m.vx = Math.cos(a); m.vy = Math.sin(a);
  }
  function spawnMud(wait) { const m = { id: G.mudId++, x: 360, y: 600, vx: 1, vy: 0, wait, gone: 0, turn: 0, near: false }; placeMud(m); G.muds.push(m); }

  function brushStamp(x, y) {
    const r = R.BRUSH, S = G.st, x0 = Math.max(0, (x - r) / CELL | 0), x1 = Math.min(GW - 1, (x + r) / CELL | 0);
    let add = 0;
    for (let cy = Math.max(0, (y - r) / CELL | 0); cy <= Math.min(GH - 1, (y + r) / CELL | 0); cy++) for (let cx = x0; cx <= x1; cx++) {
      const px = cx * CELL + 5, py = cy * CELL + 5, i = cy * GW + cx;
      if (S.mask[i] !== DIRTY || (px - x) ** 2 + (py - y) ** 2 > r * r) continue;
      S.mask[i] = FOAM; G.foam.push(i); add++;
      if (Math.random() < 0.24) G.puffs.push({ x: px + rnd(-6, 6), y: py + rnd(-6, 6), r: rnd(13, 25), a: 0 });
    }
    G.path.push([x, y]);
    return add;
  }
  function scrub(tx, ty, dt) {
    const d = Math.hypot(tx - G.bx, ty - G.by), mv = Math.min(d, R.SPEED * dt);
    const ux = d > 0.01 ? (tx - G.bx) / d : 0, uy = d > 0.01 ? (ty - G.by) / d : 0;
    const n = Math.max(1, Math.ceil(mv / 12));
    let add = 0;
    for (let i = 0; i < n; i++) { G.bx += ux * mv / n; G.by += uy * mv / n; add += brushStamp(G.bx, G.by); }
    G.foamN = G.foam.length;
    const m = G.foamN ? 1 + Math.floor(G.foamN / G.st.total / R.MULT_STEP) : 0;
    if (m > G.mult) { G.mult = m; G.multPop = 1; if (m > 1) tone(note(m), 0.16, { type: 'triangle', v: 0.22 }); }
    G.scrubT -= dt;
    if (add && G.scrubT <= 0) { G.scrubT = 0.1; hiss(0.08, 2600 + Math.random() * 900, 4200, 0.13, 2); if (Math.random() < 0.3) tone(900 + G.mult * 60, 0.06, { to: 1500 + G.mult * 60, v: 0.05 }); }
  }
  // はなした:あわの下へ みずが ながれる
  function rinse() {
    if (!G.foam.length) { G.path = []; return; }
    const S = G.st, n = G.foam.length, mult = G.mult, top = new Float32Array(GW).fill(1e9), bot = new Float32Array(GW).fill(-1);
    let y0 = 1e9, y1 = 0, sx = 0, sy = 0;
    for (const i of G.foam) {
      const x = i % GW, y = (i / GW | 0) * CELL; S.mask[i] = CLEAN;
      top[x] = Math.min(top[x], y); bot[x] = Math.max(bot[x], y); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x * CELL; sy += y;
    }
    G.cleanN += n;
    const reach = 50 + mult * 45, pts = n * mult; let hit = 0;
    for (const m of G.muds) {
      const c = clamp(m.x / CELL | 0, 0, GW - 1);
      if (m.gone > 0 || m.wait > 0 || m.y < top[c] || m.y > bot[c] + reach) continue;
      m.gone = R.MUD_BACK; hit++; G.washedMud++;
      const bonus = 100 * mult; G.score += bonus;
      G.pops.push({ s: `ドロぼう +${bonus}`, x: clamp(m.x, 150, 570), y: m.y, t: 0, size: 38, c: C.mud });
      G.parts.push({ k: 'mud', x: m.x, y: m.y, vx: rnd(-160, 160), vy: -260, t: 0, l: 1.1, id: m.id });
      tone(520, 0.3, { type: 'square', to: 160, v: 0.08 });
    }
    G.score += pts; G.bestMult = Math.max(G.bestMult, mult);
    const big = clamp(mult / 10, 0.1, 1);
    G.washes.push({ puffs: G.puffs, path: G.path, top, bot, y0, y1: y1 + reach, reach, y: y0, v: Math.max(1400, (y1 + reach - y0) / 0.55), big });
    G.pops.push({ s: `+${pts.toLocaleString()}`, x: clamp(sx / n, 170, 550), y: clamp(sy / n, 300, 1000), t: 0, size: 50 + 46 * big, c: C.red });
    if (mult >= 5) G.pops.push({ s: mult >= 14 ? 'まるごと ジャーーッ!!' : mult >= 9 ? 'ごっそり!!' : 'ドッサリ!', x: 360, y: 205, t: 0, size: 62, c: C.teal });
    G.shake = Math.max(G.shake, 4 + 18 * big);
    hiss(0.45 + 0.5 * big, 5200, 500, 0.35 + 0.4 * big, 0.7);
    for (let i = 0; i < Math.min(8, mult); i++) tone(note(i + 2), 0.18, { type: 'triangle', v: 0.13, at: 0.05 * i });
    resetFoam();
  }
  function pop(m) {
    for (const i of G.foam) G.st.mask[i] = DIRTY;
    for (const p of G.puffs) if (Math.random() < 0.35) G.parts.push({ k: 'bub', x: p.x, y: p.y, vx: rnd(-220, 220), vy: rnd(-260, 60), t: 0, l: rnd(.3, .7), r: p.r * .5 });
    G.pops.push({ s: 'パチン!', x: clamp(m.x, 150, 570), y: m.y - 60, t: 0, size: 84, c: C.mud });
    resetFoam(); G.stun = R.STUN; G.shake = 20;
    m.wait = 1; m.near = false; placeMud(m);
    tone(700, 0.12, { type: 'square', to: 90, v: 0.22 }); hiss(0.18, 1500, 300, 0.5); tone(220, 0.4, { type: 'sawtooth', to: 80, v: 0.12, at: 0.08 });
  }
  function moveMuds(dt) {
    const S = G.st, sp = G.stage ? R.MUD_SPEED + R.MUD_UP * G.stage : 48, ratio = G.foamN / S.total;
    for (const m of G.muds) {
      if (m.gone > 0) { if ((m.gone -= dt) <= 0) { m.wait = 1.2; placeMud(m); } continue; }
      if (m.wait > 0) { m.wait -= dt; continue; }
      m.turn -= dt;
      if (m.turn <= 0) {
        m.turn = 0.2;
        let a = Math.atan2(m.vy, m.vx) + rnd(-0.45, 0.45), bd = 1e9, bi = -1;
        for (let k = 0; k < G.foam.length; k += 3) { const i = G.foam[k], d = (i % GW * CELL - m.x) ** 2 + ((i / GW | 0) * CELL - m.y) ** 2; if (d < bd) { bd = d; bi = i; } }
        m.near = bi >= 0 && bd < 130 * 130;
        if (bi >= 0) {   // あわが おおいほど においに つられてくる
          const want = Math.atan2((bi / GW | 0) * CELL - m.y, bi % GW * CELL - m.x), df = Math.atan2(Math.sin(want - a), Math.cos(want - a));
          a += df * clamp(ratio * 1.6, 0.04, 0.6);
        }
        m.vx = Math.cos(a) * sp; m.vy = Math.sin(a) * sp;
      }
      const nx = m.x + m.vx * dt, ny = m.y + m.vy * dt;
      if (onStatue(nx + Math.sign(m.vx) * 14, ny + Math.sign(m.vy) * 14)) { m.x = nx; m.y = ny; }
      else { const a = Math.atan2(650 - m.y, 360 - m.x) + rnd(-1.3, 1.3); m.vx = Math.cos(a) * sp; m.vy = Math.sin(a) * sp; m.turn = 0.35; }
      if (G.foamN && touching(m)) { pop(m); return; }
    }
  }
  function touching(m) {
    const r = R.MUD_R, S = G.st;
    for (let y = m.y - r; y <= m.y + r; y += CELL) for (let x = m.x - r; x <= m.x + r; x += CELL) {
      if ((x - m.x) ** 2 + (y - m.y) ** 2 > r * r) continue;
      const c = cellAt(x, y); if (c >= 0 && S.mask[c] === FOAM) return true;
    }
    return false;
  }
  function checkClear() {
    if (G.phase !== 'play' || G.cleanN / G.st.total < R.DONE) return;
    G.phase = 'clear'; G.pt = 0; G.done++;
    G.bonus = Math.max(R.BONUS_MIN, R.BONUS - R.BONUS_DOWN * G.stage);
    G.time += G.bonus; G.score += 1000 * (G.stage + 1); G.lastSec = 99;
    G.muds = [];
    [0, 2, 4, 7, 9, 12].forEach((n, i) => tone(523 * Math.pow(2, n / 12), 0.5, { type: 'triangle', v: 0.18, at: 0.25 + i * 0.07 }));
  }
  function stepWashes(dt) {
    for (let k = G.washes.length - 1; k >= 0; k--) {
      const w = G.washes[k], prev = w.y; w.y += w.v * dt;
      const d = G.st.dctx; d.save(); d.beginPath(); d.rect(0, 0, W, w.y); d.clip(); d.globalCompositeOperation = 'destination-out';
      d.lineWidth = R.BRUSH * 2 + 6; d.lineCap = d.lineJoin = 'round'; d.beginPath();
      w.path.forEach((p, i) => i ? d.lineTo(p[0], p[1]) : d.moveTo(p[0], p[1])); if (w.path.length === 1) d.lineTo(w.path[0][0] + 0.1, w.path[0][1]);
      d.stroke(); d.restore();
      for (const p of w.puffs) if (p.y >= prev - 1 && p.y < w.y && Math.random() < 0.6) G.parts.push({ k: Math.random() < .3 ? 'dirt' : 'bub', x: p.x, y: p.y, vx: rnd(-70, 70), vy: rnd(150, 520), t: 0, l: rnd(.4, .9), r: p.r * rnd(.3, .8) });
      w.puffs = w.puffs.filter(p => p.y >= w.y);
      if (w.y > w.y1 + 60) {
        for (let i = 0; i < 6 + 14 * w.big; i++) { const p = w.path[Math.random() * w.path.length | 0]; if (onStatue(p[0], p[1])) G.parts.push({ k: 'star', x: p[0] + rnd(-30, 30), y: p[1] + rnd(-30, 30), vx: 0, vy: -20, t: -Math.random() * .3, l: .6, r: rnd(14, 30) }); }
        G.washes.splice(k, 1);
      }
    }
  }
  function step(dt) {
    G.t += dt; G.shake *= Math.pow(0.002, dt); G.multPop *= Math.pow(0.01, dt); G.slide = Math.max(0, G.slide - dt * 2.6);
    G.shown += (G.score - G.shown) * Math.min(1, dt * 9); if (G.score - G.shown < 1) G.shown = G.score;
    for (const p of G.puffs) p.a += dt;
    for (const p of G.parts) { p.t += dt; if (p.t > 0) { p.x += p.vx * dt; p.y += p.vy * dt; if (p.k !== 'star') p.vy += 900 * dt; } }
    G.parts = G.parts.filter(p => p.t < p.l).slice(-400);
    for (const p of G.pops) p.t += dt; G.pops = G.pops.filter(p => p.t < 1.15);
    stepWashes(dt);
    if (G.phase === 'clear') {
      G.pt += dt;
      if (G.pt > 0.5 && G.pt - dt <= 0.5) { for (let i = 0; i < 40; i++) G.parts.push({ k: 'star', x: rnd(60, 660), y: rnd(240, 1090), vx: 0, vy: -30, t: -rnd(0, .8), l: .7, r: rnd(18, 48) }); }
      if (G.pt > 2.1) { G.stage++; G.phase = 'play'; G.pt = 0; G.by = 1010; G.bx = 360; loadStage(); }
      return;
    }
    if (G.phase === 'end') { G.pt += dt; if (G.pt > 1.5) showResult(); return; }
    // ブラシ
    const kx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), ky = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0), kl = Math.hypot(kx, ky) || 1;
    if (kx || ky) { ptr.x = clamp(G.bx + kx / kl * R.SPEED * dt, 30, W - 30); ptr.y = clamp(G.by + ky / kl * R.SPEED * dt, 200, 1130); }
    G.on = false;
    if (G.stun > 0) G.stun -= dt;
    else if (ptr.held || keys.Space) { G.on = true; scrub(ptr.x, ptr.y, dt); }
    else {
      if (G.path.length) rinse();
      if (kx || ky) { G.bx = ptr.x; G.by = ptr.y; }
    }
    moveMuds(dt);
    if (G.foamN && (G.foamN + G.cleanN) / G.st.total >= 0.985) rinse();   // ぜんぶ あわあわ → じどうで ジャーッ
    checkClear();
    if (G.phase !== 'play') return;
    G.time -= dt;
    const s = Math.ceil(G.time);
    if (s <= 10 && s < G.lastSec && s > 0) { G.lastSec = s; tone(880, 0.08, { type: 'square', v: 0.07 }); }
    if (G.time <= 0) {
      G.time = 0; rinse(); checkClear();             // さいごの あわは ながしてあげる
      if (G.phase !== 'play') return;
      G.phase = 'end'; G.pt = 0; G.on = false;
      tone(110, 2, { v: 0.5, to: 98 }); tone(221, 1.6, { v: 0.2, to: 196 });   // かねの音
    }
  }

  /* ---------- えがく ---------- */
  const BG = makeBg();
  function draw() {
    const S = G.st, t = G.t;
    ctx.save(); ctx.drawImage(BG, 0, 0);
    if (G.shake > 0.5) ctx.translate(rnd(-1, 1) * G.shake, rnd(-1, 1) * G.shake);
    ctx.save();
    if (G.slide > 0) ctx.translate(0, -G.slide * G.slide * 900);
    if (G.phase === 'clear' && G.pt > 0.4) { const k = Math.max(0, 1 - (G.pt - 0.4) * 2), s = 1 + Math.sin((G.pt - 0.4) * 16) * 0.05 * k; ctx.translate(360, 1095); ctx.scale(2 - s, s); ctx.translate(-360, -1095); }
    ctx.drawImage(S.clean, 0, 0);
    if (G.phase !== 'clear' || G.pt < 0.6) { ctx.globalAlpha = G.phase === 'clear' ? clamp(1 - (G.pt - 0.3) / 0.3, 0, 1) : 1; ctx.drawImage(S.dirt, 0, 0); ctx.globalAlpha = 1; }
    for (const p of G.puffs) drawPuff(ctx, p);
    for (const w of G.washes) drawWash(w);
    for (const m of G.muds) if (m.gone <= 0) drawMud(ctx, m, t);
    ctx.restore();
    for (const p of G.parts) {
      if (p.t < 0) continue; const k = 1 - p.t / p.l;
      if (p.k === 'star') star(ctx, p.x, p.y, p.r * Math.sin(k * Math.PI), '#fff7b8');
      else if (p.k === 'mud') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.t * 9); drawMud(ctx, { x: 0, y: 0, id: p.id, vx: 0, vy: 0, wait: 0, near: false }, t); ctx.restore(); }
      else if (p.k === 'dirt') { ctx.globalAlpha = k; ctx.fillStyle = '#75604a'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .6, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      else { ctx.globalAlpha = k; ctx.drawImage(PUFF, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); ctx.globalAlpha = 1; }
    }
    if (G.phase !== 'clear') drawRaccoon(ctx, G.bx, G.by, t, G.on, G.stun > 0);
    if (G.mult > 0 && G.phase === 'play') {
      const s = 58 + Math.min(G.mult, 14) * 4 + G.multPop * 34;
      txt(ctx, '×' + G.mult, clamp(G.bx, 90, 630), G.by < 330 ? G.by + 120 : G.by - 105, s, G.mult >= 10 ? C.red : G.mult >= 5 ? '#ef8a17' : C.teal);
    }
    for (const p of G.pops) { const a = p.t < .15 ? p.t / .15 * 1.2 : 1.2 - Math.min(.2, (p.t - .15) * 2); ctx.globalAlpha = clamp((1.15 - p.t) * 4, 0, 1); txt(ctx, p.s, p.x, p.y - p.t * 55, p.size * a, p.c); ctx.globalAlpha = 1; }
    ctx.restore();
    hud();
    if (G.phase === 'clear' && G.pt > 0.5) {
      const a = clamp((G.pt - 0.5) * 6, 0, 1);
      txt(ctx, 'ピッカーン!', 360, 560, 112 * (1.4 - .4 * a), C.red); txt(ctx, `じかん +${G.bonus}びょう`, 360, 670, 52, C.teal);
    }
    if (G.phase === 'end') txt(ctx, 'ゴーーン…', 360, 600, 104, C.ink);
    if (G.stage === 0 && G.phase === 'play' && G.bestMult === 0) {
      txt(ctx, G.foamN ? (G.mult >= 4 ? 'はなすと ジャーッ!' : 'どんどん あわあわ!') : 'なぞって あわあわ!', 360, 1150, 48, C.red);
    }
  }
  function drawWash(w) {
    for (const p of w.puffs) drawPuff(ctx, p);
    ctx.fillStyle = 'rgba(120,214,240,.5)';
    for (let x = 0; x < GW; x++) {
      if (w.bot[x] < 0) continue;
      const a = Math.max(w.top[x], w.y - 330), b = Math.min(w.y + Math.sin(x * 2.1) * 24, w.bot[x] + w.reach);
      if (b <= a) continue;
      ctx.fillStyle = x % 3 ? 'rgba(120,214,240,.55)' : 'rgba(255,255,255,.8)'; ctx.fillRect(x * CELL, a, CELL, b - a);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x * CELL + 5, b, 10, 0, TAU); ctx.fill();
    }
  }
  function hud() {
    ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.beginPath(); ctx.roundRect(14, 14, W - 28, 142, 28); ctx.fill();
    const s = Math.ceil(G.time), low = s <= 10 && G.phase === 'play';
    ctx.lineWidth = 12; ctx.strokeStyle = '#d5eef2'; ctx.beginPath(); ctx.arc(84, 85, 52, 0, TAU); ctx.stroke();
    ctx.strokeStyle = low ? C.red : C.teal; ctx.beginPath(); ctx.arc(84, 85, 52, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(G.time / R.TIME, 0, 1)); ctx.stroke();
    txt(ctx, s, 84, 88, low ? 54 + Math.sin(G.t * 12) * 5 : 48, low ? C.red : C.ink, null);
    txt(ctx, Math.round(G.shown).toLocaleString(), 400, 62, 62, C.ink, null);
    const p = G.phase === 'clear' ? 1 : clamp(G.cleanN / G.st.total / R.DONE, 0, 1), f = G.phase === 'clear' ? 0 : clamp(G.foamN / G.st.total / R.DONE, 0, 1 - p);
    ctx.save(); ctx.beginPath(); ctx.roundRect(160, 104, 420, 32, 16); ctx.clip();
    ctx.fillStyle = '#a8957c'; ctx.fillRect(160, 104, 420, 32); ctx.fillStyle = C.gold; ctx.fillRect(160, 104, 420 * p, 32); ctx.fillStyle = '#7bdcf0'; ctx.fillRect(160 + 420 * p, 104, 420 * f, 32);
    ctx.restore(); txt(ctx, Math.floor(p * 100) + '%', 640, 121, 36, C.ink, null);
  }

  /* ---------- 説明画面のデモ ---------- */
  const demo = $('demo'), dg = demo.getContext('2d'), DS = {};
  const demoPath = t => { const k = t * 3.2; return [360 - 210 * Math.cos(k * Math.PI), 400 + k * 62]; };
  function demoReset() { DS.st = makeStatue(STATUES[0]); DS.puffs = []; DS.path = []; }
  function drawDemo(now) {
    const t = (now / 1000) % 4.2;
    if (!DS.st || t < DS.t) demoReset(); const dt = t - (DS.t || 0); DS.t = t;
    const rub = t < 1.9, p = demoPath(Math.min(t, 1.9));
    if (rub) { DS.path.push(p); for (let i = 0; i < 3; i++) { const x = p[0] + rnd(-42, 42), y = p[1] + rnd(-42, 42); if (DS.st.mask[cellAt(x, y)]) DS.puffs.push({ x, y, r: rnd(14, 27), a: 0 }); } }
    for (const q of DS.puffs) q.a += dt;
    dg.save(); dg.scale(640 / 720, 640 / 720); dg.translate(0, -195);
    dg.drawImage(BG, 0, 0);
    dg.drawImage(DS.st.clean, 0, 0);
    const wy = 300 + (t - 2.2) * 1300;
    if (t > 2.2 && DS.path.length) {
      const d = DS.st.dctx; d.save(); d.beginPath(); d.rect(0, 0, W, wy); d.clip(); d.globalCompositeOperation = 'destination-out'; d.lineWidth = 112; d.lineCap = d.lineJoin = 'round'; d.beginPath();
      DS.path.forEach((q, i) => i ? d.lineTo(q[0], q[1]) : d.moveTo(q[0], q[1])); d.stroke(); d.restore();
      DS.puffs = DS.puffs.filter(q => q.y > wy);
    }
    dg.drawImage(DS.st.dirt, 0, 0);
    for (const q of DS.puffs) drawPuff(dg, q);
    if (t > 2.2 && wy < 1100) for (let x = 110; x < 610; x += 10) { dg.fillStyle = (x / 10) % 3 ? 'rgba(120,214,240,.55)' : 'rgba(255,255,255,.8)'; dg.fillRect(x, Math.max(330, wy - 260), 10, Math.max(0, wy - Math.max(330, wy - 260)) + Math.sin(x) * 14); }
    drawRaccoon(dg, p[0], p[1], t, rub, false);
    if (rub) txt(dg, '×' + (1 + Math.floor(t * 4)), clamp(p[0], 100, 620), p[1] - 100, 80, C.red);
    if (t > 2.3) txt(dg, 'ジャーッ!', 360, 290, 100, C.teal);
    if (t > 2.9) for (let i = 0; i < 6; i++) star(dg, 170 + i * 78, 440 + (i * 137 % 330), 34 * Math.abs(Math.sin(t * 5 + i)), '#fffbd0');
    dg.restore();
  }

  /* ---------- 画面のながれ ---------- */
  let mode = 'intro', last = 0, resultText = '';
  const loadHi = () => { try { return +localStorage.getItem(HI_KEY) || 0; } catch (e) { return 0; } };
  function start() { initAudio(); $('intro').classList.add('hidden'); $('result').classList.add('hidden'); newGame(); mode = 'play'; tone(660, 0.1, { v: 0.15 }); tone(990, 0.2, { v: 0.15, at: 0.09 }); if (document.activeElement) document.activeElement.blur(); }
  function showResult() {
    mode = 'result'; const hi = loadHi(), sc = Math.round(G.score), nw = sc > hi;
    if (nw) try { localStorage.setItem(HI_KEY, sc); } catch (e) { /* 保存できなくても遊べる */ }
    const left = Math.max(1, Math.ceil((R.DONE - G.cleanN / G.st.total) / R.DONE * 100));
    $('resScore').textContent = sc.toLocaleString();
    $('resInfo').textContent = `ピカピカ ${G.done}たい ・ さいだい ×${G.bestMult}\nドロぼう ${G.washedMud}ひき ながした`;
    $('resOshii').textContent = left <= 45 ? `「${G.st.name}」まで あと ${left}%だったのに!` : G.bestMult < 6 ? 'つぎは はなすのを がまんして ×6を めざそう!' : `つぎは ×${G.bestMult + 1}に ちょうせん!`;
    $('resBest').textContent = nw ? '🎉 じこベスト こうしん!' : `じこベスト ${hi.toLocaleString()}`;
    $('shareBtn').textContent = 'けっかを コピー';
    resultText = `🫧あわあわジャーッ!まねきねこ大そうじ\n${'✨'.repeat(Math.min(10, G.done)) || '🧽'} ピカピカ${G.done}たい\n💦さいだい×${G.bestMult} 🏆${sc.toLocaleString()}てん`;
    $('result').classList.remove('hidden');
  }
  function frame(now) {
    const dt = Math.min(0.04, (now - last) / 1000 || 0); last = now;
    if (mode === 'intro') drawDemo(now); else if (mode === 'play') { step(dt); draw(); }
    requestAnimationFrame(frame);
  }
  function setPtr(e) {
    const r = cv.getBoundingClientRect(), b = cv.clientLeft, off = e.pointerType === 'touch' ? 46 : 0;   // ゆびで かくれないよう すこし上に
    ptr.x = clamp((e.clientX - r.left - b) / cv.clientWidth * W, 0, W); ptr.y = clamp((e.clientY - r.top - b) / cv.clientHeight * H - off, 170, 1150);
  }
  cv.addEventListener('pointerdown', e => {
    if (mode !== 'play' || ptr.held) return; e.preventDefault(); setPtr(e); ptr.held = true; ptr.id = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 古いブラウザ */ }
    if (!G.path.length) { G.bx = ptr.x; G.by = ptr.y; }
  });
  cv.addEventListener('pointermove', e => { if (ptr.held && e.pointerId === ptr.id) setPtr(e); });
  const up = e => { if (e.pointerId === ptr.id) { ptr.held = false; ptr.id = null; } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => {
    if (mode !== 'play' || !/^(Arrow|Space)/.test(e.code)) return;
    e.preventDefault(); if (e.code === 'Space' && !keys.Space) { ptr.x = G.bx; ptr.y = G.by; } keys[e.code] = true;
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; ptr.held = false; });
  $('startBtn').addEventListener('click', start); $('retryBtn').addEventListener('click', start);
  $('muteBtn').addEventListener('click', e => { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; e.currentTarget.textContent = muted ? '🔇' : '🔊'; e.currentTarget.blur(); });
  $('shareBtn').addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(resultText); ok = true; } catch (e) {
      const a = document.createElement('textarea'); a.value = resultText; document.body.appendChild(a); a.select(); try { ok = document.execCommand('copy'); } catch (_) { /* だめなら文言で知らせる */ } a.remove();
    }
    $('shareBtn').textContent = ok ? 'コピーしたよ!' : 'コピーできなかった…';
  });
  requestAnimationFrame(frame);
})();
