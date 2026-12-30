// Billes complices — le mouvement dessiné (navigateur : window.Trajet ; Node : require). Aucune dépendance.
//
// Le moteur (moteur.js) donne des étapes, case par case. Ici, on en fait un mouvement continu, et on décide À QUEL MOMENT
// chaque pièce change d'aspect. Règle (Sébastien, 28/12) : une porte ou une rampe ne se ferme qu'une fois la bille bien
// passée, même si elle repasse au travers en rebondissant. Contrôlé sur tous les niveaux par outils/traversees.cjs.
(function (racine) {
  "use strict";
  const B = typeof module === "object" && module.exports ? require("./moteur.js") : racine.Billes;
  const RAYON = .25;                 // rayon d'une bille, en cases
  const FERMETURE = .2, OUVERTURE = .5;   // durée des animations, en secondes

  /** De combien une bille entre dans une boîte droite ou dans une rampe penchée (négatif : elle ne la touche pas).
   *  Mêmes mesures que le dessin (index.html : dessinerBloc, dessinerPiece…). */
  const boite = (b, x, y, large, haut, bas) => RAYON - Math.hypot(Math.max(Math.abs(b.x - x) - large, 0), Math.max(y + haut - b.y, b.y - y - bas, 0));
  const pente = (b, x, y, d, large = .47, haut = -.04, bas = .1) => {
    const dx = b.x - x, dy = b.y - y, c = Math.cos(.3), s = Math.sin(.3) * d, u = dx * c + dy * s, v = dy * c - dx * s;
    return RAYON - Math.hypot(Math.max(Math.abs(u) - large, 0), Math.max(haut - v, v - bas, 0));
  };
  const plaque = (b, x, y) => boite(b, x, y, .46, -.46, .46);          // bloc, trappe
  const planches = (b, x, y) => boite(b, x, y, .46, -.42, .42);        // porte à un seul passage, fermée
  const bouton = (b, x, y) => boite(b, x, y, .34, .12, .4);
  const enCase = (k) => k.split(",").map(Number);

  /** Le moment (en secondes) de chaque changement d'aspect.
   *  → { fermees, rabattus, cassees : { case: t }, bascules : { case: [[t, sens]…] }, coups : [t…],
   *      violette, orange : null | { t, duree } } */
  function changements(n, r, poses, images, fins) {
    const E = r.etapes, etats = { fermees: {}, rabattus: {}, cassees: {}, bascules: {}, coups: [], violette: null, orange: null, leviers: [], tirs: [], glisses: [], brises: {} };
    const debut = (k) => (k ? fins[k - 1] : 0);
    for (const [k, d] of Object.entries(E[0].bascules)) etats.bascules[k] = [[0, d]];
    /** Le moment où la bille, partie de la pièce à l'étape k, ne la touche plus. Porte et portillon : pour de bon (elle peut
     *  repasser au travers en rebondissant) ; sinon (premiere) dès qu'elle la quitte : le verre se brise sous son poids. */
    const apres = (k, i, touche, premiere) => {
      const siennes = images.filter((im) => im.i === i && im.t >= debut(k) && (!premiere || im.t <= fins[k])), contacts = siennes.map((im) => touche(im.p) > .01);
      const debutContact = contacts.indexOf(true), finContact = contacts.indexOf(false, debutContact);
      const j = premiere && finContact >= 0 && debutContact >= 0 ? finContact - 1 : contacts.lastIndexOf(true);
      return j < 0 ? fins[k] : siennes[Math.min(j + 1, siennes.length - 1)].t;   // l'image suivante : elle ne la touche plus
    };
    /** La première fois que la bille touche le bouton où elle entre pendant l'étape k. */
    const appui = (k, i) => {
      const { x, y } = E[k + 1].billes[i];             // le bouton est dans la case d'arrivée, ou juste au-dessus (elle y passe en biais)
      const a = E[k].billes[i], saute = Math.abs(a.x - x) === 2 && a.y >= 0 && !(n.fixes[B.cle(a.x, a.y)] || "").startsWith("E");   // un saut survole aussi la case d'à côté
      const cases = (saute ? [(a.x + x) / 2, x] : [x]).flatMap((cx) => (saute ? [y, y - 1, y - 2] : [y, y - 1]).map((cy) => [cx, cy])).filter((c) => "OPKLI".includes(n.fixes[B.cle(...c)] || "#"));
      const im = images.find((im) => im.i === i && im.t > debut(k) && im.t <= fins[k] && cases.some(([cx, cy]) => bouton(im.p, cx, cy) > 0 || (saute && Math.abs(im.p.x - cx) < .12)));
      return im ? im.t : fins[k];
    };
    for (let k = 0; k < E.length - 1; k++) {
      const e = E[k], z = E[k + 1], i = e.billes.findIndex((a, j) => a.x !== z.billes[j].x || a.y !== z.billes[j].y);
      if (i < 0) continue;
      const nouvelles = (nom) => z[nom].filter((c) => !e[nom].includes(c));
      for (const c of nouvelles("fermees")) etats.fermees[c] = apres(k, i, (b) => planches(b, ...enCase(c)));
      for (const c of nouvelles("rabattus")) etats.rabattus[c] = apres(k, i, (b) => pente(b, ...enCase(c), n.fixes[c] === "W" ? 1 : -1));
      for (const c of nouvelles("cassees")) etats.cassees[c] = apres(k, i, (b) => pente(b, ...enCase(c), poses.find((p) => B.cle(p.x, p.y) === c).d), true);
      for (const c of Object.keys(z.bascules)) if (z.bascules[c] !== e.bascules[c])
        etats.bascules[c].push([apres(k, i, (b) => Math.max(pente(b, ...enCase(c), 1), pente(b, ...enCase(c), -1)), true), z.bascules[c]]);
      if (z.levier !== e.levier) {                          // les rampes à levier attendent que la bille n'en touche plus aucune, à sa hauteur
        const t = appui(k, i), haut = z.billes[i].y, rampes = Object.keys(n.fixes).filter((c) => "Jj".includes(n.fixes[c])).map(enCase).filter(([, y]) => y < haut || (y === haut && n.fixes[B.cle(z.billes[i].x, y)] === "L"));
        const im = images.find((im) => im.i === i && im.t >= t && !rampes.some(([x, y]) => Math.max(pente(im.p, x, y, 1), pente(im.p, x, y, -1)) > 0));
        etats.leviers.push(im ? im.t : t);
      }
      const canon = n.fixes[B.cle(e.billes[i].x, e.billes[i].y)];
      if ((canon === "C" || canon === "c") && !z.billes[i].arret) etats.tirs.push({ c: B.cle(e.billes[i].x, e.billes[i].y), t: images.find((im) => im.i === i && im.t > debut(k)).t });
      for (const c of nouvelles("brises")) { const [x, y] = enCase(c), im = images.find((im) => im.i === i && im.t > debut(k) && plaque(im.p, x, y) > 0); etats.brises[c] = im ? im.t : fins[k]; }
      e.blocs.forEach((de, j) => { if (de !== z.blocs[j]) {            // la bille pousse le bloc dès qu'elle le touche
        const [x, y] = enCase(de), d = enCase(z.blocs[j])[0] - x, siennes = images.filter((im) => im.i === i && im.t > debut(k));
        const im = siennes.find((im) => d * (x - im.p.x) < .72);
        etats.glisses.push({ j, x, d, y, t: im ? im.t : fins[k], siennes });
      } });
      if (z.coups > e.coups) etats.coups.push(appui(k, i));
      for (const [nom, cle] of [["ouverte", "violette"], ["ouverte2", "orange"]]) if (z[nom] && !e[nom]) {
        // la porte pâlit en une demi-seconde, plus vite si une bille arrive avant : elle est toujours ouverte quand on y entre
        const t = appui(k, i), portes = Object.keys(n.fixes).filter((c) => n.fixes[c] === (cle === "violette" ? "T" : "Q")).map(enCase);
        const im = images.find((im) => im.t > t && portes.some(([x, y]) => plaque(im.p, x, y) > 0));
        etats[cle] = { t, duree: Math.min(OUVERTURE, im ? im.t - t : OUVERTURE) };
      }
    }
    return etats;
  }
  /** L'aspect des pièces au temps t. Avancement de 0 à 1 pour ce qui s'ouvre ou se ferme (vif : sans animation). */
  function aspect(etats, t, vif) {
    const part = (debut, duree) => (debut === undefined || t < debut ? 0 : vif || duree <= 0 ? 1 : Math.min(1, (t - debut) / duree));
    const ouverture = (o) => (o ? part(o.t, o.duree) : 0);
    return {
      leviers: etats.leviers.filter((quand) => quand <= t).length,
      penche: etats.leviers.reduce((s, quand) => s * (1 - 2 * part(quand, .12)), 1),          // 1 : sens de départ, -1 : retourné
      tir: (c) => { const u = etats.tirs.filter((a) => a.c === c && a.t <= t).at(-1); return u ? t - u.t : 9; },
      choc: (c) => { const u = etats.chocs.filter((a) => a.c === c && a.t <= t).at(-1); return u ? t - u.t : 9; },
      brise: (c) => (t >= etats.brises[c] ? t - etats.brises[c] : -1),
      bloc: (j, x0) => etats.glisses.filter((g) => g.j === j && g.t <= t).reduce((x, g) => {
        const im = g.siennes.filter((im) => im.t <= t).at(-1), touche = im ? g.d * (im.p.x - g.x) + .72 : 0;
        return g.x + g.d * Math.min(1, Math.max(part(g.t, .22), im && im.p.y < g.y + .7 ? touche : 0));
      }, x0),
      ferme: (c) => part(etats.fermees[c], FERMETURE), rabattu: (c) => part(etats.rabattus[c], FERMETURE),
      cassee: (c) => t >= etats.cassees[c],
      bascule: (c) => etats.bascules[c].filter(([quand]) => quand <= t).at(-1)?.[1] ?? etats.bascules[c][0][1],
      coups: etats.coups.filter((quand) => quand <= t).length,
      violette: ouverture(etats.violette), orange: ouverture(etats.orange),
      appuiViolet: !!etats.violette && t >= etats.violette.t, appuiOrange: !!etats.orange && t >= etats.orange.t,
    };
  }

  /** Le trajet continu des billes, calculé à partir des étapes du moteur (unités : cases, y = -1 pour le tube).
   *  Sur une rampe, la bille roule le long de la pente puis sort en courbe : elle ne remonte jamais.
   *  → { duree, a(t) : { k, f, fin, billes: [{ x, y, angle }] }, etats } ; etats : voir changements() */
  function trajet(n, r, poses, VITESSE = 1) {
    const E = r.etapes, penchant = {};
    for (const [k, v] of Object.entries(n.fixes)) if (v === "D" || v === "G") penchant[k] = v === "D" ? 1 : -1;
    for (const p of poses) penchant[B.cle(p.x, p.y)] = p.d;
    const sens = (k, x, y, i) => {
      const p = poses.find((q) => q.x === x && q.y === y);
      if (E[k].cassees && E[k].cassees.includes(B.cle(x, y))) return 0;               // verre brisé
      const fw = n.fixes[B.cle(x, y)];
      if (fw === "J" || fw === "j") return (fw === "J" ? 1 : -1) * (E[k].levier ? -1 : 1);
      if ((fw === "W" || fw === "M") && E[k].rabattus) return E[k].rabattus.includes(B.cle(x, y)) && !(E[k - 1] && !E[k - 1].rabattus.includes(B.cle(x, y))) ? (fw === "W" ? 1 : -1) : 0;   // portillon : rampe une fois rabattu
      if (fw === "A" || fw === "a") return E[k].bascules[B.cle(x, y)] ?? 0;          // aiguillage
      return E[k].bascules[B.cle(x, y)] ?? penchant[B.cle(x, y)] ?? 0;
    };
    const noms = B.COULEURS.filter((c) => n[c]);
    const ou = noms.map((c) => ({ x: n[c].depart, y: -1.05, angle: 0, cote: 1 }));
    const departs = ou.map((p) => ({ ...p }));
    /** Où la bille se tient à la fin de l'étape k. */
    const point = (k, i) => {
      const b = E[k].billes[i];
      if (b.y < 0) return [b.x, -1.05];
      if (b.fini) return [b.x, n.h - .03];
      if (b.arret === "boucle") return [ou[i].x, ou[i].y];                     // elle tournait en rond : elle s'arrête là où elle est
      if (b.arret) {
        if (b.arret === "tir") return [b.x + b.contre * .27, b.y];   // coincée contre la pièce, dans sa propre case
        if (b.contre) return [b.x + b.contre * .28, b.y - .22];                // sur la rampe, contre l'obstacle
        if (b.arret === "bloc" || b.arret === "brique" || b.arret === "fissure" || b.arret === "canon") return [b.x, b.y + .29];                       // posée sur la plaque
        if (b.arret === "trappe") return [b.x, b.y + .29];
        if (b.arret === "porte") return [b.x, b.y + .65];                       // posée sur la barrière
        if (b.arret === "tuyau") return [b.x, b.y + .43];
        if (/^(C|c|E\d)$/.test(n.fixes[B.cle(b.x, b.y + 1)] || "")) return [b.x, b.y + .29];   // canon ou tuyau occupé : posée sur l'entonnoir
        const j = E[k].billes.findIndex((a, j) => j !== i && !a.fini && a.x === b.x && a.y === b.y + 1);
        return [b.x, j < 0 ? b.y : ou[j].y - .5];                              // posée sur l'autre bille
      }
      if ("<>".includes(n.fixes[B.cle(b.x, b.y)] || "#")) return [b.x, b.y];          // posée sur le tapis
      if (poses.some((p) => p.x === b.x && p.y === b.y && p.type === "tremplin")) return [b.x, b.y - .3];   // posée sur la toile
      const d = sens(k, b.x, b.y, i);
      // elle traverse sa porte sous une bille posée dessus : un peu plus bas, pour ne pas la toucher
      if ("rbv".includes(n.fixes[B.cle(b.x, b.y)] || "#") && E[k].billes.some((q) => q.arret === "porte" && q.x === b.x && q.y === b.y - 1)) return [b.x, b.y + .17];
      return d ? [b.x - .1 * d, b.y - .33] : [b.x, b.y];                       // arrivée sur le haut d'une pente
    };
    const images = [], fins = [], chocs = [];
    let t = 0, avant = -1;
    for (let k = 0; k < E.length - 1; k++) {
      const i = E[k].billes.findIndex((a, j) => { const z = E[k + 1].billes[j]; return a.x !== z.x || a.y !== z.y || a.arret !== z.arret || a.fini !== z.fini; });
      if (i < 0) { fins.push(t); continue; }
      if (avant >= 0 && i !== avant) t += .25 / VITESSE;                       // un temps entre les deux billes
      avant = i;
      const a = E[k].billes[i], z = E[k + 1].billes[i], depart = ou[i], [zx, zy] = point(k + 1, i);
      const pts = [[depart.x, depart.y]];
      const fa = a.y >= 0 ? n.fixes[B.cle(a.x, a.y)] || "" : "", d = Math.sign(z.x - a.x);
      const canon = "Cc".includes(fa || "#"), vol = canon || (a.y >= 0 && z.y === a.y && z.x !== a.x && !z.arret && images.vol === i) || z.arret === "tir";
      if (canon && !z.arret) { t += .35 / VITESSE; images.push({ t, i, p: depart }); }                       // la mèche, puis le tir
      images.vol = vol ? i : -1;
      const saut = a.y >= 0 && poses.some((p) => p.x === a.x && p.y === a.y && p.type === "tremplin");
      const apres = E[k + 2] && E[k + 2].billes[i], bute = vol && !z.arret && apres && apres.x === z.x && !"<>".includes(n.fixes[B.cle(z.x, z.y)] || "#") && !E[k].billes.some((q, j) => j !== i && !q.fini && q.y === z.y && Math.abs(q.x - z.x) === 1);   // fin du vol : elle va jusqu'à toucher l'obstacle
      if (bute) { const D = d || (fa === "C" ? 1 : -1); pts.push([zx + .25 * D, zy], [zx + .1 * D, zy + .03]); }
      else if (vol || (fa[0] === "E" && z.arret)) pts.push([zx, zy]);                // sortie du tuyau prise : elle reste à l'entrée
      else if (fa[0] === "E") {                              // dans le tuyau, jusqu'à l'autre bout
        for (const [x, y] of B.tuyaux(n).t[fa[1]].route) pts.push([x, y]);
        pts.push([zx, zy]);
      } else if (fa === ">" || fa === "<") pts.push([zx, zy]);                 // poussée par le tapis
      else if (saut && z.x !== a.x) {                   // rebond : une courbe haute au-dessus de la case d'à côté, puis la chute
        // une pièce la reçoit : elle se pose dessus (avant la 0.12.3, elle s'enfonçait dedans puis remontait)
        const recue = z.y === a.y;
        const P = [[a.x, a.y - .3], [a.x + .3 * d, a.y - 1.35], [a.x + (recue ? 1.9 : 1.55) * d, a.y - (recue ? 1.5 : 1.2)], recue ? [zx, zy] : [a.x + 2 * d, a.y]];
        for (let j = 1; j <= 24; j++) {
          const u = j / 24, v = 1 - u, w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
          pts.push([0, 1].map((e) => w.reduce((acc, wi, m) => acc + wi * P[m][e], 0)));
        }
        pts.push([zx, zy]);
      } else if (z.x !== a.x && a.y >= 0 && z.y === a.y && !z.arret) pts.push([a.x + .45 * d, a.y - .2], [zx, zy]);   // d'une rampe sur un tapis
      else if (z.x !== a.x && a.y >= 0) {               // elle quitte une rampe : le long de la pente, puis en courbe
        const d = z.x - a.x, p = [a.x + .45 * d, a.y - .16], q = [a.x + .95 * d, a.y];
        pts.push(p);
        for (let j = 1; j <= 16; j++) { const u = j / 16, v = 1 - u; pts.push([v * v * p[0] + 2 * v * u * q[0] + u * u * zx, v * v * p[1] + 2 * v * u * q[1] + u * u * zy]); }
      } else pts.push([zx, zy]);
      const t0 = t;
      let p = depart;
      for (let s = 1; s < pts.length; s++) {
        const [x0, y0] = pts[s - 1], [x1, y1] = pts[s], morceaux = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / .06));
        for (let m = 1; m <= morceaux; m++) {
          const x = x0 + (x1 - x0) * m / morceaux, y = y0 + (y1 - y0) * m / morceaux;
          const dx = x - p.x, dy = y - p.y, cote = Math.abs(dx) > .002 ? Math.sign(dx) : p.cote;
          t += .8 * Math.hypot(dx, dy) / Math.sqrt(vol ? 30 : 1.2 + 3 * Math.max(0, y + 1)) / VITESSE;
          p = { x, y, cote, angle: p.angle + (dx + cote * Math.abs(dy) * .35) / .25 };
          images.push({ t, i, p });
          if ((bute && s === 1 && m === morceaux) || (z.arret === "tir" && s === pts.length - 1 && m === morceaux)) chocs.push({ c: B.cle(z.x + (d || z.contre || (fa === "C" ? 1 : -1)), z.y), t, d: d || z.contre });
        }
      }
      ou[i] = p;
      fins.push(Math.max(t, t0 + .001));
    }
    const etats = changements(n, r, poses, images, fins); etats.chocs = chocs;
    return {
      duree: t,
      etats,
      a(temps) {
        const billes = departs.slice();
        for (const im of images) { if (im.t > temps) break; billes[im.i] = im.p; }
        let k = fins.findIndex((x) => x > temps);
        const fin = k < 0;
        if (fin) k = E.length - 1;
        const t0 = k > 0 && !fin ? fins[k - 1] : 0;
        return { k, fin, billes, f: fin ? 0 : Math.max(0, Math.min(1, (temps - t0) / (fins[k] - t0))) };
      },
    };
  }

  const api = { RAYON, trajet, aspect, boite, pente, plaque, planches };
  if (typeof module === "object" && module.exports) module.exports = api; else racine.Trajet = api;
})(typeof window === "object" ? window : globalThis);
