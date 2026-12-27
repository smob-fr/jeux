/* Coffre à étoiles ouvert depuis la fenêtre de victoire (retour de test de décembre 2026) : après « Récupérer »,
   la fenêtre de victoire doit revenir, sans le bouton du coffre, et « Niveau suivant » doit mener au niveau d'après.
   Avant, le joueur restait sur le plateau vide du niveau gagné. Vérifie aussi qu'un coffre ouvert depuis l'accueil
   ne fait pas apparaître la fenêtre de victoire. */
const { chromium } = require('playwright');
const E = require('../src/engine.js');
const LV = require('../data/course.json');
const toL = l => ({ W: l.W, H: l.H, gates: l.gates.map(([side, at, color]) => ({ side, at, color })), bars: (l.bars || []).map(([side, at]) => ({ side, at })), buttons: (l.buttons || []).map(([x, y, bar]) => ({ x, y, bar })), cars: l.cars.map(([h, line, pos, len, dir, color]) => ({ h: !!h, line, pos, len, dir, color })) });
const solution = n => { const L = toL(LV[n - 1]), A = E.crAnalyse(L); let s = 0; const seq = []; while (A.win[s] > 0) { const [i, t] = A.E[s].find(([, t]) => A.win[t] === A.win[s] - 1); seq.push(i); s = t; } return seq; };
const ok = (c, m) => { if (!c) { console.error('ÉCHEC : ' + m); process.exitCode = 1; } };
const vu = (p, id) => p.evaluate(i => !document.getElementById(i).hidden, id);
/* 37 étoiles de Course et un coffre déjà ouvert : gagner le niveau 24 à l'objectif fait 40 étoiles, donc un coffre prêt */
const rs = {}; for (let i = 1; i <= 12; i++) rs[i] = 3; rs[13] = 1;
const sauvegarde = (level, rs) => JSON.stringify({ crv: 1, level, max: level, rs, chest: 1, sfx: false, music: false, stats: false, seen: { colgate: 1 } });
let b;
(async () => {
  b = await chromium.launch();
  const errs = [];
  /* une page neuve par partie, avec sa sauvegarde de départ : pas de rechargement, car sur une machine chargée
     Chromium perd parfois le stockage d'une page file:// rechargée, et la partie repartait du niveau 24 */
  const ouvrir = async s => {
    const p = await b.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(s => localStorage.setItem('caroule.v1', s), s);
    await p.goto('file://' + require('path').resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(500);
    return p;
  };
  let p = await ouvrir(sauvegarde(24, rs));

  /* 1. depuis la fenêtre de victoire */
  await p.tap('#home-run'); await p.waitForTimeout(500);
  await p.tap('.cnode[data-n="24"]', { force: true }); await p.waitForTimeout(500);
  for (const i of solution(24)) { await p.tap('.car[data-id="' + i + '"]'); await p.waitForTimeout(420); }
  await p.waitForTimeout(1200);
  ok(await vu(p, 'win'), 'niveau 24 non gagné');
  ok(await vu(p, 'win-chest'), 'pas de bouton « Coffre prêt » dans la fenêtre de victoire');
  await p.tap('#win-chest'); await p.waitForTimeout(400);
  ok(await vu(p, 'chest') && !(await vu(p, 'win')), 'le coffre ne s\'ouvre pas à la place de la victoire');
  await p.tap('#chest-close'); await p.waitForTimeout(400);
  const apres = { win: await vu(p, 'win'), coffre: await vu(p, 'win-chest'), fenetre: await vu(p, 'chest') };
  console.log('après « Récupérer » :', apres);
  ok(apres.win, 'la fenêtre de victoire ne revient pas après le coffre');
  ok(!apres.coffre, 'le bouton du coffre déjà ouvert est encore là');
  ok(!apres.fenetre, 'le coffre ne s\'est pas fermé');
  await p.tap('#win-next'); await p.waitForTimeout(500);
  if (await vu(p, 'ad')) { await p.waitForTimeout(3300); await p.tap('#ad-close'); await p.waitForTimeout(300); }
  const niveau = await p.evaluate(() => window.__caroule.S.level);
  console.log('niveau après « Niveau suivant » :', niveau);
  ok(niveau === 25, '« Niveau suivant » ne mène pas au niveau 25');

  /* 2. depuis l'accueil : un deuxième coffre prêt, la fenêtre de victoire ne doit pas apparaître */
  await p.close();
  p = await ouvrir(sauvegarde(25, { ...rs, 24: 3 }));
  ok(await vu(p, 'home'), 'accueil absent');
  await p.tap('#home-chest', { force: true }); await p.waitForTimeout(400); // force : le bouton bat quand un coffre est prêt
  ok(await vu(p, 'chest'), 'le coffre ne s\'ouvre pas depuis l\'accueil');
  await p.tap('#chest-close'); await p.waitForTimeout(400);
  const accueil = { win: await vu(p, 'win'), home: await vu(p, 'home'), fenetre: await vu(p, 'chest') };
  console.log('coffre de l\'accueil fermé :', accueil);
  ok(!accueil.win && accueil.home && !accueil.fenetre, 'fermer le coffre de l\'accueil affiche la mauvaise fenêtre');

  console.log(errs); ok(!errs.length, 'erreurs : ' + errs); await b.close();
})().catch(async e => { console.error(e); process.exitCode = 1; if (b) await b.close(); });
