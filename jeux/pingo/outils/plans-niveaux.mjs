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
// rebondir). Essai (0.21.0) : −10 % par niveau, 87 % au 1-1 … 51 % au 1-6 ; le propriétaire a choisi celui du 1-5 :
// 57 % partout (0.22.0).
const GRAINES = { "1-1": 1549, "1-2": 1614, "1-3": 1749, "1-4": 3247, "1-5": 1774, "1-6": 1916, "1-7": 1812, "1-8": 1912, "1-9": 1949, "1-10": 2147 };
const IND = { garde: 0.9, gardeMontee: 0.571, appuiMontee: 0.3, creux: 0.95, parfaitPlein: true, garderDescente: true, monteeElan: 0.6, sansGain: true, bonusParfait: 1.27 };
// Monde 1 entier en relief « parcours » (12/12, demande du propriétaire : « respecte bien la régularité des bosses
// pour avoir un maximum de chemin parfait ») : bosses presque identiques (hauteur ± 5, demi-largeur ± 15), tronçons
// réguliers, un peu plus hautes, larges, longues et rapides d'un niveau à l'autre. Graines choisies pour les joueurs
// imparfaits (eventail.mjs). 1-1 à 1-3 : départ doux et Plume monitrice ; ensuite, son défi (defi : vitesse de Plume
// en difficulté « Médium », qui rejoue le parcours parfait, × 0,92 au 1-4 jusqu'à × 0,98 au 1-10 ; voir DIFFICULTES
// dans index.html). marge (0.25.0) : la banquise suit le parcours parfait, 10 s derrière au 1-2 jusqu'à 6 s au 1-10.
const TRONCONS = { descente: [3, 4, -0.27, -0.23], replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1] };
const PREMIERS = {
  "1-1": { moniteur: true, long: 2400, vmax: [1500, 1700], marge: 9, ...SANS_SAUT, poissons: { bleu: 0.3, or: 0 }, vDepart: 150,
    parcours: { graine: GRAINES["1-1"], plateau: 450, amplitude: [115, 125], demi: [460, 490], ...TRONCONS }, indulgence: IND },
  "1-2": { moniteur: true, long: 2600, vmax: [1500, 1750], marge: 10, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.1 }, vDepart: 150,
    parcours: { graine: GRAINES["1-2"], plateau: 450, amplitude: [124, 134], demi: [460, 490], ...TRONCONS }, indulgence: IND },
  "1-3": { moniteur: true, long: 2750, vmax: [1550, 1800], marge: 9.5, ...SANS_SAUT, poissons: { bleu: 0.4, or: 0.15 }, vDepart: 150,
    parcours: { graine: GRAINES["1-3"], plateau: 450, amplitude: [128, 138], demi: [470, 500], ...TRONCONS }, indulgence: IND },
  "1-4": { defi: 0.92, long: 2900, vmax: [1600, 1800], marge: 9, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.1 },
    parcours: { graine: GRAINES["1-4"], amplitude: [130, 140], demi: [470, 500], ...TRONCONS }, indulgence: IND },
  "1-5": { defi: 0.93, long: 3000, vmax: [1650, 1850], marge: 8.5, ...SANS_SAUT, poissons: { bleu: 0.35, or: 0.12 },
    parcours: { graine: GRAINES["1-5"], amplitude: [133, 143], demi: [480, 510], ...TRONCONS }, indulgence: IND },
  "1-6": { defi: 0.94, long: 3100, vmax: [1700, 1900], marge: 8, ...SANS_SAUT, poissons: { bleu: 0.38, or: 0.12 },
    parcours: { graine: GRAINES["1-6"], amplitude: [138, 148], demi: [480, 510], ...TRONCONS }, indulgence: IND },
  "1-7": { defi: 0.95, long: 3200, vmax: [1700, 1950], marge: 7.5, ...SANS_SAUT, poissons: { bleu: 0.4, or: 0.13 },
    parcours: { graine: GRAINES["1-7"], amplitude: [142, 152], demi: [490, 520], ...TRONCONS }, indulgence: IND },
  "1-8": { defi: 0.96, long: 3300, vmax: [1750, 1950], marge: 7, ...SANS_SAUT, poissons: { bleu: 0.4, or: 0.14 },
    parcours: { graine: GRAINES["1-8"], amplitude: [146, 156], demi: [490, 520], ...TRONCONS }, indulgence: IND },
  "1-9": { defi: 0.97, long: 3400, vmax: [1750, 2000], marge: 6.5, ...SANS_SAUT, poissons: { bleu: 0.42, or: 0.15 },
    parcours: { graine: GRAINES["1-9"], amplitude: [150, 160], demi: [500, 530], ...TRONCONS }, indulgence: IND },
  "1-10": { defi: 0.98, long: 3500, vmax: [1800, 2000], marge: 6, ...SANS_SAUT, poissons: { bleu: 0.45, or: 0.15 },
    parcours: { graine: GRAINES["1-10"], amplitude: [152, 162], demi: [500, 530], ...TRONCONS }, indulgence: IND },
};
// Monde 2 (0.30.0, choix A du propriétaire après la 0.29.0 : « les bosses ne sont pas régulières comme dans le
// niveau 1 où on avait du plaisir à glisser […] les vitesses de saut sont aléatoires ») : relief « parcours » comme le
// monde 1, mêmes bosses régulières un peu plus grandes, mais de grandes descentes (4-5 bosses au 2-1 → 5-6 au 2-10,
// pentes -0,25 à -0,32 : plus raides, les joueurs un peu en retard ratent leurs atterrissages) qu'on survole d'un coup ; vitesse plafonnée stable. Altitude libre vers le bas (les grandes
// descentes s'enchaînent). Plume (défi) et banquise : le parcours parfait propre, comme au monde 1. marge : écart du
// bon joueur sur ce parcours, plus un peu (MARGES2). Graines choisies pour les joueurs imparfaits (eventail.mjs).
// (Monde 2 « crescendo » de 0.28.0 et 0.29.0 : outils/crescendo.mjs, plus utilisé.)
const GRAINES2 = { "2-1": 2102, "2-2": 2218, "2-3": 2310, "2-4": 2435, "2-5": 2515, "2-6": 2629, "2-7": 2708, "2-8": 2885, "2-9": 2926, "2-10": 3008 };
const MARGES2 = { "2-1": 6.4, "2-2": 5.9, "2-3": 4.6, "2-4": 4.4, "2-5": 4.6, "2-6": 4.3, "2-7": 4.6, "2-8": 6, "2-9": 5.6, "2-10": 3.5 };
// Noms, décors et objets sur la piste (0.31.0, pistes A et B validées sur maquette) : chaque niveau a son nom, affiché au
// départ, et son paysage au loin (decor, dessiné par index.html) ; les objets arrivent un par un (plaque de glace au 2-1,
// tremplin de glace au 2-4, poudreuse au 2-6), puis se mélangent (outils/objets.mjs).
const IDENTITES2 = {
  "2-1": { nom: "L'Entrée du Fjord", decor: "fjord", objets: { glace: 2 } },
  "2-2": { nom: "Le Phare", decor: "phare", objets: { glace: 3 } },
  "2-3": { nom: "Les Barques des Pêcheurs", decor: "barques", objets: { glace: 4 } },
  "2-4": { nom: "Le Glacier Bleu", decor: "glacier", objets: { tremplin: 2 } },
  "2-5": { nom: "La Cascade Gelée", decor: "cascade", objets: { tremplin: 2, glace: 2 } },
  "2-6": { nom: "La Baie des Phoques", decor: "phoques", objets: { poudre: 2 } },
  "2-7": { nom: "Les Grands Sapins", decor: "sapins", objets: { poudre: 2, glace: 2 } },
  "2-8": { nom: "Le Pont de Glace", decor: "pont", objets: { tremplin: 2, poudre: 2 } },
  "2-9": { nom: "Le Brouillard du Soir", decor: "brouillard", objets: { tremplin: 1, poudre: 2, glace: 2 } },
  "2-10": { nom: "Le Village des Pingouins", decor: "village", objets: { tremplin: 2, poudre: 2, glace: 3 } },
};
// Monde 1 (0.32.0, maquette validée) : un nom et un décor lointain par niveau, sous le ciel bleu de jour ; pas d'objets
// (on y apprend la glisse).
const IDENTITES1 = {
  "1-1": { nom: "La Petite Plage", decor: "plage" },
  "1-2": { nom: "Les Icebergs", decor: "icebergs" },
  "1-3": { nom: "La Colonie", decor: "colonie" },
  "1-4": { nom: "Le Camp des Explorateurs", decor: "camp" },
  "1-5": { nom: "Le Brise-Glace", decor: "brisglace" },
  "1-6": { nom: "Les Morses", decor: "morses" },
  "1-7": { nom: "La Station Météo", decor: "meteo" },
  "1-8": { nom: "Les Ours Blancs", decor: "ours" },
  "1-9": { nom: "Les Montagnes Blanches", decor: "montagnes" },
  "1-10": { nom: "La Fête de la Banquise", decor: "fete" },
};
for (const [id, identite] of Object.entries(IDENTITES1)) Object.assign(PREMIERS[id], identite);
const r1 = (v) => Math.round(v), r2 = (v) => Math.round(v * 100) / 100;
for (let i = 1; i <= 10; i++) {
  const id = `2-${i}`, t = (i - 1) / 9;
  PREMIERS[id] = { defi: r2(0.95 + 0.04 * t), long: r1(3000 + 700 * t), vmax: [r1(1900 + 100 * t), r1(2050 + 100 * t)], marge: MARGES2[id],
    ...SANS_SAUT, poissons: { bleu: 0.45, or: r2(0.15 + 0.05 * t) },
    parcours: { graine: GRAINES2[id], amplitude: [r1(158 + 12 * t), r1(166 + 12 * t)], demi: [r1(510 + 20 * t), r1(530 + 20 * t)],
      descente: [i <= 4 ? 4 : 5, i <= 4 ? 5 : 6, r2(-0.29 - 0.03 * t), r2(-0.25 - 0.02 * t)], replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1],
      altitude: [-8000, 500] }, indulgence: IND, ...IDENTITES2[id] };
}
// Monde 3 (0.33.0, maquette validée) : « La Nuit Polaire », même relief « parcours » que le monde 2 (bosses régulières,
// grandes descentes), un peu plus grand et plus rapide ; plus de crevasses (sauts calculés jusqu'en 0.32.0). Nom et décor
// de nuit par niveau ; objets du monde 2, puis les nouveautés : flaques d'eau (3-2, au fond des creux où retombe un saut
// trop court : double punition), rafale dans le dos (3-4), rafale de face (3-6) ; tout se mélange jusqu'au 3-10.
const GRAINES3 = { "3-1": 3535, "3-2": 3495, "3-3": 3511, "3-4": 3618, "3-5": 3704, "3-6": 3797, "3-7": 4114, "3-8": 3990, "3-9": 4083, "3-10": 4036 };
const MARGES3 = { "3-1": 5, "3-2": 5, "3-3": 4.8, "3-4": 4.6, "3-5": 4.5, "3-6": 4.4, "3-7": 4.3, "3-8": 4.2, "3-9": 4.1, "3-10": 4 };
const IDENTITES3 = {
  "3-1": { nom: "La Nuit Tombe", decor: "lune", objets: { tremplin: 1, poudre: 1, glace: 2 } },
  "3-2": { nom: "Les Aurores", decor: "aurores", objets: { flaque: 3 } },
  "3-3": { nom: "La Baie Gelée", decor: "baie", objets: { flaque: 2, tremplin: 1, glace: 2 } },
  "3-4": { nom: "Le Vent du Nord", decor: "ventnord", objets: { ventDos: 2 } },
  "3-5": { nom: "Les Étoiles Filantes", decor: "filantes", objets: { ventDos: 2, flaque: 2, glace: 1 } },
  "3-6": { nom: "L'Observatoire", decor: "observatoire", objets: { ventFace: 2 } },
  "3-7": { nom: "Les Renards Polaires", decor: "renards", objets: { ventFace: 2, flaque: 2, poudre: 1 } },
  "3-8": { nom: "Les Harfangs", decor: "harfangs", objets: { ventDos: 1, ventFace: 2, flaque: 2 } },
  "3-9": { nom: "La Tempête de Neige", decor: "tempete", objets: { ventDos: 1, ventFace: 1, flaque: 2, tremplin: 1, poudre: 1, glace: 1 } },
  "3-10": { nom: "La Fête des Lanternes", decor: "lanternes", objets: { ventDos: 2, ventFace: 1, flaque: 3, tremplin: 1, poudre: 1, glace: 2 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `3-${i}`, t = (i - 1) / 9;
  PREMIERS[id] = { defi: r2(0.96 + 0.03 * t), long: r1(3200 + 600 * t), vmax: [r1(2050 + 100 * t), r1(2200 + 100 * t)], marge: MARGES3[id],
    ...SANS_SAUT, poissons: { bleu: 0.5, or: r2(0.18 + 0.04 * t) },
    parcours: { graine: GRAINES3[id], amplitude: [r1(172 + 8 * t), r1(180 + 8 * t)], demi: [r1(540 + 15 * t), r1(560 + 15 * t)],
      descente: [5, 6, r2(-0.32), r2(-0.27)], replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1],
      altitude: [-8000, 500] }, indulgence: IND, ...IDENTITES3[id] };
}
// Monde 4 (0.34.0, maquette validée) : « Le Grand Glacier », à l'aube. Plus dur : des bosses d'élan (descentes dorées, à
// prendre en glisse parfaite) que suit la banquise, avec une marge plus courte (3 → 2,5 s) ; flaques plus larges et plus
// dures (vitesse × 0,3, 1,5 s sans appui) ; rafales et objets des mondes 2 et 3 mélangés.
const GRAINES4 = { "4-1": 5095, "4-2": 5111, "4-3": 5267, "4-4": 5395, "4-5": 5320, "4-6": 5504, "4-7": 5506, "4-8": 5466, "4-9": 5405, "4-10": 5463 };
const MARGES4 = { "4-1": 3, "4-2": 3, "4-3": 2.9, "4-4": 2.8, "4-5": 2.8, "4-6": 2.7, "4-7": 2.6, "4-8": 2.6, "4-9": 2.5, "4-10": 2.5 };
const IDENTITES4 = {
  "4-1": { nom: "L'Aube Rose", decor: "aube", objets: { elan: 3 } },
  "4-2": { nom: "Les Séracs", decor: "seracs", objets: { elan: 3, flaque: 3 } },
  "4-3": { nom: "Le Lac Gelé", decor: "lac", objets: { elan: 3, flaque: 2, tremplin: 1, glace: 1 } },
  "4-4": { nom: "Les Narvals", decor: "narvals", objets: { elan: 4, ventDos: 1, flaque: 2 } },
  "4-5": { nom: "Les Grottes de Glace", decor: "grottes", objets: { elan: 4, ventFace: 1, flaque: 3, poudre: 1 } },
  "4-6": { nom: "Le Col du Vent", decor: "col", objets: { elan: 4, ventDos: 1, ventFace: 1, flaque: 2 } },
  "4-7": { nom: "Les Bœufs Musqués", decor: "boeufs", objets: { elan: 4, flaque: 3, tremplin: 1, glace: 1 } },
  "4-8": { nom: "Le Glacier Suspendu", decor: "suspendu", objets: { elan: 5, ventFace: 1, flaque: 3, poudre: 1 } },
  "4-9": { nom: "Les Sommets Dorés", decor: "sommets", objets: { elan: 5, ventDos: 1, ventFace: 1, flaque: 3, tremplin: 1, glace: 1 } },
  "4-10": { nom: "Le Toit du Monde", decor: "toit", objets: { elan: 5, ventDos: 1, ventFace: 1, flaque: 4, tremplin: 1, poudre: 1, glace: 1 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `4-${i}`, t = (i - 1) / 9;
  PREMIERS[id] = { defi: r2(0.97 + 0.02 * t), long: r1(3400 + 600 * t), vmax: [r1(2150 + 100 * t), r1(2300 + 100 * t)], marge: MARGES4[id],
    ...SANS_SAUT, poissons: { bleu: 0.5, or: r2(0.2 + 0.04 * t) },
    parcours: { graine: GRAINES4[id], amplitude: [r1(180 + 8 * t), r1(188 + 8 * t)], demi: [r1(555 + 15 * t), r1(575 + 15 * t)],
      descente: [5, 6, r2(-0.32), r2(-0.27)], replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1],
      altitude: [-8000, 500] }, indulgence: IND, flaque: { garde: 0.3, duree: 1.5 }, flaqueLarge: true, ...IDENTITES4[id] };
}
// Monde 5 (0.35.0, maquette validée) : « L'Archipel », sous le soleil de minuit. Encore un cran au-dessus : ponts de neige
// fragiles (5-2) et phoques qui font la sieste (5-5) au fond des creux où retombent les sauts trop courts ; bosses d'élan
// toujours là ; marge 2,5 → 2 s ; flaques et rafales un peu moins souvent.
const GRAINES5 = { "5-1": 6151, "5-2": 6223, "5-3": 6449, "5-4": 6192, "5-5": 6187, "5-6": 6420, "5-7": 6275, "5-8": 6389, "5-9": 6503, "5-10": 6645 };
const MARGES5 = { "5-1": 2.5, "5-2": 2.5, "5-3": 2.4, "5-4": 2.4, "5-5": 2.3, "5-6": 2.2, "5-7": 2.2, "5-8": 2.1, "5-9": 2, "5-10": 2 };
const IDENTITES5 = {
  "5-1": { nom: "Le Soleil de Minuit", decor: "minuit", objets: { elan: 3, flaque: 1 } },
  "5-2": { nom: "Les Ponts de Neige", decor: "ponts", objets: { elan: 3, pont: 3 } },
  "5-3": { nom: "Les Îles Blanches", decor: "iles", objets: { elan: 4, pont: 2, flaque: 1, tremplin: 1 } },
  "5-4": { nom: "Les Macareux", decor: "macareux", objets: { elan: 4, pont: 2, ventDos: 1, glace: 1 } },
  "5-5": { nom: "Les Phoques Barbus", decor: "barbus", objets: { elan: 4, phoque: 3 } },
  "5-6": { nom: "Les Bélugas", decor: "belugas", objets: { elan: 5, phoque: 2, pont: 2 } },
  "5-7": { nom: "La Grande Crevasse", decor: "crevasse", objets: { elan: 5, pont: 4, ventFace: 1 } },
  "5-8": { nom: "Les Orques", decor: "orques", objets: { elan: 5, phoque: 2, pont: 2, flaque: 1, poudre: 1 } },
  "5-9": { nom: "Le Chemin des Îles", decor: "chemin", objets: { elan: 6, phoque: 2, pont: 2, ventDos: 1, ventFace: 1, tremplin: 1 } },
  "5-10": { nom: "La Fête de Minuit", decor: "fete5", objets: { elan: 6, phoque: 3, pont: 3, flaque: 1, ventDos: 1, ventFace: 1, glace: 1 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `5-${i}`, t = (i - 1) / 9;
  PREMIERS[id] = { defi: r2(0.98 + 0.01 * t), long: r1(3600 + 600 * t), vmax: [r1(2250 + 100 * t), r1(2400 + 100 * t)], marge: MARGES5[id],
    ...SANS_SAUT, poissons: { bleu: 0.5, or: r2(0.22 + 0.04 * t) },
    parcours: { graine: GRAINES5[id], amplitude: [r1(188 + 8 * t), r1(196 + 8 * t)], demi: [r1(570 + 15 * t), r1(590 + 15 * t)],
      descente: [5, 6, r2(-0.32), r2(-0.27)], replat: [2, 2, -0.02, 0.02], remontee: [2, 2, 0.08, 0.1],
      altitude: [-8000, 500] }, indulgence: IND, flaque: { garde: 0.3, duree: 1.5 }, flaqueLarge: true, parcoursPropre: true, ...IDENTITES5[id] };
}
// Monde 6 (0.37.0, maquette validée) : « Les Hauts Sommets ». Demande du propriétaire : « pas forcément plus dur que le 5, on
// peut garder la difficulté du 5 mais avec des variantes d'obstacles ». Même relief, même vitesse et même marge que le
// monde 5 ; nouveautés : nappes de brouillard (6-2 : elles cachent la piste à l'écran) et boules de neige (6-5).
const GRAINES6 = { "6-1": 7389, "6-2": 7461, "6-3": 7470, "6-4": 7395, "6-5": 7390, "6-6": 7560, "6-7": 7527, "6-8": 7389, "6-9": 7580, "6-10": 7694 };
const IDENTITES6 = {
  "6-1": { nom: "Le Camp de Base", decor: "base", objets: { elan: 3, pont: 1, phoque: 1 } },
  "6-2": { nom: "La Mer de Nuages", decor: "nuages", brouillard: 2, objets: { elan: 3, pont: 2 } },
  "6-3": { nom: "Le Refuge", decor: "refuge", brouillard: 1, objets: { elan: 4, phoque: 2, flaque: 1, tremplin: 1 } },
  "6-4": { nom: "Les Chèvres des Neiges", decor: "chevres", brouillard: 1, objets: { elan: 4, pont: 2, phoque: 1, ventDos: 1 } },
  "6-5": { nom: "Les Boules de Neige", decor: "boules", objets: { elan: 4, boule: 3 } },
  "6-6": { nom: "Le Téléphérique", decor: "telepherique", brouillard: 1, objets: { elan: 5, boule: 2, pont: 2 } },
  "6-7": { nom: "Le Col des Brumes", decor: "brumes", brouillard: 3, objets: { elan: 5, boule: 2, phoque: 1, ventFace: 1 } },
  "6-8": { nom: "Les Lagopèdes", decor: "lagopedes", brouillard: 2, objets: { elan: 5, boule: 2, pont: 1, flaque: 1, poudre: 1 } },
  "6-9": { nom: "L'Arête", decor: "arete", brouillard: 2, objets: { elan: 6, boule: 2, phoque: 2, ventDos: 1, ventFace: 1 } },
  "6-10": { nom: "Le Sommet", decor: "sommet6", brouillard: 3, objets: { elan: 6, boule: 3, pont: 2, phoque: 1, glace: 1 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `6-${i}`, p5 = PREMIERS[`5-${i}`];
  PREMIERS[id] = { ...JSON.parse(JSON.stringify(p5)), parcours: { ...JSON.parse(JSON.stringify(p5.parcours)), graine: GRAINES6[id] }, ...IDENTITES6[id] };
}
// Monde 7 (0.39.0, maquette validée) : « La Forêt Boréale », même difficulté que les mondes 5 et 6 (plan du 5-i, autre tirage) ;
// nouveautés : sapins enneigés sur les crêtes, à survoler (7-2), et congères au fond des creux (7-5).
const GRAINES7 = { "7-1": 8192, "7-2": 8165, "7-3": 8285, "7-4": 8153, "7-5": 8126, "7-6": 8274, "7-7": 8373, "7-8": 8367, "7-9": 8228, "7-10": 8159 };
const IDENTITES7 = {
  "7-1": { nom: "La Lisière", decor: "lisiere", objets: { elan: 3, phoque: 1, boule: 1 } },
  "7-2": { nom: "Les Sapins Blancs", decor: "sapinsblancs", objets: { elan: 3, sapin: 3 } },
  "7-3": { nom: "Les Écureuils", decor: "ecureuils", objets: { elan: 4, sapin: 2, pont: 1, tremplin: 1 } },
  "7-4": { nom: "La Cabane des Bûcherons", decor: "cabane", objets: { elan: 4, sapin: 2, phoque: 1, ventDos: 1 } },
  "7-5": { nom: "Les Congères", decor: "congeres", objets: { elan: 4, congere: 3 } },
  "7-6": { nom: "Les Élans", decor: "elans", objets: { elan: 5, congere: 2, sapin: 2 } },
  "7-7": { nom: "La Clairière", decor: "clairiere", objets: { elan: 5, sapin: 2, congere: 1, boule: 1, ventFace: 1 } },
  "7-8": { nom: "Les Chouettes Lapones", decor: "chouettes", objets: { elan: 5, sapin: 2, congere: 2, pont: 1, poudre: 1 } },
  "7-9": { nom: "Le Ruisseau Gelé", decor: "ruisseau", objets: { elan: 6, sapin: 2, congere: 1, flaque: 1, phoque: 1, ventDos: 1 } },
  "7-10": { nom: "La Fête de la Forêt", decor: "fete7", objets: { elan: 6, sapin: 3, congere: 2, pont: 1, glace: 1 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `7-${i}`, p5 = PREMIERS[`5-${i}`];
  PREMIERS[id] = { ...JSON.parse(JSON.stringify(p5)), parcours: { ...JSON.parse(JSON.stringify(p5.parcours)), graine: GRAINES7[id] }, ...IDENTITES7[id] };
}
// Monde 8 « La Terre des Geysers » (0.41.0) : même difficulté que les mondes 5 à 7 (plans du 5-i, autres tirages) ;
// geysers à partir du 8-2 (comme les bosses d'élan, le parcours parfait les prend), roches noires à partir du 8-5.
const GRAINES8 = { "8-1": 9115, "8-2": 9396, "8-3": 9250, "8-4": 9391, "8-5": 9252, "8-6": 9351, "8-7": 9247, "8-8": 9129, "8-9": 9277, "8-10": 9152 };
const IDENTITES8 = {
  "8-1": { nom: "La Vallée Fumante", decor: "fumante", objets: { elan: 3, congere: 1, phoque: 1 } },
  "8-2": { nom: "Le Grand Geyser", decor: "grandgeyser", objets: { elan: 2, geyser: 2 } },
  "8-3": { nom: "Les Sources Chaudes", decor: "sources", objets: { elan: 3, geyser: 2, pont: 1, sapin: 1 } },
  "8-4": { nom: "Les Rennes", decor: "rennes", objets: { elan: 3, geyser: 2, boule: 1, ventDos: 1 } },
  "8-5": { nom: "Les Roches Noires", decor: "rochesnoires", objets: { elan: 3, geyser: 1, roche: 3 } },
  "8-6": { nom: "Les Chevaux des Neiges", decor: "chevaux", objets: { elan: 4, geyser: 2, roche: 2, sapin: 1 } },
  "8-7": { nom: "La Cascade d'Or", decor: "cascadeor", objets: { elan: 4, geyser: 2, roche: 2, congere: 1, ventFace: 1 } },
  "8-8": { nom: "Le Lac Bleu", decor: "lacbleu", objets: { elan: 4, geyser: 2, roche: 2, pont: 1, glace: 1 } },
  "8-9": { nom: "Les Cratères Endormis", decor: "crateres", objets: { elan: 4, geyser: 3, roche: 2, phoque: 1, sapin: 1 } },
  "8-10": { nom: "La Fête des Bains Chauds", decor: "bains", objets: { elan: 5, geyser: 3, roche: 3, boule: 1, ventDos: 1 } },
};
for (let i = 1; i <= 10; i++) {
  const id = `8-${i}`, p5 = PREMIERS[`5-${i}`];
  PREMIERS[id] = { ...JSON.parse(JSON.stringify(p5)), parcours: { ...JSON.parse(JSON.stringify(p5.parcours)), graine: GRAINES8[id] }, ...IDENTITES8[id] };
}
// Monde 9 « La Banquise des Empereurs » (0.43.0, maquette validée) : même difficulté que les mondes 5 à 8 (plans du 5-i,
// autres tirages) ; manchots luge au fond des creux à partir du 9-2 (ils vont et viennent), toboggans des manchots à partir
// du 9-5 (comme les bosses d'élan : le parcours parfait les prend).
const GRAINES9 = { "9-1": 10178, "9-2": 10129, "9-3": 10402, "9-4": 10402, "9-5": 10353, "9-6": 10367, "9-7": 10402, "9-8": 10346, "9-9": 10402, "9-10": 10283 };
const IDENTITES9 = {
  "9-1": { nom: "La Grande Colonie", decor: "colonie9", objets: { elan: 3, geyser: 1, roche: 1, pont: 1 } },
  "9-2": { nom: "Les Manchots Luge", decor: "luge", objets: { elan: 3, manchots: 3 } },
  "9-3": { nom: "Le Halo du Soleil", decor: "halo", objets: { elan: 4, manchots: 2, sapin: 1, flaque: 1 } },
  "9-4": { nom: "Les Poussins en Duvet", decor: "poussins", objets: { elan: 4, manchots: 2, boule: 1, ventDos: 1 } },
  "9-5": { nom: "Les Toboggans", decor: "toboggans", objets: { elan: 2, toboggan: 3, manchots: 1 } },
  "9-6": { nom: "La Mer Gelée", decor: "mergelee", objets: { elan: 3, toboggan: 2, manchots: 2, congere: 1 } },
  "9-7": { nom: "Les Pétrels des Neiges", decor: "petrels", objets: { elan: 3, toboggan: 2, manchots: 2, sapin: 1, ventFace: 1 } },
  "9-8": { nom: "Les Falaises Bleues", decor: "falaises", objets: { elan: 3, toboggan: 2, geyser: 1, manchots: 2, pont: 1 } },
  "9-9": { nom: "Les Crêtes de Vent", decor: "cretes", objets: { elan: 4, toboggan: 2, manchots: 2, roche: 1, phoque: 1, ventDos: 1 } },
  "9-10": { nom: "La Parade des Empereurs", decor: "parade", objets: { elan: 4, toboggan: 3, manchots: 3, boule: 1, glace: 1 } },
};
// Monde 10 « La Route du Pôle » (0.43.0, demandé avec le monde 9, « fais aussi le monde 10 dans la foulée ») : le dernier
// monde, sous les aurores, sans nouvel objet : tous ceux des mondes 2 à 9 réunis, un peu plus nombreux ; même relief et
// même marge que les mondes 5 à 9 (plans du 5-i, autres tirages). Le 10-10 finit au pôle Nord.
const GRAINES10 = { "10-1": 11353, "10-2": 11150, "10-3": 11192, "10-4": 11241, "10-5": 11444, "10-6": 11297, "10-7": 11241, "10-8": 11444, "10-9": 11339, "10-10": 11276 };
const IDENTITES10 = {
  "10-1": { nom: "Le Départ de l'Expédition", decor: "expedition", objets: { elan: 3, glace: 1, tremplin: 1, flaque: 2 } },
  "10-2": { nom: "Les Grandes Aurores", decor: "aurores10", objets: { elan: 3, geyser: 1, pont: 2, phoque: 1 } },
  "10-3": { nom: "Les Plaques de Glace", decor: "plaques", objets: { elan: 3, toboggan: 1, boule: 2, congere: 1, ventDos: 1 } },
  "10-4": { nom: "Les Ours du Pôle", decor: "ours10", objets: { elan: 3, geyser: 1, sapin: 2, roche: 2 } },
  "10-5": { nom: "La Station Polaire", decor: "station", objets: { elan: 3, toboggan: 2, manchots: 2, pont: 1, ventFace: 1 } },
  "10-6": { nom: "Les Renards Bleus", decor: "renards10", objets: { elan: 4, geyser: 1, toboggan: 1, phoque: 2, congere: 1 } },
  "10-7": { nom: "Le Grand Silence", decor: "silence", brouillard: 2, objets: { elan: 4, toboggan: 1, roche: 2, boule: 1, manchots: 1 } },
  "10-8": { nom: "Les Icebergs Géants", decor: "icebergs10", objets: { elan: 4, geyser: 2, toboggan: 1, pont: 2, sapin: 1, ventDos: 1 } },
  "10-9": { nom: "Le Dernier Col", decor: "col10", brouillard: 1, objets: { elan: 4, geyser: 1, toboggan: 2, manchots: 2, roche: 1, congere: 1, ventFace: 1 } },
  "10-10": { nom: "Le Pôle Nord", decor: "pole", objets: { elan: 5, geyser: 2, toboggan: 2, manchots: 2, roche: 1, pont: 1, phoque: 1, boule: 1 } },
};
for (const [m, GR, ID] of [[9, GRAINES9, IDENTITES9], [10, GRAINES10, IDENTITES10]]) for (let i = 1; i <= 10; i++) {
  const id = `${m}-${i}`, p5 = PREMIERS[`5-${i}`];
  PREMIERS[id] = { ...JSON.parse(JSON.stringify(p5)), parcours: { ...JSON.parse(JSON.stringify(p5.parcours)), graine: GR[id] }, ...ID[id] };
}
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
const CIEL = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9 };

/** Tous les plans : { "1-1": plan, …, "6-10": plan, test: plan }. */
export function plans() {
  const L = {};
  for (const m of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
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
