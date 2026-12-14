// Vérifie chaque niveau par recherche de toutes les solutions. Code de sortie 1 en cas d'échec.
const B = require("../moteur.js");
const NIVEAUX = require("../niveaux.js");
let echecs = 0;
NIVEAUX.forEach((n, i) => {
  const sols = B.resoudre(n);
  const total = (n.stock.rampe || 0) + (n.stock.bascule || 0);
  const pb = [];
  if (B.simuler(n, []).gagne) pb.push("gagné sans rien poser");
  if (!sols.length) pb.push("aucune solution");
  if (sols.some((s) => s.length < total)) pb.push("une pièce est inutile");
  if (!B.simuler(n, n.solution).gagne) pb.push("la solution enregistrée échoue");
  if (n.stock.bascule && B.resoudre(n, { rampe: total }).length) pb.push("la bascule n'est pas nécessaire");
  const bouton = Object.keys(n.fixes).find((k) => n.fixes[k] === "O");
  if (bouton) {
    const fixes = { ...n.fixes }; delete fixes[bouton];
    if (B.resoudre({ ...n, fixes }).length) pb.push("le bouton n'est pas nécessaire");
  }
  console.log(`${pb.length ? "✗" : "✓"} niveau ${i + 1} « ${n.nom} » : ${sols.length} solution(s)${pb.length ? " — " + pb.join(", ") : ""}`);
  echecs += pb.length;
});
// Escalier : une case sur le côté et une vers le bas. Rien ne se traverse.
const essai = (x, fixes, d) => B.simuler({ l: 3, h: 3, fixes, rouge: { depart: x, arrivee: 0 } }, [{ x, y: 1, type: "rampe", d }]);
for (const [nom, obtenu, attendu] of [["bloc sur le côté", essai(0, { "1,1": "#" }, 1).arrets.rouge, "bloc"], ["bord", essai(0, {}, -1).arrets.rouge, "mur"],
  ["rampes côte à côte", essai(0, { "1,1": "G" }, 1).arrets.rouge, "rampe"], ["trappe sur le côté", essai(0, { "1,1": "T" }, 1).arrets.rouge, "trappe"],
  ["bloc à l'arrivée de la rampe", essai(0, { "1,2": "#" }, 1).arrets.rouge, "bloc"]]) {
  const bon = obtenu === attendu;
  console.log(`${bon ? "✓" : "✗"} ${nom} : la bille s'arrête`);
  if (!bon) echecs++;
}
const pas = essai(0, {}, 1).etapes.map((e) => e.billes[0].x + "," + e.billes[0].y).join(" ");
const escalier = pas === "0,-1 0,0 0,1 1,2 1,3";
console.log(`${escalier ? "✓" : "✗"} la rampe envoie la bille en diagonale`);
if (!escalier) echecs++;
process.exit(echecs ? 1 : 0);
