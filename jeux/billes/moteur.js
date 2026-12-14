// Billes complices — moteur pur (navigateur : window.Billes ; Node : require). Aucune dépendance, aucun hasard.
//
// Une grille de l × h cases. Deux billes entrent par le haut, l'une après l'autre : la rouge (1) fait tout son
// trajet, puis la bleue (2) part. Cases fixes (niveau.fixes, clé « x,y ») : "#" bloc, "T" trappe (fermée), "O" bouton
// (ouvre toutes les trappes), "D"/"G" rampe fixe vers la droite/gauche.
// Pièces du joueur : { x, y, type: "rampe" | "bascule", d: 1 (droite) | -1 (gauche) }.
(function (racine) {
  "use strict";
  const COULEURS = ["rouge", "bleue"];
  const cle = (x, y) => x + "," + y;

  /** Lâche les billes. → { gagne, raisons, arrets: {couleur: cause}, etapes: [{ billes, ouverte, bascules }] }
   *  Une rampe pousse la bille d'UNE case sur le côté ; de là, elle tombe (ou suit la pièce qui s'y trouve).
   *  Rien ne se traverse : un bord ("mur"), un bloc ("bloc"), une rampe qui penche en sens inverse ("creux"),
   *  une trappe fermée ("trappe") ou une bille déjà arrêtée là ("bille") arrêtent la bille. */
  function simuler(niveau, pieces) {
    const { l, h } = niveau, fixes = niveau.fixes || {};
    const posees = new Map();
    for (const p of pieces || []) posees.set(cle(p.x, p.y), { type: p.type, d: p.d });
    for (const [k, v] of Object.entries(fixes)) if (v === "D" || v === "G") posees.set(k, { type: "rampe", d: v === "D" ? 1 : -1 });
    const billes = COULEURS.filter((c) => niveau[c]).map((c) => ({ couleur: c, x: niveau[c].depart, y: -1, fini: false, arret: null, contre: 0 }));
    let ouverte = false;
    const etapes = [];
    const photo = () => etapes.push({
      billes: billes.map((b) => ({ x: b.x, y: b.y, fini: b.fini, arret: b.arret, contre: b.contre })),
      ouverte,
      bascules: Object.fromEntries([...posees].filter(([, p]) => p.type === "bascule").map(([k, p]) => [k, p.d])),
    });
    photo();
    // Chacune son tour : la première fait tout son trajet, ensuite seulement la suivante part.
    for (const b of billes) {
      for (let t = 0; t < 3 * l * h && !b.fini && !b.arret; t++) {
        const piece = b.y >= 0 ? posees.get(cle(b.x, b.y)) : null;
        const nx = piece ? b.x + piece.d : b.x, ny = piece ? b.y : b.y + 1;
        if (nx < 0 || nx >= l) b.arret = "mur";
        else if (ny < h) {
          const fixe = fixes[cle(nx, ny)], suite = piece && posees.get(cle(nx, ny));
          if (fixe === "#") b.arret = "bloc";
          else if (fixe === "T" && !ouverte) b.arret = "trappe";
          else if (suite && suite.d === -piece.d) b.arret = "creux";
          else if (billes.some((a) => a !== b && !a.fini && a.x === nx && a.y === ny)) b.arret = "bille";
        }
        if (b.arret) b.contre = piece ? piece.d : 0;          // côté vers lequel elle roule avant de buter
        else {
          if (piece && piece.type === "bascule") piece.d = -piece.d;   // elle pivote quand la bille la quitte
          b.x = nx; b.y = ny;
          if (ny === h) b.fini = true;
          else if (fixes[cle(nx, ny)] === "O") ouverte = true;
        }
        photo();
      }
    }
    const raisons = {}, arrets = {};
    for (const b of billes) {
      raisons[b.couleur] = !b.fini ? "coincee" : b.x === niveau[b.couleur].arrivee ? "ok" : "trou";
      arrets[b.couleur] = b.fini ? null : b.arret;
    }
    return { gagne: Object.values(raisons).every((r) => r === "ok"), raisons, arrets, etapes };
  }

  /** Cases où le joueur peut poser une pièce. */
  function casesLibres(niveau) {
    const r = [];
    for (let y = 0; y < niveau.h; y++) for (let x = 0; x < niveau.l; x++) if (!(niveau.fixes || {})[cle(x, y)]) r.push([x, y]);
    return r;
  }

  /** Toutes les solutions avec au plus `stock.rampe` rampes et `stock.bascule` bascules. */
  function resoudre(niveau, stock = niveau.stock) {
    const libres = casesLibres(niveau), solutions = [], pose = [];
    const reste = { rampe: stock.rampe || 0, bascule: stock.bascule || 0 };
    (function essayer(debut) {
      if (simuler(niveau, pose).gagne) solutions.push(pose.map((p) => ({ ...p })));
      for (let i = debut; i < libres.length; i++) for (const type of ["rampe", "bascule"]) {
        if (!reste[type]) continue;
        for (const d of [1, -1]) {
          reste[type]--; pose.push({ x: libres[i][0], y: libres[i][1], type, d });
          essayer(i + 1);
          pose.pop(); reste[type]++;
        }
      }
    })(0);
    return solutions;
  }

  const api = { COULEURS, cle, simuler, casesLibres, resoudre };
  if (typeof module === "object" && module.exports) module.exports = api; else racine.Billes = api;
})(typeof window === "object" ? window : globalThis);
