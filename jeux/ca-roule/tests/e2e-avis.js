/* Demande de note (Kit.Avis) : niveau 10 de la Course gagné pour la première fois avec 3 étoiles, la fenêtre du
   store (simulée) s'ouvre par-dessus la victoire, puis le niveau 11 démarre. Et le bouton « Noter le jeu » de la pause. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const E = require('../src/engine.js');
const LV = require('../data/course.json');
const ok = (c, m) => { console.log((c ? '✓ ' : 'ÉCHEC : ') + m); if (!c) process.exitCode = 1; };
const toL = l => ({ W: l.W, H: l.H, gates: l.gates.map(([side, at, color]) => ({ side, at, color })), bars: (l.bars || []).map(([side, at]) => ({ side, at })), buttons: (l.buttons || []).map(([x, y, bar]) => ({ x, y, bar })), cars: l.cars.map(([h, line, pos, len, dir, color]) => ({ h: !!h, line, pos, len, dir, color })) });
const solution = n => { const L = toL(LV[n - 1]), A = E.crAnalyse(L); let s = 0; const seq = []; while (A.win[s] > 0) { const [i, t] = A.E[s].find(([, t]) => A.win[t] === A.win[s] - 1); seq.push(i); s = t; } return seq; };
const SAVE = JSON.stringify({ crv: 1, level: 10, max: 10, rs: {}, chest: 9, sfx: false, music: false, stats: false, seen: { colgate: 1 } });
let b, srv;
(async () => {
  const page = fs.readFileSync(path.resolve(__dirname, '../site/index.html'));
  srv = require('http').createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(page); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(s => {
    localStorage.setItem('caroule.v1', s);
    localStorage.setItem('kit.avis.caroule', JSON.stringify({ jour: '2020-01-01', jours: 1 })); // déjà joué un autre jour
  }, SAVE);
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForTimeout(500);
  await p.evaluate(() => { window.ouverts = []; window.open = u => { window.ouverts.push(u); }; });
  const jouer = async n => {
    await p.evaluate(k => { document.getElementById('home').hidden = true; window.__caroule.start(k); }, n); await p.waitForTimeout(600);
    if (await p.isVisible('#intro-ok')) { await p.tap('#intro-ok'); await p.waitForTimeout(400); }
    for (const i of solution(n)) { await p.tap('.car[data-id="' + i + '"]'); await p.waitForTimeout(420); }
    await p.waitForSelector('#win-next', { state: 'visible', timeout: 5000 }); await p.waitForTimeout(400);
    await p.tap('#win-next'); await p.waitForTimeout(500);
  };
  const etat = () => p.evaluate(() => ({ niveau: window.__caroule.S.level, avis: !!document.querySelector('.kit-avis'), pub: !!document.querySelector('.kit-pub:not(.kit-avis)'), victoire: !document.getElementById('win').hidden }));
  await jouer(10);
  let e = await etat();
  ok(e.avis && e.victoire && e.niveau === 10, 'fenêtre de notation par-dessus la victoire du niveau 10 ' + JSON.stringify(e));
  await p.tap('.kit-avis button'); await p.waitForTimeout(700);
  e = await etat();
  ok(!e.avis && !e.pub && !e.victoire && e.niveau === 11, 'puis le niveau 11, sans pub ' + JSON.stringify(e));
  await jouer(10);
  e = await etat();
  ok(!e.avis && e.niveau === 11, 'niveau 10 rejoué : pas de deuxième demande ' + JSON.stringify(e));
  await p.tap('#btn-menu'); await p.waitForTimeout(300);
  // la fenêtre Pause tient dans la largeur des téléphones courants
  for (const w of [360, 390, 412]) {
    await p.setViewportSize({ width: w, height: 780 }); await p.waitForTimeout(150);
    const c = await p.evaluate(() => [...document.querySelectorAll('.pause-card, .pause-card button')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()).reduce((a, r) => [Math.min(a[0], r.left), Math.max(a[1], r.right)], [999, 0]));
    ok(c[0] >= 0 && c[1] <= w && Math.abs(c[0] + c[1] - w) < 2, 'Pause centrée et entière en ' + w + ' : ' + c);
  }
  await p.tap('#pause-noter');
  const ouverts = await p.evaluate(() => window.ouverts);
  ok(ouverts.join() === 'https://play.google.com/store/apps/details?id=fr.smob.caroule', '« Noter le jeu » ouvre la page Google Play : ' + ouverts);
  ok(!errs.length, 'aucune erreur dans la page ' + errs.join(' | '));
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { if (b) await b.close(); if (srv) srv.close(); });
