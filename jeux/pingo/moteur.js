// Pingo Glisse : moteur du jeu, sans affichage (collines, physique, poissons, banquise, niveaux).
// Utilisé par index.html (window.Pingo) et par les outils de vérification sous Node (module.exports).
// Unités : pixels du monde, 20 px = 1 m ; y vers le haut.
(function (racine) {
"use strict";

const PX_PER_M = 20;
const G = 1150;          // gravité
const DIVE = 3400;       // poussée supplémentaire quand on appuie, au sol
const PIQUE = 4200;      // en l'air, appuyer fait piquer : le pingouin redescend nettement plus vite
const MIN_SPEED = 230, MAX_SPEED = 2300;
// Indulgence (09/12) : une petite erreur ne doit pas faire perdre tout le niveau. Réglages mesurés avec des
// joueurs simulés qui piquent 0,1 à 0,2 s en retard (voir CLAUDE.md). Modifiable pour les essais (Pingo.INDULGENCE).
// Niveaux (aventure, niveau test, course) et sans fin depuis 0.40.0 : le terrain d'essai garde 0,88 / rien / 230.
const INDULGENCE = {
  parfait: 0.75,   // glisse parfaite si l'atterrissage est aligné avec la descente à ce cosinus près (0,75 : 41° ; avant 0,88 : 28°)
  garde: 0.7,      // atterrissage « dur » ou « Boum » : on garde au moins 70 % de la vitesse (avant : rien de garanti)
  minSol: 600,     // vitesse minimale au sol : une montée ne fait jamais descendre plus bas (avant : 230, on remontait au ralenti)
  // Réglages propres à un niveau (niveau.indulgence, relief « parcours », 11/12 ; absents par défaut) :
  //   appuiMontee, creux : voir step() et land() ;
  //   parfaitPlein : une glisse parfaite part de toute la vitesse du vol, comme un « dur » qui garde « garde »
  //     (avant, venir de haut et réussir sa glisse donnait moins de vitesse qu'un rebond raté) ;
  //   garderDescente : l'élan au-delà de la vitesse maximale ne s'estompe pas dans les descentes (seulement à
  //     plat et en montée) : après une glisse parfaite, on ne ralentit plus en dévalant la pente ;
  //   monteeElan : part de la pesanteur qui freine dans une montée (0,6 : 60 %). Raison mesurée : retombé en bas
  //     d'une descente, le pingouin attaquait aussitôt la montée raide suivante et y perdait 40 % de sa vitesse
  //     vers l'avant (il décollait haut mais lentement), alors qu'un rebond sur un sommet la gardait.
  //     (Essai écarté : redresser l'angle de décollage ; les vols devenaient de petits bonds.)
  //   sansGain : un « dur » ou un « Boum » sur un sommet (pente faible, bosse bombée) garde au plus la vitesse vers
  //     l'avant d'avant. Raison mesurée (11/12, retour du propriétaire : « presque pénalisant de faire une belle
  //     glisse ») : « garde » compte aussi la vitesse de chute ; tomber de haut sur un sommet plat la changeait en
  //     vitesse vers l'avant (1 330 → 1 970) et on repartait sans montée à gravir, plus vite qu'après une glisse
  //     parfaite. Ailleurs (montée, creux), la chute compte toujours : sans elle, les joueurs un peu en retard
  //     retombaient dans l'enchaînement raté → lent → raté (essayé : rattrapés par la banquise dès le 1-3).
};
const VITESSE_EAU = 380;   // vitesse maximale dans l'eau d'une crevasse
// Objets sur la piste (niveau.zones, monde 2, 0.31.0) : [type, x début, x fin].
//   "g" plaque de glace : au sol, pas de frottement, une poussée vers l'avant, et la vitesse maximale un peu plus haute ;
//   "t" tremplin de glace : un décollage depuis le tremplin part plus haut ;
//   "p" poudreuse : au sol, elle freine (mieux vaut la survoler).
const GLACE = { pousse: 650, vmax: 250 }, TREMPLIN_VY = 420, POUDRE = 1.8;
// Monde 3 (0.33.0) :
//   "d" rafale dans le dos / "f" rafale de face : en l'air, le vent pousse vers l'avant ou retient (VENT px/s²) ;
//   "e" flaque d'eau au fond d'un creux, là où retombe un saut trop court : double punition, on y perd beaucoup de
//       vitesse (FLAQUE.garde) ET on ne peut plus appuyer pendant FLAQUE.duree secondes (Pingo s'ébroue).
const VENT = 250, FLAQUE = { garde: 0.45, duree: 1 };
// Monde 4 (0.34.0) :
//   "o" bosse d'élan (descente dorée) : y retomber en glisse parfaite donne un gros élan en plus (× ELAN.gain), qui peut
//       dépasser la limite habituelle de ELAN.plus ; la banquise suit le parcours qui les prend toutes ;
//   niveau.flaque : flaques plus dures ({ garde, duree }, à la place de FLAQUE).
const ELAN = { gain: 1.25, plus: 450 };
// Monde 5 (0.35.0) :
//   "n" pont de neige fragile au-dessus d'une crevasse (au fond d'un creux) : toucher la neige dessus, crac, plouf ! Pingo
//       nage, très lent (vitesse × PONT.garde, au plus PONT.max) et ne peut plus appuyer pendant PONT.duree secondes ;
//   "s" phoque qui fait la sieste au fond d'un creux : toucher la neige dessus, il se réveille, « Boum » (vitesse × PHOQUE).
const PONT = { garde: 0.3, max: 500, duree: 1.8 }, PHOQUE = 0.35;
// Monde 6 (0.37.0) :
//   "r" boule de neige : quand Pingo arrive en haut de la bosse, elle dévale la descente et s'arrête au fond du creux ;
//       retomber dessus : elle éclate, « Boum » (vitesse × BOULE). Le brouillard (niveau.brouillard, [x début, x fin])
//       ne change rien à la physique : il cache seulement la piste à l'écran.
const BOULE = 0.4;
// Monde 7 (0.39.0) :
//   "a" sapin enneigé sur une crête : il faut passer au-dessus (plus de SAPIN.h px au-dessus de la neige) ; dans les
//       branches, en l'air ou au sol : « Boum », la neige du sapin tombe (vitesse × SAPIN.garde). C'est le premier objet
//       qui se touche en vol ;
//   "c" congère au fond d'un creux : neige molle où Pingo s'enfonce (vitesse × CONGERE.garde) et s'ébroue (CONGERE.duree
//       secondes sans appui), comme une flaque.
const SAPIN = { h: 240, garde: 0.5 }, CONGERE = { garde: 0.5, duree: 1 };
// Monde 8 (0.41.0) :
//   "y" geyser au fond d'un creux, zone [type, x début, x fin, t0] : un jet d'eau chaude jaillit toutes les GEYSER.periode
//       secondes et dure GEYSER.duree secondes (à partir de t0, temps de la partie). Passer dans le jet (au sol ou à moins de
//       GEYSER.h px au-dessus de la neige) pendant qu'il jaillit : « Hop ! », Pingo est projeté vers le haut (vy GEYSER.vy) et vers l'avant (+GEYSER.vx) ;
//       trop tôt ou trop tard, rien. Comme les bosses d'élan, la banquise suit le parcours parfait qui les prend ;
//   "k" roche noire au fond d'un creux (la neige a fondu) : y toucher le sol, « Aïe, ça frotte ! », vitesse × ROCHE.
const GEYSER = { periode: 3, duree: 1.5, vy: 900, vx: 400, h: 420 }, ROCHE = 0.5;
// Monde 9 (0.43.0) : "m" manchots luge au fond d'un creux, zone [type, x début, x fin, t0] : une file de manchots glisse
//       d'un bord à l'autre du creux, aller-retour en MANCHOTS.periode s (manchotsX) ; retomber ou glisser sur eux (au sol, à
//       moins de MANCHOTS.l px) : « Oups, pardon ! », vitesse × MANCHOTS.garde ;
//   "u" toboggan des manchots (la descente d'une bosse, polie) : y retomber en glisse parfaite, vitesse × TOBOGGAN.gain
//       (jusqu'à TOBOGGAN.plus au-dessus de la limite), puis au décollage suivant, +TOBOGGAN.vy vers le haut (« Wouhou ! »).
const MANCHOTS = { periode: 4, l: 90, garde: 0.5 }, TOBOGGAN = { gain: 1.12, plus: 300, vy: 450 };
/** Position (x) de la file de manchots de la zone z au temps t. */
const manchotsX = (z, t) => { const c = (z[1] + z[2]) / 2, a = (z[2] - z[1]) / 2 - 70; return c + a * Math.sin(2 * Math.PI * (t - (z[3] || 0)) / MANCHOTS.periode); };
/** Le geyser jaillit-il au temps t ? */
const geyserActif = (z, t) => (((t - (z[3] || 0)) % GEYSER.periode) + GEYSER.periode) % GEYSER.periode < GEYSER.duree;
const SURVITESSE = 700;    // les bonus peuvent dépasser la vitesse maximale de 700 au plus…
const ESTOMPE = 0.6;       // … et cet excès s'estompe de 60 % par seconde au sol
const FROTTE = 0.25, FROTTE_VENTRE = 0.06;
const PAS_ENTREE = 0.05;    // le pingouin parfait décide d'appuyer ou non toutes les 0,05 s
const PAS_TRACE = 0.25;     // position du pingouin parfait gardée toutes les 0,25 s
const RETARD_FONTE = 300;   // la banquise est 300 px derrière la position (retardée) du pingouin parfait
const ETAT = ["time", "etat", "fishCount", "score", "flips", "boums", "parfaits", "hautsVols", "balises", "tBalise"];
// Sans fin (0.38.0) : des balises sur la piste. La 1re à BALISES.premiere m, puis chaque écart grandit de BALISES.pas m
// (400, 450, 500…). En passer une fait reculer la banquise de BALISES.repit px de plus que son écart habituel (ce répit fond
// de BALISES.fond px/s) et elle repart lentement (son accélération recommence à la balise), mais BALISES.plusVite px/s plus
// vite par balise passée : de plus en plus dur.
// 0.42.0 (demande du propriétaire : « les balises sont bien trop rapprochées », « 3/4 d'un niveau de l'aventure ») : une balise
// tous les 2 500 m (pas 0), banquise plus douce (acc × 0,7, au plus 0,8 × la vitesse maximale) mais +120 px/s par balise.
const BALISES = { premiere: 2500, pas: 0, repit: 2500, fond: 400, plusVite: 120, vitesse: 0.8, acc: 0.7 };
/** Position (px) de la balise n (1, 2, 3…) du mode sans fin. */
const baliseX = (n) => (BALISES.premiere * n + BALISES.pas * (n - 1) * n / 2) * PX_PER_M;
// Relief du sans fin (0.40.0, demande du propriétaire : « reprends les types de bosses du mode aventure », maquette validée) :
// les bosses régulières du relief « parcours » (outils/parcours.mjs), une portion par balise : jusqu'à la balise 1, les
// bosses du monde 1 (plan du 1-5), puis celles du monde 2… jusqu'au monde 7, gardé ensuite. Tiré au hasard à chaque partie.
// Et les règles d'indulgence des niveaux « parcours » (INDULGENCE + SANS_FIN_IND), comme dans l'aventure.
const TRONCONS_SF = { replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1] };
const SANS_FIN = [
  { amplitude: [133, 143], demi: [480, 510], descente: [3, 4, -0.27, -0.23], altitude: [-900, 500], vmax: [1650, 1850] },
  { amplitude: [163, 171], demi: [519, 539], descente: [5, 6, -0.3, -0.26], vmax: [1944, 2094] },
  { amplitude: [176, 184], demi: [547, 567], descente: [5, 6, -0.32, -0.27], vmax: [2094, 2244] },
  { amplitude: [184, 192], demi: [562, 582], descente: [5, 6, -0.32, -0.27], vmax: [2194, 2344] },
  { amplitude: [192, 200], demi: [577, 597], descente: [5, 6, -0.32, -0.27], vmax: [2294, 2444] },
].map((c) => ({ altitude: [-8000, 500], ...TRONCONS_SF, ...c }));
const SANS_FIN_IND = { garde: 0.9, gardeMontee: 0.571, appuiMontee: 0.3, creux: 0.95, parfaitPlein: true, garderDescente: true, monteeElan: 0.6, sansGain: true, bonusParfait: 1.27 };
/** Portion du sans fin en x (0 avant la balise 1, 1 entre la 1 et la 2…). */
function portionSF(x) { let n = 0; while (n < 30 && baliseX(n + 1) <= x) n++; return n; }
/** Réglages des bosses de la portion n (mondes 1 à 5, puis 5 : les mondes 5 à 7 ont les mêmes bosses). */
const bossesSF = (n) => SANS_FIN[Math.min(n, SANS_FIN.length - 1)];
const SOUS_PAS = 1 / 240;   // pas de calcul des robots et du rejeu (comme le jeu : 4 sous-pas à 60 images/s)   // frottement de la neige par seconde, sans appuyer / en plongeant

/** Poissons : valeur (compte pour les étoiles), rayon de ramassage, fonte repoussée. */
const POISSONS = {
  normal: { valeur: 1, rayon: 42, recul: 30 },
  bleu: { valeur: 3, rayon: 50, recul: 120 },
  or: { valeur: 5, rayon: 56, recul: 220 },
};

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
function aleatoire(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r, [a, b]) => a + (b - a) * r();
const lerp = (a, b, t) => a + (b - a) * t;
const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/* ---------------- Relief ----------------
   Le terrain est une suite de « motifs » qui partent d'un creux et finissent dans un creux :
   - bosse : une montée jusqu'à un sommet, puis une longue descente ;
   - tremplin : un grand sommet, puis 1 ou 2 petites bosses plus bas, puis une longue descente. Bien
     lancé, le pingouin survole les petites bosses et retombe dans la descente ; sinon, il les cogne.
   Un relief donne, pour une distance m (en mètres), le prochain motif : type, haut (hauteur du sommet),
   creux (profondeur du creux suivant), montee et descente (largeurs), bosses (nombre de petites bosses). */
const RELIEF_FACILE = { haut: [130, 165], creux: [110, 140], descente: [1650, 1850], montee: [900, 1050] };

/** Mode sans fin : facile au début (prendre le rythme), puis de plus en plus grand, avec des tremplins. */
function reliefSansFin(m, r) {
  if (m < 300) return { type: "bosse", haut: entre(r, RELIEF_FACILE.haut), creux: entre(r, RELIEF_FACILE.creux), descente: entre(r, RELIEF_FACILE.descente), montee: entre(r, RELIEF_FACILE.montee) };
  const k = Math.min(1, (m - 300) / 3000);       // 0 → 1 entre 300 m et 3 300 m
  const amp = 150 + k * 170 + r() * 70;
  return {
    type: r() < 0.15 + 0.25 * k ? "tremplin" : "bosse", bosses: r() < 0.3 + 0.5 * k ? 2 : 1,
    haut: amp, creux: amp * (0.7 + r() * 0.4),
    descente: lerp(1800, 1500, k) + r() * 300,
    montee: lerp(1000, 880, k) + r() * 150,
  };
}

/** Relief d'un niveau : des fourchettes fixes, et des tremplins selon la probabilité « tremplins ». */
function reliefNiveau(spec) {
  const R = spec.relief;
  return (m, r) => {
    if (m < 40 && !spec.essai) return { type: "bosse", haut: 140, creux: 120, descente: 1750, montee: 950 }; // départ toujours doux
    const t = r() < (R.tremplins || 0);
    return {
      type: t ? "tremplin" : "bosse", bosses: r() < (R.double || 0) ? 2 : 1,
      haut: entre(r, R.haut), creux: entre(r, R.creux),
      descente: entre(r, R.descente), montee: entre(r, R.montee),
    };
  };
}

/* ---------------- Terrain : points interpolés en cosinus ---------------- */
function creerTerrain({ relief, rand, finX = null, poissons, fishes, vmax, points = null, parcours = false }) {
  // points : terrain déjà construit (niveaux construits, outils/construire-niveaux.mjs) ; on ne l'étend pas.
  // parcours : relief « parcours » du sans fin (bosses régulières, voir SANS_FIN), étendu au fur et à mesure.
  const pts = points || (parcours ? [{ x: -1800, y: 420 }, { x: -900, y: 420 }, { x: 0, y: 420, sommet: true }] : [{ x: -1800, y: -60 }, { x: -900, y: 80 }, { x: 0, y: 150 }, { x: 1500, y: -110 }]);
  // état du relief « parcours » : altitude du parcours (milieu des bosses), tronçon en cours, bosses qui restent
  const PC = { base: 420 - SANS_FIN[0].amplitude[1], k: 0, reste: 0, pente: 0 };
  let cache = 0, fini = false;
  function seg(x) {
    let i = Math.min(cache, pts.length - 2);
    while (i > 0 && pts[i].x > x) i--;
    while (i < pts.length - 2 && pts[i + 1].x <= x) i++;
    cache = i;
    return i;
  }
  function h(x) {
    const i = seg(x), a = pts[i], b = pts[i + 1];
    const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
    return a.y + (b.y - a.y) * (1 - Math.cos(Math.PI * t)) / 2;
  }
  function pente(x) {
    const i = seg(x), a = pts[i], b = pts[i + 1], w = b.x - a.x;
    const t = Math.min(1, Math.max(0, (x - a.x) / w));
    return (b.y - a.y) * Math.PI * Math.sin(Math.PI * t) / (2 * w);
  }
  function courbure(x) {
    const i = seg(x), a = pts[i], b = pts[i + 1], w = b.x - a.x;
    const t = Math.min(1, Math.max(0, (x - a.x) / w));
    return (b.y - a.y) * Math.PI * Math.PI * Math.cos(Math.PI * t) / (2 * w * w);
  }
  // Hauteur du sol entre deux points (avant que le point suivant n'existe).
  const ySeg = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x))); return a.y + (b.y - a.y) * (1 - Math.cos(Math.PI * t)) / 2; };
  const P = poissons, fin = finX == null ? Infinity : finX - 250;
  const ajoute = (x, y, type) => { if (P && x > 400 && x < fin) fishes.push({ x, y, type, got: false, wob: rand() * 6 }); };
  const rangee = (a, b, x0, n) => { for (let k = 0; k < n; k++) { const x = x0 + k * 62; if (x < b.x - 30) ajoute(x, ySeg(a, b, x) + 22, "normal"); } };
  // Poissons d'une bosse : rangée au sol au début de la montée et dans la seconde moitié de la descente,
  // petit arc après le sommet, gros poissons tout là-haut.
  function semerBosse(T0, C, T1) {
    if (!P) return;
    if (rand() < P.sol * 0.7) rangee(T0, C, T0.x + (C.x - T0.x) * 0.08, 3 + Math.floor(rand() * 2));
    if (rand() < P.sol) rangee(C, T1, C.x + (T1.x - C.x) * (0.5 + rand() * 0.1), 4 + Math.floor(rand() * 3));
    if (rand() < P.air) { const x0 = C.x + 120 + rand() * 120, lift = 90 + rand() * 70; for (let k = 0; k < 3; k++) ajoute(x0 + k * 70, C.y + lift + (k === 1 ? 18 : 0), "normal"); }
    if (rand() < P.bleu) ajoute(C.x + 180 + rand() * 160, C.y + 210 + rand() * 90, "bleu");
    if (rand() < P.or) ajoute(C.x + 300 + rand() * 160, C.y + 400 + rand() * 120, "or");
  }
  // Poissons d'un tremplin : un arc le long du vol idéal au-dessus des petites bosses, un gros poisson au bout.
  function semerTremplin(T0, C, fin1, T1) {
    if (!P) return;
    if (rand() < P.sol * 0.7) rangee(T0, C, T0.x + (C.x - T0.x) * 0.08, 3 + Math.floor(rand() * 2));
    const vx = 0.85 * vmax, y0 = C.y + 70;
    let x = C.x + 140;
    for (let k = 0; x < fin1.x; k++, x += 120) {
      const t = (x - C.x) / vx, y = y0 - 0.5 * G * t * t;
      ajoute(x, y, k % 4 === 3 && rand() < P.bleu * 1.5 ? "bleu" : "normal");
    }
    if (rand() < P.or * 2) ajoute(C.x + (fin1.x - C.x) * 0.45, y0 + 260 + rand() * 120, "or");
    if (rand() < P.sol) rangee(fin1, T1, fin1.x + (T1.x - fin1.x) * 0.45, 4 + Math.floor(rand() * 2));
  }
  // Une bosse du relief « parcours » (comme outils/parcours.mjs) : un creux, puis une crête, demi-vagues de pente ≤ 1.
  function bosseParcours() {
    const T0 = pts[pts.length - 1], C = bossesSF(portionSF(T0.x));
    if (PC.reste <= 0) {   // nouveau tronçon : descente, puis replat ou remontée ; altitude bornée
      const [amin, amax] = C.altitude;
      const t = PC.base < amin ? C.remontee : PC.base > amax ? C.descente : PC.k % 2 === 0 ? C.descente : rand() < 0.5 ? C.replat : C.remontee;
      PC.k++; PC.reste = Math.round(entre(rand, [t[0], t[1]])); PC.pente = entre(rand, [t[2], t[3]]);
    }
    PC.reste--;
    const A = entre(rand, C.amplitude), w1 = entre(rand, C.demi), w2 = entre(rand, C.demi);
    const largeur = (w, y0, dy) => { let W = w; for (let it = 0; it < 6; it++) W = Math.max(w, Math.abs(y0 - (PC.base + PC.pente * W + dy)) * Math.PI / 2 + 2); return W; };
    const W1 = largeur(w1, T0.y, -A); PC.base += PC.pente * W1;
    const creux = { x: Math.round(T0.x + W1), y: Math.round(PC.base - A) };
    const W2 = largeur(w2, creux.y, A); PC.base += PC.pente * W2;
    const crete = { x: Math.round(creux.x + W2), y: Math.round(PC.base + A), sommet: true };
    pts.push(creux, crete);
    // poissons : une bosse = la crête d'avant, ce creux, cette crête
    if (P && pts.length >= 3) semerParcours(T0, creux, crete);
  }
  // Poissons d'une bosse « parcours » : rangée au sol dans la descente, petit arc au-dessus de la crête, gros poissons haut.
  function semerParcours(C0, T, C1) {
    if (rand() < P.sol) rangee(C0, T, C0.x + (T.x - C0.x) * 0.45, 4);
    if (rand() < P.air) { const x0 = C1.x - 60, lift = 110 + rand() * 60; for (let k = 0; k < 3; k++) ajoute(x0 + k * 70, C1.y + lift + (k === 1 ? 18 : 0), "normal"); }
    if (rand() < P.bleu) ajoute(C1.x + 120 + rand() * 160, C1.y + 230 + rand() * 90, "bleu");
    if (rand() < P.or) ajoute(C1.x + 250 + rand() * 160, C1.y + 420 + rand() * 120, "or");
  }
  function etendre(toX) {
    if (points) return;
    if (parcours) {
      while (pts[pts.length - 1].x < toX) bosseParcours();
      if (pts.length > 600) { pts.splice(0, 200); cache = 0; }
      return;
    }
    while (pts[pts.length - 1].x < toX) {
      const T0 = pts[pts.length - 1];
      if (finX != null && T0.x >= finX - 2200) {
        if (fini) break;
        // Arrivée : une dernière glissade presque plate jusqu'à l'igloo, puis du plat.
        const p1 = { x: Math.max(T0.x + 600, finX - 300), y: -40 };
        pts.push(p1, { x: finX + 8000, y: -110 });
        fini = true;
        continue;
      }
      const m = Math.max(0, T0.x / PX_PER_M);
      const r = relief(m, rand);
      if (r.type === "tremplin") {
        // grand sommet, petites bosses plus bas, longue descente
        const C = { x: T0.x + r.montee * 1.25, y: r.haut * 1.5, sommet: true };
        pts.push(C);
        let y = C.y * 0.25 - 30, last = C;
        for (let k = 0; k < (r.bosses || 1); k++) {
          const creux = { x: last.x + (k ? 320 : 420), y: y };
          const bosse = { x: creux.x + 300, y: y + 85 };
          pts.push(creux, bosse);
          last = bosse; y -= 70;
        }
        const T1 = { x: last.x + r.descente * 1.1, y: -r.creux };
        pts.push(T1);
        semerTremplin(T0, C, last, T1);
      } else {
        const C = { x: T0.x + r.montee, y: r.haut, sommet: true };
        const T1 = { x: C.x + r.descente, y: -r.creux };
        pts.push(C, T1);
        semerBosse(T0, C, T1);
      }
    }
    if (pts.length > 600) { pts.splice(0, 200); cache = 0; }
  }
  return { pts, h, pente, courbure, etendre, get fini() { return fini; } };
}

