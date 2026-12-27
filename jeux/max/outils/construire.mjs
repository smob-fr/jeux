#!/usr/bin/env node
// Construit Max et l'Œil de Jade :
// 1. installe le kit commun (format global) dans kit/, pour jouer et tester depuis la racine du jeu ;
// 2. copie le jeu et le kit dans www/, le dossier web de l'appli (webDir de Capacitor) et du site.
//    avec les vidéos et les démos de nos autres jeux (promo/, autopromotion).
// Les niveaux (levels.js) sont générés à part : python3 outils/niveaux.py.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const WWW = join(RACINE, "www");
rmSync(WWW, { recursive: true, force: true });
mkdirSync(WWW);
execFileSync(process.execPath, [join(RACINE, "../../kit/outils/installer.mjs"), RACINE, join(RACINE, "kit"), "--global", `--promo=${WWW}`], { stdio: "inherit" });
for (const f of ["index.html", "privacy.html", "game.js", "levels.js", "mondes.js", "sw.js", "manifest.webmanifest", ".nojekyll", "icons", "images", "fonts", "kit"]) {
  cpSync(join(RACINE, f), join(WWW, f), { recursive: true });
}
console.log("www/ prêt");
