// Les 8 niveaux du prototype (format : voir moteur.js). `solution` sert à la vérification ; `fiches` sont les
// cartes « Nouveau ! » (une par élément, voir FICHES dans index.html) montrées avant le niveau. Vérifiés par outils/verifier-niveaux.cjs.
(function (racine) {
  "use strict";
  const NIVEAUX = [
    { nom: "Première rampe", l: 5, h: 5, fixes: {}, rouge: { depart: 1, arrivee: 2 },
      stock: { rampe: 1 }, solution: [{ x: 1, y: 2, type: "rampe", d: 1 }], fiches: ["rampe"] },
    { nom: "Le bloc", l: 5, h: 5, fixes: { "1,2": "#", "2,4": "#" }, rouge: { depart: 3, arrivee: 1 },
      stock: { rampe: 2 }, solution: [{ x: 3, y: 0, type: "rampe", d: -1 }, { x: 2, y: 3, type: "rampe", d: -1 }], fiches: ["bloc", "retourner"] },
    { nom: "Le détour", l: 5, h: 5, fixes: { "1,1": "#", "1,2": "#", "3,3": "#", "1,4": "#" }, rouge: { depart: 0, arrivee: 2 },
      stock: { rampe: 2 }, solution: [{ x: 0, y: 0, type: "rampe", d: 1 }, { x: 1, y: 0, type: "rampe", d: 1 }], fiches: [] },
    { nom: "La deuxième bille", l: 5, h: 5, fixes: {}, rouge: { depart: 1, arrivee: 2 }, bleue: { depart: 3, arrivee: 3 },
      stock: { rampe: 1 }, solution: [{ x: 1, y: 2, type: "rampe", d: 1 }], fiches: ["ordre"] },
    { nom: "Attention aux blocs", l: 5, h: 5, fixes: { "1,2": "#", "1,1": "#", "4,3": "#" }, rouge: { depart: 3, arrivee: 2 }, bleue: { depart: 2, arrivee: 1 },
      stock: { rampe: 2 }, solution: [{ x: 2, y: 3, type: "rampe", d: -1 }, { x: 3, y: 4, type: "rampe", d: -1 }], fiches: [] },
    { nom: "La bascule", l: 5, h: 5, fixes: { "4,3": "#", "0,4": "#", "1,1": "D" }, rouge: { depart: 2, arrivee: 1 }, bleue: { depart: 1, arrivee: 3 },
      stock: { bascule: 1 }, solution: [{ x: 2, y: 2, type: "bascule", d: -1 }], fiches: ["fixe", "bascule"] },
    { nom: "Partage", l: 5, h: 5, fixes: { "0,1": "#", "3,3": "#", "0,4": "#" }, rouge: { depart: 2, arrivee: 3 }, bleue: { depart: 3, arrivee: 1 },
      stock: { rampe: 1, bascule: 1 }, solution: [{ x: 3, y: 0, type: "rampe", d: -1 }, { x: 2, y: 4, type: "bascule", d: 1 }], fiches: [] },
    { nom: "Coup de pouce", l: 5, h: 5, fixes: { "2,3": "#", "3,1": "#", "1,3": "T", "4,2": "O" }, rouge: { depart: 3, arrivee: 4 }, bleue: { depart: 2, arrivee: 1 },
      stock: { rampe: 2 }, solution: [{ x: 2, y: 0, type: "rampe", d: -1 }, { x: 3, y: 0, type: "rampe", d: 1 }], fiches: ["bouton"] },
  ];
  if (typeof module === "object" && module.exports) module.exports = NIVEAUX; else racine.NIVEAUX = NIVEAUX;
})(typeof window === "object" ? window : globalThis);