/* ---------------- Une partie ----------------
   creerPartie({ niveau, graine, fonte: false (démonstration), calcul, rejeu, on(type, données) })
   - calcul : partie de calcul (robots) : ni poissons, ni banquise, ni événements ;
   - rejeu : partie qui rejoue un parcours enregistré (pas de banquise, pas de rejeu du parcours parfait).
   Événements : poisson, decollage, pique, salto, saltoReussi, atterrissage, hautVol, eau, flaque, plouf, gagne.

   Banquise d'un niveau : elle suit le parcours du pingouin parfait (niveau.entrees, rejoué au départ)
   avec niveau.marge secondes de retard. Pour arriver au bout, il faut donc rester à moins de « marge »
   secondes du parcours parfait. Les poissons la font reculer.
   Sans fin (ou niveau sans parcours) : elle accélère avec le temps. */
function creerPartie(opts = {}) {
  const niveau = opts.niveau || null;
  // indulgence de ce niveau : celle de tous les niveaux, plus ses propres réglages (niveau.indulgence)
  const essai = opts.essai || null;
  const sansFin = !niveau && !essai;   // sans fin (et démonstration de la carte) : relief « parcours » et règles des niveaux
  const regles = !!niveau || sansFin;   // règles d'indulgence des niveaux (le terrain d'essai garde l'ancien réglage)
  const IND = niveau && niveau.indulgence ? { ...INDULGENCE, ...niveau.indulgence } : sansFin ? { ...INDULGENCE, ...SANS_FIN_IND } : INDULGENCE;
  const FLQ = niveau && niveau.flaque ? { ...FLAQUE, ...niveau.flaque } : FLAQUE;   // flaques de ce niveau (monde 4 : plus dures)
  const BONUS_P = regles && IND.bonusParfait != null ? IND.bonusParfait : 1;   // facteur du bonus de glisse parfaite
  const graine = opts.graine != null ? opts.graine : (niveau ? niveau.graine : Math.floor(Math.random() * 1e9));
  const rand = aleatoire(graine);
  const calcul = !!opts.calcul;
  const on = calcul ? () => {} : (opts.on || (() => {}));
  const fishes = [];
  const finX = niveau ? niveau.long * PX_PER_M : null;
  // Niveau construit : terrain et poissons calculés à l'avance.
  const construit = !!(niveau && niveau.points);
  if (construit && !calcul) for (const [x, y, type] of niveau.poissonsFixes || []) fishes.push({ x, y, type, got: false, wob: (x * 7) % 6 });
  const eaux = (niveau && niveau.eaux) || [];   // crevasses : [x début, x fin, niveau de l'eau]
  const zones = (niveau && niveau.zones) || [];   // objets sur la piste : [type, x début, x fin]
  // zoneEn(x) : l'objet au sol en x ; zoneEn(x, true) : la rafale en x (une rafale peut passer au-dessus d'un objet au sol ;
  // jusqu'en 0.33.0, la première zone trouvée seulement : une flaque sous une rafale ne faisait rien)
  const zoneEn = (x, air) => { for (const z of zones) if (x >= z[1] && x <= z[2] && z[0] !== "a" && z[0] !== "y" && z[0] !== "m" && (z[0] === "d" || z[0] === "f") === !!air) return z[0]; return null; };
  // sapin (monde 7) : la zone du sapin en x, ou null (il se touche en l'air comme au sol)
  const sapinEn = (x) => { for (const z of zones) if (z[0] === "a" && x >= z[1] && x <= z[2]) return z; return null; };
  // geyser (monde 8) : la zone du geyser en x, ou null (il agit au sol et dans son jet)
  const manchotsEn = (x) => { for (const z of zones) if (z[0] === "m" && x >= z[1] && x <= z[2]) return z; return null; };
  const geyserEn = (x) => { for (const z of zones) if (z[0] === "y" && x >= z[1] && x <= z[2]) return z; return null; };
  // sans fin : la vitesse maximale du monde de la portion, du début à la fin de la portion
  function vmaxSansFin(m) {
    const x = m * PX_PER_M, n = portionSF(x), a = n ? baliseX(n) : 0, b = baliseX(n + 1), v = bossesSF(n).vmax;
    return v[0] + (v[1] - v[0]) * Math.min(1, Math.max(0, (x - a) / (b - a)));
  }
  // Vitesse maximale : basse dans les premiers niveaux pour retomber dans la pente suivante.
  // Sans fin : 1 100 au départ, puis le maximum vers 1 500 m.
  // Terrain d'essai (opts.essai : relief et vmax choisis à la main, sans fin, sans banquise).
  // (niveau.vmax peut être [début, fin] : la vitesse maximale monte au fil du niveau, les sauts vont plus loin)
  const vmaxAt = essai ? () => essai.vmax : niveau && Array.isArray(niveau.vmax) ? (m) => niveau.vmax[0] + (niveau.vmax[1] - niveau.vmax[0]) * Math.min(1, Math.max(0, m / niveau.long)) : niveau ? () => niveau.vmax || MAX_SPEED : vmaxSansFin;
  let VMAX = vmaxAt(0);
  const terrain = creerTerrain({
    relief: essai ? reliefNiveau(essai) : niveau ? reliefNiveau(niveau) : reliefSansFin, rand, finX, fishes, vmax: niveau || essai ? VMAX : 1300, parcours: sansFin,
    poissons: calcul || construit ? null : niveau ? niveau.poissons : { sol: 0.75, air: 0.45, bleu: 0.3, or: 0.08 },
    points: construit ? niveau.points.map(([x, y]) => ({ x, y })) : null,
  });
  terrain.etendre(finX != null ? finX + 2000 : 5000);
  const total = fishes.reduce((s, f) => s + POISSONS[f.type].valeur, 0);
  // Parcours du pingouin parfait, rejoué une fois : position toutes les PAS_TRACE secondes.
  const parfait = niveau && niveau.entrees && !calcul && !opts.rejeu && opts.fonte !== false ? rejouer(niveau) : null;
  const trace = parfait && parfait.trace;
  const F = Object.assign({ v0: 400, acc: 10, max: 1500, ecart: 2500, debut: -1100 }, !trace && niveau ? { v0: 300, acc: 150, max: 1000, ecart: 3000, debut: -1500 } : null);

  // départ : en haut de la première colline ; niveau.vDepart (premiers niveaux) : élan plus doux, pour avoir le
  // temps de voir la première descente arriver
  const p = { x: 0, y: terrain.h(0), vx: niveau && niveau.vDepart != null ? niveau.vDepart : 380, vy: 0, ground: true, rot: 0, flip: 0, flipping: false, flipsAir: 0, air: 0, maxH: 0, sapin: null, geyser: null, roche: false, congere: false, manchots: null, toboggan: false };
  const g = {
    mode: niveau ? "niveau" : essai ? "essai" : "sansfin", niveau, graine, terrain, fishes, p, finX, total, trace,
    tempsParfait: parfait ? parfait.temps : null, eaux, zones, zoneEn,
    etat: "jeu",              // jeu → plouf (rattrapé) ou gagne (arrivé à l'igloo)
    fonte: opts.fonte !== false && !calcul && !opts.rejeu && !essai && !(niveau && niveau.sansBanquise),
    meltX: trace ? -RETARD_FONTE : F.debut, meltV: F.v0, recul: 0, time: 0, balises: 0, repit: 0, tBalise: 0,
    hold: false,
    fishCount: 0, score: 0, flips: 0, boums: 0, parfaits: 0, hautsVols: 0,
    get m() { return Math.floor(Math.max(0, p.x) / PX_PER_M); },
    /** Position du pingouin parfait au temps t (secondes). */
    parfaitX(t) {
      const T = trace, k = t / PAS_TRACE;
      if (!T || k <= 0) return 0;
      const i = Math.floor(k);
      if (i >= T.length - 1) { const n = T.length; return T[n - 1] + (T[n - 1] - T[n - 2]) / PAS_TRACE * (t - (n - 1) * PAS_TRACE); }
      return T[i] + (T[i + 1] - T[i]) * (k - i);
    },
    /** Avance (+) ou retard (−) sur le pingouin parfait, en secondes (niveaux seulement). */
    get avance() {
      if (!trace) return 0;
      let a = 0, b = g.time + 30;               // temps où le parfait était à la position du joueur
      for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (g.parfaitX(m) < p.x) a = m; else b = m; }
      return a - g.time;
    },
    /** En l'air : où le pingouin retombera s'il n'appuie pas ({ x, pente } du sol à cet endroit), ou null. */
    atterrissagePrevu() {
      if (p.ground) return null;
      let x = p.x, y = p.y, vx = p.vx, vy = p.vy;
      for (let k = 0; k < 120; k++) {
        vy -= G / 30;
        if (zones.length) { const zv = zoneEn(x, true); if (zv === "d") vx += VENT / 30; else if (zv === "f") vx = Math.max(250, vx - VENT / 30); }
        x += vx / 30; y += vy / 30;
        if (y <= terrain.h(x)) return { x, pente: terrain.pente(x), t: (k + 1) / 30 };   // t : dans combien de secondes
      }
      return null;
    },
    /** État complet de la partie (sans la banquise), pour les robots qui essaient plusieurs suites. */
    sauver() {
      const e = { p: { ...p }, got: fishes.map((f) => f.got) };
      for (const k of ETAT) e[k] = g[k];
      return e;
    },
    restaurer(e) {
      Object.assign(p, e.p);
      for (let i = 0; i < fishes.length; i++) fishes[i].got = !!e.got[i];
      for (const k of ETAT) g[k] = e[k];
    },
    /** Sans fin : repartir d'une balise (état sauvé au passage) ; la banquise repart loin derrière. */
    repartirBalise(e) {
      g.restaurer(e); g.etat = "jeu"; g.repit = BALISES.repit; g.tBalise = g.time;
      g.meltX = p.x - F.ecart - g.repit;
    },
    salto,
    step,
  };

  function salto() {
    if (g.etat !== "jeu" || p.ground || p.flipping || p.y - terrain.h(p.x) <= 45) return false;
    p.flipping = true; p.flip = 0;
    on("salto", {});
    return true;
  }

  function land() {
    const d = terrain.pente(p.x), len = Math.hypot(1, d), tx = 1 / len, ty = d / len;
    const v = Math.hypot(p.vx, p.vy) || 1;
    let s = p.vx * tx + p.vy * ty;
    const align = s / v;
    const haut = p.maxH;
    p.y = terrain.h(p.x); p.ground = true;
    let type;
    if (p.flipping) {                                    // retombé au milieu d'un salto
      s = Math.max(MIN_SPEED, s * 0.35);
      p.flipping = false; p.flip = 0;
      type = "tete"; g.boums++;
    } else if (align > (regles ? IND.parfait : 0.88) && ty < -0.05) {             // dans le sens de la descente (à 28° près)
      if (regles && IND.parfaitPlein) s = Math.max(s, v * IND.garde);   // jamais moins qu'un atterrissage raté
      // +12 %, jusqu'à +20 % après un long vol, +100 ; × bonusParfait du niveau (échelle d'essai 1-1 à 1-6)
      s += (s * (0.12 + 0.08 * Math.min(1, p.air / 1.5)) + 100) * BONUS_P;
      type = "parfait"; g.parfaits++;
    } else {
      // atterrissage ordinaire : on garde la vitesse le long de la pente (on perd seulement ce qui « tape »
      // dans la neige) ; « Boum » seulement pour un vrai choc (plus de 60° d'écart)
      type = align < 0.5 ? "boum" : "dur";
      if (type === "boum") g.boums++;
      if (regles) {
        const s0 = s;
        // gardeMontee (niveau.indulgence) : retomber dans une montée relance moins qu'ailleurs (sinon, presque
        // autant qu'une glisse parfaite : on avait l'impression de rebondir)
        s = Math.max(s, v * (d > 0.05 && IND.gardeMontee != null ? IND.gardeMontee : IND.garde));
        // sansGain (niveau.indulgence) : un rebond sur un sommet ne rapporte jamais plus que la vitesse vers l'avant
        // d'avant (sinon, tomber de haut sur un sommet plat donnait plus d'élan qu'une glisse parfaite)
        if (IND.sansGain && Math.abs(d) < 0.35 && terrain.courbure(p.x) < 0) s = Math.min(s, Math.max(s0, p.vx));
      }
      // au fond d'un creux (indulgence.creux) : pas une faute, on continue de glisser presque sans perte
      if (regles && IND.creux && type === "dur" && Math.abs(d) < 0.25 && terrain.courbure(p.x) > 0) s = Math.max(s, v * IND.creux);
    }
    const saltos = p.flipsAir;
    if (saltos > 0) s += 200 * saltos;
    // au-delà de la vitesse maximale (bonus) : jusqu'à SURVITESSE de plus, qui s'estompe ensuite
    // bosse d'élan (monde 4) : une glisse parfaite sur une descente dorée donne un gros élan en plus
    const bosseElan = type === "parfait" && zones.length && g.etat === "jeu" && zoneEn(p.x) === "o";
    if (bosseElan) s *= ELAN.gain;
    // toboggan des manchots (monde 9) : glisse parfaite dedans, Pingo file, puis s'envole plus haut au décollage suivant
    const toboggan = type === "parfait" && zones.length && g.etat === "jeu" && zoneEn(p.x) === "u";
    if (toboggan) s *= TOBOGGAN.gain;
    p.toboggan = toboggan;
    s = Math.min(VMAX + SURVITESSE * BONUS_P + (bosseElan ? ELAN.plus : toboggan ? TOBOGGAN.plus : 0), Math.max(MIN_SPEED, s));
    p.elan = !!(regles && IND.bonusParfait != null && type === "parfait");   // élan d'une glisse parfaite (voir step)
    p.vx = s * tx; p.vy = s * ty; p.flipsAir = 0;
    on("atterrissage", { type, saltos, haut, x: p.x, y: p.y });
    if (bosseElan) on("bosseElan", { x: p.x, vitesse: s });
    if (toboggan) on("toboggan", { x: p.x, vitesse: s });
    if (type !== "tete" && haut > 420 && g.etat === "jeu") {   // grand saut réussi
      g.hautsVols++;
      on("hautVol", { haut });
    }
  }

  function reculer(n) { if (trace) g.recul += n; else g.meltX -= n; }


  /** Sapin (monde 7) : dans ses branches (moins de SAPIN.h px au-dessus de la neige), « Boum », une fois par sapin. */
  function toucherSapin() {
    const za = sapinEn(p.x);
    if (!za || p.sapin === za[1] || p.y - terrain.h(p.x) > SAPIN.h) return;
    p.sapin = za[1];
    p.vx *= SAPIN.garde; p.vy = p.ground ? p.vy * SAPIN.garde : Math.min(p.vy * SAPIN.garde, 0);
    g.boums++;
    on("sapin", { x: za[1] + (za[2] - za[1]) / 2, vitesse: Math.hypot(p.vx, p.vy) });
  }

  /** Geyser (monde 8) : dans le jet pendant qu'il jaillit, Pingo est projeté vers le haut, une fois par geyser. */
  function toucherGeyser() {
    const zy = geyserEn(p.x);
    if (!zy || p.geyser === zy[1] || p.y - terrain.h(p.x) > GEYSER.h || !geyserActif(zy, g.time)) return;
    p.geyser = zy[1];
    if (p.ground) { p.ground = false; p.flipsAir = 0; p.air = 0; p.maxH = 0; p.y = terrain.h(p.x) + 1; }
    p.vy = Math.max(p.vy, GEYSER.vy); p.vx += GEYSER.vx;   // vers le haut, et un élan vers l'avant
    on("geyser", { x: zy[1] + (zy[2] - zy[1]) / 2, vitesse: Math.hypot(p.vx, p.vy) });
  }

  function step(dt) {
    g.time += dt;
    terrain.etendre(p.x + 5000);
    VMAX = vmaxAt(p.x / PX_PER_M);
    const enJeu = g.etat === "jeu";
    if (p.trempe > 0) p.trempe = Math.max(0, p.trempe - dt);
    const hold = enJeu && g.hold && !(p.trempe > 0);   // trempé (flaque) : l'appui ne compte plus
    const gr = G + (hold && !p.flipping ? (p.ground ? DIVE : PIQUE) : 0);
    // début d'un piqué (pour le son et l'attitude du pingouin)
    const pique = hold && !p.ground && !p.flipping;
    if (pique && !p.pique && enJeu) on("pique", {});
    p.pique = pique;
    // Crevasse remplie d'eau (niveaux construits) : on y perd sa vitesse, et on ne peut pas en décoller.
    const eau = eaux.length ? eaux.find((e) => p.x > e[0] && p.x < e[1] && p.y < e[2] + 2) : null;
    const dansEau = !!eau;
    if (dansEau && !p.dansEau) on("eau", { x: p.x, y: eau[2] });
    p.dansEau = dansEau;

    if (p.ground) {
      const d = terrain.pente(p.x), len = Math.hypot(1, d), tx = 1 / len, ty = d / len;
      let s = p.vx * tx + p.vy * ty;
      const avant = s;
      // la pente accélère ou freine ; indulgence.appuiMontee (niveaux « parcours ») : rester appuyé dans une
      // montée freine moins (part de la poussée DIVE gardée), pour qu'un joueur qui lâche un peu tard garde son élan
      let grSol = hold && ty > 0 && regles && IND.appuiMontee != null ? G + DIVE * IND.appuiMontee : gr;
      if (ty > 0 && regles && IND.monteeElan != null) grSol -= G * (1 - IND.monteeElan);   // la montée freine moins
      s += -grSol * ty * dt;
      // Frottement : à plat ventre (on appuie) on glisse mieux ; une fois arrivé, on freine fort.
      // Objets : plaque de glace (pas de frottement, poussée vers l'avant), poudreuse (elle freine).
      const z = enJeu && zones.length ? zoneEn(p.x) : null;
      if (z === "g") s += GLACE.pousse * dt;
      else s *= 1 - (!enJeu ? 0.9 : hold ? FROTTE_VENTRE : FROTTE) * dt;
      if (z === "p") s *= 1 - POUDRE * dt;
      if (z === "e" && !p.flaque && enJeu) { s *= FLQ.garde; p.trempe = FLQ.duree; on("flaque", { x: p.x, vitesse: s }); }
      p.flaque = z === "e";
      if (z === "c" && !p.congere && enJeu) { s *= CONGERE.garde; p.trempe = CONGERE.duree; on("congere", { x: p.x, vitesse: s }); }
      p.congere = z === "c";
      if (z === "k" && !p.roche && enJeu) { s *= ROCHE; g.boums++; on("roche", { x: p.x, vitesse: s }); }
      p.roche = z === "k";
      // manchots luge (monde 9) : une fois par file, si Pingo glisse sur eux
      if (enJeu && zones.length) {
        const zm = manchotsEn(p.x);
        if (zm && p.manchots !== zm[1] && Math.abs(p.x - manchotsX(zm, g.time)) < MANCHOTS.l) { p.manchots = zm[1]; s *= MANCHOTS.garde; g.boums++; on("manchots", { x: p.x, vitesse: s }); }
      }
      if ((z === "n" || z === "s" || z === "r") && p.obstacle !== z && enJeu) {
        if (z === "n") { s = Math.min(s * PONT.garde, PONT.max); p.trempe = PONT.duree; on("pont", { x: p.x, vitesse: s }); }
        else if (z === "s") { s *= PHOQUE; g.boums++; on("phoque", { x: p.x, vitesse: s }); }
        else { s *= BOULE; g.boums++; on("boule", { x: p.x, vitesse: s }); }
      }
      p.obstacle = z === "n" || z === "s" || z === "r" ? z : null;
      // Vitesse maximale souple : les pentes n'accélèrent pas au-delà, mais les bonus (glisse parfaite,
      // salto) la dépassent ; l'excès s'estompe peu à peu. Bien enchaîner fait donc aller plus vite.
      const lim = VMAX + (z === "g" ? GLACE.vmax : 0);
      if (s > lim) {
        const b = Math.min(s, Math.max(avant, lim));
        // garderDescente : dans une descente, l'élan est gardé (la pente n'ajoute rien au-delà, mais ne freine pas)
        // élan d'une glisse parfaite (bonusParfait) : en appuyant dans la descente, la pente accélère encore,
        // jusqu'à la vitesse maximale + SURVITESSE × bonusParfait
        if (p.elan && IND.elanDescente && hold && ty < -0.05) s = Math.min(s, lim + SURVITESSE * BONUS_P);
        else s = regles && IND.garderDescente && ty < -0.05 ? b : Math.max(lim, b - (b - lim) * ESTOMPE * dt);
      }
      s = Math.max(enJeu ? (regles ? IND.minSol : MIN_SPEED) : 0, s);
      if (dansEau) s = Math.min(s, VITESSE_EAU);
      p.vx = s * tx; p.vy = s * ty;
      // Décollage : au sommet d'une bosse, si la vitesse est trop forte pour suivre la courbe et qu'on n'appuie pas.
      const k = terrain.courbure(p.x) / Math.pow(1 + d * d, 1.5);
      const nx = p.x + p.vx * dt;
      if (k < 0 && s * s * -k > gr * tx && !hold && !dansEau) {
        p.ground = false; p.x = nx; p.y += p.vy * dt; p.flipsAir = 0; p.air = 0; p.maxH = 0;
        const tremplin = z === "t";
        if (tremplin) p.vy += TREMPLIN_VY;   // tremplin de glace : il envoie plus haut
        const tobo = p.toboggan && enJeu; p.toboggan = false;
        if (tobo) p.vy += TOBOGGAN.vy;   // au bout du toboggan des manchots (monde 9) : « Wouhou ! »
        on("decollage", { vitesse: s, tremplin, toboggan: tobo });
      } else {
        p.x = nx; p.y = terrain.h(p.x);
      }
      p.rot = Math.atan(d);
    } else {
      p.vy -= gr * dt;
      const lim = VMAX;
      p.vx *= 1 - 0.01 * dt;
      if (zones.length && enJeu) { const zv = zoneEn(p.x, true); if (zv === "d") p.vx += VENT * dt; else if (zv === "f") p.vx = Math.max(250, p.vx - VENT * dt); }
      p.flaque = false; p.obstacle = null; p.congere = false; p.roche = false;
      if (p.vx > lim) p.vx -= (p.vx - lim) * ESTOMPE * 0.5 * dt;
      if (dansEau) { const v = Math.hypot(p.vx, p.vy); if (v > VITESSE_EAU) { p.vx *= VITESSE_EAU / v; p.vy *= VITESSE_EAU / v; } }
      p.x += p.vx * dt; p.y += p.vy * dt; p.air += dt;
      p.maxH = Math.max(p.maxH, p.y - terrain.h(p.x));
      // attitude : suit la trajectoire ; en piqué, le bec bascule nettement vers le bas
      const target = p.pique ? Math.min(Math.atan2(p.vy, p.vx), 0) * 0.95 - 0.45 : Math.atan2(p.vy, p.vx) * 0.6;
      p.rot += (target - p.rot) * Math.min(1, dt * 5);
      if (p.flipping) {
        p.flip += dt * Math.PI * 2 / 0.55;
        if (p.flip >= Math.PI * 2) { p.flip = 0; p.flipping = false; p.flipsAir++; g.flips++; on("saltoReussi", { n: p.flipsAir }); }
      }
      if (p.y <= terrain.h(p.x)) land();
    }
    if (enJeu && zones.length) { toucherSapin(); toucherGeyser(); }
    if (!enJeu) return;
    if (calcul) { if (finX != null && p.x >= finX) g.etat = "gagne"; return; }

    if (trace && g.fonte) {
      // Banquise d'un niveau : le pingouin parfait, avec « marge » secondes de retard.
      g.meltX = Math.max(g.parfaitX(g.time - niveau.marge) - RETARD_FONTE - g.recul, p.x - 3000);
      if (g.meltX >= p.x - 12) { g.etat = "plouf"; on("plouf", {}); return; }
    } else if (g.fonte) {
      // Sans fin : elle avance de plus en plus vite, mais ne reste jamais trop loin ; chaque balise la fait reculer
      if (g.mode === "sansfin") while (p.x >= baliseX(g.balises + 1)) {
        g.balises++; g.repit = BALISES.repit; g.tBalise = g.time; g.meltX = Math.min(g.meltX, p.x - F.ecart - g.repit);
        on("balise", { n: g.balises });
      }
      g.repit = Math.max(0, g.repit - BALISES.fond * dt);
      const plus = g.balises * BALISES.plusVite;
      // sans fin (0.40.0) : vitesse de croisière de la banquise = BALISES.vitesse × la vitesse maximale de la portion
      const croisiere = g.mode === "sansfin" ? BALISES.vitesse * VMAX : F.max;
      g.meltV = Math.min(croisiere + plus, F.v0 + (g.time - g.tBalise) * F.acc * (g.mode === "sansfin" ? BALISES.acc : 1) + plus);
      g.meltX = Math.max(g.meltX + g.meltV * dt, p.x - F.ecart - g.repit);
      if (g.meltX >= p.x - 12) { g.etat = "plouf"; on("plouf", {}); return; }
    } else if (p.x - g.meltX < 300) g.meltX = p.x - 1600;

    // Poissons
    for (const f of fishes) {
      if (f.got || Math.abs(f.x - p.x) > 80) continue;
      const P = POISSONS[f.type];
      if (Math.hypot(f.x - p.x, f.y - (p.y + 18)) < P.rayon) {
        f.got = true; g.fishCount++; g.score += P.valeur; reculer(P.recul);
        on("poisson", { f, valeur: P.valeur });
      }
    }
    if (!niveau && fishes.length > 300) {
      const garde = fishes.filter((f) => f.x > p.x - 1500);
      fishes.length = 0; fishes.push(...garde);
    }

    if (finX != null && p.x >= finX) { g.etat = "gagne"; on("gagne", {}); }
  }

  return g;
}

