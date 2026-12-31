#!/usr/bin/env node
// Tests de bout en bout de Mélo Pop, dans Chromium piloté par Playwright.
//
//   node tests/e2e.mjs            tous les tests
//   node tests/e2e.mjs boutique   seulement les tests dont le nom contient « boutique »
//
// Le script sert lui-même le dossier www/ (les modules ES ne marchent pas en file://), ouvre une page
// neuve par test, avec une sauvegarde préparée, et pilote le jeu comme un joueur (souris, doigt).
// Code de sortie : 0 si tout passe, 1 sinon.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch {
  console.error("Playwright est introuvable. Une seule fois, à la racine du dépôt : npm install && npx playwright install chromium");
  process.exit(2);
}

const WWW = resolve(dirname(fileURLToPath(import.meta.url)), "..", "www"); // construit avec le kit par « npm run build »
const CLE = "melopop.v1";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

function serveur() {
  return new Promise((ok) => {
    const s = http.createServer(async (req, res) => {
      let f = decodeURIComponent(req.url.split("?")[0]);
      if (f.endsWith("/")) f += "index.html";
      const p = join(WWW, f);
      if (!p.startsWith(WWW)) { res.writeHead(403); res.end(); return; }
      try {
        const d = await readFile(p);
        res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" });
        res.end(d);
      } catch { res.writeHead(404); res.end(); }
    });
    s.listen(0, "127.0.0.1", () => ok(s));
  });
}

class Echec extends Error {}
const verifier = (cond, msg) => { if (!cond) throw new Echec(msg); };
/** Clic sur un élément visible (les boutons du jeu sont animés, donc jamais « stables » pour Playwright). */
async function clic(page, sel) { await page.waitForSelector(sel, { state: "visible" }); await page.click(sel, { force: true }); }

/* ---------- aides ---------- */
const lireSauvegarde = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), CLE);
const accueil = (page) => page.waitForSelector("#home.active", { timeout: 8000 });
const fenetre = (page) => page.waitForSelector("#kit-fenetre.open:not(.closing)");
async function bouton(page, act) {
  await fenetre(page);
  await clic(page, `#kit-fenetre-boite [data-act="${act}"]`);
  await page.waitForTimeout(300);
}
/** Fait glisser une note de la case a vers la case b, à la souris. */
async function glisser(page, a, b) {
  const box = await page.locator("#board").boundingBox();
  const cell = box.width / 8;
  const pos = ([r, c]) => [box.x + (c + 0.5) * cell, box.y + (r + 0.5) * cell];
  const [x1, y1] = pos(a), [x2, y2] = pos(b);
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 6 });
  await page.mouse.up();
}
/** Cherche un échange qui aligne 3 notes, d'après l'état du jeu exposé pour le débogage. */
function trouverCoup(page) {
  return page.evaluate(() => {
    const g = window.__melopop.state.grid.map((row) => row.map((t) => (t ? t.color : null)));
    const N = g.length;
    const at = (r, c) => (r >= 0 && r < N && c >= 0 && c < N ? g[r][c] : null);
    const aligne = (r, c) => {
      const k = at(r, c);
      if (k === null || k < 0) return false;
      let h = 1, v = 1;
      for (let i = c - 1; at(r, i) === k; i--) h++;
      for (let i = c + 1; at(r, i) === k; i++) h++;
      for (let i = r - 1; at(i, c) === k; i--) v++;
      for (let i = r + 1; at(i, c) === k; i++) v++;
      return h >= 3 || v >= 3;
    };
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++)
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const r2 = r + dr, c2 = c + dc;
          if (r2 >= N || c2 >= N) continue;
          [g[r][c], g[r2][c2]] = [g[r2][c2], g[r][c]];
          const ok = aligne(r, c) || aligne(r2, c2);
          [g[r][c], g[r2][c2]] = [g[r2][c2], g[r][c]];
          if (ok) return [[r, c], [r2, c2]];
        }
    return null;
  });
}
/** Lance le niveau `index` depuis la carte, comme un joueur. */
async function jouerNiveau(page, index) {
  await clic(page, "#play");
  await page.waitForSelector("#map.active");
  await clic(page, `.node[data-level="${index}"]`);
  await bouton(page, "play");
  await page.waitForSelector("#game.active");
  // Présentation de l'objectif, puis le plateau devient jouable.
  await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
}
// Après un coup ou un bonus, les cascades (notes qui tombent, combinaisons en chaîne) durent de 1 à
// plus de 8 s selon le plateau, tiré au hasard : on leur laisse largement le temps de finir.
const FIN_CASCADES = 30000;
const DEJA_JOUE = { tutorialDone: true, boosterTutoDone: true, notif: false, intros: { collect: true, bomb: true, ice: true, star: true, combo: true, ice2: true } };

