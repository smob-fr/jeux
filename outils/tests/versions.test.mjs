// Tests de outils/verifier-versions.mjs (logique pure, sans git).
import { test } from "node:test";
import assert from "node:assert/strict";
import { jeuxChanges, oublis, plusGrande } from "../verifier-versions.mjs";

const STATUTS = { max: "production", melopop: "production", pingo: "prototype" };

test("comparaison des numéros", () => {
  assert.ok(plusGrande("1.0.10", "1.0.9"));
  assert.ok(plusGrande("1.1", "1.0.9"));
  assert.ok(!plusGrande("1.0.6", "1.0.6"));
  assert.ok(!plusGrande("1.0", "1.0.0"));
  assert.ok(!plusGrande("0.9.9", "1.0.0"));
});

test("jeux changés : ni la documentation ni les tests ne comptent, le kit compte pour la production", () => {
  assert.deepEqual(jeuxChanges(["jeux/max/game.js"], STATUTS), ["max"]);
  assert.deepEqual(jeuxChanges(["jeux/max/CLAUDE.md", "jeux/max/outils/tests/kit.test.js", "jeux/pingo/tests/e2e.mjs", "jeux/max/docs/a.html", "outils/x.mjs", "README.md"], STATUTS), []);
  assert.deepEqual(jeuxChanges(["kit/ads.js"], STATUTS), ["max", "melopop"]);
  assert.deepEqual(jeuxChanges(["kit/README.md", "kit/tests/regles.test.mjs"], STATUTS), []);
});

test("oublis : numéro inchangé ou plus petit, jamais un nouveau jeu", () => {
  assert.deepEqual(oublis(["max", "melopop", "pingo"], { max: "1.0.6", melopop: "2.2.5" }, { max: "1.0.6", melopop: "2.2.6", pingo: "0.1.0" }), ["max"]);
});
