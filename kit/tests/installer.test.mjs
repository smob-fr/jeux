// Tests de kit/outils/installer.mjs : format modules ES et format global (window.Kit).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { construireGlobal, installerModules, modulesOrdonnes, copierPromos, lireJeu, KIT } from "../outils/installer.mjs";

const JEU = { id: "essai", nom: "Essai", version: "1.0", admob: { test: true }, produits: [] };
const exportsIndex = () => [...readFileSync(join(KIT, "index.js"), "utf8").matchAll(/export \{([^}]*)\}/g)]
  .flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean)).sort();

test("ordre des modules : chaque module vient après ceux qu'il importe", () => {
  const ordre = modulesOrdonnes();
  assert.ok(ordre.indexOf("config.js") < ordre.indexOf("ads.js"));
  assert.ok(ordre.indexOf("ads.js") < ordre.indexOf("fenetres.js"));
  assert.ok(ordre.indexOf("boutique.js") < ordre.indexOf("reglages.js"));
  assert.ok(!ordre.includes("index.js"));
});

test("format global : un script valide qui expose exactement les noms de kit/index.js, déjà configuré", () => {
  const { js, css, noms } = construireGlobal(JEU);
  assert.deepEqual([...noms].sort(), exportsIndex(), "kit/index.js et le format global exposent les mêmes noms");
  const fenetre = {};
  vm.runInNewContext(js, { window: fenetre, console, setTimeout, clearTimeout, setInterval, clearInterval });
  assert.equal(typeof fenetre.Kit.Ads.maybeInterstitial, "function");
  assert.equal(fenetre.Kit.config().nom, "Essai");
  assert.ok(Object.isFrozen(fenetre.Kit));
  assert.match(css, /\.kit-btn/);
});

test("format modules : tous les fichiers du kit, la feuille de style et jeu.js", async () => {
  const dest = mkdtempSync(join(tmpdir(), "kit-"));
  try {
    installerModules(JEU, dest);
    const fichiers = readdirSync(dest);
    for (const f of readdirSync(KIT).filter((f) => f.endsWith(".js"))) assert.ok(fichiers.includes(f), f);
    assert.ok(readdirSync(join(dest, "styles")).includes("base.css"));
    const jeu = (await import(join(dest, "jeu.js"))).default;
    assert.deepEqual(jeu, JEU);
    const kit = await import(join(dest, "index.js"));
    assert.deepEqual(Object.keys(kit).sort(), exportsIndex());
  } finally { rmSync(dest, { recursive: true, force: true }); }
});

test("autopromo : affiche et démo des autres jeux copiées aux adresses données au jeu, liens Google Play", () => {
  const web = mkdtempSync(join(tmpdir(), "promo-")), jeu = join(KIT, "../jeux/melopop");
  try {
    copierPromos(jeu, web);
    const autres = lireJeu(jeu, { medias: true }).autopromo.jeux.filter((j) => j.demo);
    assert.deepEqual(autres.map((j) => j.id).sort(), ["billes", "caroule", "maxjade"]);
    for (const j of autres) {
      for (const f of [j.affiche, j.demo]) assert.ok(readFileSync(join(web, f)).length > 1000, f);
      // Mécabille n'est pas encore sur Google Play : pas de lien, donc pas montré dans les applis (autopromo.android à true ensuite)
      assert.equal(j.android, j.id === "billes" ? "" : `https://play.google.com/store/apps/details?id=fr.smob.${j.id}`);
    }
    assert.ok(!lireJeu(jeu).autopromo.jeux.some((j) => j.demo), "sans copie, pas d'adresse");
  } finally { rmSync(web, { recursive: true, force: true }); }
});
