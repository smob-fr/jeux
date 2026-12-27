// Le saut sur écran tactile (téléphone simulé) et un passage connu pour être délicat : la salamandre.
"use strict";

// Prépare un niveau calme : boss figé, pas de projectiles, Max invulnérable.
async function niveauCalme(page, nom) {
  await page.evaluate((nom) => { const t = __temple; t.playFrom(t.LEVELS.findIndex((d) => d.name === nom)); t.game.cardT = 79; }, nom);
  await page.waitForTimeout(2500);
}

module.exports = [
  {
    nom: "Un appui tactile, même très bref, donne toujours un vrai saut",
    mobile: true,
    async run(page, contexte) {
      await niveauCalme(page, "Le Fouisseur d'Archibald");
      const box = await page.locator('[data-btn="jump"]').boundingBox();
      const cdp = await contexte.newCDPSession(page);
      const res = [];
      for (const duree of [0, 10, 20, 30, 40, 60, 80, 150]) {
        await page.waitForTimeout(600);
        await page.evaluate(() => {
          const R = __temple.room; R.boss.etat = "attend"; R.boss.k = 1e9; R.grelons = []; R.player.invuln = 1e9;
          const P = R.player; window.__y0 = P.y; window.__min = P.y; window.__fin = false;
          (function suivre() { window.__min = Math.min(window.__min, __temple.room.player.y); if (!window.__fin) requestAnimationFrame(suivre); })();
        });
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await page.waitForTimeout(duree);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(700);
        res.push([duree, await page.evaluate(() => { window.__fin = true; return Math.round(window.__y0 - window.__min); })]);
      }
      // un saut complet fait environ 36 px ; un appui bref doit donner au moins 28 px (avant la correction : 9 à 22 px)
      const rates = res.filter(([, h]) => h < 28);
      return { ok: !rates.length, detail: res.map(([d, h]) => `${d} ms → ${h} px`).join(", ") };
    },
  },
  {
    nom: "SAUT reste fiable avec un doigt sur la flèche et des relâchements perdus",
    mobile: true,
    async run(page) {
      await niveauCalme(page, "Le seuil");
      const r = await page.evaluate(async () => {
        const t = __temple, el = document.querySelector('[data-btn="jump"]'), pad = document.querySelector(".pad.gauche");
        const R = t.room, P = R.player; P.invuln = 1e9;
        // un doigt reste sur ▶ (événements de pointeur, comme la croix de direction)
        const rp = pad.getBoundingClientRect();
        pad.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 50, clientX: rp.right - 20, clientY: rp.top + 30, bubbles: true, pointerType: "touch" }));
        const images = (n) => new Promise((ok) => { let k = 0; (function w() { if (++k >= n) ok(); else requestAnimationFrame(w); })(); });
        const res = [];
        for (let k = 0; k < 12; k++) {
          await images(30);
          while (!P.grounded) await images(2);
          const doigt = new Touch({ identifier: 100 + k, target: el, clientX: 700, clientY: 300 });
          el.dispatchEvent(new TouchEvent("touchstart", { touches: [doigt], changedTouches: [doigt], bubbles: true, cancelable: true }));
          await images(3);
          res.push(P.vy < -1);
          // un relâchement sur deux n'arrive jamais : l'appui suivant doit quand même compter
          if (k % 2 === 0) window.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [doigt], bubbles: true }));
        }
        return res;
      });
      const n = r.filter(Boolean).length;
      return { ok: n === r.length, detail: `${n}/${r.length} appuis ont fait sauter Max` };
    },
  },
  {
    nom: "Salamandre : en sautant vers elle, Max passe par-dessus ou l'assomme, quel que soit le moment du saut",
    async run(page) {
      const r = await page.evaluate(() => {
        const t = __temple, T = 16, out = [];
        for (const d of [20, 30, 40, 50, 60, 70]) {
          t.playFrom(t.LEVELS.findIndex((x) => x.name === "Les portes d'or")); t.game.mode = "play"; t.game.cardT = 99;
          for (let k = 0; k < 95; k++) t.mesurePerf(1);
          const R = t.room, P = R.player; R.def.triggers.forEach((_, j) => R.fired.add(j));
          const e = R.enemies.find((q) => q.kind === "I"); R.enemies.forEach((q) => { if (q !== e) q.alive = false; });
          P.x = e.x - 8 * T; P.y = e.y + e.h - P.h; P.vy = 0; e.vx = -Math.abs(e.vx);
          let saute = false, res = "rien";
          for (let f = 0; f < 300; f++) {
            t.input.right = saute; t.input.jump = false;
            if (!saute && e.x - (P.x + P.w) < d) { saute = true; t.input.jump = true; t.pressed.jump = true; t.input.right = true; }
            else if (saute && P.vy < 0) t.input.jump = true;
            t.mesurePerf(1);
            if (!P.alive || t.game.mode === "dead") { res = "mort"; break; }
            if (e.stun) { res = "assommée"; break; }
            if (P.x > e.x + 40 && P.grounded) { res = "passé"; break; }
          }
          out.push(`${d} px : ${res}`);
        }
        Object.assign(t.input, { right: false, jump: false });
        return out;
      });
      return { ok: r.every((s) => /passé|assommée/.test(s)), detail: "saut lancé à " + r.join(", ") };
    },
  },
  {
    nom: "Demi-tour : la dernière flèche touchée gagne, même si l'autre est encore tenue",
    mobile: true,
    async run(page, contexte) {
      await niveauCalme(page, "Le seuil");
      const boite = async (d) => { const b = await page.locator(`[data-dir="${d}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const g = await boite("left"), d = await boite("right");
      const cdp = await contexte.newCDPSession(page);
      const doigts = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const sens = async () => { await page.waitForTimeout(150); return page.evaluate(() => Math.sign(__temple.room.player.vx)); };
      await page.evaluate(() => { __temple.room.player.invuln = 1e9; });
      const res = [];
      for (const [a, b] of [[d, g], [g, d]]) {
        await doigts("touchStart", [{ ...a, id: 1 }]); res.push(await sens());
        await doigts("touchStart", [{ ...a, id: 1 }, { ...b, id: 2 }]); res.push(await sens());
        await doigts("touchEnd", [{ ...b, id: 2 }]); res.push(await sens());   // le second doigt se lève : on repart avec le premier
        await doigts("touchEnd", []); await page.waitForTimeout(200);
      }
      return { ok: res.join() === "1,-1,1,-1,1,-1", detail: "sens : " + res.join(", ") };
    },
  },
  {
    nom: "1-11 : les trois pics se comportent pareil à chaque essai, on peut reculer puis les sauter",
    async run(page) {
      const r = await page.evaluate(() => {
        const t = __temple, T = 16, i = t.LEVELS.findIndex((x) => x.id === "inca-11"), out = [];
        const pics = [40, 43, 46];
        const preparer = (morts) => {
          t.playFrom(i); t.game.deathsByRoom[i] = morts; t.startLevel(i); t.game.mode = "play"; t.game.cardT = 99;
          const R = t.room, P = R.player; R.enemies.forEach((e) => { e.alive = false; });
          R.def.triggers.forEach((q, j) => { if (q.act[0][0] === "fall") R.fired.add(j); });
          P.x = 36 * T; P.y = 16 * T - P.h; P.vy = 0;
        };
        const jouer = (g, d, s) => { t.input.left = g; t.input.right = d; t.pressed.jump = s && !t.input.jump; t.input.jump = s; t.mesurePerf(1); };
        for (const morts of [0, 1, 37]) {
          // Max court, voit le premier pic trembler, et recule 0,25 s plus tard
          preparer(morts);
          let vu = null;
          for (let f = 0; f < 200 && t.room.player.alive && (vu === null || f < vu + 60); f++) {
            if (vu === null && t.room.blocks.some((b) => b.spike)) vu = f;
            const recule = vu !== null && f >= vu + 15;
            jouer(recule, !recule, false);
          }
          out.push(`${morts} chute(s), recul : ${vu !== null && t.room.player.alive ? "évité" : "touché"}`);
          // Max s'arrête avant chaque pic, attend sa chute, puis saute par-dessus (à quelques pixels près)
          for (const ecart of [-3, 0, 3]) {
            preparer(morts);
            const R = t.room, P = R.player; let n = 0;
            for (let f = 0; f < 1500 && P.alive && n < 4; f++) {
              const but = 40 * T + n * 3 * T - 22 + ecart, dx = but - P.x;
              const pret = P.grounded && Math.abs(dx) < 2 && (n === 3 || R.tiles[15][pics[n]] === "^");
              if (pret) { n++; if (n < 4) jouer(false, true, true); continue; }
              jouer(dx < -1, dx > 1, !P.grounded && P.vy < 0);
            }
            out.push(`${morts} chute(s), saut ${ecart} px : ${P.alive && n === 4 ? "passé" : "touché"}`);
          }
        }
        Object.assign(t.input, { left: false, right: false, jump: false });
        return out;
      });
      return { ok: r.every((x) => /évité|passé/.test(x)), detail: r.join(", ") };
    },
  },
];
