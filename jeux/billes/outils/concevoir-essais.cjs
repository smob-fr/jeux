// Cherche des niveaux d'essai pour chaque nouvel élément (graine fixe) et les affiche : on choisit ensuite
// les meilleurs à la main dans essais.js. Usage : node outils/concevoir-essais.cjs <element> [graine] [nombre]
const B = require("../moteur.js");
const G = require("./generateur.cjs");
const [, , quoi = "porte", graine = "1", nombre = "6"] = process.argv;
const sans = (n, filtre) => ({ ...n, fixes: Object.fromEntries(Object.entries(n.fixes).filter(([, v]) => !filtre(v))) });
const nbSol = (n) => B.resoudreVite(n, n.stock, 2e5).solutions.length;
const segment = (fixes, r, prendre, l, h) => {          // un tapis de 2 ou 3 cases sur une ligne
  const d = r() < .5 ? ">" : "<", lg = r.entier(2, 3), y = r.entier(1, h - 3), x0 = r.entier(0, l - lg);
  for (let x = x0; x < x0 + lg; x++) { if (fixes[B.cle(x, y)]) return false; fixes[B.cle(x, y)] = d; prendre(([a, b]) => a === x && b === y); }
};
const SPECS = {
  porte: (r, dur) => ({ l: 5, h: r.entier(5, 6), billes: 2, pieces: dur ? 3 : 2, blocs: [0, 1],
    ajouter: (f, r, prendre) => { for (let i = r.entier(1, 2); i > 0; i--) { const c = prendre(([, y]) => y > 0 && y < 4); f[B.cle(...c)] = r.choix(["r", "b"]); } },
    utile: (n, rech, pieces) => nbSol(sans(n, (v) => "rbv".includes(v))) > rech.solutions.length
      && B.simuler(n, pieces).etapes.some((e) => e.billes.some((b, i) => n.fixes[B.cle(b.x, b.y)] === "rbv"[i])) }),
  tapis: (r, dur, l = r.entier(5, 6), h = r.entier(5, 6)) => ({ l, h, billes: dur ? 2 : 1, pieces: dur ? 3 : 2, blocs: [0, 1],
    ajouter: (f, r, prendre) => segment(f, r, prendre, l, h),
    utile: (n) => !nbSol(sans(n, (v) => "<>".includes(v))) }),
  tuyau: (r, dur) => ({ l: r.entier(5, 6), h: r.entier(5, 6), billes: dur ? 2 : 1, pieces: dur ? 3 : 2, blocs: [0, 1],
    ajouter: (f, r, prendre) => {
      const e = prendre(([x, y]) => y >= 1 && y <= 2), s = prendre(([x, y]) => y >= e[1] + 1 && y <= 4 && Math.abs(x - e[0]) >= 2);
      if (!e || !s) return false; f[B.cle(...e)] = "E1"; f[B.cle(...s)] = "S1";
      for (const k of B.tuyaux({ fixes: f }).corps) if (f[k]) return false;
    },
    utile: (n, rech, pieces) => B.simuler(n, pieces).etapes.some((e) => e.billes.some((b) => n.fixes[B.cle(b.x, b.y)] === "E1"))
      && nbSol(sans(n, (v) => /^[ES]/.test(v))) !== rech.solutions.length }),
  tremplin: (r, dur) => ({ l: r.entier(5, 6), h: r.entier(5, 6), billes: 1, pieces: dur ? 3 : 2, blocs: [1, 3],
    types: dur ? ["tremplin", "rampe", "rampe"] : ["tremplin", "rampe"],
    utile: (n, rech, pieces) => pieces.some((p) => p.type === "tremplin" && n.fixes[B.cle(p.x + p.d, p.y)] === "#") }),   // il saute un bloc
  verte: (r, dur) => ({ l: 5, h: r.entier(5, 6), billes: 3, pieces: dur ? 3 : 2, blocs: [0, 2], exigeant: dur }),
};
const r = G.hasard(+graine);
for (const dur of [false, true]) {
  console.log(`--- ${quoi} ${dur ? "plus dur" : "facile"}`);
  for (let i = 0; i < +nombre; i++) {
    const n = G.trouver(SPECS[quoi](r, dur), r, (n) => B.resoudreVite(n).solutions.length <= (dur ? 8 : 10), 3000);
    if (n) console.log(JSON.stringify({ l: n.l, h: n.h, fixes: n.fixes, rouge: n.rouge, bleue: n.bleue, verte: n.verte, stock: n.stock, solution: n.solution }), "mesure", n.mesure);
  }
}
