// Vérifie chaque niveau par recherche de toutes les solutions. Code de sortie 1 en cas d'échec.
const B = require("../moteur.js");
const NIVEAUX = require("../niveaux.js"), ESSAIS = require("../essais.js");
let echecs = 0;
const verifier = (nom) => (n, i) => {
  const sols = B.resoudreVite(n).solutions;
  const total = Object.values(n.stock).reduce((a, b) => a + b, 0);
  const pb = [];
  if (B.simuler(n, []).gagne) pb.push("gagné sans rien poser");
  if (!sols.length) pb.push("aucune solution");
  if (sols.some((s) => s.length < total)) pb.push("une pièce est inutile");
  if (!B.simuler(n, n.solution).gagne) pb.push("la solution enregistrée échoue");
  if (n.stock.bascule && B.resoudreVite(n, { ...n.stock, bascule: 0, rampe: (n.stock.rampe || 0) + n.stock.bascule }).solutions.length) pb.push("la bascule n'est pas nécessaire");
  if (n.stock.tremplin && B.resoudreVite(n, { ...n.stock, tremplin: 0, rampe: (n.stock.rampe || 0) + n.stock.tremplin }).solutions.length) pb.push("le tremplin n'est pas nécessaire");
  const bouton = Object.keys(n.fixes).find((k) => n.fixes[k] === "O");
  if (bouton) {
    const fixes = { ...n.fixes }; delete fixes[bouton];
    if (B.resoudreVite({ ...n, fixes }).solutions.length) pb.push("le bouton n'est pas nécessaire");
  }
  console.log(`${pb.length ? "✗" : "✓"} ${nom} ${i + 1} « ${n.nom} » : ${sols.length} solution(s)${pb.length ? " — " + pb.join(", ") : ""}`);
  echecs += pb.length;
};
NIVEAUX.forEach(verifier("niveau"));
ESSAIS.forEach(verifier("essai"));
// la recherche rapide trouve les mêmes solutions minimales que la recherche complète
const cleSol = (s) => s.map((p) => p.x + "," + p.y + p.type[0] + p.d).sort().join(" ");
const memes = NIVEAUX.every((n) => {
  const tout = B.resoudre(n).map(cleSol), vite = B.resoudreVite(n).solutions.map(cleSol).sort();
  const minimales = tout.filter((a) => !tout.some((b) => b !== a && b.split(" ").every((p) => a.split(" ").includes(p)))).sort();
  return JSON.stringify(minimales) === JSON.stringify(vite);
});
console.log(`${memes ? "✓" : "✗"} recherche rapide = recherche complète`);
if (!memes) echecs++;
// nouveaux éléments
const trajetDe = (n, p = []) => B.simuler({ l: 5, h: 5, fixes: {}, ...n }, p).etapes.map((e) => e.billes.map((b) => b.x + "," + b.y + (b.arret ? "!" + b.arret : "")).join("|")).join(" ");
for (const [nom, obtenu, attendu] of [
  ["porte de sa couleur : la bille passe", trajetDe({ fixes: { "1,2": "r" }, rouge: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,1 1,2 1,3 1,4 1,5"],
  ["porte d'une autre couleur : la bille s'arrête", trajetDe({ fixes: { "1,2": "r" }, bleue: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,1 1,1!porte"],
  ["tapis : poussée jusqu'au bout, puis chute", trajetDe({ fixes: { "1,1": ">", "2,1": ">" }, rouge: { depart: 1, arrivee: 3 } }), "1,-1 1,0 1,1 2,1 3,1 3,2 3,3 3,4 3,5"],
  ["tuyau : la bille ressort par l'autre bout", trajetDe({ fixes: { "0,1": "E1", "3,3": "S1" }, rouge: { depart: 0, arrivee: 3 } }), "0,-1 0,0 0,1 3,3 3,4 3,5"],
  ["tremplin : case d'arrivée prise, la bille reste dessus", trajetDe({ fixes: { "3,2": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin : pas la place au-dessus, la bille reste dessus", trajetDe({ fixes: { "2,1": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin : bloc au-dessus de l'arrivée, la bille reste dessus", trajetDe({ fixes: { "3,1": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin sur la première ligne : la bille ne sort pas du cadre", trajetDe({ rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 0, type: "tremplin", d: 1 }]), "1,-1 1,0 1,0!mur"],
  ["tremplin : saut par-dessus un bloc", trajetDe({ fixes: { "2,2": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 3,3 3,4 3,5"],
]) {
  console.log(`${obtenu === attendu ? "✓" : "✗"} ${nom}`);
  if (obtenu !== attendu) echecs++;
}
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
