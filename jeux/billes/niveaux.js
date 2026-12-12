// Les 5 niveaux du prototype (format : voir moteur.js). `solution` sert à la vérification ; `fiche` est la
// carte « Nouveau ! » montrée avant le niveau. Vérifiés par outils/verifier-niveaux.cjs.
(function (racine) {
  "use strict";
  const NIVEAUX = [
    { nom: "Première rampe", l: 5, h: 5, fixes: {}, rouge: { depart: 1, arrivee: 2 }, bleue: { depart: 3, arrivee: 3 },
      stock: { rampe: 1 }, solution: [{ x: 1, y: 2, type: "rampe", d: 1 }] },
    { nom: "Chacune son chemin", l: 5, h: 5, fixes: { "3,1": "#", "0,3": "#" }, rouge: { depart: 2, arrivee: 1 }, bleue: { depart: 1, arrivee: 0 },
      stock: { rampe: 2 }, solution: [{ x: 1, y: 3, type: "rampe", d: -1 }, { x: 2, y: 3, type: "rampe", d: -1 }] },
    { nom: "La bascule", l: 5, h: 5, fixes: { "3,2": "#", "1,3": "D" }, rouge: { depart: 1, arrivee: 3 }, bleue: { depart: 2, arrivee: 1 },
      stock: { bascule: 1 }, solution: [{ x: 2, y: 4, type: "bascule", d: 1 }],
      fiche: { titre: "La bascule", texte: "Elle pousse la première bille d'un côté, puis pivote : la suivante part de l'autre côté. La rouge bouge toujours en premier.", piece: "bascule" } },
    { nom: "Partage", l: 5, h: 6, fixes: { "2,1": "#", "4,1": "#", "4,3": "#" }, rouge: { depart: 3, arrivee: 2 }, bleue: { depart: 2, arrivee: 4 },
      stock: { rampe: 1, bascule: 1 }, solution: [{ x: 2, y: 0, type: "rampe", d: 1 }, { x: 3, y: 3, type: "bascule", d: -1 }] },
    { nom: "Coup de pouce", l: 5, h: 6, fixes: { "0,2": "#", "1,5": "#", "4,4": "#", "3,2": "T", "2,3": "O" },
      rouge: { depart: 3, arrivee: 4 }, bleue: { depart: 2, arrivee: 3 },
      stock: { rampe: 2 }, solution: [{ x: 2, y: 4, type: "rampe", d: 1 }, { x: 3, y: 4, type: "rampe", d: 1 }],
      fiche: { titre: "Le bouton et la trappe", texte: "Une bille attend sur la trappe fermée. Quand une bille passe sur le bouton, la trappe s'ouvre.", piece: "bouton" } },
  ];
  if (typeof module === "object" && module.exports) module.exports = NIVEAUX; else racine.NIVEAUX = NIVEAUX;
})(typeof window === "object" ? window : globalThis);
