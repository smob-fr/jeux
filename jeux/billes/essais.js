// Niveaux d'essai des nouveaux éléments : deux par élément (un pour découvrir, un plus dur), à tester sur
// téléphone avant de construire les 500 niveaux. Trouvés par outils/concevoir-essais.cjs, vérifiés par
// outils/verifier-niveaux.cjs. Même format que niveaux.js.
(function (racine) {
  "use strict";
  const ESSAIS = [
    { nom: "La porte de couleur", l: 5, h: 5, fixes: { "3,1": "b", "1,1": "b" }, rouge: { depart: 2, arrivee: 1 }, bleue: { depart: 4, arrivee: 3 },
      stock: { rampe: 2 }, solution: [{ x: 4, y: 0, type: "rampe", d: -1 }, { x: 2, y: 3, type: "rampe", d: -1 }], fiches: ["porte"] },
    { nom: "Chacune sa porte", l: 5, h: 5, fixes: { "0,1": "#", "1,2": "r" }, rouge: { depart: 2, arrivee: 0 }, bleue: { depart: 3, arrivee: 4 },
      stock: { rampe: 3 }, solution: [{ x: 2, y: 0, type: "rampe", d: -1 }, { x: 3, y: 1, type: "rampe", d: 1 }, { x: 1, y: 3, type: "rampe", d: -1 }], fiches: [] },
    { nom: "Le tapis roulant", l: 6, h: 5, fixes: { "1,1": ">", "2,1": ">", "3,1": ">" }, rouge: { depart: 0, arrivee: 3 },
      stock: { rampe: 2 }, solution: [{ x: 4, y: 2, type: "rampe", d: -1 }, { x: 0, y: 0, type: "rampe", d: 1 }], fiches: ["tapis"] },
    { nom: "À contre-courant", l: 6, h: 6, fixes: { "2,3": "<", "3,3": "<" }, rouge: { depart: 3, arrivee: 5 }, bleue: { depart: 2, arrivee: 0 },
      stock: { rampe: 3 }, solution: [{ x: 1, y: 5, type: "rampe", d: -1 }, { x: 4, y: 3, type: "rampe", d: 1 }, { x: 3, y: 1, type: "rampe", d: 1 }], fiches: [] },
    { nom: "Le tuyau", l: 6, h: 5, fixes: { "0,2": "E1", "2,3": "S1" }, rouge: { depart: 1, arrivee: 3 },
      stock: { rampe: 2 }, solution: [{ x: 1, y: 0, type: "rampe", d: -1 }, { x: 2, y: 4, type: "rampe", d: 1 }], fiches: ["tuyau"] },
    { nom: "Raccourci", l: 6, h: 5, fixes: { "4,2": "E1", "1,3": "S1" }, rouge: { depart: 2, arrivee: 1 }, bleue: { depart: 1, arrivee: 0 },
      stock: { rampe: 3 }, solution: [{ x: 1, y: 1, type: "rampe", d: -1 }, { x: 2, y: 0, type: "rampe", d: 1 }, { x: 3, y: 1, type: "rampe", d: 1 }], fiches: [] },
    { nom: "Le tremplin", l: 6, h: 5, fixes: { "4,1": "#", "2,2": "#", "4,3": "#" }, rouge: { depart: 2, arrivee: 5 },
      stock: { tremplin: 1, rampe: 1 }, solution: [{ x: 3, y: 1, type: "tremplin", d: 1 }, { x: 2, y: 0, type: "rampe", d: 1 }], fiches: ["tremplin"] },
    { nom: "Grand saut", l: 6, h: 5, fixes: { "1,3": "#", "5,4": "#" }, rouge: { depart: 2, arrivee: 5 }, bleue: { depart: 1, arrivee: 0 },
      stock: { tremplin: 1, rampe: 2 }, solution: [{ x: 3, y: 4, type: "tremplin", d: 1 }, { x: 2, y: 0, type: "rampe", d: 1 }, { x: 1, y: 1, type: "rampe", d: -1 }], fiches: [] },
    { nom: "La bille verte", l: 5, h: 6, fixes: {}, rouge: { depart: 3, arrivee: 3 }, bleue: { depart: 2, arrivee: 1 }, verte: { depart: 1, arrivee: 0 },
      stock: { rampe: 2 }, solution: [{ x: 2, y: 1, type: "rampe", d: -1 }, { x: 1, y: 0, type: "rampe", d: -1 }], fiches: ["verte"] },
    { nom: "Trois à la suite", l: 5, h: 6, fixes: { "3,2": "#" }, rouge: { depart: 3, arrivee: 4 }, bleue: { depart: 1, arrivee: 0 }, verte: { depart: 2, arrivee: 3 },
      stock: { rampe: 3 }, solution: [{ x: 2, y: 5, type: "rampe", d: 1 }, { x: 3, y: 1, type: "rampe", d: 1 }, { x: 1, y: 3, type: "rampe", d: -1 }], fiches: [] },
  ];
  if (typeof module === "object" && module.exports) module.exports = ESSAIS; else racine.ESSAIS = ESSAIS;
})(typeof window === "object" ? window : globalThis);
