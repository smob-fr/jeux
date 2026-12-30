#!/usr/bin/env node
// Vérifie les 100 niveaux de l'aventure (construits par outils/construire-niveaux.mjs). La banquise suit le
// parcours du pingouin parfait avec « marge » secondes de retard. Règles :
// - le parcours parfait arrive au bout, en 12 à 75 s ; Plume ne fait aucun « Boum » au 1-1 ni sur les niveaux « parcours » ;
// - aucune pente trop raide (plus de 1,1, environ 48°) : pas de montée qui se casse brutalement ;
// - le « bon » robot (règles simples, ce que disent les bulles d'aide) arrive au bout du 1-1 et du 1-2,
//   sans aucun « Boum » au 1-1 ;
// - à partir du 1-2, un pingouin qui ne fait rien se fait rattraper ;
// - au moins 20 poissons par niveau ;
// - 1-1 à 1-3 : Plume monitrice (niveau.f) ; à partir du 1-4 : défi de Plume (niveau.d) qui arrive au bout ;
// - sans fin : le débutant fait au plus 2 « Boum » sur les 300 premiers mètres et n'y est pas rattrapé.
// Affiche un tableau avec --detail. Code de sortie 1 si une règle n'est pas tenue.
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("./robots.cjs");
const { Pingo } = R;
const detail = process.argv.includes("--detail");
let erreurs = 0;
const faux = (msg) => { console.log("✗ " + msg); erreurs++; };
const court = (r, n) => (r.etat === "gagne" ? "✓" : `✗ ${Math.round(100 * r.m / n.long)} %`).padEnd(7);
if (detail) console.log("niveau  long.  marge │ parfait                 │ sauts eau pente │ bon     débutant rien");
for (const M of Pingo.MONDES) {
  for (let i = 1; i <= Pingo.NIVEAUX_PAR_MONDE; i++) {
    const n = Pingo.niveau(M.id, i);
    if (!n) { faux(`${M.id}-${i} : pas construit (npm run construire)`); continue; }
    const pf = Pingo.rejouer(n);
    let pente = 0;
    const T = Pingo.creerPartie({ niveau: n, rejeu: true }).terrain;
    for (let x = 0; x < n.long * Pingo.PX_PER_M; x += 25) pente = Math.max(pente, Math.abs(T.pente(x)));
    const b = R.jouer({ niveau: n }, R.bon()), d = R.jouer({ niveau: n }, R.debutant()), r = R.jouer({ niveau: n }, R.rien());
    const total = n.poissonsFixes.reduce((s, [, , t]) => s + Pingo.POISSONS[t].valeur, 0);
    if (detail) console.log(`${n.id.padEnd(6)} ${String(n.long).padStart(5)} ${String(n.marge).padStart(4)} s │ ${pf.temps.toFixed(1).padStart(5)} s P${String(pf.parfaits).padEnd(2)} B${pf.boums} 🐟${String(total).padStart(4)} │ ${String(n.sauts ?? "?").padStart(4)} ${String(n.eaux.length).padStart(3)} ${pente.toFixed(2)} │ ${court(b, n)} ${court(d, n)}  ${court(r, n)}`);
    if (pf.etat !== "gagne") faux(`${n.id} : le parcours parfait n'arrive pas au bout`);
    if (pf.temps < 12 || pf.temps > 75) faux(`${n.id} : parcours parfait en ${pf.temps.toFixed(0)} s (hors de 12 à 75 s)`);
    // Plume (monitrice ou défi) glisse proprement : aucun « Boum » au 1-1 et sur les niveaux « parcours ».
    // (10/12 : le parcours de référence que suit la banquise, lui, en fait sur le relief « parcours », où un Boum
    //  coûte peu ; avant, la règle était « au plus un Boum du parcours de référence au 1-1 »)
    const plume = n.f || n.d;
    if (plume && (n.id === "1-1" || n.indulgence)) {
      const pl = Pingo.rejouer({ ...n, entrees: plume });
      if (pl.boums > 0) faux(`${n.id} : Plume fait ${pl.boums} « Boum »`);
    }
    if (pente > 1.1) faux(`${n.id} : pente trop raide (${pente.toFixed(2)})`);
    if (M.id === 1 && i <= 2 && b.etat !== "gagne") faux(`${n.id} : le bon robot n'arrive pas au bout (${b.m} m sur ${n.long})`);
    if (n.id === "1-1" && b.atter.boum + b.atter.tete > 0) faux(`1-1 : le bon robot fait ${b.atter.boum} « Boum »`);
    if ((M.id > 1 || i >= 2) && r.etat === "gagne") faux(`${n.id} : un pingouin qui ne fait rien arrive au bout`);
    if (total < 20) faux(`${n.id} : trop peu de poissons (${total})`);
    if (M.id === 1 && i <= 3 ? !n.f : !n.d) faux(`${n.id} : pas de Plume (${M.id === 1 && i <= 3 ? "monitrice" : "défi"})`);
    if (n.d && Pingo.rejouer({ ...n, entrees: n.d }).etat !== "gagne") faux(`${n.id} : Plume n'arrive pas au bout du défi`);
  }
}
// Mode sans fin : départ facile. Depuis 0.40.0 (bosses de l'aventure, où il faut piquer), le débutant (qui ne pique
// jamais) fait au plus 2 « Boum » sur les 300 premiers mètres et n'y est pas rattrapé (avant : aucun « Boum »).
for (let graine = 1; graine <= 10; graine++) {
  let boum = 0;
  const g = Pingo.creerPartie({ graine, on: (t, x) => { if (t === "atterrissage" && (x.type === "boum" || x.type === "tete") && g.m < 300) boum++; } });
  const robot = R.debutant();
  while (g.etat === "jeu" && g.m < 320) { g.hold = robot(g); g.step(Pingo.SOUS_PAS); }
  if (boum > 2) faux(`sans fin (graine ${graine}) : ${boum} « Boum » dans les 300 premiers mètres`);
  if (g.etat !== "jeu") faux(`sans fin (graine ${graine}) : le débutant est rattrapé avant 320 m`);
}
console.log(erreurs ? `\n${erreurs} problème(s) dans les niveaux` : `✓ niveaux : ${Pingo.MONDES.length * Pingo.NIVEAUX_PAR_MONDE} niveaux vérifiés, départ du mode sans fin facile`);
process.exit(erreurs ? 1 : 0);