/* ---------------- Parcours parfait ----------------
   niveau.entrees : appuis du pingouin parfait, un bit par tranche de 0,05 s, en hexadécimal (4 tranches
   par caractère). Calculés par outils/construire-niveaux.mjs (niveaux-construits.js) et rejoués ici. */
function decoder(hex) {
  const bits = [];
  for (const c of hex) { const v = parseInt(c, 16); for (let k = 3; k >= 0; k--) bits.push((v >> k) & 1); }
  return bits;
}
function encoder(bits) {
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) { let v = 0; for (let k = 0; k < 4; k++) v = v * 2 + (bits[i + k] ? 1 : 0); hex += v.toString(16); }
  return hex;
}
/** Rejoue les appuis enregistrés : { trace (positions toutes les 0,25 s), temps, etat, boums, parfaits }. */
function rejouer(niveau, entrees = niveau.entrees) {
  const bits = decoder(entrees);
  const g = creerPartie({ niveau, rejeu: true });
  const parTranche = Math.round(PAS_ENTREE / SOUS_PAS), parTrace = Math.round(PAS_TRACE / SOUS_PAS);
  const trace = [0];
  let n = 0;
  for (let i = 0; g.etat === "jeu" && i < bits.length + 1200; i++) {
    g.hold = !!bits[i];                       // après la fin des appuis : on ne touche plus à rien
    for (let k = 0; k < parTranche && g.etat === "jeu"; k++) { g.step(SOUS_PAS); if (++n % parTrace === 0) trace.push(Math.round(g.p.x)); }
  }
  trace.push(Math.round(g.p.x + 300), Math.round(g.p.x + 600));   // un peu au-delà de l'arrivée
  return { trace, temps: g.time, etat: g.etat, boums: g.boums, parfaits: g.parfaits, score: g.score };
}

