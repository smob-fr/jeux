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
process.exit(echecs ? 1 : 0);
