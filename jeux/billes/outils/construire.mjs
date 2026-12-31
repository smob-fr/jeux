#!/usr/bin/env node
// Construit www/ (webDir) : le jeu, les fichiers de web/ (polices, icônes, manifeste, confidentialité), le kit
// et les démos des autres jeux (autopromotion).
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const JEU = join(dirname(fileURLToPath(import.meta.url)), ".."), WWW = join(JEU, "www");
rmSync(WWW, { recursive: true, force: true });
mkdirSync(WWW);
cpSync(join(JEU, "web"), WWW, { recursive: true });
for (const f of ["index.html", "moteur.js", "trajet.js", "niveaux.js"]) copyFileSync(join(JEU, f), join(WWW, f));
execFileSync(process.execPath, [join(JEU, "../../kit/outils/installer.mjs"), JEU, join(WWW, "kit"), "--global", `--promo=${WWW}`], { stdio: "inherit" });
console.log("www/ prêt");