/* ---------------- Mondes et niveaux ----------------
   Les 60 niveaux de l'aventure sont construits à l'avance par outils/construire-niveaux.mjs, selon les plans
   d'outils/plans-niveaux.mjs (relief calculé pour la vitesse du pingouin parfait, sauts dont la bosse cible
   est posée là où il retombe), et enregistrés dans niveaux-construits.js : relief, poissons, crevasses,
   appuis du pingouin parfait et marge. Ici : les noms des mondes, les aides et les fiches « Nouveau ! ». */
const MONDES = [
  { id: 1, nom: "La Banquise", ciel: 0, texte: "Prends le rythme : appuie dans les descentes, lâche avant les bosses." },
  { id: 2, nom: "Le Fjord du Couchant", ciel: 1, texte: "De grandes descentes : survole 4 ou 5 bosses d'un coup !" },
  { id: 3, nom: "La Nuit Polaire", ciel: 2, texte: "Sous l'aurore : flaques d'eau au fond des creux et rafales de vent. Vise juste !" },
  { id: 4, nom: "Le Grand Glacier", ciel: 3, texte: "À l'aube : retombe en glisse parfaite sur les bosses dorées pour prendre de l'élan, sinon la banquise te rattrape !" },
  { id: 5, nom: "L'Archipel", ciel: 4, texte: "Sous le soleil de minuit : survole les ponts de neige fragiles et les phoques qui font la sieste !" },
  { id: 6, nom: "Les Hauts Sommets", ciel: 5, texte: "Là-haut, le brouillard cache la piste et les boules de neige dévalent les pentes : garde le rythme !" },
  { id: 7, nom: "La Forêt Boréale", ciel: 6, texte: "Sous la neige qui tombe, des sapins se dressent sur les bosses et des congères dorment au fond des creux : vole haut !" },
  { id: 8, nom: "La Terre des Geysers", ciel: 7, texte: "Dans la vallée qui fume, les geysers jaillissent toutes les 3 secondes : passe au bon moment pour t'envoler, et évite les roches noires !" },
  { id: 9, nom: "La Banquise des Empereurs", ciel: 8, texte: "Chez les manchots empereurs, attention aux manchots qui font de la luge au fond des creux, et profite de leurs toboggans de glace !" },
  { id: 10, nom: "La Route du Pôle", ciel: 9, texte: "Sous les aurores, la dernière route jusqu'au pôle Nord : tout ce que tu as appris, réuni. Bonne glisse !" },
];
const NIVEAUX_PAR_MONDE = 10;
/** Aides et nouveautés de certains niveaux. */
const EXTRAS = {
  "1-1": { tuto: true, sansBanquise: true }, "1-2": { nouveau: "banquise" }, "1-3": { nouveau: "bleu" },   // plus d'aides « Appuie ! / Lâche ! » ni « salto » (12/12)
  "1-4": { nouveau: "defi" }, "1-5": { nouveau: "or" }, "2-1": { nouveau: ["descentes", "glace"] },   // crevasses retirées du monde 2 (16/12), peut-être au monde 3
  "2-4": { nouveau: "tremplin" }, "2-6": { nouveau: "poudre" },   // objets sur la piste (0.31.0)
  "3-2": { nouveau: "flaque" }, "3-4": { nouveau: "ventDos" }, "3-6": { nouveau: "ventFace" },   // monde 3 (0.33.0)
  "4-1": { nouveau: "bosseElan" }, "4-2": { nouveau: "grandeFlaque" },   // monde 4 (0.34.0)
  "5-2": { nouveau: "pont" }, "5-5": { nouveau: "phoque" },   // monde 5 (0.35.0)
  "6-2": { nouveau: "brouillard" }, "6-5": { nouveau: "boule" },   // monde 6 (0.37.0)
  "7-2": { nouveau: "sapin" }, "7-5": { nouveau: "congere" },   // monde 7 (0.39.0)
  "8-2": { nouveau: "geyser" }, "8-5": { nouveau: "roche" },   // monde 8 (0.41.0)
  "9-2": { nouveau: "manchots" }, "9-5": { nouveau: "toboggan" },   // monde 9 (0.43.0)
};

