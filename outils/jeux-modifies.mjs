#!/usr/bin/env node
// Jeux à tester pour un ensemble de changements (utilisé par .github/workflows/tests.yml).
//
//   node outils/jeux-modifies.mjs <base> [<tête>]   compare <base>…<tête> (tête : HEAD par défaut)
//
// Écrit sur la sortie une liste JSON de dossiers de jeux, par exemple ["pingo"] :
// - un fichier dans jeux/<nom>/ : ce jeu ;
// - un fichier commun (kit/, outils/, package.json, .github/…) : tous les jeux ;
// - seulement de la documentation (docs/, *.md à la racine) : aucun jeu ;
// - base inconnue (premier envoi d'une branche, historique incomplet) : tous les jeux.
import { execFileSync } from "node:child_process";
import { listerJeux } from "./verifier-jeux.mjs";

const [base, tete = "HEAD"] = process.argv.slice(2);
const tous = listerJeux();
let fichiers = null;
try {
  if (base && !/^0+$/.test(base)) fichiers = execFileSync("git", ["diff", "--name-only", `${base}...${tete}`], { encoding: "utf8" }).split("\n").filter(Boolean);
} catch { fichiers = null; }

let jeux;
if (!fichiers) jeux = tous;
else {
  const choisis = new Set();
  let commun = false;
  for (const f of fichiers) {
    const m = f.match(/^jeux\/([^/]+)\//);
    if (m) { if (tous.includes(m[1])) choisis.add(m[1]); continue; }
    if (/^docs\//.test(f) || /^[^/]+\.md$/.test(f)) continue;   // documentation : rien à tester
    commun = true;
  }
  jeux = commun ? tous : tous.filter((j) => choisis.has(j));
}
process.stdout.write(JSON.stringify(jeux));