/* ---------- tests ---------- */
const TESTS = [
  {
    nom: "Premier lancement : le tutoriel guidé se joue jusqu'au bout",
    async run(page) {
      await accueil(page);
      verifier((await page.textContent("#play-label")).includes("Commencer"), "le bouton devrait dire « Commencer »");
      await clic(page, "#play");
      await page.waitForSelector("#game.active");
      // après chaque coup guidé, la bulle suivante n'arrive qu'à la fin des cascades (notes tombées au hasard)
      const suite = async () => { await page.waitForSelector("#kit-tuto-ok", { state: "visible", timeout: FIN_CASCADES }); await clic(page, "#kit-tuto-ok"); await page.waitForTimeout(250); };
      await suite(); await suite(); // objectif, coups
      await page.waitForSelector("#kit-tuto-main:not([hidden])", { state: "attached" });
      await glisser(page, [5, 2], [6, 2]);
      await suite(); // barre de score
      await glisser(page, [2, 6], [3, 6]);
      await suite(); // note rayée
      await glisser(page, [5, 5], [5, 6]);
      await suite(); await suite(); // objectifs, astuces
      await page.waitForFunction(() => document.getElementById("kit-tuto").hidden);
      const s = await lireSauvegarde(page);
      verifier(s.tutorialDone === true, "tutorialDone devrait être enregistré");
      const st = await page.evaluate(() => window.__melopop.state);
      verifier(st.score > 0, "le tutoriel devrait avoir rapporté des points");
      return `score ${st.score}, ${st.moves} coups restants`;
    },
  },
  {
    nom: "Bannière : sur la carte, jamais pendant la partie",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      verifier(!(await page.evaluate(() => document.body.classList.contains("kit-banniere-simulee"))), "pas de bannière sur l'accueil");
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      await page.waitForTimeout(200);
      verifier(await page.evaluate(() => document.body.classList.contains("kit-banniere-simulee")), "la bannière devrait être affichée sur la carte");
      await clic(page, '.node[data-level="0"]');
      await bouton(page, "play");
      await page.waitForSelector("#game.active");
      verifier(!(await page.evaluate(() => document.body.classList.contains("kit-banniere-simulee"))), "la bannière ne doit pas être affichée pendant la partie");
      return "carte : oui, partie : non";
    },
  },
  {
    nom: "Partie : un coup joué, puis quitter coûte une vie",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      await jouerNiveau(page, 0);
      const avant = await page.evaluate(() => window.__melopop.state.moves);
      const coup = await trouverCoup(page);
      verifier(coup, "aucun coup trouvé sur le plateau");
      await glisser(page, ...coup);
      await page.waitForFunction((n) => window.__melopop.state.moves === n - 1 && !window.__melopop.state.busy, avant, { timeout: FIN_CASCADES });
      const score = await page.evaluate(() => window.__melopop.state.score);
      verifier(score > 0, "le coup devrait rapporter des points");
      await clic(page, "#pause");
      await bouton(page, "quit");
      await page.waitForSelector("#map.active");
      const s = await lireSauvegarde(page);
      verifier(s.lives === 4, `il devrait rester 4 vies, pas ${s.lives}`);
      return `coup ${JSON.stringify(coup)}, score ${score}, vies ${s.lives}`;
    },
  },
  {
    nom: "Notes gelées : immobiles, libérées par un alignement",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      await page.evaluate(() => window.__melopop.startLevel(3)); // niveau 4 : 6 notes gelées
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      const depart = await page.evaluate(() => {
        const { grid, moves, gelees } = window.__melopop.state;
        for (let r = 0; r < 8; r++)
          for (let c = 0; c < 8; c++)
            if (grid[r][c].gel) return { r, c, id: grid[r][c].id, moves, gelees, voisin: [r, c > 0 ? c - 1 : c + 1] };
      });
      verifier(depart && depart.gelees === 6, `6 notes gelées attendues, pas ${depart && depart.gelees}`);
      verifier(await page.evaluate(() => document.querySelectorAll(".tile.gel").length) === 6, "6 notes doivent avoir l'air gelées");
      await glisser(page, [depart.r, depart.c], depart.voisin);
      await page.waitForTimeout(700);
      const apres = await page.evaluate(([r, c]) => ({ id: window.__melopop.state.grid[r][c].id, moves: window.__melopop.state.moves }), [depart.r, depart.c]);
      verifier(apres.id === depart.id && apres.moves === depart.moves, "une note gelée ne doit pas bouger ni coûter de coup");
      // Le robot vise les notes gelées : au moins une doit être libérée en quelques coups.
      const reste = await page.evaluate(async () => {
        const m = window.__melopop;
        m.rapide(0.05);
        for (let i = 0; i < 14 && m.state.gelees === 6 && !m.state.ended; i++) {
          await m.coupRobot();
          while (m.state.busy) await new Promise((r) => setTimeout(r, 20));
        }
        return m.state.gelees;
      });
      verifier(reste < 6, "aucune note libérée après 14 coups du robot");
      return `note gelée en ${depart.r},${depart.c} restée en place ; ${6 - reste} libérée(s) par le robot`;
    },
  },
  {
    nom: "Notes gelées : elles restent à leur place quand le plateau tombe",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      await page.evaluate(() => window.__melopop.startLevel(15)); // niveau 16 : 9 notes gelées en damier
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      const res = await page.evaluate(async () => {
        const m = window.__melopop;
        const pos = () => { const p = {}; m.state.grid.forEach((l, r) => l.forEach((t, c) => { if (t && t.gel) p[t.id] = r * 8 + c; })); return p; };
        const avant = pos();
        m.rapide(0.03);
        let deplacees = 0;
        for (let i = 0; i < 8 && !m.state.ended; i++) {
          await m.coupRobot();
          while (m.state.busy) await new Promise((r) => setTimeout(r, 20));
          const p = pos();
          for (const id in p) if (avant[id] !== undefined && avant[id] !== p[id]) deplacees++;
        }
        return { n: Object.keys(avant).length, deplacees, reste: Object.keys(pos()).length };
      });
      verifier(res.n === 9, `9 notes gelées attendues, pas ${res.n}`);
      verifier(res.deplacees === 0, `${res.deplacees} note(s) gelée(s) ont bougé`);
      return `8 coups du robot : aucune note gelée n'a bougé (${res.n - res.reste} libérée(s))`;
    },
  },
  {
    nom: "Nouvelles mécaniques : fiche « Nouveau ! », pièces sur le plateau, quelques coups sans erreur",
    save: { ...DEJA_JOUE, unlocked: 500 },
    async run(page) {
      await accueil(page);
      const vus = [];
      const ATTENDU = { 61: ["Boîtes à musique", ".piece-boite"], 81: ["Plateaux en forme", ".cellbg.trou"], 101: ["Clés de sol", ".piece-cle"],
        131: ["Fausses notes", ".piece-couac"], 161: ["Réveils", ".tile.reveil"], 201: ["Tapis roulants", ".tapis"] };
      for (const [n, [titre, sel]] of Object.entries(ATTENDU)) {
        await page.evaluate((i) => { const m = window.__melopop; m.save.lives = 5; m.rapide(0.05); m.startLevel(i); }, n - 1);
        await fenetre(page);
        const h = await page.textContent("#kit-fenetre-boite h2");
        verifier(h === titre, `niveau ${n} : fiche « ${titre} » attendue, vu « ${h} »`);
        verifier(await page.locator(`#board ${sel}`).count() > 0, `niveau ${n} : ${sel} attendu sur le plateau`);
        await bouton(page, "close");
        const fin = await page.evaluate(async () => {
          const m = window.__melopop;
          for (let i = 0; i < 5 && !m.state.ended; i++) {
            await m.coupRobot();
            while (m.state.busy) await new Promise((r) => setTimeout(r, 20));
          }
          return m.state;
        });
        verifier(fin.coupsJoues > 0, `niveau ${n} : le robot n'a pas joué`);
        vus.push(`${n} ${titre} (${fin.objectifs.map((o) => o.id + " " + o.reste).join(", ")})`);
        await page.evaluate(() => document.getElementById("kit-fenetre")?.classList.remove("open"));
      }
      return vus.join(" ; ");
    },
  },
  {
    nom: "Réveil : à 0, il sonne et la partie s'arrête",
    save: { ...DEJA_JOUE, unlocked: 500, intros: { ...DEJA_JOUE.intros, reveils: true } },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => window.__melopop.startLevel(160));
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      await page.evaluate(async () => {
        const m = window.__melopop;
        // quatre réveils à 1 aux quatre coins : un seul coup ne peut pas tous les arrêter
        for (const [r, c] of [[0, 0], [0, 7], [7, 0], [7, 7]]) { const t = m.state.grid[r][c]; if (t && !t.kind) t.reveil = 1; }
        m.rapide(0.05);
        await m.coupRobot();
      });
      await fenetre(page);
      const h = await page.textContent("#kit-fenetre-boite h2");
      verifier(h.includes("réveil a sonné"), `fenêtre « Le réveil a sonné ! » attendue, vu « ${h} »`);
      await bouton(page, "giveup");
      await fenetre(page);
      verifier((await page.textContent("#kit-fenetre-boite h2")).includes("échoué"), "« Niveau échoué » attendu");
      return "réveil sonné → abandon → niveau échoué";
    },
  },
  {
    nom: "Plus de coups : la vidéo « +5 coups » revient à chaque fois (à volonté)",
    save: { ...DEJA_JOUE, unlocked: 500, intros: { ...DEJA_JOUE.intros, reveils: true } },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => { window.__melopop.save.boosters.moves = 0; window.__melopop.startLevel(469); });
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      for (let fois = 1; fois <= 2; fois++) {
        await page.evaluate(async () => { const m = window.__melopop; m.rapide(0.05); m.donnerCoups(1); await m.coupRobot(); });
        await fenetre(page);
        const texte = await page.textContent("#kit-fenetre-boite");
        verifier(texte.includes("Plus de coups") || texte.includes("Si près du but"), `fenêtre « Plus de coups ! » attendue (${fois}), vu : ${texte}`);
        verifier(fois === 1 || texte.includes("Encore une courte vidéo"), `« Encore une courte vidéo » attendu, vu : ${texte}`);
        await bouton(page, "reward");
        await page.waitForSelector(".kit-pub");
        await page.waitForFunction(() => document.querySelector(".kit-pub-compte")?.textContent === "✓", null, { timeout: 8000 });
        await clic(page, ".kit-pub button");
        await page.waitForFunction(() => window.__melopop.state.moves === 5 && !window.__melopop.state.ended, null, { timeout: 8000 });
      }
      return "2 vidéos de suite au niveau 470, +5 coups chaque fois";
    },
  },
  {
    nom: "Plus de coups tout près du but : « Si près du but ! », achat de bonus +3 coups, abandon à −1 vie",
    save: { ...DEJA_JOUE, unlocked: 10 },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => { window.__melopop.save.boosters.moves = 0; window.__melopop.startLevel(8); });
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      // niveau 9 : 25 notes de deux couleurs ; il n'en reste que 2 de chaque avant le dernier coup
      await page.evaluate(async () => { const m = window.__melopop; m.rapide(0.05);
        for (const [c, n] of Object.entries(m.state.level.collect)) m.state.collected[c] = n - 2;
        m.donnerCoups(1); await m.coupRobot(); });
      await fenetre(page);
      if (!(await page.evaluate(() => window.__melopop.state.ended))) throw new Echec("le niveau devrait être fini");
      const titre = await page.textContent("#kit-fenetre-boite h2");
      if (titre.includes("Bravo")) return "le dernier coup a fini le niveau (plateau tiré au hasard) : rien à vérifier";
      verifier(titre.includes("Si près du but"), `« Si près du but ! » attendu, vu « ${titre} »`);
      const presque = await page.textContent("#kit-fenetre-boite .presque");
      verifier(/Plus que \d+ notes|manque qu'une/.test(presque), `« Plus que … notes ! » attendu, vu « ${presque} »`);
      verifier((await page.textContent('#kit-fenetre-boite [data-act="giveup"]')).includes("−1 vie"), "« Abandonner (−1 vie) » attendu");
      verifier(await page.locator('#kit-fenetre-boite [data-act="usemoves"]').count() === 0, "pas de bonus +3 coups en stock");
      await bouton(page, "buymoves");
      await clic(page, '.kit-pub [data-r="ok"]');
      await bouton(page, "close");
      await fenetre(page);
      const utiliser = await page.textContent('#kit-fenetre-boite [data-act="usemoves"]');
      verifier(utiliser.includes("(5)"), `« Utiliser un bonus +3 coups (5) » attendu, vu « ${utiliser} »`);
      await bouton(page, "usemoves");
      await page.waitForFunction(() => window.__melopop.state.moves === 3 && !window.__melopop.state.ended, null, { timeout: 8000 });
      return `${presque} ; 5 bonus achetés, 1 utilisé : 3 coups de plus`;
    },
  },
  {
    nom: "Niveau échoué à 0 vie : la vidéo +1 vie relance le niveau tout de suite",
    save: { ...DEJA_JOUE, unlocked: 10, lives: 1 },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => window.__melopop.startLevel(8));
      await page.waitForFunction(() => !window.__melopop.state.busy && !window.__melopop.state.ended, null, { timeout: 8000 });
      await page.evaluate(async () => { const m = window.__melopop; m.rapide(0.05); m.donnerCoups(1); await m.coupRobot(); });
      await fenetre(page);
      await bouton(page, "giveup");
      await fenetre(page);
      const texte = await page.textContent("#kit-fenetre-boite");
      verifier(texte.includes("Niveau échoué") && texte.includes("plus de vie"), `« Niveau échoué », 0 vie attendu, vu : ${texte}`);
      verifier(texte.includes("Toutes mes vies"), "la recharge payante devrait être proposée");
      await bouton(page, "reward");
      await page.waitForSelector(".kit-pub");
      await page.waitForFunction(() => document.querySelector(".kit-pub-compte")?.textContent === "✓", null, { timeout: 8000 });
      await clic(page, ".kit-pub button");
      await page.waitForFunction(() => !window.__melopop.state.ended && window.__melopop.state.moves > 1, null, { timeout: 10000 });
      const s = await lireSauvegarde(page);
      verifier(s.lives === 1, `1 vie attendue, pas ${s.lives}`);
      return "0 vie → vidéo → 1 vie, niveau 9 relancé";
    },
  },
  {
    nom: "Carte : 500 niveaux, seuls les mondes proches sont dessinés",
    save: { ...DEJA_JOUE, unlocked: 250 },
    async run(page) {
      await accueil(page);
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      const n = await page.locator(".node").count();
      verifier(n <= 30, `au plus 30 niveaux dessinés, pas ${n}`);
      verifier(await page.locator('.node.current[data-level="249"]').count() === 1, "le niveau 250 devrait être le niveau en cours");
      await page.evaluate(() => { const w = document.getElementById("level-list"); w.scrollTop = w.scrollHeight; });
      await page.waitForFunction(() => document.querySelector('.node[data-level="0"]'), null, { timeout: 3000 });
      const bas = await page.textContent(".world-banner b");
      return `${n} niveaux dessinés autour du 250 ; en bas de la carte : niveau 1, monde « ${bas} »`;
    },
  },
  {
    nom: "Mode test (?tous) : tous les niveaux ouverts, niveau au hasard, vraie sauvegarde intacte",
    save: { ...DEJA_JOUE, unlocked: 3, lives: 1 },
    async run(page) {
      await accueil(page);
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      verifier(await page.locator("#map-hasard").isHidden(), "pas de bouton « Niveau au hasard » sans ?tous");
      await page.goto(page.url().split("#")[0] + "?tous");
      await accueil(page);
      verifier((await page.textContent("#home-version")).includes("mode test"), "« mode test » attendu sous la version");
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      verifier(await page.locator('.node.locked').count() === 0, "aucun niveau fermé en mode test");
      await clic(page, "#map-hasard");
      await fenetre(page);
      const titre = await page.textContent("#kit-fenetre-boite h2");
      const n = +titre.replace(/\D/g, "");
      verifier(n >= 61 && n <= 500, `niveau 61 à 500 attendu, vu « ${titre} »`);
      const vraie = await lireSauvegarde(page);
      verifier(vraie.unlocked === 3 && vraie.lives === 1, `vraie sauvegarde modifiée : ${JSON.stringify({ u: vraie.unlocked, l: vraie.lives })}`);
      return `${titre} ouvert au hasard ; vraie sauvegarde : niveau 3, 1 vie`;
    },
  },
  {
    nom: "Vies : 1 vie revient toutes les 20 minutes",
    save: { ...DEJA_JOUE, lives: 2, livesTs: Date.now() - 41 * 60e3 },
    async run(page) {
      await accueil(page);
      const n = (await page.textContent("#home .lives")).trim();
      verifier(n === "4", `4 vies attendues après 41 minutes, affiché : ${n}`);
      return `affiché : ${n} vies, prochaine dans ${(await page.textContent("#home .lives-timer")).trim()}`;
    },
  },
  {
    nom: "Plus de vies : une vidéo récompensée redonne une vie et lance le niveau",
    save: { ...DEJA_JOUE, lives: 0 },
    async run(page) {
      await accueil(page);
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      await clic(page, '.node[data-level="0"]');
      await bouton(page, "reward");
      await page.waitForSelector(".kit-pub");
      await page.waitForSelector(".kit-pub button:not([disabled])");
      await page.waitForFunction(() => document.querySelector(".kit-pub-compte")?.textContent === "✓", null, { timeout: 8000 });
      await clic(page, ".kit-pub button");
      await page.waitForSelector("#game.active");
      const s = await lireSauvegarde(page);
      verifier(s.lives === 1, `1 vie attendue, pas ${s.lives}`);
      return "vidéo vue, 1 vie, niveau lancé";
    },
  },
  {
    nom: "Sortie de secours : niveau fini sans fenêtre, le bouton pause permet de continuer",
    save: { ...DEJA_JOUE, unlocked: 6 },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => window.__melopop.startLevel(4));
      await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: 15000 });
      await page.waitForTimeout(2500);
      // gagné, puis l'écran de fin a disparu (pub, écran figé…) : avant, le bouton pause ne faisait plus rien
      await page.evaluate(() => window.__melopop.finirSansFenetre("gagne"));
      await clic(page, "#pause");
      await fenetre(page);
      const texte = await page.textContent("#kit-fenetre-boite");
      verifier(texte.includes("Niveau réussi"), `fenêtre de secours attendue, vu : ${texte}`);
      await bouton(page, "next");
      await fenetre(page);
      const carte = await page.textContent("#kit-fenetre-boite");
      verifier(carte.includes("Niveau 6"), `fiche du niveau suivant attendue, vu : ${carte}`);
      await bouton(page, "play");
      await page.waitForFunction(() => window.__melopop.state.level.number === 6 && !window.__melopop.state.ended, null, { timeout: 15000 });
      // perdu (vie déjà retirée) : la fenêtre « Niveau échoué » revient, sans retirer une autre vie
      const vies = (await lireSauvegarde(page)).lives;
      await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: 15000 });
      await page.waitForTimeout(2500);
      await page.evaluate(() => window.__melopop.finirSansFenetre("perdu"));
      await clic(page, "#pause");
      await fenetre(page);
      verifier((await page.textContent("#kit-fenetre-boite")).includes("Niveau échoué"), "fenêtre « Niveau échoué » attendue");
      verifier((await lireSauvegarde(page)).lives === vies, "la sortie de secours ne doit pas coûter de vie");
      return "gagné → « Niveau réussi » → niveau 6 lancé ; perdu → « Niveau échoué »";
    },
  },
  {
    nom: "Autopromotion : la démo tout de suite, puis la croix ou Google Play ; on arrive bien au niveau suivant",
    save: { ...DEJA_JOUE, unlocked: 9 },
    async run(page) {
      await accueil(page);
      await page.evaluate(async () => {
        (await import("/kit/config.js")).config().interstitielle = { toutesLes: 1, delaiMin: 0, aPartirDuNiveau: 1 };
        window.ouverts = []; window.open = (u) => { window.ouverts.push(u); };
        window.__melopop.rapide(0.03);
      });
      /** Gagne le niveau n avec un seul coup, puis « Suivant » : l'interstitielle est l'autopromotion. */
      const gagner = async (n) => {
        await page.evaluate((i) => {
          localStorage.setItem("kit.autopromo", JSON.stringify({ ...JSON.parse(localStorage.getItem("kit.autopromo") || "{}"), interstitielles: 2 }));
          window.__melopop.startLevel(i);
        }, n - 1);
        await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: 15000 });
        await page.waitForTimeout(2500);
        await page.evaluate(() => {
          const { level, grid } = window.__melopop.state;
          level.collect = { 0: 0 }; level.ice = [];   // objectif déjà rempli : le premier coup gagne
          grid.flat().forEach((t) => { if (t) t.gel = 0; });
          return window.__melopop.coupRobot();
        });
        await page.waitForSelector('#kit-fenetre-boite [data-act="next"]', { state: "visible", timeout: FIN_CASCADES });
        await clic(page, '#kit-fenetre-boite [data-act="next"]');
        await page.waitForSelector(".kit-promo-ecran", { timeout: 5000 });
      };
      const suivant = async (n, d) => {
        await fenetre(page);
        verifier(!(await page.$(".kit-promo-ecran")), `${d} : l'écran de promo devrait être parti`);
        const carte = await page.textContent("#kit-fenetre-boite");
        verifier(carte.includes(`Niveau ${n}`), `${d} : fiche du niveau ${n} attendue, vu : ${carte}`);
        await bouton(page, "play");
        await page.waitForFunction((k) => window.__melopop.state.level.number === k && !window.__melopop.state.ended, n, { timeout: 15000 });
      };
      await gagner(4);
      await page.frameLocator(".kit-promo-demo").locator("#stage").waitFor();
      verifier(await page.locator(".kit-promo-croix").isDisabled(), "la croix ne doit pas être active au début");
      await page.waitForSelector("[data-fermer]", { timeout: 15000 });
      await clic(page, "[data-fermer]");
      await suivant(5, "démo fermée");
      await gagner(5);
      await page.frameLocator(".kit-promo-demo").locator("footer .cta").click({ force: true });
      await suivant(6, "« Télécharger » dans la démo");
      const ouverts = await page.evaluate(() => window.ouverts);
      verifier(ouverts.length === 1 && /\/jeux\/(max|ca-roule)\/$/.test(ouverts[0]), `lien ouvert : ${ouverts}`);
      return `niveaux 5 et 6 lancés ; lien ouvert : ${ouverts}`;
    },
  },
  {
    nom: "Note : la fenêtre du store par-dessus la victoire du niveau 10, puis le niveau 11 ; bouton des réglages",
    save: { ...DEJA_JOUE, unlocked: 11 },
    async run(page) {
      await accueil(page);
      await page.evaluate(() => {
        window.ouverts = []; window.open = (u) => { window.ouverts.push(u); };
        window.__melopop.rapide(0.03);
        // le joueur a déjà joué un autre jour
        localStorage.setItem("kit.avis.melopop", JSON.stringify({ jour: "2020-01-01", jours: 1 }));
      });
      const gagner = async (n) => {
        await page.evaluate((i) => window.__melopop.startLevel(i), n - 1);
        await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: 15000 });
        await page.waitForTimeout(2500);
        await page.evaluate(() => {
          const { level, grid } = window.__melopop.state;
          level.collect = { 0: 0 }; level.ice = []; level.target = 1; // le premier coup gagne, avec 3 étoiles
          grid.flat().forEach((t) => { if (t) t.gel = 0; });
          return window.__melopop.coupRobot();
        });
        await page.waitForSelector('#kit-fenetre-boite [data-act="next"]', { state: "visible", timeout: FIN_CASCADES });
        await clic(page, '#kit-fenetre-boite [data-act="next"]');
      };
      await gagner(10);
      await page.waitForSelector(".kit-avis", { timeout: 5000 });
      await page.waitForTimeout(500);
      verifier(await page.evaluate(() => document.getElementById("kit-fenetre").classList.contains("open") && !!document.querySelector('#kit-fenetre-boite [data-act="next"]')),
        "la victoire reste affichée sous la fenêtre de notation");
      await clic(page, ".kit-avis button");
      await page.waitForFunction(() => /Niveau 11/.test(document.getElementById("kit-fenetre-boite").textContent), null, { timeout: 5000 });
      verifier(!(await page.$(".kit-pub")), "pas de pub juste après");
      const a = await page.evaluate(() => JSON.parse(localStorage.getItem("kit.avis.melopop")));
      verifier(a.demandes === 1 && a.derniere > 0, `demande enregistrée : ${JSON.stringify(a)}`);
      // niveau 10 rejoué : plus de demande
      await gagner(10);
      await page.waitForFunction(() => /Niveau 11/.test(document.getElementById("kit-fenetre-boite").textContent), null, { timeout: 15000 });
      verifier(!(await page.$(".kit-avis")), "pas de deuxième demande");
      // bouton des réglages
      await page.reload();
      await accueil(page);
      await page.evaluate(() => { window.ouverts = []; window.open = (u) => { window.ouverts.push(u); }; });
      await clic(page, "#home-settings");
      await bouton(page, "noter");
      const ouverts = await page.evaluate(() => window.ouverts);
      verifier(ouverts.join() === "https://play.google.com/store/apps/details?id=fr.smob.melopop", `page ouverte : ${ouverts}`);
      await fenetre(page); // les réglages se rouvrent
      return ouverts[0];
    },
  },
  {
    nom: "Finale : les coups restants sautent en une seule vague, sans perdre de points",
    save: DEJA_JOUE,
    async run(page) {
      await page.evaluate(() => window.__melopop.startLevel(4));
      await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: 15000 });
      await page.waitForTimeout(2500);
      const avant = await page.evaluate(() => window.__melopop.state.score);
      const duree = await page.evaluate(async () => { const t0 = performance.now(); await window.__melopop.finaleAvec(15); return performance.now() - t0; });
      const apres = await page.evaluate(() => window.__melopop.state.score);
      const mini = 8 * 570 + 7 * 300;
      verifier(apres - avant >= mini, `bonus ${apres - avant}, au moins ${mini} attendu`);
      verifier(duree < 6000, `finale trop longue : ${Math.round(duree)} ms`);
      return `15 coups restants : ${Math.round(duree / 100) / 10} s, +${apres - avant} points`;
    },
  },
  {
    nom: "Cadeau du jour : une fois par jour",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      verifier(await page.evaluate(() => document.getElementById("gift-btn").classList.contains("ready")), "le cadeau devrait être signalé prêt");
      await clic(page, "#gift-btn");
      await bouton(page, "open");
      await fenetre(page);
      const gain = await page.textContent("#kit-fenetre-boite h2");
      await bouton(page, "close");
      const s = await lireSauvegarde(page);
      const auj = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
      verifier(s.lastGift === auj, "la date du cadeau devrait être enregistrée");
      await clic(page, "#gift-btn");
      await fenetre(page);
      verifier((await page.textContent("#kit-fenetre-boite")).includes("déjà ouvert"), "le second cadeau devrait être refusé");
      return `gagné : ${gain.trim()}`;
    },
  },
  {
    nom: "Boutique : achat simulé d'un lot, puis de « Sans pub »",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      await clic(page, "#home-shop");
      await page.waitForSelector("#shop.active");
      const prix = await page.$$eval("#shop-list .kit-acheter", (b) => b.map((x) => x.textContent.trim()));
      const avant = (await lireSauvegarde(page)).boosters?.hammer ?? 3;
      await clic(page, '[data-buy="melopop_pack_s"]');
      await clic(page, '.kit-pub [data-r="ok"]');
      await bouton(page, "close");
      const s1 = await lireSauvegarde(page);
      verifier(s1.boosters.hammer === avant + 2, `marteaux : ${avant} + 2 attendus, ${s1.boosters.hammer} obtenus`);
      await clic(page, '[data-buy="melopop_noads"]');
      await clic(page, '.kit-pub [data-r="ok"]');
      await bouton(page, "close");
      const s2 = await lireSauvegarde(page);
      verifier(s2.noAds === true, "noAds devrait être enregistré");
      verifier((await page.textContent('[data-buy="melopop_noads"]')).includes("Acheté"), "« Sans pub » devrait être marqué acheté");
      await clic(page, "#shop-back");
      await clic(page, "#play");
      await page.waitForSelector("#map.active");
      await page.waitForTimeout(200);
      verifier(!(await page.evaluate(() => document.body.classList.contains("kit-banniere-simulee"))), "plus de bannière après « Sans pub »");
      return `prix affichés : ${prix.join(", ")}`;
    },
  },
  {
    nom: "Réglages : couper les sons, puis effacer la progression",
    save: { ...DEJA_JOUE, unlocked: 7, stars: { 0: 3, 1: 2 } },
    async run(page) {
      await accueil(page);
      const attendue = JSON.parse(readFileSync(new URL("../jeu.json", import.meta.url), "utf8")).version;
      verifier(await page.isVisible("#home-version") && (await page.textContent("#home-version")) === `Version ${attendue}`, "la version devrait être affichée sur l'accueil");
      await clic(page, "#home-settings");
      await bouton(page, "sfx");
      verifier((await lireSauvegarde(page)).sound === false, "le réglage des sons devrait être enregistré");
      await bouton(page, "reset");
      await bouton(page, "yes");
      await accueil(page);
      const s = await lireSauvegarde(page);
      verifier(s.unlocked === 1 && Object.keys(s.stars).length === 0, "la progression devrait être effacée");
      verifier((await page.textContent("#play-label")).includes("Commencer"), "retour au début");
      return "sons coupés, progression effacée";
    },
  },
  {
    nom: "Bonus : le marteau est expliqué, puis casse une note sans coûter de coup",
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      await jouerNiveau(page, 0);
      const coups = await page.evaluate(() => window.__melopop.state.moves);
      await clic(page, '[data-booster="hammer"]');
      await bouton(page, "use");
      await page.waitForSelector('[data-booster="hammer"].armed');
      const box = await page.locator("#board").boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.waitForFunction(() => !window.__melopop.state.busy, null, { timeout: FIN_CASCADES });
      const s = await lireSauvegarde(page);
      verifier(s.boosters.hammer === 2, `2 marteaux attendus, ${s.boosters.hammer}`);
      verifier(s.boosterSeen.hammer === true, "le marteau devrait être marqué comme présenté");
      const apres = await page.evaluate(() => window.__melopop.state.moves);
      verifier(apres === coups, "un bonus ne doit pas coûter de coup");
      return `marteaux : 2, coups : ${apres}`;
    },
  },
  {
    nom: "Statistiques anonymes : session, niveau, abandon, puis désactivation dans les réglages",
    save: DEJA_JOUE,
    stats: true,
    async run(page) {
      await accueil(page);
      await jouerNiveau(page, 0);
      await clic(page, "#pause");
      await bouton(page, "quit");
      await page.waitForSelector("#map.active");
      await page.evaluate(() => window.__melopop.Stats.flush());
      await page.waitForTimeout(300);
      const ev = page.envois.flatMap((e) => e.batch);
      const noms = ev.map((e) => e.event);
      verifier(page.envois.every((e) => /^phc_/.test(e.api_key)), "clé PostHog de jeu.json attendue");
      for (const n of ["session_start", "level_start", "level_quit"]) verifier(noms.includes(n), `événement ${n} attendu (reçus : ${noms.join(", ")})`);
      const q = ev.find((e) => e.event === "level_quit").properties;
      verifier(q.jeu === "melopop" && q.level === 1 && q.reason === "pause" && q.ms > 0, "level_quit : jeu, niveau 1, raison « pause », durée");
      // le joueur coupe les statistiques
      await clic(page, "#map-settings");
      await bouton(page, "stats");
      verifier((await lireSauvegarde(page)).stats === false, "réglage enregistré");
      const avant = page.envois.length;
      await page.evaluate(() => { window.__melopop.Stats.track("essai"); window.__melopop.Stats.flush(); });
      await page.waitForTimeout(300);
      verifier(!page.envois.slice(avant).flatMap((e) => e.batch).some((e) => e.event === "essai"), "plus aucun envoi une fois coupées");
      return noms.join(", ");
    },
  },
  {
    nom: "Mobile : l'accueil tient dans l'écran d'un téléphone, au doigt",
    mobile: true,
    save: DEJA_JOUE,
    async run(page) {
      await accueil(page);
      const debord = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      verifier(!debord, "la page déborde en largeur");
      await page.tap("#play", { force: true });
      await page.waitForSelector("#map.active");
      return "ok";
    },
  },
];

