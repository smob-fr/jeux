// Niveaux 401 à 1000 : le grand mélange (Sébastien, 30/12 : plus de nouvelles pièces, « mixer toutes les pièces qu'on a » ; style et
// difficulté validés sur la maquette « mélanges de pièces »). Même rythme et même construction que 201 à 400 (suite.cjs), avec un
// mécanisme de plus par niveau. Les combinaisons sont choisies pour que toutes les paires de mécanismes reviennent aussi souvent.
const G = require("./generateur.cjs"), S = require("./suite.cjs");

const DE = 401, A = 1000;
const MECANISMES = ["bouton", "orange", "cadenas", "aiguillage", "passage", "portillon", "visse", "porte", "inverseur", "tapis", "tuyau", "mur", "levier", "canon", "coulisse", "plomb"];
/** Ce qui ne va pas ensemble : une seule façon d'ouvrir la porte violette, un seul tapis (deux tapis face à face ont l'air d'un seul). */
const FAMILLES = [["bouton", "cadenas", "mur"], ["tapis", "inverseur"]];
/** Mécanismes écartés de certaines sortes (trop chargé, ou contrôle trop long). */
const SANS = { chrono: ["mur"], choix: ["mur"], pose: ["mur", "tuyau", "orange", "cadenas", "coulisse", "plomb", "canon"], reparer: ["mur"] };
/** Nombre de mécanismes par sorte : un de plus qu'avant le 400, environ. */
const COMBIEN = { facile: [2, 3], moyen: [3, 3], dur: [3, 3], defi: [2, 3], chrono: [1, 2], choix: [2, 2], reparer: [2, 3], pose: [1, 2], grand: [3, 3], maxi: [3, 4] };
/** Contre la montre : aux numéros en 3, comme avant ; 15 s, il y a plus à regarder. */
const CHRONO = Object.fromEntries(Array.from({ length: A - DE + 1 }, (_, i) => DE + i).filter((n) => S.sorte(n) === "chrono").map((n) => [n, { chrono: 15 }]));
const paires = (l) => l.flatMap((a, i) => l.slice(i + 1).map((b) => [a, b].sort().join(" ")));
const compatibles = (l, m) => !l.includes(m) && !FAMILLES.some((f) => f.includes(m) && f.some((x) => l.includes(x)));

/** La combinaison la moins vue parmi des tirages au hasard. vues : { mécanisme ou paire : nombre de fois }. */
function combiner(sorte, k, vues, r, avant = []) {
  const permis = MECANISMES.filter((m) => !(SANS[sorte] || []).includes(m));
  let mieux = null;
  for (let t = 0; t < 40; t++) {
    const l = [];
    for (const m of r.melange(permis)) if (l.length < k && compatibles(l, m)) l.push(m);
    const note = l.reduce((a, m) => a + (vues[m] || 0) / 8, 0) / k + paires(l).reduce((a, p) => a + (vues[p] || 0), 0) / Math.max(1, k * (k - 1) / 2) + l.filter((m) => avant.includes(m)).length * 2;
    if (!mieux || note < mieux.note) mieux = { note, l };
  }
  return mieux.l;
}

function plan() {
  const p = {}, vues = {}, r = G.hasard(20301230);
  let avant = [];
  for (let n = DE; n <= A; n++) {
    const sorte = S.sorte(n), mecanismes = combiner(sorte, r.entier(...COMBIEN[sorte]), vues, r, avant);
    for (const c of [...mecanismes, ...paires(mecanismes)]) vues[c] = (vues[c] || 0) + 1;
    avant = mecanismes;
    p[n] = { sorte, ...S.SORTES[sorte], mecanismes, varie: true, fiches: [], ...(mecanismes.includes("canon") && !["pose", "reparer"].includes(sorte) && r() < .4 && { mur: true }), ...CHRONO[n] };
  }
  return p;
}

/** Cherche le niveau num, graine par numéro : reproductible. Un mélange qui ne donne rien après PATIENCE essais est remplacé par un
 *  autre, de même taille ; après quatre mélanges, un mécanisme de moins. */
const PATIENCE = +(process.env.PATIENCE || 120000);
function trouver(num, spec) {
  for (let tour = 0; ; tour++) {
    const r = G.hasard(num * 7919 + tour), k = Math.max(1, spec.mecanismes.length - Math.floor(tour / 4));
    const s = tour ? { ...spec, mecanismes: combiner(spec.sorte, k, {}, r) } : spec;
    if (tour) s.mur = !!spec.mur && s.mecanismes.includes("canon");
    for (let t = 0; t < PATIENCE; t++) {
      const n = S.essai(s, num, G.hasard(num * 1000003 + tour * PATIENCE + t));
      if (n) return { niveau: S.sortie(n, s), essais: tour * PATIENCE + t + 1 };
    }
  }
}

module.exports = { DE, A, CHRONO, MECANISMES, FAMILLES, plan, trouver };
