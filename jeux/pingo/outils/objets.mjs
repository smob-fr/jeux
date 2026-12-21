// Objets sur la piste du monde 2 (0.31.0, piste B validée sur maquette par le propriétaire) : plaques de glace,
// tremplins de glace, poudreuse. Posés sur le relief « parcours » déjà construit, aux endroits où ils ont un sens :
//   tremplin (« t ») : sur la crête qui ouvre une descente (il envoie plus haut, par-dessus la descente) ;
//   poudreuse (« p ») : au milieu d'une descente (on la survole ; retombé trop tôt, on y est freiné) ;
//   glace (« g ») : sur deux bosses d'un replat ou d'une remontée, là où l'on reste au sol (on y file plus vite).
// Moteur : niveau.zones, [type, x début, x fin] (voir GLACE, TREMPLIN_VY, POUDRE dans moteur.js).
// `variante` change la répartition ; construire-niveaux.mjs garde la première où le robot `bon` ne fait aucun « Boum ».
//   plan.objets : { glace: nombre, tremplin: nombre, poudre: nombre }

/** Zones [type, x0, x1] pour les points [x, y] d'un niveau (crêtes et creux en alternance). */
export function poserObjets(plan, points, finX, variante = 0) {
  const O = plan.objets || {};
  const P = points;
  const cretes = [];
  for (let i = 1; i + 1 < P.length; i++) if (P[i][1] > P[i - 1][1] && P[i][1] > P[i + 1][1]) cretes.push(i);
  const pente = (a, b) => (P[b][1] - P[a][1]) / (P[b][0] - P[a][0]);
  const debut = 2500, fin = finX - 2500;   // ni au départ, ni juste avant l'arrivée
  // descentes : au moins 3 crêtes de suite qui descendent nettement (2 marches) ; « grandes » à partir de 4
  const descentes = [];
  for (let k = 0; k < cretes.length - 1; ) {
    let j = k;
    while (j + 1 < cretes.length && pente(cretes[j], cretes[j + 1]) < -0.15) j++;
    if (j - k >= 2) descentes.push([k, j]);
    k = Math.max(j, k + 1);
  }
  // replats et remontées : deux crêtes de suite qui ne descendent pas
  const plats = [];
  for (let k = 0; k + 2 < cretes.length; k++) if (pente(cretes[k], cretes[k + 1]) > -0.06 && pente(cretes[k + 1], cretes[k + 2]) > -0.06) plats.push(k);
  const dans = (a, b) => a > debut && b < fin;
  const zones = [];
  const libre = (a, b) => zones.every((z) => b < z[1] - 400 || a > z[2] + 400);
  // pose n zones parmi les candidates [x0, x1] (déjà dans l'ordre), réparties sur le niveau, en sautant celles qui gênent
  const poser = (type, cands, n) => {
    cands = cands.filter(([a, b]) => dans(a, b));
    if (!n || !cands.length) return;
    const ordre = [];
    const f = [0.5, 0.25, 0.75, 0.1, 0.9, 0.4, 0.6, 0.0][variante % 8];   // où l'on prend chaque candidate dans sa part du niveau
    for (let i = 0; i < n; i++) ordre.push(Math.min(cands.length - 1, Math.round((i + f) * cands.length / n - 0.5) + (variante >= 8 ? 1 : 0)));
    for (let i = 0; i < cands.length; i++) if (!ordre.includes(i)) ordre.push(i);   // de quoi remplacer celles qui gênent
    let mis = 0;
    for (const i of ordre) {
      if (mis >= n) break;
      const [a, b] = cands[i];
      if (libre(a, b)) { zones.push([type, Math.round(a), Math.round(b)]); mis++; }
    }
  };
  // tremplins : la crête qui ouvre une descente (depuis le milieu de sa montée jusqu'un peu après le sommet)
  poser("t", descentes.map(([k]) => { const c = cretes[k]; return [P[c][0] - (P[c][0] - P[c - 1][0]) * 0.55, P[c][0] + 60]; }), O.tremplin);
  // poudreuse : de la 2e à la 4e crête d'une descente (on la survole)
  poser("p", descentes.map(([k, j]) => [P[cretes[k + 1]][0] + 80, P[cretes[Math.min(j, k + 3)]][0] - 80]).filter(([a, b]) => b > a + 300), O.poudre);
  // glace : deux bosses d'un replat ou d'une remontée, d'un creux à l'autre
  poser("g", plats.map((k) => [P[cretes[k] - 1][0], P[cretes[k + 1] + 1][0]]), O.glace);
  if (process.env.DEBUG) console.log(`  objets : ${descentes.length} grandes descentes, ${plats.length} replats ; ${zones.map((z) => z[0]).join("")}`);
  return zones.sort((a, b) => a[1] - b[1]);
}
