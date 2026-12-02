// Plans des niveaux construits par outils/construire-niveaux.mjs (aventure : 1-1 à 3-10, plus « test »).
// Chaque monde a un plan pour son premier niveau (de) et son dernier (a) ; les autres sont interpolés.
// Les premiers niveaux du monde 1 sont réglés à la main.
//   long (m), vmax (vitesse maximale), marge (retard de la banquise sur le parcours parfait, en s)
//   elan : bosses de départ (et de récupération après un saut) ; relief [hauteur, montée, descente]
//   glisse : bosses pour prendre de la vitesse ; relief [hauteur, montée, descente]
//   saut : vitesse (un saut dès que le pingouin parfait dépasse vitesse × vmax au creux), decollage (hauteur
//          de la bosse de décollage × hauteur des glisses), tolerance (vol calculé pour tolerance × vitesse
//          parfaite), eau (probabilité d'une crevasse remplie d'eau), recup (bosses d'élan après le saut),
//          vol [distance au début, à la fin du niveau]
//   poissons : probabilité d'un poisson bleu, d'un poisson doré au-dessus d'une bosse

const lerp = (a, b, t) => a + (b - a) * t;
function melanger(A, B, t) {
  if (Array.isArray(A)) return A.map((v, i) => melanger(v, B[i], t));
  if (typeof A === "object") { const o = {}; for (const k of Object.keys(A)) o[k] = melanger(A[k], B[k], t); return o; }
  return Math.round(lerp(A, B, t) * 100) / 100;
}

const PREMIERS = {
  // Début du jeu (02/12) : départ en haut d'une petite bosse, 2 petites bosses rondes pour glisser et prendre
  // de la vitesse, puis des bosses régulières asymétriques (montée courte, longue descente) : on décolle au
  // sommet, on retombe dans la descente en glisse parfaite. La vitesse maximale monte au fil du niveau : les
  // sauts vont de plus en plus loin (pas de plus en plus haut). Mesuré avec le geste enseigné : un vol par
  // bosse, aucun « Boum ». La banquise suit un joueur qui fait ce geste.
  "1-1": { long: 1200, vmax: [1050, 1700], marge: 10, variation: 0.02,
    progressif: { petites: { haut: 90, demi: 450, nombre: 2 }, haut: [130, 160], montee: [320, 350], descente: [1150, 1350] },
    elan: { bosses: 0, relief: [130, 320, 1150] }, glisse: { relief: [130, 320, 1150] },
    saut: { vitesse: 99, decollage: 1, tolerance: 1, eau: 0, recup: 0, vol: [0, 0] }, poissons: { bleu: 0, or: 0 } },
  "1-2": { long: 1500, vmax: [1100, 1900], marge: 9.5, variation: 0.02,
    progressif: { petites: { haut: 90, demi: 450, nombre: 2 }, haut: [140, 175], montee: [320, 370], descente: [1150, 1450] },
    elan: { bosses: 0, relief: [140, 320, 1150] }, glisse: { relief: [140, 320, 1150] },
    saut: { vitesse: 99, decollage: 1, tolerance: 1, eau: 0, recup: 0, vol: [0, 0] }, poissons: { bleu: 0, or: 0 } },
  "1-3": { long: 1800, vmax: [1150, 2000], marge: 9, variation: 0.02,
    progressif: { petites: { haut: 90, demi: 450, nombre: 2 }, haut: [150, 185], montee: [330, 380], descente: [1200, 1500] },
    elan: { bosses: 0, relief: [150, 330, 1200] }, glisse: { relief: [150, 330, 1200] },
    saut: { vitesse: 99, decollage: 1, tolerance: 1, eau: 0, recup: 0, vol: [0, 0] }, poissons: { bleu: 0.4, or: 0 } },
};
const MONDES = {
  1: {
    de: { long: 1300, vmax: 1600, marge: 9, elan: { bosses: 3, relief: [110, 780, 800] }, glisse: { relief: [130, 800, 850] },
      saut: { vitesse: 0.88, decollage: 1.25, tolerance: 0.88, eau: 0, recup: 2, vol: [1500, 2000] }, poissons: { bleu: 0.35, or: 0.1 } },
    a: { long: 1900, vmax: 1850, marge: 7, elan: { bosses: 2, relief: [130, 700, 750] }, glisse: { relief: [150, 800, 950] },
      saut: { vitesse: 0.84, decollage: 1.3, tolerance: 0.9, eau: 0, recup: 2, vol: [1600, 2300] }, poissons: { bleu: 0.4, or: 0.12 } },
  },
  2: {
    de: { long: 1800, vmax: 1900, marge: 6.5, elan: { bosses: 2, relief: [140, 650, 750] }, glisse: { relief: [160, 820, 1000] },
      saut: { vitesse: 0.82, decollage: 1.3, tolerance: 0.9, eau: 0.5, recup: 2, vol: [1600, 2300] }, poissons: { bleu: 0.4, or: 0.12 } },
    a: { long: 2500, vmax: 2100, marge: 5, elan: { bosses: 2, relief: [170, 600, 720] }, glisse: { relief: [170, 850, 1050] },
      saut: { vitesse: 0.8, decollage: 1.3, tolerance: 0.92, eau: 0.8, recup: 1, vol: [1700, 2500] }, poissons: { bleu: 0.45, or: 0.15 } },
  },
  3: {
    de: { long: 2200, vmax: 2100, marge: 5, elan: { bosses: 2, relief: [180, 600, 720] }, glisse: { relief: [170, 850, 1050] },
      saut: { vitesse: 0.8, decollage: 1.3, tolerance: 0.92, eau: 0.85, recup: 1, vol: [1700, 2500] }, poissons: { bleu: 0.45, or: 0.15 } },
    a: { long: 3000, vmax: 2300, marge: 4, elan: { bosses: 1, relief: [200, 550, 700] }, glisse: { relief: [200, 750, 1000] },
      saut: { vitesse: 0.78, decollage: 1.35, tolerance: 0.94, eau: 1, recup: 1, vol: [1800, 2600] }, poissons: { bleu: 0.5, or: 0.2 } },
  },
};
const CIEL = { 1: 0, 2: 1, 3: 2 };