/** Niveaux construits (niveaux-construits.js, outils/construire-niveaux.mjs). */
const CONSTRUITS = (typeof module !== "undefined" && module.exports)
  ? (() => { try { return require("./niveaux-construits.js"); } catch (e) { return {}; } })()
  : (racine.PINGO_CONSTRUITS || {});
/** Un niveau construit prêt à jouer ; marge : retard de la banquise (s), sinon celui du plan. */
function niveauConstruit(id, marge) {
  const N = CONSTRUITS[id];
  if (!N) return null;
  return { ...N, entrees: N.e, marge: marge || N.marge, monde: 0, numero: 0, poissons: {} };
}
/** Le niveau i du monde (aventure). */
function niveau(monde, i) {
  const M = MONDES[monde - 1];
  if (!M || i < 1 || i > NIVEAUX_PAR_MONDE) return null;
  const id = `${monde}-${i}`;
  const spec = niveauConstruit(id);
  if (!spec) return null;
  return Object.assign(spec, EXTRAS[id] || {}, { id, monde, numero: i, ciel: M.ciel });
}

/* ---------------- Constructeur de bosses (terrain d'essai) ----------------
   Le joueur dessine les premières bosses : un départ (le pingouin part du plateau de cette petite bosse),
   puis des bosses { montee, haut, plateau, descente, creux } enchaînées de creux en creux. Le tracé est
   ensuite répété 3 fois, puis l'arrivée. Pas de banquise. */
