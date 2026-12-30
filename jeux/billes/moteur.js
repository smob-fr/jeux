// Billes complices — moteur pur (navigateur : window.Billes ; Node : require). Aucune dépendance, aucun hasard.
//
// Une grille de l × h cases. Les billes entrent par le haut, l'une après l'autre : la rouge (1) fait tout son
// trajet, puis la bleue (2), puis la verte (3). Cases fixes (niveau.fixes, clé « x,y ») :
//   "#" bloc · "T" trappe (fermée) · "O" bouton (ouvre toutes les trappes) · "D"/"G" rampe vissée vers la droite/gauche
//   "r"/"b"/"v" porte de couleur : seule la bille rouge/bleue/verte la traverse
//   ">"/"<" tapis roulant : il pousse la bille vers la droite/gauche, case après case, puis elle tombe
//   "E1"…"E9" entrée de tuyau (par le haut), "S1"…"S9" sa sortie : le tuyau descend sous l'entrée puis file à
//   l'horizontale jusqu'à la sortie ; les cases qu'il traverse sont prises.
//   "P" bouton orange : ouvre les trappes orange "Q" (le bouton violet "O" n'ouvre que les trappes violettes "T")
//   "I" inverseur : une bille qui passe dessus retourne tous les tapis roulants (pour les billes suivantes)
//   "A"/"a" aiguillage : une bascule vissée, penchée à droite / à gauche, qui pivote après chaque bille
//   "K" bouton à deux coups : il ouvre les portes violettes "T" (à deux cadenas) quand deux billes sont passées dessus
//   "U" porte à un seul passage : ouverte au départ, elle se referme derrière la première bille qui la traverse
//   "W"/"M" portillon : ouvert au départ ; après la première bille, il se rabat en rampe vers la droite / la gauche
//   (nouveautés après le 100, maquette validée par Sébastien le 25/12)
// Pièces du joueur : { x, y, type, d: 1 (droite) | -1 (gauche) }, type : "rampe" | "bascule" | "tremplin"
//   | "verre" (rampe de verre : elle se brise après le passage d'une bille)
//   | "mur" (plein comme un bloc, sans sens : d vaut toujours 1 ; il arrête un tir de canon, Sébastien, 30/12).
//   (nouveautés après le 200, maquette validée par Sébastien le 28/12)
//   "L" levier : chaque bille qui passe dessus retourne toutes les rampes à levier "J" (droite) / "j" (gauche)
//   "C"/"c" canon : la bille y tombe par le haut, il la tire vers la droite / la gauche jusqu'à un
//   bord, un bloc ou un mur (ou une porte fermée, une bille…), puis elle tombe ; contre une autre pièce, elle reste coincée ("tir")
//   "R" bloc coulissant, "=" le reste de sa rainure : une bille qui le heurte de côté le pousse d'une case
//   "F" bloc fissuré : seule la bille de plomb (niveau.plomb) le casse
//   niveau.ordre : ordre de départ des billes (sinon rouge, bleue, verte) ; niveau.choix : le joueur choisit cet ordre
(function (racine) {
  "use strict";
  const COULEURS = ["rouge", "bleue", "verte"];
  const TYPES = ["rampe", "bascule", "tremplin", "verre", "mur"];   // la rampe de couleur est retirée (Sébastien, 24/12)
  const PORTE = { r: "rouge", b: "bleue", v: "verte" };
  const cle = (x, y) => x + "," + y;

  /** Les tuyaux du niveau : { n: { entree: [x, y], sortie: [x, y], route: [[x, y]…] } } et corps (cases traversées). */
  function tuyaux(niveau) {
    const t = {}, corps = new Set();
    for (const [k, v] of Object.entries(niveau.fixes || {})) {
      if (!/^[ES]\d$/.test(v)) continue;
      const n = v[1]; t[n] = t[n] || {};
      t[n][v[0] === "E" ? "entree" : "sortie"] = k.split(",").map(Number);
    }
    for (const n of Object.keys(t)) {
      const { entree: [x1, y1], sortie: [x2, y2] } = t[n], route = [[x1, y1]];
      for (let y = y1 + 1; y <= y2; y++) route.push([x1, y]);
      for (let x = x1; x !== x2;) { x += Math.sign(x2 - x1); route.push([x, y2]); }
      t[n].route = route;
      for (const [x, y] of route.slice(1, -1)) corps.add(cle(x, y));
    }
    return { t, corps };
  }

  /** Lâche les billes. → { gagne, raisons, arrets: {couleur: cause}, etapes: [{ billes, ouverte, bascules }] }
   *  Une rampe envoie la bille en escalier : une case sur le côté ET une case vers le bas. La case d'à côté doit
   *  être libre : un bord ("mur"), un bloc ("bloc"), une autre pièce ("rampe"), une trappe fermée ("trappe"), une
   *  porte d'une autre couleur ("porte"), un tuyau ("tuyau") ou une bille déjà arrêtée ("bille") la bloquent.
   *  Si c'est la case d'arrivée, en dessous, qui est prise, la bille passe sur le côté et reste posée dessus.
   *  Un tremplin fait rebondir la bille par-dessus la case d'à côté : elle redescend deux cases plus loin, sur la même
   *  ligne, puis continue de tomber. Elle y arrive par le haut : une pièce posée là la reçoit et la renvoie (Sébastien,
   *  26/12, niveau 176), mais un bloc, une porte fermée ou une bille empêchent le saut. Le saut passe haut : les deux
   *  cases au-dessus (celle qu'elle survole et celle où elle retombe) doivent être libres, sans pièce ni élément fixe
   *  (sauf une porte ouverte : trappe, ou porte à un seul passage, que la bille traverse et qui se referme derrière elle ;
   *  Sébastien, 27/12, niveau 137), ou tout ce qu'une bille traverse en tombant (bouton, levier, inverseur, porte de sa
   *  couleur, portillon ouvert) : le saut le déclenche aussi (Sébastien, 30/12). Sous la sortie d'un tuyau, pas de saut.
   *  Une bille qui repasse sans fin au même endroit (deux tremplins ou deux tapis face à face) s'arrête au troisième tour : "boucle".
   *  sonde (outils/recherche.cjs) : { vides, billes, fait, libre, mur } ; mur : il reste un mur à poser, donc on demande aussi pour les cases survolées par un tir. La simulation s'arrête à la première case dont on n'a pas
   *  encore décidé si elle est vide ({ question: [x, y] }), ou dès qu'une bille est perdue ({ perdu: true }). */
  function simuler(niveau, pieces, leger, sonde) {
    const { l, h } = niveau, fixes = niveau.fixes || {};
    const { t: tubes, corps } = niveau._tuyaux || tuyaux(niveau);
    const posees = new Map();
    for (const p of pieces || []) posees.set(cle(p.x, p.y), { type: p.type, d: p.d });
    for (const [k, v] of Object.entries(fixes)) if (v === "D" || v === "G") posees.set(k, { type: "rampe", d: v === "D" ? 1 : -1 });
    for (const [k, v] of Object.entries(fixes)) if (v === "A" || v === "a") posees.set(k, { type: "bascule", d: v === "A" ? 1 : -1 });
    for (const [k, v] of Object.entries(fixes)) if (v === "J" || v === "j") posees.set(k, { type: "rampe", d: v === "J" ? 1 : -1, levier: true });
    let levier = false, blocs = Object.keys(fixes).filter((k) => fixes[k] === "R"), brises = [];
    const billes = COULEURS.filter((c) => niveau[c]).map((c) => ({ couleur: c, x: niveau[c].depart, y: -1, fini: false, arret: null, contre: 0 }));
    let ouverte = false, ouverte2 = false, inverse = false, cassees = [], coups = 0, fermees = [], rabattus = [];
    const etapes = [];
    const vus = [];
    const photo = leger ? () => { for (const b of billes) if (b.y >= 0 && b.y < h) vus.push(b.x, b.y); } : () => etapes.push({
      billes: billes.map((b) => ({ x: b.x, y: b.y, fini: b.fini, arret: b.arret, contre: b.contre })),
      ouverte, ouverte2, inverse, cassees: cassees.slice(), levier, blocs: blocs.slice(), brises: brises.slice(), coups, fermees: fermees.slice(), rabattus: rabattus.slice(),
      bascules: Object.fromEntries([...posees].filter(([, p]) => p.type === "bascule").map(([k, p]) => [k, p.d])),
    });
    photo();
    for (const b of niveau.ordre ? niveau.ordre.map((c) => billes.find((a) => a.couleur === c)).filter(Boolean) : billes) {
      if (sonde && sonde.billes && sonde.fait >= sonde.billes) break;
      const passages = new Map();                            // tremplins et tapis déjà pris, plateau dans le même état
      let vol = 0;                                          // tirée par un canon : le sens du vol
      for (let t = 0; t < 4 * l * h && !b.fini && !b.arret; t++) {
        const ici = b.y >= 0 ? fixes[cle(b.x, b.y)] : null;
        const voit = (k) => { if (sonde && !posees.has(k) && !fixes[k]) sonde.vides.add(k); return posees.get(k); };
        if (sonde && b.y >= 0 && !vol && !fixes[cle(b.x, b.y)] && !posees.has(cle(b.x, b.y)) && !sonde.vides.has(cle(b.x, b.y))) return { question: [b.x, b.y] };
        const piece = b.y >= 0 ? voit(cle(b.x, b.y)) : null;
        if (ici === ">" || ici === "<" || (piece && piece.type === "tremplin")) {
          const etat = [b.x, b.y, vol, inverse, levier, ouverte, ouverte2, blocs, fermees, rabattus, [...posees.values()].map((p) => p.d)].join(), fois = (passages.get(etat) || 0) + 1;
          if (fois > 3) { b.arret = "boucle"; photo(); break; }
          passages.set(etat, fois);
        }
        const lourde = niveau.plomb === b.couleur;
        const occupee = (x, y) => billes.some((a) => a !== b && !a.fini && a.x === x && a.y === y);
        /** Le bloc coulissant peut-il glisser dans cette case ? (sa rainure, sans bille ni autre bloc) */
        const coulisse = (x, y) => (fixes[cle(x, y)] === "=" || fixes[cle(x, y)] === "R") && !blocs.includes(cle(x, y)) && !occupee(x, y);
        /** Ce qui empêche d'entrer dans une case (ou null). parDessus : la bille arrive d'en haut. */
        const obstacle = (x, y, parDessus, d) => {          // d : la bille arrive de côté, dans ce sens
          const f = fixes[cle(x, y)];
          if (posees.has(cle(x, y)) && posees.get(cle(x, y)).type === "mur") return "brique";   // le mur du joueur : comme un bloc
          if (blocs.includes(cle(x, y))) return d && coulisse(x + d, y) ? null : "bloc";
          if (f === "F" && !brises.includes(cle(x, y)) && !lourde) return "fissure";
          if ((f === "C" || f === "c") && !parDessus) return "canon";
          if (f === "#" || (f === "U" && fermees.includes(cle(x, y)))) return "bloc";
          if ((f === "T" && !ouverte) || (f === "Q" && !ouverte2)) return "trappe";
          if (PORTE[f] && PORTE[f] !== b.couleur) return "porte";
          if (corps.has(cle(x, y)) || (f && f[0] === "S") || (f && f[0] === "E" && !parDessus)) return "tuyau";
          return occupee(x, y) ? "bille" : null;
        };
        /** Ce que déclenche une bille qui passe par cette case, en tombant, en volant ou en sautant. */
        const effet = (k) => {
          const f = fixes[k];
          if (f === "L") { levier = !levier; for (const p of posees.values()) if (p.levier) p.d = -p.d; }
          else if (f === "K" && !b.k) { b.k = true; if (++coups >= 2) ouverte = true; }
          else if (f === "O") ouverte = true;
          else if (f === "P") ouverte2 = true;
          else if (f === "I") inverse = !inverse;
        };
        /** La bille quitte cette case : porte à un passage refermée, portillon rabattu. */
        const quitter = (k) => {
          const f = fixes[k];
          if (f === "U" && !fermees.includes(k)) fermees.push(k);
          if ((f === "W" || f === "M") && !rabattus.includes(k)) { rabattus.push(k); posees.set(k, { type: "rampe", d: f === "W" ? 1 : -1 }); }
        };
        const entrer = (x, y) => {
          if (b.y >= 0) quitter(cle(b.x, b.y));
          if (blocs.includes(cle(x, y))) blocs = blocs.map((k) => (k === cle(x, y) ? cle(x + Math.sign(x - b.x), y) : k));
          if (fixes[cle(x, y)] === "F" && !brises.includes(cle(x, y))) brises.push(cle(x, y));
          b.x = x; b.y = y; if (y === h) b.fini = true; else effet(cle(x, y));
        };
        const tomber = () => {
          const dessous = b.y + 1 < h ? obstacle(b.x, b.y + 1, true) : null;
          if (dessous) b.arret = dessous; else entrer(b.x, b.y + 1);
        };
        if (ici === "C" || ici === "c") vol = ici === "C" ? 1 : -1;
        if (vol) {                                         // tirée par le canon : tout droit, jusqu'au premier obstacle
          const nx = b.x + vol;
          if (sonde && sonde.mur && nx >= 0 && nx < l && !fixes[cle(nx, b.y)] && !corps.has(cle(nx, b.y)) && !posees.has(cle(nx, b.y)) && !sonde.vides.has(cle(nx, b.y))) return { question: [nx, b.y], vol: true };
          const gene = nx < 0 || nx >= l ? "mur" : obstacle(nx, b.y, false, vol) || (voit(cle(nx, b.y)) ? "rampe" : null);
          if (!gene) entrer(nx, b.y);
          else if (ici === "C" || ici === "c") b.arret = gene;
          else if (gene === "rampe") { b.arret = "tir"; b.contre = vol; }   // une rampe n'arrête pas un tir : la bille s'y coince
          else { vol = 0; if (!"<>".includes(ici || "#")) tomber(); }   // un tapis au bout du vol la reçoit
        } else if (ici && ici[0] === "E") {                     // dans le tuyau : elle ressort par l'autre bout
          const [sx, sy] = tubes[ici[1]].sortie;
          if (occupee(sx, sy)) b.arret = "bille"; else entrer(sx, sy);
        } else if (ici === ">" || ici === "<") {          // tapis roulant : une case de côté
          const d = (ici === ">" ? 1 : -1) * (inverse ? -1 : 1), nx = b.x + d;
          const gene = nx < 0 || nx >= l ? "mur" : obstacle(nx, b.y, false, d) || (voit(cle(nx, b.y)) ? "rampe" : null);
          if (gene) { b.arret = gene; b.contre = d; } else entrer(nx, b.y);
        } else if (piece && piece.type === "tremplin") {   // rebond par-dessus la case d'à côté
          const nx = b.x + 2 * piece.d;                   // elle redescend dans la case suivante, par le haut
          // sur la première ligne, pas de place au-dessus : la bille sortirait du cadre
          // la courbe passe dans la case : seulement ce qu'une bille traverse en tombant (bouton, levier, porte ouverte…), pas un tapis
          const libreEnHaut = (x) => (x < 0 || x >= l ? null : b.y === 0 ? "mur" : obstacle(x, b.y - 1)
            || (PORTE[fixes[cle(x, b.y - 1)]] && occupee(x, b.y - 2) ? "bille" : null)   // une autre bille attend, posée sur la barrière
            || (voit(cle(x, b.y - 1)) ? "rampe" : fixes[cle(x, b.y - 1)] && !("TQUR=OPKLIrbvWM".includes(fixes[cle(x, b.y - 1)]) || brises.includes(cle(x, b.y - 1))) ? "element" : null));
          const sousTuyau = b.y > 0 && (fixes[cle(b.x, b.y - 1)] || "#")[0] === "S" ? "element" : null;   // le bec du tuyau est juste au-dessus
          const haut = sousTuyau || libreEnHaut(b.x + piece.d) || libreEnHaut(nx);    // la courbe passe par la ligne du dessus
          const gene = nx < 0 || nx >= l ? "mur" : haut || obstacle(nx, b.y, true);
          if (gene) { b.arret = gene; b.contre = piece.d; }   // pas la place de sauter : elle reste sur la toile
          else {
            for (const k of [cle(b.x + piece.d, b.y - 1), cle(nx, b.y - 1)]) { quitter(k); effet(k); }   // traversés en sautant
            if (sonde && !fixes[cle(nx, b.y)] && !posees.has(cle(nx, b.y)) && !sonde.vides.has(cle(nx, b.y))) return { question: [nx, b.y] };
            const recue = voit(cle(nx, b.y));                 // une pièce l'attend : elle la renverra à l'étape suivante
            entrer(nx, b.y);
            if (!recue && !"<>Cc".includes(fixes[cle(nx, b.y)] || "#")) tomber();   // un tapis ou un canon la garde
          }
        } else if (piece) {
          const nx = b.x + piece.d;
          const gene = nx < 0 || nx >= l ? "mur" : obstacle(nx, b.y, false, piece.d) || (voit(cle(nx, b.y)) ? "rampe" : null);
          if (gene) { b.arret = gene; b.contre = piece.d; }   // elle reste sur la rampe, contre l'obstacle
          else {
            if (piece.type === "bascule") piece.d = -piece.d;   // elle pivote quand la bille la quitte
            if (piece.type === "verre") { posees.delete(cle(b.x, b.y)); cassees.push(cle(b.x, b.y)); }   // elle se brise après un passage
            entrer(nx, b.y);
            const f = fixes[cle(nx, b.y)];
            if (f !== ">" && f !== "<") tomber();             // un tapis la garde : il la poussera à l'étape suivante
          }
        } else tomber();
        photo();
      }
      if (sonde) { if (!b.fini || (!sonde.libre && b.x !== niveau[b.couleur].arrivee)) return { perdu: true }; sonde.fait++; }
    }
    const raisons = {}, arrets = {};
    for (const b of billes) {
      raisons[b.couleur] = !b.fini ? "coincee" : b.x === niveau[b.couleur].arrivee ? "ok" : "trou";
      arrets[b.couleur] = b.fini ? null : b.arret;
    }
    return { gagne: Object.values(raisons).every((r) => r === "ok"), raisons, arrets, etapes, vus };
  }

  /** Cases où le joueur peut poser une pièce. */
  function casesLibres(niveau) {
    const r = [], { corps } = tuyaux(niveau);
    for (let y = 0; y < niveau.h; y++) for (let x = 0; x < niveau.l; x++) if (!(niveau.fixes || {})[cle(x, y)] && !corps.has(cle(x, y))) r.push([x, y]);
    return r;
  }

  /** Toutes les solutions avec au plus `stock.rampe` rampes et `stock.bascule` bascules. */
  function resoudre(niveau, stock = niveau.stock) {
    const libres = casesLibres(niveau), solutions = [], pose = [];
    const reste = Object.fromEntries(TYPES.map((t) => [t, stock[t] || 0]));
    (function essayer(debut) {
      if (simuler(niveau, pose).gagne) solutions.push(pose.map((p) => ({ ...p })));
      for (let i = debut; i < libres.length; i++) for (const type of TYPES) {
        if (!reste[type]) continue;
        for (const d of type === "mur" ? [1] : [1, -1]) {
          reste[type]--; pose.push({ x: libres[i][0], y: libres[i][1], type, d });
          essayer(i + 1);
          pose.pop(); reste[type]++;
        }
      }
    })(0);
    return solutions;
  }


  /** Recherche rapide de toutes les solutions minimales (aucune pièce inutile) avec au plus le stock donné.
   *  Une pièce ne change le trajet que si une bille passe sur sa case, ou sur une rampe juste à côté : on ne
   *  pose donc qu'aux endroits touchés par le trajet du moment. → { solutions, noeuds, coupe } (coupe : limite atteinte). */
  const VOISINS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [-1, -1], [1, -1], [-2, -1], [2, -1]];
  function resoudreVite(niveau, stock = niveau.stock, limite = 2e6, maxSol = Infinity, profondeur = Infinity) {
    const fixes = niveau.fixes || {}, vus = new Set(), solutions = [], { corps } = tuyaux(niveau);
    const niv = { ...niveau, _tuyaux: tuyaux(niveau) };
    const types = TYPES.filter((t) => stock[t]);
    let noeuds = 0, coupe = false;
    const reste = Object.fromEntries(TYPES.map((t) => [t, stock[t] || 0]));
    const pose = [];
    const cles = () => pose.map((p) => p.x + "," + p.y + p.type[0] + p.d).sort().join(" ");
    (function essayer() {
      if (++noeuds > limite) { coupe = true; return; }
      const r = simuler(niv, pose, true);
      if (r.gagne) { solutions.push(pose.map((p) => ({ ...p }))); if (solutions.length >= maxSol) coupe = true; return; }
      if (pose.length >= profondeur || !types.some((t) => reste[t])) return;
      const cand = new Set();
      for (let i = 0; i < r.vus.length; i += 2) {
        const bx = r.vus[i], by = r.vus[i + 1];
        // à côté, seulement là où la bille est poussée de côté (rampe, bascule, tremplin, tapis)
        const pousse = pose.some((p) => p.x === bx && p.y === by) || "DG<>AaWMJjCc".includes(fixes[cle(bx, by)] || "#");
        for (const [dx, dy] of pousse ? VOISINS : [[0, 0]]) {
          const x = bx + dx, y = by + dy;
          if (x < 0 || x >= niveau.l || y < 0 || fixes[cle(x, y)] || corps.has(cle(x, y)) || pose.some((p) => p.x === x && p.y === y)) continue;
          cand.add(cle(x, y));
        }
      }
      for (const k of cand) {
        const [x, y] = k.split(",").map(Number);
        for (const type of types) {
          if (!reste[type]) continue;
          for (const d of type === "mur" ? [1] : [1, -1]) {
            pose.push({ x, y, type, d });
            const c = cles();
            if (!vus.has(c)) { vus.add(c); reste[type]--; essayer(); reste[type]++; }
            pose.pop();
            if (coupe) return;
          }
        }
      }
    })();
    return { solutions, noeuds, coupe };
  }

  const api = { COULEURS, TYPES, PORTE, cle, tuyaux, simuler, casesLibres, resoudre, resoudreVite };
  if (typeof module === "object" && module.exports) module.exports = api; else racine.Billes = api;
})(typeof window === "object" ? window : globalThis);
