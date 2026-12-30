#!/usr/bin/env node
// Construit des niveaux « calculés » : le relief est posé au fur et à mesure en faisant jouer le pingouin
// parfait (recherche en faisceau, outils/robots.cjs). Suite de motifs :
//   - élan : petites bosses rapprochées pour prendre le rythme ;
//   - glisse : bosses normales pour enchaîner les glisses parfaites et prendre de la vitesse ;
//   - saut : une bosse de décollage ; on simule le vol du pingouin parfait, et on pose la bosse cible
//     exactement là où il retombe, sa descente inclinée comme la trajectoire (glisse parfaite). Entre les
//     deux, une vallée (et parfois une petite bosse) bien sous la trajectoire. Sans assez d'élan, on retombe
//     trop court, dans la vallée ou contre la montée de la bosse cible : on casse sa vitesse.
// Puis les poissons (arcs le long des vols, rangées au sol), le parcours parfait final et la marge.
// Plans : outils/plans-niveaux.mjs. Écrit niveaux-construits.js.
//   node outils/construire-niveaux.mjs              tous les niveaux (plusieurs minutes)
//   node outils/construire-niveaux.mjs 1-2 test     seulement ceux-là (les autres sont gardés)
//   node outils/construire-niveaux.mjs --verifier   rapide : chaque niveau existe, a été construit avec son
//                                                   plan actuel, et son parcours parfait arrive au bout
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const R = require("./robots.cjs");
const { Pingo } = R;
const { SOUS_PAS, PAS_ENTREE, PX_PER_M } = Pingo;
const PAR_TRANCHE = Math.round(PAS_ENTREE / SOUS_PAS);
const FICHIER = fileURLToPath(new URL("../niveaux-construits.js", import.meta.url));
import { plans } from "./plans-niveaux.mjs";
import { candidats, libre, ordreReparti } from "./objets.mjs";
import { JOUEURS } from "./eventail.mjs";
import { pointsParcours } from "./parcours.mjs";
import { pointsCrescendo } from "./crescendo.mjs";
const PLANS = plans();
const signature = (plan) => JSON.stringify(plan);
const PENTE_MAX_DEFAUT = 1;   // pente maximale des montées, des descentes et des parois (45°), sauf plan.penteMax

const hSeg = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x))); return a.y + (b.y - a.y) * (1 - Math.cos(Math.PI * t)) / 2; };
function hPts(pts, x) {
  for (let i = 0; i < pts.length - 1; i++) if (pts[i + 1].x > x) return hSeg(pts[i], pts[i + 1], x);
  return pts[pts.length - 1].y;
}

// Vagues (plan.vagues) : sommets et creux qui alternent, reliés par des demi-vagues en cosinus (aucun plat,
// aucun flanc droit). « N » : bosse normale ; « E1 », « E2 » : un creux profond (longue descente, de l'élan),
// une bosse de décollage, puis 1 ou 2 bosses plus basses qu'on survole. Les valeurs varient au hasard dans les
// fourchettes ci-dessous (plan.vagues peut les changer). plan.vagues.points : [écart, hauteur] donnés à la main.
const VAGUES = {
  normale: { creux: [60, 190], descente: [520, 700], haut: [320, 400], montee: [480, 650] },
  elan: { creux: [-40, 20], descente: [850, 1000], haut: [360, 400], montee: [600, 700] },
  basse: { creux: [90, 140], descente: [480, 560], haut: [250, 290], montee: [480, 560] },
};
function pointsVagues(plan) {
  const r = Pingo.aleatoire(plan.graine + 7), V = { ...VAGUES, ...plan.vagues };
  const entre = ([a, b]) => a + (b - a) * r();
  const liste = [];
  if (plan.vagues.points) liste.push(...plan.vagues.points);
  else {
    liste.push([0, 420]);
    // plateau de départ (premiers niveaux) : on part doucement du haut de la colline, le temps de voir venir la descente
    if (plan.vagues.plateau) liste.push([plan.vagues.plateau, 405]);
    const vague = (B) => {   // un creux puis un sommet, sans pente plus raide que ~1 (45°)
      const yp = liste[liste.length - 1][1], c = entre(B.creux), h = entre(B.haut);
      liste.push([Math.max(entre(B.descente), (yp - c) * Math.PI / 2), c], [Math.max(entre(B.montee), (h - c) * Math.PI / 2), h]);
    };
    for (const m of plan.vagues.motifs.trim().split(/\s+/)) {
      if (m === "N") { vague(V.normale); continue; }
      vague(V.elan);
      for (let k = 0; k < +m.slice(1); k++) vague(V.basse);
    }
  }
  const pts = []; let x = 0;
  for (const [dx, h] of liste) { x += dx; pts.push({ x: Math.round(x), y: Math.round(h) }); }
  return pts;
}