const EDITEUR = {
  vmax: 1000,
  depart: { haut: 70, plateau: 300, descente: 480, creux: 60 },
  bosses: [
    { montee: 420, haut: 70, plateau: 220, descente: 480, creux: 60 },
    { montee: 420, haut: 80, plateau: 220, descente: 500, creux: 70 },
    { montee: 450, haut: 110, plateau: 160, descente: 900, creux: 120 },
    { montee: 450, haut: 80, plateau: 220, descente: 520, creux: 60 },
  ],
};
/** Les points du tracé (départ et bosses, une seule fois) : [{ x, y, role, i }] (role : depart, sommet, creux). */
function pointsEditeur(r) {
  const d = r.depart, L = [];
  L.push({ x: -1800, y: -40 }, { x: -900, y: Math.round(d.haut * 0.4) });
  L.push({ x: -d.plateau / 2, y: d.haut, role: "depart" }, { x: d.plateau / 2, y: d.haut });
  let x = d.plateau / 2 + d.descente;
  L.push({ x, y: -d.creux, role: "creux", i: -1 });
  r.bosses.forEach((b, i) => {
    L.push({ x: x + b.montee, y: b.haut, role: "sommet", i });
    if (b.plateau > 0) L.push({ x: x + b.montee + b.plateau, y: b.haut });
    x += b.montee + b.plateau + b.descente;
    L.push({ x, y: -b.creux, role: "creux", i });
  });
  return L;
}
/** Un niveau jouable à partir du tracé : répété 3 fois, poissons dans les descentes, igloo au bout. */
function niveauEditeur(r) {
  const pts = pointsEditeur(r).map((q) => [Math.round(q.x), Math.round(q.y)]);
  const poissons = [];
  let x = pts[pts.length - 1][0];
  for (let tour = 0; tour < 3; tour++) {
    for (const b of r.bosses) {
      const c1 = x + b.montee, c2 = c1 + b.plateau, t = c2 + b.descente;
      pts.push([Math.round(c1), b.haut]);
      if (b.plateau > 0) pts.push([Math.round(c2), b.haut]);
      pts.push([Math.round(t), -b.creux]);
      for (let k = 0; k < 4; k++) { const xf = c2 + b.descente * 0.5 + k * 60; poissons.push([Math.round(xf), Math.round(-b.creux + (b.haut + b.creux) * (1 + Math.cos(Math.PI * (xf - c2) / b.descente)) / 2 + 22), "normal"]); }
      x = t;
    }
  }
  const long = Math.ceil((x + 800) / PX_PER_M / 50) * 50;
  pts.push([Math.round(long * PX_PER_M - 300), -40], [Math.round(long * PX_PER_M + 8000), -110]);
  return { id: "editeur", nom: "Mes bosses", long, vmax: r.vmax, points: pts, poissonsFixes: poissons, eaux: [],
    sansBanquise: true, marge: 99, graine: 1, ciel: 0, monde: 0, numero: 0, poissons: {} };
}