/** Tous les plans : { "1-1": plan, …, "3-10": plan, test: plan }. */
export function plans() {
  const L = {};
  for (const m of [1, 2, 3]) {
    const debut = m === 1 ? 4 : 1;
    for (let i = 1; i <= 10; i++) {
      const id = `${m}-${i}`;
      let p = PREMIERS[id];
      if (!p) p = melanger(MONDES[m].de, MONDES[m].a, (i - debut) / (10 - debut));
      p = JSON.parse(JSON.stringify(p));
      p.long = Math.round(p.long / 50) * 50; p.marge = Math.round(p.marge * 10) / 10;
      p.elan.bosses = Math.round(p.elan.bosses); p.saut.recup = Math.round(p.saut.recup);
      L[id] = { ...p, ciel: CIEL[m], graine: m * 1000 + i * 37 + 11 };
    }
  }
  // niveau test du terrain d'essai (02/12) : bosses progressives. Départ en haut d'une petite bosse, 2 petites
  // bosses rondes (on glisse, on prend de la vitesse), puis des bosses régulières asymétriques (montée courte,
  // longue descente) qui grandissent un peu ; la vitesse maximale monte (1 100 → 2 000) : les sauts vont de
  // plus en plus loin. La banquise suit un joueur qui fait le geste enseigné.
  L.test = { nom: "Niveau test : bosses progressives", long: 1500, vmax: [1100, 2000], marge: 8, graine: 7, ciel: 0, variation: 0.02,
    progressif: { petites: { haut: 90, demi: 450, nombre: 2 }, haut: [140, 180], montee: [320, 380], descente: [1150, 1500] },
    elan: { bosses: 0, relief: [140, 320, 1150] }, glisse: { relief: [140, 320, 1150] },
    saut: { vitesse: 99, decollage: 1, tolerance: 1, eau: 0, recup: 0, vol: [0, 0] }, poissons: { bleu: 0.25, or: 0.1 } };
  return L;
}
