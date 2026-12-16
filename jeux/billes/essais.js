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
    { nom: "Grand saut", l: 6, h: 6, fixes: { "2,2": "#", "2,4": "#", "1,4": "#", "4,2": "#" }, rouge: { depart: 1, arrivee: 3 }, bleue: { depart: 3, arrivee: 5 },
      stock: { tremplin: 1, rampe: 2 }, solution: [{ x: 1, y: 2, type: "tremplin", d: 1 }, { x: 3, y: 0, type: "rampe", d: 1 }, { x: 4, y: 1, type: "rampe", d: 1 }], fiches: [] },
    { nom: "La bille verte", l: 5, h: 6, fixes: {}, rouge: { depart: 3, arrivee: 3 }, bleue: { depart: 2, arrivee: 1 }, verte: { depart: 1, arrivee: 0 },
      stock: { rampe: 2 }, solution: [{ x: 2, y: 1, type: "rampe", d: -1 }, { x: 1, y: 0, type: "rampe", d: -1 }], fiches: ["verte"] },
    { nom: "Trois à la suite", l: 5, h: 6, fixes: { "3,2": "#" }, rouge: { depart: 3, arrivee: 4 }, bleue: { depart: 1, arrivee: 0 }, verte: { depart: 2, arrivee: 3 },
      stock: { rampe: 3 }, solution: [{ x: 2, y: 5, type: "rampe", d: 1 }, { x: 3, y: 1, type: "rampe", d: 1 }, { x: 1, y: 3, type: "rampe", d: -1 }], fiches: [] },
    // exemples de niveaux du jeu final (générateur : outils/generateur.cjs › construire puis affiner)
    {"nom": "Exemple facile", "l": 5, "h": 6, "fixes": {"0,1": "#", "3,2": "#", "4,3": "#", "3,3": "G"}, "rouge": {"depart": 3, "arrivee": 2}, "bleue": {"depart": 0, "arrivee": 0}, "stock": {"rampe": 3}, "solution": [{"x": 0, "y": 0, "type": "rampe", "d": 1}, {"x": 1, "y": 5, "type": "rampe", "d": -1}, {"x": 3, "y": 0, "type": "rampe", "d": -1}], "fiches": ["fixe"]},
    {"nom": "Exemple moyen", "l": 6, "h": 7, "fixes": {"2,2": "#", "3,3": ">", "4,3": ">", "0,5": "D", "5,1": "#", "2,5": "#", "2,3": "#", "0,6": "#", "1,3": "#"}, "rouge": {"depart": 5, "arrivee": 5}, "bleue": {"depart": 1, "arrivee": 3}, "stock": {"rampe": 3, "tremplin": 1}, "solution": [{"x": 1, "y": 1, "type": "rampe", "d": -1}, {"x": 0, "y": 4, "type": "rampe", "d": 1}, {"x": 5, "y": 0, "type": "rampe", "d": -1}, {"x": 1, "y": 5, "type": "tremplin", "d": 1}], "fiches": ["tapis", "tremplin", "fixe"]},
    {"nom": "Exemple difficile", "l": 6, "h": 7, "fixes": {"2,1": "#", "0,4": "#", "5,1": "D", "1,3": "E1", "3,4": "S1", "1,6": "#", "0,1": "#"}, "rouge": {"depart": 1, "arrivee": 5}, "bleue": {"depart": 0, "arrivee": 0}, "stock": {"rampe": 2, "bascule": 1, "tremplin": 1}, "solution": [{"x": 0, "y": 0, "type": "rampe", "d": 1}, {"x": 3, "y": 5, "type": "bascule", "d": 1}, {"x": 2, "y": 6, "type": "tremplin", "d": -1}, {"x": 4, "y": 6, "type": "rampe", "d": 1}], "fiches": ["tuyau", "bascule", "tremplin", "fixe"]},
    {"nom": "Grand plateau", "l": 7, "h": 9, "fixes": {"4,6": "#", "6,4": "b", "1,4": ">", "2,4": ">", "6,3": "#", "1,3": "#", "5,1": "#", "3,8": "#", "1,1": "#", "2,7": "#", "2,2": "#"}, "rouge": {"depart": 1, "arrivee": 4}, "bleue": {"depart": 0, "arrivee": 0}, "verte": {"depart": 6, "arrivee": 5}, "stock": {"rampe": 4}, "solution": [{"x": 6, "y": 2, "type": "rampe", "d": -1}, {"x": 1, "y": 0, "type": "rampe", "d": 1}, {"x": 3, "y": 7, "type": "rampe", "d": 1}, {"x": 2, "y": 1, "type": "rampe", "d": 1}], "fiches": ["verte", "porte", "tapis"]},
  ];
  if (typeof module === "object" && module.exports) module.exports = ESSAIS; else racine.ESSAIS = ESSAIS;
})(typeof window === "object" ? window : globalThis);