/* ---------- lanceur ---------- */
const filtres = process.argv.slice(2).map((a) => a.toLowerCase());
const choisis = TESTS.filter((t) => !filtres.length || filtres.some((f) => t.nom.toLowerCase().includes(f)));
const srv = await serveur();
const url = `http://127.0.0.1:${srv.address().port}/`;
const navigateur = await chromium.launch();
let echecs = 0;
const t00 = Date.now();
for (const t of choisis) {
  const ctx = await navigateur.newContext(t.mobile
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }
    : { viewport: { width: 430, height: 900 } });
  if (t.save) await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem("prepare")) { localStorage.setItem(k, v); sessionStorage.setItem("prepare", "1"); } }, [CLE, JSON.stringify(t.save)]);
  const page = await ctx.newPage();
  // Statistiques : envoi autorisé pour ce test, mais intercepté (rien ne part vers PostHog).
  page.envois = [];
  if (t.stats) {
    await ctx.addInitScript(() => { window.KIT_STATS_TEST = true; });
    await page.route("https://eu.i.posthog.com/**", async (r) => { page.envois.push(JSON.parse(r.request().postData())); await r.fulfill({ status: 200, body: "{}" }); });
  }
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  const t0 = Date.now();
  try {
    await page.goto(url);
    const r = await t.run(page);
    verifier(!erreurs.length, "erreurs dans la page : " + erreurs.join(" | "));
    console.log(`✓ ${t.nom} (${((Date.now() - t0) / 1000).toFixed(1)} s)${r ? "\n    " + r : ""}`);
  } catch (e) {
    echecs++;
    console.log(`✗ ${t.nom}\n    ${e instanceof Echec ? e.message : e.stack}${erreurs.length ? "\n    page : " + erreurs.join(" | ") : ""}`);
  }
  await ctx.close();
}
await navigateur.close();
srv.close();
console.log(`\n${choisis.length - echecs}/${choisis.length} tests réussis en ${Math.round((Date.now() - t00) / 1000)} s`);
process.exit(echecs ? 1 : 0);
