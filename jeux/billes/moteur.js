// Billes complices — moteur pur (navigateur : window.Billes ; Node : require). Aucune dépendance, aucun hasard.
//
// Une grille de l × h cases. Deux billes entrent par le haut et tombent d'une ligne par temps. La rouge joue
// toujours avant la bleue. Cases fixes (niveau.fixes, clé « x,y ») : "#" bloc, "T" trappe (fermée), "O" bouton
// (ouvre toutes les trappes), "D"/"G" rampe fixe vers la droite/gauche.
// Pièces du joueur : { x, y, type: "rampe" | "bascule", d: 1 (droite) | -1 (gauche) }.
(function (racine) {
  "use strict";
  const COULEURS = ["rouge", "bleue"];
  const cle = (x, y) => x + "," + y;

  /** Lâche les billes. → { gagne, raisons: {rouge, bleue}, etapes: [{ billes, ouverte, bascules }] } */
  function simuler(niveau, pieces) {
    const { l, h } = niveau, fixes = niveau.fixes || {};
    const posees = new Map();
    for (const p of pieces || []) posees.set(cle(p.x, p.y), { type: p.type, d: p.d });
    for (const [k, v] of Object.entries(fixes)) if (v === "D" || v === "G") posees.set(k, { type: "rampe", d: v === "D" ? 1 : -1 });
    const billes = COULEURS.map((c) => ({ couleur: c, x: niveau[c].depart, y: -1, fini: false, bloquee: null }));
    let ouverte = false;
    const etapes = [];
    const photo = () => etapes.push({
      billes: billes.map((b) => ({ x: b.x, y: b.y, fini: b.fini, attend: !!b.bloquee })),
      ouverte,
      bascules: Object.fromEntries([...posees].filter(([, p]) => p.type === "bascule").map(([k, p]) => [k, p.d])),
    });
    photo();
    for (let t = 0; t < 4 * h + 8; t++) {
      let bouge = false;
      billes.forEach((b, i) => {
        if (b.fini) return;
        const piece = b.y >= 0 ? posees.get(cle(b.x, b.y)) : null;
        let nx = b.x + (piece ? piece.d : 0);
        if (nx < 0 || nx >= l) nx = b.x;           // contre le bord, la bille tombe tout droit
        const ny = b.y + 1;
        const autre = billes[1 - i];
        if (ny < h) {
          const fixe = fixes[cle(nx, ny)];
          if (fixe === "#") { b.bloquee = "bloc"; return; }
          if (fixe === "T" && !ouverte) { b.bloquee = "trappe"; return; }
          if (!autre.fini && autre.x === nx && autre.y === ny) { b.bloquee = "bille"; return; }
        }
        if (piece && piece.type === "bascule") piece.d = -piece.d;   // elle pivote quand la bille la quitte
        b.x = nx; b.y = ny; b.bloquee = null; bouge = true;
        if (ny === h) b.fini = true;
        else if (fixes[cle(nx, ny)] === "O") ouverte = true;
      });
      if (!bouge) break;
      photo();
    }
    const raisons = {};
    billes.forEach((b) => {
      raisons[b.couleur] = !b.fini ? "coincee" : b.x === niveau[b.couleur].arrivee ? "ok" : "trou";
    });
    return { gagne: raisons.rouge === "ok" && raisons.bleue === "ok", raisons, etapes };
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