/* ---------------- Terrain d'essai ----------------
   Pour régler le relief en jouant : hauteur des bosses, longueur des montées et des descentes, vitesse
   maximale, part de tremplins. Chaque valeur varie de ± 10 % d'une bosse à l'autre. */
const ESSAIS = {
  actuel: { hauteur: 175, montee: 1000, descente: 1800, vmax: 1400, tremplins: 30 },
  rapproche: { hauteur: 200, montee: 550, descente: 700, vmax: 1500, tremplins: 0 },
  russes: { hauteur: 300, montee: 600, descente: 750, vmax: 1900, tremplins: 20 },
};
function creerEssai(r) {
  const f = (v) => [v * 0.9, v * 1.1];
  return {
    essai: true, vmax: r.vmax,
    relief: { haut: f(r.hauteur), creux: f(r.hauteur * 0.85), montee: f(r.montee), descente: f(r.descente), tremplins: r.tremplins / 100, double: 0.5 },
  };
}

/** Étoiles d'un niveau terminé : 1 à l'arrivée, 2 avec 30 % des poissons (en valeur), 3 avec 60 %.
 *  Défi de Plume (à partir du 1-4, defi = true ou false) : 1 à l'arrivée, +1 avec 30 % des poissons,
 *  +1 en arrivant avant Plume. */
