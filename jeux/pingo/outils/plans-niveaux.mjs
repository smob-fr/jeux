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

// Début du jeu (08/12) : des vagues continues, sommets et creux ronds (voir VAGUES dans construire-niveaux.mjs).
// « N » : bosse normale ; « E1 », « E2 » : longue descente (élan), bosse de décollage, puis 1 ou 2 bosses plus
// basses à survoler. La longueur du niveau vient des vagues. moniteur : Plume, la monitrice, montre la glisse parfaite.
// vDepart, vagues.plateau : départ doux sur un plateau en haut de la première colline (le temps de voir la descente).
const SANS_SAUT = { elan: { bosses: 0, relief: [380, 600, 650] }, glisse: { relief: [380, 600, 650] },
  saut: { vitesse: 99, decollage: 1, tolerance: 1, eau: 0, recup: 0, vol: [0, 0] } };
// 1-1 à 1-6 (10/12) : relief « parcours » (voir outils/parcours.mjs), environ 50 % plus longs que le 1-4 d'origine.
// Bosses de forme semblable sur un parcours dont l'altitude varie ; erreurs moins chères (indulgence). Chaque
// niveau a ses propres bosses (hauteur, largeur), tronçons et vitesse ; la graine est choisie parmi 30 à 40
// pour les joueurs imparfaits (outils/eventail.mjs), de nouveau le 11/12 avec la physique de l'élan. 1-1 à 1-3 : départ doux sur un plateau, Plume monitrice.
// 11/12 : parfaitPlein, garderDescente, monteeElan (moteur, INDULGENCE) : après une glisse parfaite, on repart
// plus vite qu'avant de toucher la neige (le propriétaire se sentait ralenti, plus qu'après un rebond raté).
// sansGain (11/12) : un rebond sur un sommet ne rapporte plus plus d'élan qu'une glisse parfaite.
// bonusParfait : bonus d'une glisse parfaite (et sa marge au-dessus de la vitesse maximale) × 1,27. Essai du 11/12,
// +10 % par niveau du 1-1 au 1-6 ; le propriétaire a trouvé 1-3 (× 1,21) et 1-4 (× 1,331) les plus naturels et
// choisi le milieu (12/12).
// gardeMontee (12/12) : retomber dans une montée garde 87 % de la vitesse au lieu de 90 % (on avait l'impression de
// rebondir). Essai demandé par le propriétaire (0.21.0) : −10 % par niveau, 87 % au 1-1, puis × 0,9 à chaque
// niveau (51 % au 1-6) ; il dira à quel niveau l'équilibre lui paraît bon.
const IND = { garde: 0.9, appuiMontee: 0.3, creux: 0.95, parfaitPlein: true, garderDescente: true, monteeElan: 0.6, sansGain: true, bonusParfait: 1.27 };
const PREMIERS = {
  "1-1": { moniteur: true, long: 2400, vmax: [1500, 1700], marge: 9, ...SANS_SAUT, poissons: { bleu: 0.3, or: 0 }, vDepart: 150,
    parcours: { graine: 1612, plateau: 450, amplitude: [110, 130], demi: [440, 510], descente: [3, 4, -0.3, -0.22], replat: [2, 3, -0.03, 0.02],
      remontee: [2, 2, 0.06, 0.1] }, indulgence: { ...IND, gardeMontee: 0.87 } },
  "1-2": { moniteur: true, long: 2600, vmax: [1500, 1750], marge: 6, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.1 }, vDepart: 150,
    parcours: { graine: 1684, plateau: 450, amplitude: [120, 145], demi: [430, 510], descente: [3, 4, -0.3, -0.22], replat: [2, 3, -0.03, 0.03],
      remontee: [2, 3, 0.06, 0.11] }, indulgence: { ...IND, gardeMontee: 0.783 } },
  "1-3": { moniteur: true, long: 2750, vmax: [1550, 1800], marge: 5.5, ...SANS_SAUT, poissons: { bleu: 0.4, or: 0.15 }, vDepart: 150,
    parcours: { graine: 1735, plateau: 450, amplitude: [120, 145], demi: [450, 530], descente: [3, 5, -0.3, -0.22], replat: [2, 3, -0.04, 0.03],
      remontee: [2, 3, 0.07, 0.12] }, indulgence: { ...IND, gardeMontee: 0.705 } },
  "1-4": { long: 2900, vmax: [1600, 1800], marge: 6, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.1 },
    parcours: { graine: 3268, amplitude: [120, 150], demi: [430, 520], descente: [3, 5, -0.3, -0.2], replat: [2, 3, -0.03, 0.03],
      remontee: [2, 3, 0.08, 0.14] }, indulgence: { ...IND, gardeMontee: 0.634 } },
  "1-5": { long: 3000, vmax: [1650, 1850], marge: 5.5, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.12 },
    parcours: { graine: 1690, amplitude: [125, 150], demi: [450, 530], descente: [3, 5, -0.3, -0.22], replat: [2, 3, -0.03, 0.03],
      remontee: [2, 3, 0.07, 0.12] }, indulgence: { ...IND, gardeMontee: 0.571 } },
  "1-6": { long: 3100, vmax: [1700, 1900], marge: 5, ...SANS_SAUT, poissons: { bleu: 0.38, or: 0.12 },
    parcours: { graine: 2021, amplitude: [135, 160], demi: [450, 540], descente: [3, 5, -0.3, -0.22], replat: [1, 2, -0.03, 0.03],
      remontee: [2, 3, 0.07, 0.12] }, indulgence: { ...IND, gardeMontee: 0.514 } },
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
      if (p.long) p.long = Math.round(p.long / 50) * 50; p.marge = Math.round(p.marge * 10) / 10;
      p.elan.bosses = Math.round(p.elan.bosses); p.saut.recup = Math.round(p.saut.recup);
      L[id] = { ...p, ciel: CIEL[m], graine: m * 1000 + i * 37 + 11 };
    }
  }
  // niveau test du terrain d'essai (08/12) : les 10 bosses du dessin validé (vagues continues, sommets et creux
  // ronds ; deux longues descentes pour passer par-dessus une, puis deux bosses).
  L.test = { nom: "Niveau test : vagues", moniteur: true, vmax: [1400, 1700], marge: 6, graine: 7, ciel: 0, ...SANS_SAUT, poissons: { bleu: 0.25, or: 0.1 },
    vagues: { points: [[0, 420], [700, 60], [650, 380], [550, 150], [550, 360], [950, 0], [600, 290], [520, 130], [620, 340], [800, 20],
      [700, 400], [520, 190], [480, 320], [780, 40], [620, 340], [1000, -40], [560, 260], [480, 90], [480, 250], [700, 30], [700, 380]] } };
  // course (essai, 08/12) : vagues comme au 1-1, sans banquise ; 4 concurrents robots enregistrés
  // (Pipo : le geste enseigné ; puis les profils « moyen », « joueur », « expert » de robots.cjs).
  L.course = { nom: "Course", graine: 21, ciel: 0, vmax: [1400, 1600], marge: 99, ...SANS_SAUT, poissons: { bleu: 0.3, or: 0 },
    vagues: { motifs: "N N N E1 N N N E1 N N E2 N N" }, course: [["Lulu", "moyen"], ["Gaston", "joueur"], ["Neige", "expert"]] };
  return L;
}