function construire(id, plan) {
  const sig = signature(plan);
  let ptsVagues = null;
  if (plan.vagues) {   // la longueur du niveau vient des vagues : arrivée 900 après le dernier sommet
    ptsVagues = pointsVagues(plan);
    plan = { ...plan, long: Math.round((ptsVagues[ptsVagues.length - 1].x + 900) / PX_PER_M) };
  } else if (plan.parcours || plan.crescendo) {   // relief « parcours » ou « crescendo » : même suite que les vagues
    ptsVagues = (plan.parcours ? pointsParcours(plan) : pointsCrescendo(plan)).map(([x, y]) => ({ x, y }));
    plan = { ...plan, long: Math.round((ptsVagues[ptsVagues.length - 1].x + 900) / PX_PER_M) };
  }
  const rand = Pingo.aleatoire(plan.graine);
  const PENTE_MAX = plan.penteMax || PENTE_MAX_DEFAUT;
  const DEGAGEMENT = plan.saut.degagement ?? 90;   // le sommet de la bosse cible est au moins à ça sous le vol
  const CHUTE_MAX = plan.saut.chuteMax ?? 350;     // la cible n'est jamais plus bas que ça sous le décollage
  const va = plan.variation ?? 0.1;                         // variation d'une bosse à l'autre (± 10 %)
  const varie = (v) => v * (1 - va + 2 * va * rand());
  const finX = plan.long * PX_PER_M;
  // Partie de calcul (sans poissons, sans banquise) dont on fait grandir le terrain.
  // départ : en haut d'une petite bosse (le pingouin démarre en x = 0, sur son plateau), puis la descente
  // (plan.depart : la bosse de départ choisie à la main { haut, plateau, descente, creux })
  const [hD, , dD] = plan.elan.relief;
  const D = plan.depart || { haut: hD, plateau: 300, descente: dD, creux: hD * 0.85 };
  const spec = { id, long: plan.long, vmax: plan.vmax, poissonsFixes: [], eaux: [], graine: plan.graine,
    points: [[-1800, -40], [-900, Math.round(D.haut * 0.4)], [Math.round(-D.plateau / 2), Math.round(D.haut)], [Math.round(D.plateau / 2), Math.round(D.haut)],
      [Math.round(D.plateau / 2 + D.descente), Math.round(-D.creux)]] };
  const g = Pingo.creerPartie({ niveau: spec, rejeu: true });
  const pts = g.terrain.pts;
  // points arrondis dès la construction : le terrain enregistré (entiers) est exactement celui joué ici
  const rond = (q) => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) });
  const pousser = (...l) => pts.push(...l.map(rond));
  const poissons = [], vols = [];
  const eaux = spec.eaux;   // même tableau que la partie de calcul : elle voit les crevasses au fur et à mesure
  // Une bosse : montée, sommet (avec un plateau de largeur « plateau » : sommet arrondi, pas pointu), descente.
  // (relief [hauteur, montée, descente, plateau, creux] ; creux : profondeur sous 0, par défaut 85 % de la hauteur ;
  //  fixe : valeurs exactes, sans variation, pour les bosses choisies à la main)
  const bosse = ([haut, montee, descente, plateau = 0, creux = haut * 0.85], { k = 1, fixe = false } = {}) => {
    const T0 = pts[pts.length - 1];
    const v = fixe ? (x) => x : varie;
    const C = { x: 0, y: v(haut) * k }, T1 = { x: 0, y: -v(creux) };
    // largeurs au moins celles d'une pente de PENTE_MAX (montée depuis un creux profond, par exemple)
    C.x = T0.x + Math.max(v(montee), (C.y - T0.y) * Math.PI / 2 / PENTE_MAX);
    const C2 = { x: C.x + plateau, y: C.y };
    T1.x = C2.x + Math.max(v(descente), (C.y - T1.y) * Math.PI / 2 / PENTE_MAX);
    if (plateau > 0) pousser(C, C2, T1); else pousser(C, T1);
    // rangée de poissons au sol dans la seconde moitié de la descente, gros poissons au-dessus du sommet
    for (let j = 0; j < 5; j++) { const x = C.x + (T1.x - C.x) * 0.55 + j * 62; if (x < T1.x - 30) poissons.push([Math.round(x), Math.round(hSeg(C, T1, x) + 22), "normal"]); }
    if (rand() < plan.poissons.bleu) poissons.push([Math.round(C.x + 200), Math.round(C.y + 230), "bleu"]);
    if (rand() < plan.poissons.or) poissons.push([Math.round(C.x + 320), Math.round(C.y + 430), "or"]);
  };

  // Faisceau : situations du pingouin parfait (même méthode que robots.parfait), avancé par morceaux.
  let faisceau = [{ e: g.sauver(), bits: null, note: 0 }];
  function avancer(arret) {
    for (let n = 0; n < 4000; n++) {
      const r = R.etape(g, faisceau, { auSol: true });
      if (r.gagne) { g.restaurer(faisceau[0].e); return true; }
      faisceau = r.faisceau;
      g.restaurer(faisceau[0].e);
      if (arret(g)) return true;
    }
    return false;
  }
  const meilleur = () => { g.restaurer(faisceau[0].e); return g; };

  // Pose la bosse cible (et la vallée) pour un vol qui part de la situation q (juste après le décollage).
  function poserCible(C, q, dist, avecEau) {
    // vol calculé pour un pingouin un peu moins rapide que le parfait (« tolerance » de sa vitesse) : entre les
    // deux, on retombe dans la longue descente de la bosse cible ; plus vite, on plonge en l'air pour redescendre
    const traj = [];
    q.p.vx *= plan.saut.tolerance; q.p.vy *= plan.saut.tolerance;
    q.hold = false;
    for (let k = 0; k < 240 * 5 && q.p.y > C.y - 1200; k++) { q.step(SOUS_PAS); if (k % 4 === 0) traj.push({ x: q.p.x, y: q.p.y, pente: q.p.vy / q.p.vx }); }
    const yTraj = (x) => { for (let i = 1; i < traj.length; i++) if (traj[i].x >= x) return traj[i - 1].y + (traj[i].y - traj[i - 1].y) * (x - traj[i - 1].x) / (traj[i].x - traj[i - 1].x); return -1e9; };
    // point d'atterrissage visé : là où le vol redescend franchement (pente d'au moins 0,65),
    // au moins à 60 % de la distance visée
    // (et jamais à plus de 350 px sous le sommet de décollage : pas de bosse cible au fond d'un trou)
    let L = traj.find((s) => s.x >= C.x + dist * 0.6 && (s.pente <= -0.65 || s.y < C.y - CHUTE_MAX));
    if (!L) L = traj.find((s) => s.pente <= -0.65 || s.y < C.y - CHUTE_MAX) || traj[traj.length - 1];
    // bosse cible : sa descente passe par L avec la pente de la trajectoire
    // Tolérance : le sommet de la bosse cible est au moins 90 px sous le vol parfait ; un vol un peu plus
    // lent (plus bas) passe encore au-dessus et retombe dans la descente.
    // (descente plus longue quand la tolérance est grande : le pingouin parfait, plus rapide, retombe plus loin)
    let w = varie(plan.glisse.relief[2]) * 1.3 / (plan.saut.tolerance * plan.saut.tolerance), tL = 0.45;
    for (let essai = 0; essai < 8; essai++) {
      // (le pied de la bosse cible ne descend pas sous -300 : la bosse suivante n'aura pas un mur à gravir)
      let delta = Math.min(900, Math.max(120, -L.pente * 2 * w / (Math.PI * Math.sin(Math.PI * tL))));
      delta = Math.max(120, Math.min(delta, (L.y + 300) / (1 - (1 - Math.cos(Math.PI * tL)) / 2)));
      delta = Math.min(delta, w * 2 * PENTE_MAX / Math.PI);       // descente de la bosse cible : pente ≤ PENTE_MAX
      const Cl = { x: L.x - tL * w, y: L.y + delta * (1 - Math.cos(Math.PI * tL)) / 2 };
      const Tl = { x: Cl.x + w, y: Cl.y - delta };
      // Crevasse remplie d'eau entre le décollage et la bosse cible, bien sous la trajectoire : qui ne
      // saute pas assez loin tombe à l'eau, perd sa vitesse et remonte lentement la bosse cible.
      const span = Cl.x - C.x;
      let minTraj = Infinity;
      for (let x = C.x + 200; x < Cl.x; x += 20) minTraj = Math.min(minTraj, yTraj(x));
      // (sans eau : un simple creux ; trop court, on cogne la montée de la bosse cible)
      // parois en pente douce : une paroi de hauteur Δ en cosinus a une pente maximale Δπ/(2·largeur) ≤ 1
      const bas = Math.min(C.y, Cl.y, minTraj) - (avecEau ? 300 : 200);
      const larg = (dy) => Math.max(350, Math.abs(dy) * Math.PI / 2 / PENTE_MAX);
      let x1 = C.x + larg(C.y - bas), x2 = Cl.x - larg(Cl.y - bas);
      let mid = [{ x: x1, y: bas }, { x: x2, y: bas }];
      if (x2 <= x1 + 100) {
        // creux court : un seul point bas, au milieu, pas plus profond que ce que permet une pente de PENTE_MAX
        const xm = (C.x + Cl.x) / 2, prof = (xm - C.x) * 2 * PENTE_MAX / Math.PI;
        mid = [{ x: xm, y: Math.max(bas, C.y - prof, Cl.y - prof) }];
      }
      if (mid[0].x <= C.x + 200 || mid[mid.length - 1].x >= Cl.x - 200) { tL = Math.max(0.25, tL - 0.04); w *= 1.08; continue; }
      const fond = Math.min(...mid.map((q) => q.y));
      const yEau = Math.min(fond + 230, minTraj - 160, C.y - 200, Cl.y - 200);
      // la trajectoire passe 35 px au-dessus de la vallée et de la montée de la bosse cible
      const essaiPts = [C, ...mid, Cl, Tl];
      let ok = true;
      for (let x = C.x + 150; x < Cl.x + (L.x - Cl.x) * 0.5; x += 20) if (hPts(essaiPts, x) > yTraj(x) - (x < Cl.x - 400 ? 35 : x < Cl.x + 60 ? DEGAGEMENT : 2)) { ok = false; if (process.env.DEBUG) console.log(`    essai ${essai} tL ${tL.toFixed(2)} : touche à ${Math.round(x - Cl.x)} du sommet cible (sol ${Math.round(hPts(essaiPts, x))}, vol ${Math.round(yTraj(x))}, pente L ${L.pente.toFixed(2)})`); break; }
      if (ok) {
        // l'eau couvre la crevasse là où le sol est sous sa surface
        let x0 = null, x1 = null;
        for (let x = C.x; x < Cl.x; x += 10) if (hPts(essaiPts, x) < yEau) { if (x0 === null) x0 = x; x1 = x; }
        return { mid, Cl, Tl, L, yTraj, eau: avecEau && x0 !== null ? [Math.round(x0), Math.round(x1), Math.round(yEau)] : null };
      }
      tL = Math.max(0.25, tL - 0.04); w *= 1.08;
    }
    return null;
  }
  // Pingouin parfait jusqu'au décollage de C : sa situation en l'air juste après, ou null s'il ne décolle pas.
  function decoller(C) {
    avancer((q) => q.p.x > C.x + 40 || (!q.p.ground && q.p.x > C.x - 400));
    const q = meilleur();
    return q.p.ground ? null : { e: q.sauver(), boums: q.boums, parfaits: q.parfaits };
  }
  function saut(dist, kDecollage) {
    const T0 = pts[pts.length - 1];
    const [haut, montee, , plateau = 0] = plan.glisse.relief;   // la bosse de décollage : une glisse plus haute
    const yC = varie(haut) * kDecollage;
    const xC = T0.x + Math.max(varie(montee) * 1.1, (yC - T0.y) * Math.PI / 2 / PENTE_MAX);
    const n0 = pts.length;
    if (plateau > 0) pousser({ x: xC - plateau / 2, y: yC });       // plateau du sommet de décollage
    const C = rond({ x: xC + (plateau > 0 ? plateau / 2 : 0), y: yC });
    pts.push(C, { x: C.x + 8000, y: -3000 });                       // terrain provisoire, très bas
    const avant = faisceau;
    let dec = decoller(C);
    if (!dec) { pts.length = n0; faisceau = avant; return false; }   // pas décollé : pas de saut ici
    const iC = pts.indexOf(C), nEaux = eaux.length, avecEau = rand() < plan.saut.eau;
    for (let iter = 0; iter < 4; iter++) {
      g.restaurer(dec.e);
      const cible = poserCible(C, g, dist, avecEau);
      pts.splice(iC + 1);                                           // tout ce qui suit le sommet est refait
      if (!cible) { eaux.length = nEaux; pousser({ x: C.x + 900, y: -C.y * 0.6 }); faisceau = avant; return "bosse"; }
      pousser(...cible.mid, cible.Cl, cible.Tl);
      eaux.length = nEaux; if (cible.eau) eaux.push(cible.eau);
      // Vérification : le pingouin parfait, sur le vrai terrain, retombe-t-il proprement sur la cible ?
      faisceau = avant;
      const d2 = decoller(C);
      let enVol = false;
      avancer((q) => { if (q.p.x > cible.Cl.x - 100 && q.p.x < cible.Cl.x) enVol = !q.p.ground; return q.p.x > cible.L.x + 400; });
      const q = meilleur();
      const propre = d2 && enVol && q.boums === d2.boums && q.parfaits > d2.parfaits;
      // sans eau, le pingouin parfait peut préférer rester au sol : le saut reste un raccourci, on le garde
      if (propre || !d2 || (!avecEau && iter >= 1)) {
        vols.push({ C, L: cible.L, Cl: cible.Cl, ok: propre });
        // arc de poissons le long du vol idéal, un poisson bleu au milieu, parfois un doré au-dessus
        const { L, Cl, Tl, yTraj } = cible;
        for (let x = C.x + 160; x < L.x - 120; x += 130) poissons.push([Math.round(x), Math.round(yTraj(x) + 18), "normal"]);
        const xm = (C.x + L.x) / 2;
        if (rand() < plan.poissons.bleu * 2) poissons.push([Math.round(xm + 40), Math.round(yTraj(xm + 40) + 18), "bleu"]);
        if (rand() < plan.poissons.or * 3) poissons.push([Math.round(xm), Math.round(yTraj(xm) + 260), "or"]);
        for (let j = 0; j < 4; j++) { const x = L.x + 150 + j * 62; poissons.push([Math.round(x), Math.round(hSeg(Cl, Tl, x) + 22), "normal"]); }
        faisceau = avant;
        return true;
      }
      dec = d2;        // il a décollé autrement : on recalcule la cible pour ce vol-là
      if (process.env.DEBUG) console.log(`  saut à ${Math.round(C.x)} : nouvel essai (${iter + 1})`);
    }
    faisceau = avant;
    vols.push({ C, ok: false });
    return true;
  }

  let n = 0, glissesDeSuite = 0;
  if (plan.regulier) {
    // Bosses régulières : sinusoïde ronde (sans plateau), montée = descente = demi, chaque sommet « pente »
    // plus bas que le précédent ; on vole d'une bosse à l'autre (décoller dans la montée, piquer par-dessus
    // le sommet suivant, retomber dans sa descente). Départ en haut de la première bosse.
    const { haut, demi, pente } = plan.regulier;
    pts.length = 0;
    pousser({ x: -1800, y: haut - 150 }, { x: -900, y: haut - 60 }, { x: 0, y: haut });
    let x = 0, base = 0;
    while (x < finX - 2500) { x += varie(demi); pousser({ x, y: base }); x += varie(demi); base -= pente; pousser({ x, y: base + varie(haut) }); }
  }
  const progressif = !!plan.progressif;
  if (progressif) {
    // Bosses progressives : départ en haut d'une petite bosse, quelques petites bosses rondes au même écart
    // (on glisse, on prend de la vitesse), puis des bosses régulières asymétriques : montée courte, longue
    // descente (on décolle au sommet et on retombe dans la descente, en glisse parfaite). Hauteur, montée et
    // descente [début, fin] grandissent un peu au fil du niveau, et la vitesse maximale monte (vmax [début,
    // fin]) : les sauts vont de plus en plus loin. Réglage mesuré avec le geste enseigné : ~1 vol par bosse,
    // ~90 % de glisses parfaites, aucun « Boum ». Courbes d'un seul tenant.
    const Pg = plan.progressif;
    const hs = Pg.petites.haut, ws = Pg.petites.demi;
    const lerpP = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
    pts.length = 0;
    pousser({ x: -1800, y: hs - 60 }, { x: -900, y: hs - 20 }, { x: 0, y: hs });
    let x = 0;
    for (let i = 0; i < Pg.petites.nombre; i++) { x += ws; pousser({ x, y: 0 }); x += ws; pousser({ x, y: hs }); }
    // bosses asymétriques : montée courte, longue descente (le vol qui part du sommet retombe dans la descente)
    while (x < finX - 2500) {
      const k = x / finX, H = varie(lerpP(Pg.haut[0], Pg.haut[1], k));
      const d = varie(lerpP(Pg.descente[0], Pg.descente[1], k)), m = varie(lerpP(Pg.montee[0], Pg.montee[1], k));
      x += d; pousser({ x, y: 0 }); x += m; pousser({ x, y: H });
    }
    x += lerpP(Pg.descente[0], Pg.descente[1], 1); pousser({ x, y: 0 });
  }
  if (ptsVagues) {
    pts.length = 0;
    pousser({ x: -1800, y: 300 }, { x: -900, y: 400 }, ...ptsVagues);
  }
  const fait = progressif || !!ptsVagues;
  // Construction : élan, puis selon la vitesse du pingouin parfait au dernier creux :
  // lent → une bosse de glisse pour prendre de la vitesse ; rapide → un saut calculé.
  if (fait) { /* déjà construit */ } else if (!plan.regulier) for (const b of plan.fixes || []) bosse([b.haut, b.montee, b.descente, b.plateau, b.creux], { fixe: true });   // bosses choisies à la main
  if (!plan.regulier && !fait) for (let i = 0; i < plan.elan.bosses; i++) bosse(plan.elan.relief);
  while (!plan.regulier && !fait && pts[pts.length - 1].x < finX - 4500) {
    const T = pts[pts.length - 1];
    avancer((q) => q.p.x > T.x - 500);
    const q = meilleur(), v = Math.hypot(q.p.vx, q.p.vy);
    const avancement = T.x / finX;
    const dist = plan.saut.vol[0] + (plan.saut.vol[1] - plan.saut.vol[0]) * avancement;
    if (process.env.DEBUG) console.log(`  creux à ${Math.round(T.x)} : vitesse ${Math.round(v)} (saut au-delà de ${Math.round(plan.saut.vitesse * plan.vmax)})`);
    if (v < plan.saut.vitesse * plan.vmax) { bosse(plan.glisse.relief); glissesDeSuite++; continue; }
    const r = saut(dist, plan.saut.decollage);
    if (r === true) {
      n++; glissesDeSuite = 0;
      for (let i = 0; i < plan.saut.recup; i++) bosse(plan.elan.relief);   // de quoi reprendre de l'élan après un raté
    } else { bosse(plan.glisse.relief); glissesDeSuite++; }
  }
  // arrivée : glissade presque plate jusqu'à l'igloo (à partir du niveau du dernier point)
  const last = pts[pts.length - 1];
  const yFin = plan.regulier ? last.y - plan.regulier.haut - 60 : plan.parcours || plan.crescendo ? last.y - 40 : -40;   // (parcours, crescendo : l'altitude a changé)
  pousser({ x: Math.max(last.x + 900, finX - 300), y: yFin }, { x: finX + 8000, y: yFin - 70 });

  const niveau = {
    id, nom: plan.nom, long: plan.long, vmax: plan.vmax, ciel: plan.ciel, graine: plan.graine, sig, sauts: n,
    ...(plan.vDepart != null ? { vDepart: plan.vDepart } : {}),
    ...(plan.indulgence ? { indulgence: plan.indulgence } : {}),
    points: pts.map((q) => [Math.round(q.x), Math.round(q.y)]),
    poissonsFixes: poissons.filter(([x]) => x < finX - 250),
    eaux: eaux.slice(),
    ...(plan.decor ? { decor: plan.decor } : {}),
    ...(plan.flaque ? { flaque: plan.flaque } : {}),
  };
  // objets sur la piste (monde 2, 0.31.0) : plaques de glace, tremplins, poudreuse (outils/objets.mjs) ; posés avant le
  // parcours parfait, qui en tient compte (Plume, poissons, banquise)
  // parcours parfait sur le niveau fini, qui en tient compte (Plume, poissons, banquise). Plusieurs façons de les
  // répartir : on garde la première où le bon joueur (geste enseigné, robot `bon`) ne fait aucun « Boum ».
  if (plan.objets) {
    const boums = (zones) => {
      let b = 0;
      // (monde 3 : tomber dans une flaque compte comme un « Boum » : le bon joueur doit toujours passer au-dessus)
      const gb = Pingo.creerPartie({ niveau: { ...niveau, zones }, rejeu: true, on: (t, d) => { if ((t === "atterrissage" && d.type === "boum") || t === "flaque" || t === "pont" || t === "phoque" || t === "boule" || t === "sapin" || t === "congere" || t === "roche" || t === "manchots") b++; } });
      const robot = R.bon();
      while (gb.etat === "jeu" && gb.time < 200) { gb.hold = robot(gb); gb.step(Pingo.SOUS_PAS); }
      return gb.etat === "gagne" ? b : 99;
    };
    // un objet à la fois, dans l'ordre de préférence (réparti sur le niveau) : gardé seulement si le bon joueur ne
    // fait toujours aucun « Boum » (un tremplin mal placé l'envoie trop loin, une poudreuse le ralentit avant un saut)
    const C = candidats(niveau.points, finX, { flaqueLarge: plan.flaqueLarge }), zones = [];
    // rafales dans le dos et de face : mêmes emplacements (une descente) ; flaques en dernier (les autres objets
    // changent les vols, donc les endroits où le bon joueur retombe)
    C.f = C.d;
    let elansPris = 0;   // bosses d'élan que prend le bon joueur (monde 4)
    // (monde 4 : bosses d'élan juste après les rafales, là où le bon joueur retombe en glisse parfaite)
    // (monde 5 : ponts de neige et phoques en dernier, comme les flaques)
    // (monde 6 : boules de neige avec eux)
    // (monde 7 : congères et sapins à la fin)
    // (monde 8 : geysers juste avant les bosses d'élan (un geyser change tous les vols suivants), roches noires avec les congères)
    // (monde 9 : toboggans comme les bosses d'élan, juste après elles ; manchots luge avec les obstacles)
    let geysersPris = 0, tobosPris = 0;
    // le bon joueur prend-il toujours tous les bonus déjà posés ?
    const garde = (r) => r.etat === "gagne" && !r.boums && r.elans >= elansPris && r.geysers >= geysersPris && r.tobos >= tobosPris;
    for (const type of ["d", "f", "y", "u", "o", "t", "p", "g", "e", "n", "s", "r", "c", "k", "m", "a"]) {
      const n = plan.objets[{ t: "tremplin", p: "poudre", g: "glace", d: "ventDos", f: "ventFace", e: "flaque", o: "elan", n: "pont", s: "phoque", r: "boule", c: "congere", a: "sapin", y: "geyser", k: "roche", u: "toboggan", m: "manchots" }[type]] || 0;
      let mis = 0;
      // flaques : d'abord les creux où retombent le plus souvent les joueurs imparfaits (sauts trop courts)
      let ordre = ordreReparti(C[type].length, n);
      // bosses d'élan : là où le bon joueur (celui de l'éventail, le plus proche d'un vrai joueur) retombe en glisse
      // parfaite ; gardée seulement s'il la prend vraiment, sans « Boum » (sinon la banquise, qui les prend toutes, le rattrape)
      const bonJoueur = (zs) => {
        const r = { parfaits: [], elans: 0, tobos: 0, boums: 0, geysers: 0, passages: new Map() };
        const gj = Pingo.creerPartie({ niveau: { ...niveau, zones: zs }, rejeu: true, on: (t, d) => {
          if (t === "atterrissage" && d.type === "parfait") r.parfaits.push(gj.p.x);
          if (t === "atterrissage" && (d.type === "boum" || d.type === "tete")) r.boums++;
          if (t === "geyser") r.geysers++;
          if (t === "bosseElan") r.elans++; if (t === "toboggan") r.tobos++;
          if (t === "flaque" || t === "pont" || t === "phoque" || t === "boule" || t === "sapin" || t === "congere" || t === "roche" || t === "manchots") r.boums++; } });
        const j = JOUEURS.bon();
        while (gj.etat === "jeu" && gj.time < 200) {
          gj.hold = j(gj); gj.step(Pingo.SOUS_PAS);
          // (geysers : quand il passe au sol au point bas de chaque creux candidat)
          if (type === "y" && gj.p.ground) C.y.forEach(([a, b], i) => { if (!r.passages.has(i) && Math.abs(gj.p.x - (a + b) / 2) < 60) r.passages.set(i, gj.time); });
        }
        r.etat = gj.etat; return r;
      };
      if ((type === "o" || type === "u") && n) {
        // une à une : chaque bosse d'élan change les vols suivants, donc les endroits où il retombe en glisse parfaite
        const essayees = new Set();
        while (mis < n) {
          const { parfaits } = bonJoueur(zones);
          const ok = C[type].map(([a, b], i) => [parfaits.some((x) => x >= a + 40 && x <= b - 60) && !essayees.has(i), i]).filter(([v]) => v).map(([, i]) => i);
          if (!ok.length) break;
          let pose = false;
          for (const i of ordreReparti(ok.length, n - mis).map((k) => ok[k])) {
            essayees.add(i);
            const [a, b] = C[type][i];
            if (!libre(zones.filter((z) => z[0] !== "d" && z[0] !== "f"), a, b)) continue;
            const z = [...zones, [type, Math.round(a), Math.round(b)]].sort((u, v) => u[1] - v[1]);
            const r = bonJoueur(z);
            if (!garde(r) || (type === "o" ? r.elans <= elansPris : r.tobos <= tobosPris) || boums(z) !== 0) continue;
            elansPris = r.elans; tobosPris = r.tobos; zones.splice(0, zones.length, ...z); mis++; pose = true; break;
          }
          if (!pose) break;
        }
        continue;
      }
      if (type === "y" && n) {
        // geysers : là où le bon joueur passe au sol, le jet réglé sur son passage (il jaillit de 1 s avant à 0,5 s après :
        // le parcours parfait, un peu en avance, le prend aussi) ; gardé seulement s'il le prend, sans « Boum » ni bosse d'élan manquée
        const essayees = new Set();
        while (mis < n) {
          const { passages } = bonJoueur(zones);
          const ok = [...passages.keys()].filter((i) => !essayees.has(i)).sort((u, v) => u - v);
          if (!ok.length) break;
          let pose = false;
          for (const i of ordreReparti(ok.length, n - mis).map((k) => ok[k])) {
            essayees.add(i);
            const [a, b] = C.y[i];
            if (!libre(zones.filter((z) => z[0] !== "d" && z[0] !== "f" && z[0] !== "a"), a, b)) continue;
            const t0 = Math.round((passages.get(i) - 1) * 100) / 100;
            const z = [...zones, ["y", Math.round(a), Math.round(b), t0]].sort((u, v) => u[1] - v[1]);
            const r = bonJoueur(z);
            if (!garde(r) || r.geysers <= geysersPris || boums(z) !== 0) continue;
            geysersPris = r.geysers; zones.splice(0, zones.length, ...z); mis++; pose = true; break;
          }
          if (!pose) break;
        }
        continue;
      }
      if ((type === "e" || type === "n" || type === "s" || type === "r" || type === "c" || type === "k" || type === "m" || type === "a") && n) {
        // (sapins : les crêtes que les joueurs imparfaits passent trop bas, à moins de SAPIN.h px au-dessus de la neige)
        const chutes = [];
        for (const j of ["bon, sol 0,1 s", "bon, sol 0,2 s", "bon, piqué 0,15 s"]) {
          const gj = Pingo.creerPartie({ niveau: { ...niveau, zones }, rejeu: true, on: (t) => { if (t === "atterrissage" && type !== "a") chutes.push(gj.p.x); } });
          const r = JOUEURS[j]();
          let dernier = -1e9;
          while (gj.etat === "jeu" && gj.time < 200) {
            gj.hold = r(gj); gj.step(Pingo.SOUS_PAS);
            if (type === "a" && gj.p.x - dernier > 100 && gj.p.y - gj.terrain.h(gj.p.x) < Pingo.SAPIN.h) { chutes.push(gj.p.x); dernier = gj.p.x; }
          }
        }
        const nb = C[type].map(([a, b]) => chutes.filter((x) => x >= a - 40 && x <= b + 40).length);
        ordre = nb.map((v, i) => [v, i]).filter(([v]) => v > 0).sort((u, v) => v[0] - u[0]).map(([, i]) => i);
      }
      for (const i of ordre) {
        if (mis >= n) break;
        const [a, b] = C[type][i];
        // une rafale est dans l'air : elle peut passer au-dessus des objets au sol, pas d'une autre rafale
        const vent = (z) => z[0] === "d" || z[0] === "f";
        // (un sapin est sur une crête, au-dessus de la piste : il peut être à côté d'une bosse d'élan ou d'un creux occupé)
        if (type === "a" ? !libre(zones.filter((z) => z[0] === "a"), a, b) || zones.some((z) => !vent(z) && a < z[2] && b > z[1] && z[0] !== "o")
          : !libre(zones.filter((z) => vent(z) === (type === "d" || type === "f") && z[0] !== "a"), a, b)) continue;
        const z = [...zones, type === "m" ? [type, Math.round(a), Math.round(b), 0] : [type, Math.round(a), Math.round(b)]].sort((u, v) => u[1] - v[1]);
        // (monde 4 : un objet posé après les bosses d'élan ne doit pas en faire manquer une au bon joueur)
        if (elansPris || geysersPris || tobosPris) { const r = bonJoueur(z); if (!garde(r)) continue; }
        if (boums(z) === 0) { zones.splice(0, zones.length, ...z); mis++; }
      }
    }
    // (monde 8 : un geyser que le bon joueur ne prend plus, les objets posés ensuite ayant changé son passage, est retiré)
    for (let essai = 0; essai < 4 && zones.some((z) => z[0] === "y"); essai++) {
      const pris = new Set();
      const gj = Pingo.creerPartie({ niveau: { ...niveau, zones }, rejeu: true, on: (t, d) => { if (t === "geyser") pris.add(Math.round(d.x)); } });
      const j = JOUEURS.bon(); while (gj.etat === "jeu" && gj.time < 200) { gj.hold = j(gj); gj.step(Pingo.SOUS_PAS); }
      const manques = zones.filter((z) => z[0] === "y" && !pris.has(Math.round(z[1] + (z[2] - z[1]) / 2)));
      if (!manques.length) break;
      console.log(`  ${id} : ${manques.length} geyser(s) manqué(s) par le bon joueur, retiré(s)`);
      zones.splice(0, zones.length, ...zones.filter((z) => !manques.includes(z)));
    }
    niveau.zones = zones;
    console.log(`  ${id} : objets ${zones.map((z) => z[0]).join("")} (bon joueur sans « Boum »)`);
  }
  if (process.env.DEBUG) {     // contrôle : le faisceau d'une traite sur le terrain fini
    const g0 = Pingo.creerPartie({ niveau: { ...spec, points: pts.map((q) => [q.x, q.y]) }, rejeu: true });
    g.restaurer(g0.sauver()); faisceau = [{ e: g.sauver(), bits: null, note: 0 }];
    avancer((q) => q.etat !== "jeu" || q.p.x > finX);
    console.log("  faisceau continu (pendant la construction) :", meilleur().time.toFixed(2), "s");
  }
  // parcours parfait sur le niveau fini (poissons compris), puis marge pour le joueur « moyen »
  // (bosses régulières : le pingouin parfait pique en l'air, c'est tout le geste ; sinon il reste au sol)
  let pf, pfPoissons = null;
  if (progressif || ptsVagues) {
    // parcours de référence : le joueur qui fait le geste enseigné (appuie dans les descentes, lâche dans les
    // montées, pique en l'air s'il va retomber à plat ou dans une montée, lâche juste avant de toucher)
    const gr = Pingo.creerPartie({ niveau, rejeu: true }), bitsR = [];
    // (relief « crescendo » : sans piqué, comme pendant sa construction : le relief est posé sous ces vols)
    const geste = (q) => (q.p.ground ? q.terrain.pente(q.p.x) < -0.02
      : !plan.crescendo && q.p.y - q.terrain.h(q.p.x) > 70 && (q.atterrissagePrevu() || { pente: -1 }).pente > -0.15) ? 1 : 0;
    while (gr.etat === "jeu" && gr.time < 200) { const a = geste(gr); bitsR.push(a); gr.hold = !!a; for (let k = 0; k < PAR_TRANCHE && gr.etat === "jeu"; k++) gr.step(SOUS_PAS); }
    pf = { bits: bitsR, entrees: Pingo.encoder(bitsR), etat: gr.etat, temps: gr.time };
    // vagues : les poissons suivent les grands vols du pingouin parfait (il décolle et pique en l'air pour
    // retomber dans une descente, par-dessus une ou deux bosses) ; la banquise suit le geste enseigné
    // geste : au sol, il appuie dans toute la descente et lâche ailleurs (ce qu'enseignent le tutoriel et les
    // bandes bleues de Plume) ; il ne choisit qu'en l'air. Aussi rapide que sans contrainte (mesuré le 09/12).
    // (relief « parcours » : les Boum y coûtent peu et le faisceau en ferait beaucoup ; on les pénalise pour un
    //  parcours propre, que Plume rejoue)
    // relief « crescendo » (monde 2) : le relief est posé sous les vols du geste enseigné, mais Plume, les poissons et la
    // banquise suivent le chemin le plus rapide, avec piqués (0.29.0 : en suivant le geste, Plume était « largement
    // battue » et la banquise « jamais une menace », propriétaire)
    if (ptsVagues) pfPoissons = R.parfait({ ...niveau, monde: 0, numero: 0, poissons: {} }, { largeur: 160, prevoir: true, auSol: false, geste: true, boum: plan.parcours || plan.crescendo ? 2000 : 0 });
    // obstacles (flaque, pont de neige, phoque) où retombe quand même le parcours parfait (que suivent Plume et la banquise) :
    // on les retire et on recommence (0.35.0 : au 5-7, il tombait dans 2 ponts, au 5-10 sur un phoque). Monde 5 seulement
    // (plan.parcoursPropre) : aux 4-5 et 4-8, la flaque où il tombe ralentit la banquise, et le 4-5 sans elle devenait
    // trop dur (le bon joueur rattrapé) ; le monde 4 reste celui qu'a joué le propriétaire.
    for (let essai = 0; ptsVagues && plan.parcoursPropre && niveau.zones && essai < 4; essai++) {
      const touches = new Set(), bitsP = Pingo.decoder(pfPoissons.entrees);
      const gp = Pingo.creerPartie({ niveau: { ...niveau, monde: 0, numero: 0, poissons: {} }, rejeu: true, on: (t, d) => {
        if (t === "flaque" || t === "pont" || t === "phoque" || t === "boule" || t === "sapin" || t === "congere" || t === "roche" || t === "manchots") { const z = niveau.zones.find((q) => "ensrcakm".includes(q[0]) && d.x >= q[1] && d.x <= q[2]); if (z) touches.add(z); } } });
      for (let k = 0; gp.etat === "jeu" && k < bitsP.length + 1200; k++) { gp.hold = !!bitsP[k]; for (let q = 0; q < PAR_TRANCHE && gp.etat === "jeu"; q++) gp.step(SOUS_PAS); }
      if (!touches.size) break;
      niveau.zones = niveau.zones.filter((z) => !touches.has(z));
      console.log(`  ${id} : parcours parfait dans ${[...touches].map((z) => z[0]).join("")}, retiré(s)`);
      pfPoissons = R.parfait({ ...niveau, monde: 0, numero: 0, poissons: {} }, { largeur: 160, prevoir: true, auSol: false, geste: true, boum: plan.parcours || plan.crescendo ? 2000 : 0 });
    }
    // brouillard (monde 6, 0.37.0) : plan.brouillard nappes, chacune autour d'un obstacle (pont, phoque, flaque, boule), sinon
    // d'une bosse d'élan, réparties sur le niveau : de 1 100 px avant lui à 400 px après. Rien ne change pour la physique.
    if (plan.brouillard && niveau.zones) {
      const obs = niveau.zones.filter((z) => "ensrm".includes(z[0])), autres = niveau.zones.filter((z) => z[0] === "o");
      const choix = [...ordreReparti(obs.length, plan.brouillard).map((i) => obs[i]), ...ordreReparti(autres.length, autres.length).map((i) => autres[i])];
      const nappes = [];
      for (const z of choix) {
        if (nappes.length >= plan.brouillard) break;
        const a = Math.max(2000, z[1] - 1100), b = Math.min(finX - 1500, z[2] + 400);
        if (b - a < 800 || nappes.some(([u, v]) => a < v + 600 && b > u - 600)) continue;
        nappes.push([Math.round(a), Math.round(b)]);
      }
      niveau.brouillard = nappes.sort((u, v) => u[0] - v[0]);
      console.log(`  ${id} : brouillard ${nappes.map(([u, v]) => Math.round((v - u) / PX_PER_M) + " m").join(", ")}`);
    }
    // relief « parcours » (0.25.0) : la banquise suit aussi ce parcours parfait sans « Boum » (celui de Plume). Le geste
    // enseigné, enregistré par tranches de 1/60 s, était devenu lent (41 à 59 s contre 31 à 40 s pour un bon joueur) :
    // la banquise restait hors de l'écran (« tu l'as complètement effacée du jeu », propriétaire).
    if ((plan.parcours || plan.crescendo) && pfPoissons && pfPoissons.etat === "gagne") pf = pfPoissons;
  } else pf = R.parfait({ ...niveau, monde: 0, numero: 0, poissons: {} }, { auSol: !plan.regulier });
  if (plan.regulier || fait) {
    // poissons le long des vols du pingouin parfait (ou du joueur de référence) (ils montrent la trajectoire), gros poissons au sommet
    niveau.poissonsFixes = [];
    const bits = Pingo.decoder((pfPoissons || pf).entrees), rr = Pingo.aleatoire(plan.graine + 1);
    const gg = Pingo.creerPartie({ niveau, rejeu: true });
    let dernier = -1e9, vol = [];
    const fin = () => {
      if (vol.length > 6) {
        const top = vol.reduce((a, b) => (b.y > a.y ? b : a));
        for (const q of vol) if (q.x - dernier > 130 && q.x < finX - 250) { niveau.poissonsFixes.push([Math.round(q.x), Math.round(q.y + 18), "normal"]); dernier = q.x; }
        if (rr() < plan.poissons.bleu) niveau.poissonsFixes.push([Math.round(top.x), Math.round(top.y + 150), "bleu"]);
        if (rr() < plan.poissons.or) niveau.poissonsFixes.push([Math.round(top.x + 80), Math.round(top.y + 330), "or"]);
      }
      vol = [];
    };
    for (let i = 0; gg.etat === "jeu" && i < bits.length; i++) {
      gg.hold = !!bits[i];
      for (let k = 0; k < PAR_TRANCHE; k++) { gg.step(SOUS_PAS); if (!gg.p.ground) { if (k % 6 === 0) vol.push({ x: gg.p.x, y: gg.p.y }); } else if (vol.length) fin(); }
    }
    niveau.poissonsFixes.sort((a, b) => a[0] - b[0]);
  }
  const j = Pingo.rejouer({ ...niveau }, pf.entrees);
  const tr = j.trace;
  const tAt = (x) => { for (let k = 1; k < tr.length; k++) if (tr[k] >= x) return (k - 1 + (x - tr[k - 1]) / Math.max(1, tr[k] - tr[k - 1])) * Pingo.PAS_TRACE; return tr.length * Pingo.PAS_TRACE; };
  const ex = R.expert({ ...niveau, entrees: pf.entrees, marge: 99 }, { ...R.PROFILS.moyen, fonte: false, suivi: (q) => tAt(q.p.x) });
  // atterrissages du parcours parfait sur les bosses cibles
  let surCible = 0;
  { const gg = Pingo.creerPartie({ niveau, rejeu: true, on: (t, d) => { if (t === "atterrissage" && d.type === "parfait" && vols.some((v) => v.Cl && d.x > v.Cl.x && d.x < v.L.x + 500)) surCible++; } });
    const bits = Pingo.decoder(pf.entrees);
    for (let i = 0; gg.etat === "jeu" && i < bits.length; i++) { gg.hold = !!bits[i]; for (let k = 0; k < PAR_TRANCHE; k++) gg.step(SOUS_PAS); } }
  // Plume, la monitrice (premiers niveaux) : elle rejoue le parcours parfait à côté du joueur
  if (plan.moniteur && pfPoissons) niveau.f = pfPoissons.entrees;
  // défi de Plume (à partir du 1-4, 10/12) : elle file vers l'igloo sans attendre ; la battre donne la 3e étoile.
  // De plus en plus forte : du robot `bon` (règles simples) au monde 1 jusqu'au profil « expert » au monde 3.
  // On prend le plus facile, à partir du profil du monde, qui arrive au bout en au plus le temps du parcours de
  // référence + la moitié de la marge (sinon, battre la banquise suffirait presque à battre Plume).
  if (/^\d+-\d+$/.test(id) && !plan.moniteur) {
    const cible = j.temps + plan.marge / 2;
    const essais = [["bon", () => {
      const gr = Pingo.creerPartie({ niveau, calcul: true }), bitsB = [], robot = R.bon();
      while (gr.etat === "jeu" && gr.time < 200) { const a = robot(gr) ? 1 : 0; bitsB.push(a); gr.hold = !!a; for (let k = 0; k < PAR_TRANCHE && gr.etat === "jeu"; k++) gr.step(SOUS_PAS); }
      return Pingo.encoder(bitsB);
    }], ...["moyen", "joueur", "expert"].map((prof) => [prof, () => R.expert({ ...niveau, marge: 99 }, { ...R.PROFILS[prof], fonte: false }).entrees])]
      .slice(Math.min(4, Number(id.split("-")[0])) - 1)
      .concat([["référence", () => pf.entrees]]);   // en dernier recours : le parcours que suit la banquise
    // relief « parcours » : Plume rejoue le parcours parfait sans « Boum », mais plus lentement (plan.defi, × 0,86 au
    // 1-4 jusqu'à × 0,92 au 1-10, niveau.dv) : à pleine vitesse, impossible à rattraper (propriétaire, 12/12). Le robot
    // `bon` ne convient pas : enregistré par tranches de 1/60 s, il cogne (1-4 : 45 s et 6 « Boum », contre 35 s et 0).
    if ((plan.parcours || plan.crescendo) && pfPoissons) { essais.splice(0, essais.length, ["propre", () => pfPoissons.entrees]); if (plan.defi) niveau.dv = plan.defi; }
    let plusRapide = null;
    for (const [prof, jouerProfil] of essais) {
      const e = jouerProfil(), jd = Pingo.rejouer({ ...niveau }, e);
      if (jd.etat !== "gagne") continue;
      if (!plusRapide || jd.temps < plusRapide.t) plusRapide = { e, t: jd.temps, prof };
      if (niveau.dv) jd.temps /= niveau.dv;   // défi ralenti
      if (jd.temps <= cible) { niveau.d = e; console.log(`  défi de Plume : ${prof}, ${jd.temps.toFixed(1)} s (cible ${cible.toFixed(1)} s)`); break; }
    }
    if (!niveau.d && plusRapide) { niveau.d = plusRapide.e; console.log(`  défi de Plume : ${plusRapide.prof}, ${plusRapide.t.toFixed(1)} s (au-dessus de la cible ${cible.toFixed(1)} s)`); }
    if (!niveau.d) throw new Error(`${id} : Plume n'arrive pas au bout du défi`);
  }
  // course (essai) : parcours enregistrés de pingouins robots de niveaux différents, rejoués en jeu
  if (plan.course) {
    niveau.c = [];
    const gr = Pingo.creerPartie({ niveau, calcul: true }), bitsB = [], robot = R.bon();
    while (gr.etat === "jeu" && gr.time < 200) { const a = robot(gr) ? 1 : 0; bitsB.push(a); gr.hold = !!a; for (let k = 0; k < PAR_TRANCHE && gr.etat === "jeu"; k++) gr.step(SOUS_PAS); }
    niveau.c.push({ nom: "Pipo", e: Pingo.encoder(bitsB) });
    for (const [nom, prof] of plan.course) niveau.c.push({ nom, e: R.expert({ ...niveau, marge: 99 }, { ...R.PROFILS[prof], fonte: false }).entrees });
  }
  niveau.marge = plan.marge;   // retard de la banquise sur le parcours parfait (le joueur moyen n'est qu'une indication)
  niveau.e = pf.entrees;
  console.log(`${id} : ${pts.length} points, ${n} sauts calculés, ${eaux.length} crevasses (${vols.filter((v) => v.ok).length} vérifiés à la construction, ${surCible} glisses parfaites sur les bosses cibles dans le parcours final), ${niveau.poissonsFixes.length} poissons ; parfait ${j.temps.toFixed(1)} s, ${j.parfaits} glisses parfaites, ${j.boums} « Boum » ; joueur moyen : retard max ${ex.retardMax.toFixed(1)} s ; marge ${niveau.marge} s`);
  return niveau;
}

