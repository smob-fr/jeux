#!/usr/bin/env node
// Jeux à tester pour un ensemble de changements (utilisé par .github/workflows/tests.yml et pages.yml).
//
//   node outils/jeux-modifies.mjs <base> [<tête>]               compare <base>…<tête> (tête : HEAD par défaut)
//   node outils/jeux-modifies.mjs --frontiere <base> [<tête>]   en plus, vérifie la règle des prototypes
//
// Écrit sur la sortie une liste JSON de dossiers de jeux, par exemple ["pingo"] :
// - un fichier dans jeux/<nom>/ : ce jeu ;
// - un fichier commun (kit/, outils/, package.json, .github/…) : tous les jeux ;
// - seulement de la documentation (docs/, *.md à la racine) : aucun jeu ;
// - base inconnue (premier envoi d'une branche, historique incomplet, lancement à la main) : tous les jeux.
//
// Règle des prototypes (--frontiere, 11/12, demande du propriétaire) : un jeu au statut « prototype »
// (jeu.json) est en développement ; une demande de fusion qui le modifie ne touche qu'à lui (et à la
// documentation). Jamais au code commun (kit/, outils/, .github/…), ni à un autre jeu : un changement commun
// passe par sa propre demande de fusion, testée sur tous les jeux, dont ceux en production.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { listerJeux } from "./verifier-jeux.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Statut de chaque jeu (« production » ou « prototype ») lu dans son jeu.json. */
export function statuts() {
  const s = {};
  for (const n of listerJeux()) {
    const f = join(RACINE, "jeux", n, "jeu.json");
    try { s[n] = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).statut || "production" : "production"; } catch { s[n] = "production"; }
  }
  return s;
}

/** Classe des fichiers modifiés : jeux touchés, fichiers communs, problèmes de la règle des prototypes. */
export function analyser(fichiers, statutDe = statuts()) {
  const tous = Object.keys(statutDe).sort();
  const parJeu = {}, communs = [];
  for (const f of fichiers) {
    const m = f.match(/^jeux\/([^/]+)\//);
    if (m && tous.includes(m[1])) { (parJeu[m[1]] ||= []).push(f); continue; }
    if (/^docs\//.test(f) || /^[^/]+\.md$/.test(f)) continue;   // documentation : rien à tester
    communs.push(f);
  }
  const touches = Object.keys(parJeu).sort();
  const jeux = communs.length ? tous : touches;
  const problemes = [];
  for (const p of touches.filter((n) => statutDe[n] === "prototype")) {
    const autres = touches.filter((n) => n !== p);
    if (communs.length) problemes.push(`le prototype « ${p} » est modifié avec des fichiers communs : ${communs.slice(0, 5).join(", ")}${communs.length > 5 ? "…" : ""}`);
    if (autres.length) problemes.push(`le prototype « ${p} » est modifié avec d'autres jeux : ${autres.join(", ")}`);
  }
  return { jeux, touches, communs, problemes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const frontiere = args.includes("--frontiere");
  const [base, tete = "HEAD"] = args.filter((a) => a !== "--frontiere");
  let fichiers = null;
  try {
    if (base && !/^0+$/.test(base)) fichiers = execFileSync("git", ["diff", "--name-only", `${base}...${tete}`], { cwd: RACINE, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch { fichiers = null; }
  if (!fichiers) { process.stdout.write(JSON.stringify(listerJeux())); process.exit(0); }
  const r = analyser(fichiers);
  process.stdout.write(JSON.stringify(r.jeux));
  if (frontiere && r.problemes.length) {
    console.error("\n✗ Règle des prototypes : une demande de fusion qui modifie un jeu prototype ne touche qu'à lui.");
    for (const p of r.problemes) console.error("  - " + p);
    console.error("  Sépare le changement commun (ou celui de l'autre jeu) dans sa propre demande de fusion :");
    console.error("  elle sera testée sur tous les jeux, dont ceux en production (voir CLAUDE.md › Jeux en production et prototypes).");
    process.exit(1);
  }
}
