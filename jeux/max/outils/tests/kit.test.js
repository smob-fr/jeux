// Branchement sur le kit commun (window.Kit) : bannière seulement sur les menus hors partie (pas l'accueil),
// boutique (offres de jeu.json, achat simulé, « Sans pub », offre unique), vidéo récompensée,
// interstitielle à la fin de chaque niveau (niveau 2 et plus, 2 minutes au moins entre deux).
"use strict";

const banniere = (page) => page.evaluate(() => document.body.classList.contains("kit-banniere-simulee"));
const progres = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("temple-progres") || "{}"));
const visible = (page, id) => page.evaluate((i) => !document.getElementById(i).hidden, id);

module.exports = [
  {
    nom: "Pas de mode testeur : une ancienne sauvegarde qui l'avait activé n'ouvre que les niveaux atteints",
    async run(page) {
      await page.evaluate(() => { __temple.progress.unlocked = 1; const p = { ...__temple.progress, tester: true }; localStorage.setItem("temple-progres", JSON.stringify(p)); });
      await page.reload(); await page.waitForFunction(() => window.__temple);
      const r = await page.evaluate(() => ({ tester: "tester" in __temple.progress, unlocked: __temple.progress.unlocked, texte: /mode testeur/i.test(document.body.textContent) }));
      await page.click("#btn-jouer");
      const ok = !r.tester && r.unlocked === 1 && !r.texte;
      return { ok, detail: JSON.stringify(r) };
    },
  },
  {
    nom: "Kit : bannière sur les menus, jamais en partie ni en pause",
    async run(page) {
      const v = [];
      v.push(["version sur l'accueil", await page.isVisible("#accueil-version") && (await page.textContent("#accueil-version")) === `Version ${require("../../jeu.json").version}`]);
      v.push(["kit configuré", await page.evaluate(() => window.Kit && Kit.config().id === "maxjade")]);
      v.push(["pas de bannière sur l'accueil (boutons dessinés sur l'illustration)", !(await banniere(page))]);
      await page.click("#btn-options"); v.push(["bannière dans les options", await banniere(page)]);
      await page.evaluate(() => { __temple.playFrom(0); });
      await page.waitForTimeout(300);
      const enJeu = await banniere(page);
      v.push(["pas de bannière en partie", !enJeu]);
      await page.keyboard.press("Escape"); await page.waitForTimeout(100);
      const pause = await visible(page, "ecran-pause");
      v.push(["pause ouverte", pause], ["pas de bannière en pause", !(await banniere(page))]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : "options : oui ; accueil, partie et pause : non" };
    },
  },
  {
    nom: "Écran de pause : niveau affiché, son, émeraude, boutique, tout tient à l'écran",
    async run(page) {
      const v = [], txt = (s) => page.textContent(s);
      await page.evaluate(() => { __temple.playFrom(4); __temple.progress.amulettes = 2; });
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape"); await page.waitForTimeout(100);
      v.push(["niveau affiché", (await txt("#pause-niveau")).startsWith("Niveau 1-5 · ")]);
      v.push(["réserve d'émeraudes", (await txt("#pause-emeraudes")) === "2"]);
      v.push(["pas de défilement", await page.$eval("#ecran-pause", (e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth)]);
      const icone = () => page.$eval("#ecran-pause [data-son]", (b) => !!b.querySelector("svg") && b.textContent.trim());
      v.push(["son activé", (await icone()) === "Son"]);
      await page.click("#ecran-pause [data-son]"); v.push(["son coupé, icône gardée", (await icone()) === "Son coupé"]);
      await page.click("#ecran-pause [data-son]");
      await page.click("#ecran-pause [data-boutique]"); await page.click("#btn-retour-boutique");
      v.push(["retour de la boutique en pause", await visible(page, "ecran-pause")]);
      await page.click("#btn-utiliser-amulette"); await page.waitForTimeout(100);
      v.push(["émeraude activée, partie reprise", !(await visible(page, "ecran-pause")) && (await progres(page)).amulettes === 1]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : "tout répond" };
    },
  },
  {
    nom: "Plein écran dans l'appli : barres du système masquées au démarrage et au retour",
    async run(page) {
      const r = await page.evaluate(async () => {
        let n = 0; const vrai = window.Capacitor;
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { SystemBars: { hide: async () => { n++; } } } };
        document.dispatchEvent(new Event("visibilitychange"));
        const retour = n;
        window.Capacitor = vrai;
        document.dispatchEvent(new Event("visibilitychange"));
        return { retour, web: n - retour };
      });
      const cfg = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "../../capacitor.config.json"), "utf8"));
      return { ok: r.retour === 1 && r.web === 0 && cfg.plugins.SystemBars.hidden === true, detail: JSON.stringify(r) };
    },
  },
  {
    nom: "Options : tout tient à l'écran, interrupteur du son, « Comment jouer », résultats, version",
    async run(page) {
      const v = [];
      await page.click("#btn-options");
      v.push(["pas de défilement", await page.$eval("#ecran-options", (e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth)]);
      v.push(["version", /^Version \d/.test(await page.textContent("#options-version"))]);
      const son = () => page.getAttribute("#ecran-options [data-son]", "aria-pressed");
      const avant = await son(); await page.click("#ecran-options [data-son]");
      v.push(["son basculé, interrupteur gardé", (await son()) !== avant && !!(await page.$("#ecran-options [data-son] .p-inter"))]);
      await page.click("#ecran-options [data-son]");
      await page.click("#btn-aide"); v.push(["comment jouer", await visible(page, "ecran-aide")]); await page.click("#btn-retour-aide");
      await page.click("#btn-stats"); v.push(["mes résultats", await visible(page, "ecran-stats")]); await page.click("#btn-retour-stats");
      v.push(["retour aux options", await visible(page, "ecran-options")]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : "tout répond" };
    },
  },
  {
    nom: "« Repartir d'ici ? » : réserve, texte du refus (début ou drapeau), vidéo seule sans émeraude, tout tient",
    async run(page) {
      const essai = (n, drapeau) => page.evaluate(async ([n, drapeau]) => {
        const t = __temple; t.playFrom(3); t.progress.amulettes = n;
        if (t.game.mode === "intro") document.getElementById("btn-intro-suite").click();
        const R = t.room; if (R.cp || drapeau) R.cp = drapeau ? { x: 3, y: 3, k: 0, on: true } : null;
        const p = R.player; p.safe = { x: 900, y: p.y }; p.alive = false; t.game.mode = "dead"; t.game.deadT = 31;
        for (let i = 0; i < 40 && document.getElementById("ecran-relance").hidden; i++) await new Promise((r) => setTimeout(r, 25));
        const e = document.getElementById("ecran-relance"), s = (id) => document.getElementById(id);
        const r = { ouvert: !e.hidden, tient: e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth, reserve: s("relance-reserve").textContent,
          emeraude: !s("btn-relance-amulette").hidden, videoDoree: s("btn-relance-video").classList.contains("p-dore"), non: s("relance-non-lib").textContent };
        s("btn-relance-non").click(); r.ferme = e.hidden;
        return r;
      }, [n, drapeau]);
      const a = await essai(10, false), b = await essai(0, true), v = [
        ["ouvert, tient, refermé", [a, b].every((r) => r.ouvert && r.tient && r.ferme)],
        ["avec émeraudes", a.emeraude && !a.videoDoree && a.reserve === "10 en réserve"], ["sans émeraude", !b.emeraude && b.videoDoree],
        ["depuis le début", a.non.endsWith("depuis le début")], ["depuis le drapeau", b.non.endsWith("depuis le drapeau")]];
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") + " " + JSON.stringify([a, b]) : "tout répond" };
    },
  },
  {
    nom: "Autres écrans : boutique, avis, résultats, vidéo, fin de niveau, introduction et fin du jeu tiennent sans défiler",
    async run(page) {
      const v = [];
      const tient = async (id) => v.push([id, await page.$eval("#ecran-" + id, (e) => !e.hidden && e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth)]);
      await page.evaluate(() => { const p = __temple.progress; [1, 2, 3, 4].forEach((i) => { p.stats[i] = { morts: 10 * i, essais: 3, fini: 1, temps: 40 }; }); });
      await page.click("#btn-options"); await page.click("#ecran-options [data-boutique]"); await tient("boutique");
      await page.click("#btn-video-amulette"); await tient("pub"); await page.click("#btn-pub-annuler"); await page.click("#btn-retour-boutique");
      await page.click("#btn-stats"); await tient("stats");
      v.push(["3 niveaux, le plus dur en tête", await page.$$eval("#stats-pires li", (l) => l.length === 3 && l[0].textContent.endsWith("40 chutes"))]);
      await page.click("#btn-retour-stats"); await page.click("#ecran-options [data-avis]");
      await page.click("#ecran-avis label:has(#r-dur)"); v.push(["ressenti choisi", await page.$eval("#r-dur", (e) => e.checked)]); await tient("avis");
      await page.evaluate(() => { __temple.playFrom(19); __temple.game.mode = "play"; __temple.montrerRecit(); }); await tient("recit");
      v.push(["nom du niveau", (await page.textContent("#recit-surtitre")).startsWith("1-20 · ")]);
      await page.evaluate(() => { window.__sansNouveautes = false; __temple.progress.intros = {}; __temple.playFrom(20); }); await tient("intro");
      await page.evaluate(() => { __temple.showEnd(); }); await tient("fin");
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : "tout tient" };
    },
  },
  {
    nom: "Kit : boutique (achat simulé d'émeraudes, pack unique, « Sans pub »)",
    async run(page) {
      const v = [];
      await page.click("#btn-options"); await page.click("#ecran-options [data-boutique]");
      const offres = await page.$$eval("#offres-payantes [data-produit] i", (b) => b.map((x) => x.textContent.trim()));
      v.push(["4 offres aux prix de la grille", offres.join("|") === "0,99 €|4,99 €|1,99 €|3,99 €"]);
      const avant = (await progres(page)).amulettes || 0;
      await page.click('[data-produit="maxjade_amulettes_10"]');
      v.push(["écran d'achat simulé", await visible(page, "ecran-achat")]);
      await page.click("#btn-achat-ok"); await page.waitForTimeout(100);
      v.push(["+10 émeraudes", (await progres(page)).amulettes === avant + 10]);
      await page.click('[data-produit="maxjade_aventurier"]'); await page.click("#btn-achat-ok"); await page.waitForTimeout(100);
      const p = await progres(page);
      v.push(["pack aventurier : +25 et chapeau", p.amulettes === avant + 35 && p.chapeauOr === true && p.bought.maxjade_aventurier === true]);
      v.push(["offre unique retirée", !(await page.$('[data-produit="maxjade_aventurier"]'))]);
      await page.click('[data-produit="maxjade_noads"]'); await page.click("#btn-achat-non"); await page.waitForTimeout(100);
      v.push(["achat annulé : rien", (await progres(page)).noAds === false]);
      await page.click('[data-produit="maxjade_noads"]'); await page.click("#btn-achat-ok"); await page.waitForTimeout(100);
      v.push(["« Sans pub » enregistré", (await progres(page)).noAds === true]);
      v.push(["plus de bannière", !(await banniere(page))]);
      v.push(["bouton « Acheté »", (await page.textContent('[data-produit="maxjade_noads"]')).includes("Acheté")]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: (rates.length ? "ÉCHEC : " + rates.join(", ") + " — " : "") + "offres " + offres.join(", ") };
    },
  },
  {
    nom: "Kit : vidéo récompensée (+1 émeraude) par l'écran de démonstration",
    async run(page) {
      await page.click("#btn-options"); await page.click("#ecran-options [data-boutique]");
      const avant = (await progres(page)).amulettes || 0;
      await page.click("#btn-video-amulette"); await page.click("#btn-pub-lancer");
      await page.waitForFunction(() => !document.getElementById("ecran-boutique").hidden, null, { timeout: 9000 });
      const apres = (await progres(page)).amulettes;
      return { ok: apres === avant + 1, detail: `amulettes ${avant} → ${apres}` };
    },
  },
  {
    nom: "Kit : interstitielle à la fin d'un niveau, seulement selon les règles (niveau 2+, 2 minutes entre deux)",
    async run(page) {
      // fin de niveau simulée : récit affiché, puis « Suite »
      const finir = async (i) => {
        await page.evaluate((n) => { __temple.playFrom(n); __temple.game.mode = "recit"; document.getElementById("ecran-recit").hidden = false; }, i);
        await page.click("#btn-recit-suite");
        await page.waitForTimeout(150);
        const pub = await visible(page, "ecran-pub");
        if (pub) await page.waitForFunction(() => document.getElementById("ecran-pub").hidden, null, { timeout: 9000 });
        return pub;
      };
      const vues = [];
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) vues.push(await finir(i));
      // niveau 1 : jamais ; dès le 2 : une pub ; puis 2 minutes de pause
      const attendu = [false, true, false, false, false, false, false, false];
      return { ok: JSON.stringify(vues) === JSON.stringify(attendu), detail: "pubs : " + vues.map((x) => (x ? "oui" : "non")).join(" ") };
    },
  },
  {
    nom: "Note : au niveau 10, la fenêtre du store prend la place de la pub, puis le niveau 11 ; bouton des options",
    async run(page) {
      const v = [];
      await page.evaluate(() => {
        Kit.config().interstitielle = { toutesLes: 1, delaiMin: 120, aPartirDuNiveau: 1 }; // une pub est prévue
        window.pubs = 0; Kit.Ads.simulateur.pub = async () => { window.pubs++; return true; };
        window.ouverts = []; window.open = (u) => { window.ouverts.push(u); };
      });
      /** Fin du niveau 10 avec n chutes, puis « Continuer ». Renvoie true si la demande de note s'affiche. */
      const finir = async (chutes) => {
        await page.evaluate((n) => {
          localStorage.setItem("kit.avis.maxjade", JSON.stringify({ ...JSON.parse(localStorage.getItem("kit.avis.maxjade")), jour: "2020-01-01", jours: 1 }));
          localStorage.removeItem("kit.autopromo");
          __temple.playFrom(9); __temple.game.deathsByRoom[9] = n; __temple.montrerRecit();
        }, chutes);
        await page.click("#btn-recit-suite");
        await page.waitForTimeout(300);
        return !!(await page.$(".kit-avis"));
      };
      const etat = () => page.evaluate(() => ({ index: __temple.room.index, pubs: window.pubs }));
      v.push(["9 chutes : pas de demande, la pub passe", !(await finir(9)) && (await etat()).pubs === 1]);
      await page.evaluate(() => { delete __temple.progress.best[9]; Kit.Ads._reinitialiser(); localStorage.removeItem("kit.pubs.maxjade"); return Kit.Ads.init(); });
      v.push(["8 chutes : demande par-dessus la fin de niveau", (await finir(8)) && (await visible(page, "ecran-recit"))]);
      await page.click(".kit-avis button");
      await page.waitForTimeout(400);
      const e = await etat();
      v.push([`puis le niveau 11, sans pub (${JSON.stringify(e)})`, e.index === 10 && e.pubs === 1]);
      v.push(["niveau 10 rejoué : pas de deuxième demande", !(await finir(0))]);
      await page.reload(); await page.waitForFunction(() => window.__temple);
      await page.evaluate(() => { window.ouverts = []; window.open = (u) => { window.ouverts.push(u); }; });
      for (const [l, h] of [[640, 360], [844, 390]]) {
        await page.setViewportSize({ width: l, height: h });
        if (!(await visible(page, "ecran-options"))) await page.click("#btn-options");
        await page.evaluate(() => { document.getElementById("btn-confidentialite").hidden = false; });
        await page.waitForTimeout(200);
        v.push([`options sans débordement en ${l}`, await page.$eval("#ecran-options .options-pied", (p) => p.scrollWidth <= p.clientWidth && [...p.children].every((c) => c.getBoundingClientRect().height < 40))]);
      }
      await page.click("#btn-noter");
      const ouverts = await page.evaluate(() => window.ouverts);
      v.push([`page Google Play (${ouverts})`, ouverts.join() === "https://play.google.com/store/apps/details?id=fr.smob.maxjade"]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : `${v.length} vérifications` };
    },
  },
  {
    nom: "Interstitielle : à chaque fin de niveau à partir du niveau 2, 2 minutes au moins entre deux",
    async run(page) {
      const r = await page.evaluate(async () => {
        const vrai = Date.now, pub = Kit.Ads.simulateur.pub, vues = [];
        let t = vrai() + 1e9;
        Date.now = () => t;
        Kit.Ads.simulateur.pub = async () => { vues.push(1); return true; };
        localStorage.removeItem("kit.autopromo");
        try {
          const suite = [];
          for (const [niveau, secondes] of [[1, 0], [2, 0], [3, 60], [4, 70]]) { t += secondes * 1000; suite.push(await Kit.Ads.maybeInterstitial(niveau)); }
          return { suite, vues: vues.length };
        } finally { Date.now = vrai; Kit.Ads.simulateur.pub = pub; }
      });
      return { ok: JSON.stringify(r) === JSON.stringify({ suite: [false, true, false, true], vues: 2 }), detail: JSON.stringify(r) };
    },
  },
  {
    nom: "Autopromotion : démo tout de suite, croix après 10 secondes, lien du store ; on arrive bien au niveau suivant (téléphone couché et droit)",
    mobile: true,
    async run(page) {
      const v = [];
      await page.goto(new URL("www/", page.url()).href);   // le jeu construit, avec promo/
      await page.waitForFunction(() => window.__temple && window.__temple.LEVELS.length > 0);
      await page.evaluate(() => {
        window.__sansNouveautes = true;
        Element.prototype.requestFullscreen = async () => {};   // plein écran : la fenêtre de test ne pourrait plus changer de sens
        Kit.config().interstitielle = { toutesLes: 1, delaiMin: 0, aPartirDuNiveau: 1 };
        window.ouverts = []; window.open = (u) => { window.ouverts.push(u); };
      });
      const finir = async (i) => {
        await page.evaluate((n) => {
          localStorage.setItem("kit.autopromo", JSON.stringify({ ...JSON.parse(localStorage.getItem("kit.autopromo") || "{}"), interstitielles: 2 }));
          __temple.playFrom(n); __temple.game.mode = "recit"; document.getElementById("ecran-recit").hidden = false;
        }, i);
        await page.click("#btn-recit-suite");
        await page.waitForSelector("#rot .kit-promo-ecran", { timeout: 4000 });
        await demo().locator("#stage").waitFor();   // la démo est là sans rien toucher
        v.push([`niveau ${i + 1} : écran en paysage`, await page.evaluate(() => { const e = document.querySelector(".kit-promo-ecran"); return e.clientWidth > e.clientHeight; })]);
        v.push([`niveau ${i + 1} : pas de croix au début`, await page.locator(".kit-promo-croix").isDisabled()]);
      };
      const suivant = async (i, d) => {
        // carte de titre du niveau, puis le jeu commence
        await page.waitForFunction(() => __temple.game.mode === "play", null, { timeout: 6000 }).catch(() => {});
        const r = await page.evaluate(() => ({ promo: !!document.querySelector(".kit-promo-ecran"), index: __temple.room && __temple.room.index, mode: __temple.game.mode, pause: __temple.game.paused, recit: !document.getElementById("ecran-recit").hidden }));
        v.push([`${d} : niveau ${i + 1} en jeu (vu ${JSON.stringify(r)})`, !r.promo && r.index === i && r.mode === "play" && !r.pause && !r.recit]);
      };
      const demo = () => page.frameLocator(".kit-promo-demo");
      await finir(4);
      const t0 = Date.now();
      await page.click("[data-fermer]", { timeout: 15000 });
      const attente = Date.now() - t0;
      v.push([`croix après 10 secondes (vu ${attente} ms)`, attente > 8000 && attente < 13000]);
      await suivant(5, "démo fermée");
      await page.setViewportSize({ width: 390, height: 844 });   // téléphone tenu droit : le jeu est affiché tourné
      await finir(6);
      await demo().locator("footer .cta").click();
      await suivant(7, "« Télécharger » dans la démo");
      const ouverts = await page.evaluate(() => window.ouverts);
      v.push([`lien du jeu ouvert (${ouverts})`, ouverts.length === 1 && /\/jeux\/(melopop|ca-roule)\/$/.test(ouverts[0])]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: rates.length ? "ÉCHEC : " + rates.join(", ") : "niveaux 6 et 8 lancés" };
    },
  },
  {
    nom: "Kit : statistiques anonymes (niveau, chute, abandon), puis désactivation dans les options",
    async run(page) {
      const envois = [];
      await page.route("https://eu.i.posthog.com/**", async (r) => { envois.push(JSON.parse(r.request().postData())); await r.fulfill({ status: 200, body: "{}" }); });
      await page.evaluate(() => { window.KIT_STATS_TEST = true; __temple.playFrom(0); });
      await page.waitForTimeout(200);
      // une chute : Max tombe dans le vide
      await page.evaluate(() => { const R = __temple.room; __temple.game.mode = "play"; R.player.y = R.tiles.length * 16 + 40; for (let k = 0; k < 5; k++) __temple.mesurePerf(1); });
      await page.evaluate(() => { __temple.playFrom(1); Kit.Stats.flush(); });
      await page.waitForTimeout(300);
      const ev = envois.flatMap((e) => e.batch), noms = ev.map((e) => e.event);
      const debut = ev.find((e) => e.event === "level_start"), quitte = ev.find((e) => e.event === "level_quit"), chute = ev.find((e) => e.event === "death");
      const v = [
        ["clé PostHog de jeu.json", envois.length > 0 && envois.every((e) => /^phc_/.test(e.api_key))],
        ["level_start niveau 1 avec son identifiant", debut && debut.properties.jeu === "maxjade" && debut.properties.level === 1 && !!debut.properties.id],
        ["death avec la position de la chute", chute && Number.isFinite(chute.properties.x)],
        ["level_quit « switch » avec le nombre de chutes", quitte && quitte.properties.reason === "switch" && quitte.properties.morts >= 1],
        ["progress.stats (statistiques locales par niveau) intact", await page.evaluate(() => typeof __temple.progress.stats === "object")],
      ];
      // le joueur coupe les statistiques dans les options
      await page.evaluate(() => __temple.goHome());
      await page.click("#btn-options"); await page.click("#btn-statistiques");
      v.push(["interrupteur coupé", (await page.getAttribute("#btn-statistiques", "aria-pressed")) === "false"]);
      const avant = envois.length;
      await page.evaluate(() => { Kit.Stats.track("essai"); Kit.Stats.flush(); }); await page.waitForTimeout(300);
      v.push(["plus aucun envoi", !envois.slice(avant).flatMap((e) => e.batch).some((e) => e.event === "essai")]);
      const rates = v.filter(([, ok]) => !ok).map(([l]) => l);
      return { ok: !rates.length, detail: (rates.length ? "ÉCHEC : " + rates.join(", ") + " — " : "") + noms.join(", ") };
    },
  },
  {
    nom: "« Repartir d'ici ? » avec une vidéo : Max repart où il est tombé (pierre, neige, nuage), pas au début",
    async run(page) {
      const res = [];
      for (const id of ["inca-1", "him-1", "nua-1"]) {
        // Max est posé sur un sol stable au-delà du milieu du niveau, y reste un instant, puis tombe dans le vide
        await page.evaluate((id) => { __temple.playFrom(__temple.LEVELS.findIndex((l) => l.id === id)); }, id);
        await page.waitForFunction(() => __temple.game.mode === "play", null, { timeout: 5000 });
        const pose = await page.evaluate(() => {
          const R = __temple.room, T = 16, carte = R.def.map;
          const sur = (x, y) => [-1, 0, 1].every((d) => "#B~zgG".includes((carte[y] || "")[x + d])) && ".a".includes(carte[y - 1][x]) && ".a".includes(carte[y - 2][x]);
          for (let x = Math.floor(carte[0].length * 0.6); x < carte[0].length - 4; x++)
            for (let y = 3; y < carte.length - 1; y++)
              if (sur(x, y) && !R.def.triggers.some((t) => t.zone && Math.abs(t.zone[0] - x) < 6)) {
                const p = R.player; p.x = x * T + 3; p.y = y * T - p.h - 2; p.vx = p.vy = 0; p.invuln = 600; return { x: p.x, sol: carte[y][x] };
              }
          return null;
        });
        if (!pose) { res.push(`${id} : pas d'endroit trouvé`); continue; }
        await page.waitForTimeout(400);
        await page.evaluate(() => { const p = __temple.room.player; p.y = 5000; });
        await page.waitForFunction(() => !document.getElementById("ecran-relance").hidden, null, { timeout: 3000 });
        await page.click("#btn-relance-video");
        await page.waitForFunction(() => __temple.game.mode === "play", null, { timeout: 9000 });
        const x = await page.evaluate(() => __temple.room.player.x);
        res.push(`${id} (sol « ${pose.sol} ») : x ${Math.round(x)} / ${Math.round(pose.x)}` + (Math.abs(x - pose.x) < 64 ? "" : " ÉCHEC"));
      }
      return { ok: !res.some((r) => /ÉCHEC|pas d'endroit/.test(r)), detail: res.join(" ; ") };
    },
  },
  {
    nom: "Après une pub plein écran, le décor est redessiné (pas d'écran noir)",
    async run(page) {
      // luminosité moyenne du canevas du jeu
      const lum = () => page.evaluate(() => {
        const c = document.querySelector("canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 53) { s += d[i] + d[i + 1] + d[i + 2]; n++; } return s / n / 3;
      });
      await page.evaluate(() => { __temple.playFrom(6); });
      await page.waitForFunction(() => __temple.game.mode === "play", null, { timeout: 5000 });
      await page.waitForTimeout(300);
      const avant = await lum();
      // pendant la pub, le navigateur vide les images en cache du décor
      await page.evaluate(() => __temple.simulerPerteCanevas());
      await page.waitForTimeout(200);
      const vide = await lum();
      // retour au jeu : la page redevient visible
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(300);
      const apres = await lum();
      const ok = vide < avant * 0.9 && apres > avant * 0.9;
      return { ok, detail: `luminosité : ${avant.toFixed(1)} → décor perdu ${vide.toFixed(1)} → retour ${apres.toFixed(1)}` };
    },
  },
];
