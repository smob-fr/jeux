#!/usr/bin/env node
// Prépare le projet Android d'un jeu (dossier android/ créé par « npx cap add android ») pour une version
// à envoyer sur Google Play. À lancer depuis le dossier du jeu, après « npm run admob:config ».
//
//   node ../../kit/outils/preparer-android.mjs
//
// - numéro de version : versionName = jeu.json › version ; versionCode = variable ANDROID_VERSION_CODE
//   (GitHub Actions : numéro de la fabrication) ou, à défaut, calculé depuis la version (1.2.3 → 10203) ;
// - orientation : jeu.json › orientation = "paysage" → l'écran reste en paysage (sensorLandscape) ;
// - signature : si les variables ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS et
//   ANDROID_KEY_PASSWORD existent, la version « release » est signée avec cette clé d'envoi ; sinon elle sort
//   non signée (utile pour vérifier que la fabrication marche).
// Le script peut être relancé sans risque (il ne répète pas ses modifications).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dossier = process.cwd();
const jeu = JSON.parse(readFileSync(join(dossier, "jeu.json"), "utf8"));
const gradle = join(dossier, "android", "app", "build.gradle");
const manifeste = join(dossier, "android", "app", "src", "main", "AndroidManifest.xml");
if (!existsSync(gradle)) { console.error("Pas de projet Android : lance d'abord « npm run add:android »."); process.exit(1); }

const [maj = 0, min = 0, cor = 0] = String(jeu.version || "1.0.0").split(".").map((n) => parseInt(n, 10) || 0);
const versionCode = parseInt(process.env.ANDROID_VERSION_CODE || "", 10) || maj * 10000 + min * 100 + cor;
const versionName = jeu.version || "1.0.0";

let g = readFileSync(gradle, "utf8");
g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`).replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
if (!g.includes("signingConfigs {")) {
  g = g.replace(/\n(\s*)buildTypes \{/, `
$1// clé d'envoi Google Play, fournie par des variables d'environnement (secrets GitHub), jamais dans le dépôt
$1signingConfigs {
$1    release {
$1        if (System.getenv("ANDROID_KEYSTORE_FILE")) {
$1            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))
$1            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
$1            keyAlias System.getenv("ANDROID_KEY_ALIAS")
$1            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
$1        }
$1    }
$1}
$1buildTypes {`);
  g = g.replace(/(\n\s*release \{\n)(\s*)(minifyEnabled)/, `$1$2if (System.getenv("ANDROID_KEYSTORE_FILE")) signingConfig signingConfigs.release\n$2$3`);
}
writeFileSync(gradle, g);

let m = readFileSync(manifeste, "utf8");
if (jeu.orientation === "paysage" && !m.includes("android:screenOrientation")) {
  m = m.replace(/<activity\b/, `<activity\n            android:screenOrientation="sensorLandscape"`);
  writeFileSync(manifeste, m);
}
console.log(`✓ Android : version ${versionName} (code ${versionCode})${jeu.orientation === "paysage" ? ", paysage" : ""}${process.env.ANDROID_KEYSTORE_FILE ? ", signée" : ", non signée (pas de clé fournie)"}`);