const SEUILS = [0.3, 0.6];
function etoiles(score, total, defi) {
  if (defi != null) return 1 + (!total || score >= Math.ceil(total * SEUILS[0]) ? 1 : 0) + (defi ? 1 : 0);
  if (!total) return 3;
  return 1 + SEUILS.filter((s) => score >= Math.ceil(total * s)).length;
}

const Pingo = {
  PX_PER_M, G, DIVE, MIN_SPEED, INDULGENCE, MAX_SPEED, POISSONS, MONDES, NIVEAUX_PAR_MONDE, SEUILS,
  PAS_ENTREE, PAS_TRACE, SOUS_PAS, EXTRAS, VENT, FLAQUE, ELAN, PONT, PHOQUE, BOULE, SAPIN, CONGERE, GEYSER, ROCHE, geyserActif, MANCHOTS, TOBOGGAN, manchotsX, BALISES, baliseX,
  aleatoire, creerPartie, niveau, etoiles, rejouer, encoder, decoder, essai: creerEssai, ESSAIS, niveauConstruit, EDITEUR, pointsEditeur, niveauEditeur,
};
if (typeof module !== "undefined" && module.exports) module.exports = Pingo;
else racine.Pingo = Pingo;
})(typeof window !== "undefined" ? window : globalThis);
