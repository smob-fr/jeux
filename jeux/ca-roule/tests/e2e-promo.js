/* Autopromotion (vidéo et démo jouable d'un autre jeu) après une victoire : une fois la démo fermée, la vidéo
   passée ou Google Play ouvert depuis la démo, « Niveau suivant » doit bien mener au niveau d'après.
   Joue sur site/ (construit par npm run build), qui contient les fichiers promo/. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const E = require('../src/engine.js');
const LV = require('../data/course.json');
const toL = l => ({ W: l.W, H: l.H, gates: l.gates.map(([side, at, color]) => ({ side, at, color })), bars: (l.bars || []).map(([side, at]) => ({ side, at })), buttons: (l.buttons || []).map(([x, y, bar]) => ({ x, y, bar })), cars: l.cars.map(([h, line, pos, len, dir, color]) => ({ h: !!h, line, pos, len, dir, color })) });
const solution = n => { const L = toL(LV[n - 1]), A = E.crAnalyse(L); let s = 0; const seq = []; while (A.win[s] > 0) { const [i, t] = A.E[s].find(([, t]) => A.win[t] === A.win[s] - 1); seq.push(i); s = t; } return seq; };
const ok = (c, m) => { if (!c) { console.error('ÉCHEC : ' + m); process.exitCode = 1; } };
const SITE = path.resolve(__dirname, '../site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png' };
const SAVE = JSON.stringify({ crv: 1, level: 5, max: 5, rs: {}, chest: 9, sfx: false, music: false, stats: false, seen: { colgate: 1 } });
let b, srv;
(async () => {
  srv = require('http').createServer((q, r) => {
    const f = path.join(SITE, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
    fs.readFile(f, (e, d) => { if (e || !f.startsWith(SITE)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(s => { if (window === top) localStorage.setItem('caroule.v1', s); }, SAVE);
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    Kit.config().interstitielle = { toutesLes: 1, delaiMin: 0, aPartirDuNiveau: 1 };
    window.ouverts = []; window.open = u => { window.ouverts.push(u); };
  });
  await p.tap('#home-run'); await p.waitForTimeout(500);
  await p.tap('.cnode[data-n="5"]', { force: true }); await p.waitForTimeout(500);

  /* gagne le niveau n, puis « Niveau suivant » : l'interstitielle est l'autopromotion */
  const gagner = async n => {
    await p.evaluate(() => localStorage.setItem('kit.autopromo', JSON.stringify({ ...JSON.parse(localStorage.getItem('kit.autopromo') || '{}'), interstitielles: 2 })));
    for (const i of solution(n)) { await p.tap('.car[data-id="' + i + '"]'); await p.waitForTimeout(420); }
    await p.waitForSelector('#win-next', { state: 'visible', timeout: 5000 }); await p.waitForTimeout(400);
    await p.tap('#win-next');
    await p.waitForSelector('.kit-promo-video', { timeout: 4000 });
  };
  const suivant = async (n, d) => {
    await p.waitForTimeout(700);
    const r = await p.evaluate(() => ({ niveau: window.__caroule.S.level, promo: !!document.querySelector('.kit-promo-video'), victoire: !document.getElementById('win').hidden, voitures: document.querySelectorAll('.car').length }));
    console.log(d + ' :', JSON.stringify(r));
    ok(r.niveau === n && !r.promo && !r.victoire && r.voitures > 0, d + ' : le niveau ' + n + ' devrait être lancé');
  };
  const demo = p.frameLocator('.kit-promo-demo');
  await gagner(5);
  await p.tap('.kit-promo-jouer'); await demo.locator('#stage').waitFor(); await p.tap('[data-fermer]');
  await suivant(6, 'démo fermée');
  await gagner(6);
  await p.tap('.kit-promo-video [data-non]');
  await suivant(7, '« Plus tard »');
  await gagner(7);
  await p.tap('.kit-promo-jouer'); await demo.locator('footer .cta').tap();
  await suivant(8, '« Télécharger » dans la démo');
  const ouverts = await p.evaluate(() => window.ouverts);
  ok(ouverts.length === 1 && /\/jeux\/(melopop|max)\/$/.test(ouverts[0]), 'lien ouvert : ' + ouverts);
  console.log(errs); ok(!errs.length, 'erreurs : ' + errs);
  await b.close(); srv.close();
})().catch(async e => { console.error(e); process.exitCode = 1; if (b) await b.close(); if (srv) srv.close(); });