const args = process.argv.slice(2);
const anciens = existsSync(FICHIER) ? require(FICHIER) : {};
if (args.includes("--verifier")) {
  let faux = 0;
  for (const [id, plan] of Object.entries(PLANS)) {
    const N = anciens[id];
    if (!N) { console.log(`✗ ${id} : pas construit (npm run construire -- ${id})`); faux++; continue; }
    if (N.sig !== signature(plan)) { console.log(`✗ ${id} : son plan a changé (npm run construire -- ${id})`); faux++; continue; }
    const r = Pingo.rejouer({ ...N, entrees: N.e });
    if (r.etat !== "gagne") { console.log(`✗ ${id} : le parcours parfait n'arrive plus au bout (npm run construire -- ${id})`); faux++; }
  }
  console.log(faux ? `${faux} niveau(x) à reconstruire` : `✓ niveaux construits à jour (${Object.keys(PLANS).length}), parcours parfaits valides`);
  process.exit(faux ? 1 : 0);
}
const demandes = args.filter((a) => PLANS[a]);
const table = {};
for (const id of Object.keys(PLANS)) {
  if (demandes.length && !demandes.includes(id) && anciens[id]) { table[id] = anciens[id]; continue; }
  table[id] = construire(id, PLANS[id]);
}
const js = `// Niveaux construits par outils/construire-niveaux.mjs (npm run construire) : ne pas modifier à la main.
// points : relief [x, y] ; poissonsFixes : [x, y, type] ; eaux : crevasses [x début, x fin, niveau de l'eau] ;
// e : appuis du pingouin parfait ; f : appuis de Plume monitrice ; d : appuis de Plume au défi ; marge : retard de la banquise (s) ; sig : plan utilisé.
(function (racine) {
const NIVEAUX = {
${Object.entries(table).map(([id, n]) => `${JSON.stringify(id)}: ${JSON.stringify(n)},`).join("\n")}
};
if (typeof module !== "undefined" && module.exports) module.exports = NIVEAUX;
else racine.PINGO_CONSTRUITS = NIVEAUX;
})(typeof window !== "undefined" ? window : globalThis);
`;
writeFileSync(FICHIER, js);
console.log(`niveaux-construits.js écrit (${Object.keys(table).length} niveaux)`);
