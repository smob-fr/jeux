#!/usr/bin/env node
// Vérifie qu'un jeu modifié a un nouveau numéro de version (jeu.json › version), pour que le numéro affiché
// sur l'accueil du jeu dise vraiment quelle version on joue. Utilisé par tests.yml et pages.yml.
//
//   node outils/verifier-versions.mjs <référence>     origin/main, ou le commit de la dernière publication
//
// - fichiers comptés : ceux changés depuis l'ancêtre commun avec <référence> ;
// - la documentation (*.md, docs/) et les tests d'un jeu ne changent pas le jeu : pas de nouveau numéro ;
// - le code du kit (kit/*.js, kit/styles/) est copié dans tous les jeux : nouveau numéro pour ceux en production
//   (pas pour les prototypes, qu'une même branche n'a pas le droit de modifier, voir jeux-modifies.mjs) ;
// - le numéro doit être plus grand que celui de <référence>, même si une autre branche l'a augmenté entre-temps.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { statuts } from "./jeux-modifies.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Vrai si la version a est plus grande que b (« 1.0.10 » > « 1.0.9 »). */
export function plusGrande(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split(".").map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

/** Jeux dont le contenu change avec ces fichiers. */
export function jeuxChanges(fichiers, statutDe) {
  const jeux = new Set();
  for (const f of fichiers) {
    if (/^kit\/([^/]+\.js|styles\/.+)$/.test(f)) {
      for (const n of Object.keys(statutDe)) if (statutDe[n] === "production") jeux.add(n);
      continue;
    }
    const m = f.match(/^jeux\/([^/]+)\/(.+)$/);
    if (m && m[1] in statutDe && !/\.md$|^docs\/|^(outils\/)?tests\//.test(m[2])) jeux.add(m[1]);
  }
  return [...jeux].sort();
}

/** Jeux changés sans numéro plus grand. avant[n] absent : nouveau jeu, rien à comparer. */
export function oublis(jeux, avant, apres) {
  return jeux.filter((n) => avant[n] && !plusGrande(apres[n], avant[n]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ref = process.argv[2];
  if (!ref) { console.error("Usage : node outils/verifier-versions.mjs <référence>"); process.exit(2); }
  const git = (...args) => execFileSync("git", args, { cwd: RACINE, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const jeux = jeuxChanges(git("diff", "--name-only", `${ref}...HEAD`).split("\n").filter(Boolean), statuts());
  const avant = {}, apres = {};
  for (const n of jeux) {
    const f = `jeux/${n}/jeu.json`;
    apres[n] = JSON.parse(readFileSync(join(RACINE, f), "utf8")).version;
    if (git("ls-tree", "--name-only", ref, "--", f).trim()) avant[n] = JSON.parse(git("show", `${ref}:${f}`)).version;
    console.log(`${n} : ${avant[n] || "nouveau"} → ${apres[n]}`);
  }
  const manque = oublis(jeux, avant, apres);
  for (const n of manque) console.error(`✗ ${n} a changé, mais sa version (${apres[n]}) n'est pas plus grande que ${avant[n]} : augmente-la dans jeux/${n}/jeu.json et package.json.`);
  if (manque.length) process.exit(1);
  console.log(jeux.length ? "✓ Numéros de version augmentés." : "✓ Aucun jeu modifié.");
}
