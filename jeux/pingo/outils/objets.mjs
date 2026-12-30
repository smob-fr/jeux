// Objets sur la piste du monde 2 (0.31.0, piste B validée sur maquette par le propriétaire) : plaques de glace,
// tremplins de glace, poudreuse. Posés sur le relief « parcours » déjà construit, aux endroits où ils ont un sens :
//   tremplin (« t ») : sur la crête qui ouvre une descente (il envoie plus haut, par-dessus la descente) ;
//   poudreuse (« p ») : au milieu d'une descente (on la survole ; retombé trop tôt, on y est freiné) ;
//   glace (« g ») : sur deux bosses d'un replat ou d'une remontée, là où l'on reste au sol (on y file plus vite).
// Moteur : niveau.zones, [type, x début, x fin] (voir GLACE, TREMPLIN_VY, POUDRE dans moteur.js).
// construire-niveaux.mjs les pose un par un (candidats, ordreReparti) et ne garde que ceux après lesquels le robot `bon`
// ne fait toujours aucun « Boum ».
//   plan.objets : { glace: nombre, tremplin: nombre, poudre: nombre, flaque: nombre, ventDos: nombre, ventFace: nombre }
// Monde 3 (0.33.0) :
//   flaque (« e ») : au fond d'un creux d'une descente, là où retombe un saut trop court (le bon saut passe au-dessus) ;
//   rafales (« d » dans le dos, « f » de face) : au-dessus d'une descente, de sa première crête à la dernière.
// Monde 4 (0.34.0) :
//   bosse d'élan (« o ») : la descente d'une bosse, de la crête au creux (le constructeur garde celles où le bon joueur
//   retombe en glisse parfaite) ; flaques plus larges (opts.flaqueLarge : de 300 px avant le point bas à 330 px après).
// Monde 5 (0.35.0) : pont de neige fragile (« n ») et phoque qui fait la sieste (« s ») au fond d'un creux de descente,
//   placés comme les flaques (là où retombent les sauts trop courts, jamais le bon joueur).
// Monde 6 (0.37.0) : boule de neige (« r ») : elle dévale la descente et s'arrête au fond du creux, un peu plus haut
//   dans la descente qu'un phoque (de 200 px avant le point bas à 60 px après).
// Monde 7 (0.39.0) : sapin enneigé (« a ») sur une crête au milieu d'une descente (pas la première : on y est encore au sol),
//   de 60 px avant le sommet à 60 px après ; congère (« c ») au fond d'un creux, de 220 px avant le point bas à 200 px après.
// Monde 8 (0.41.0) : geyser (« y ») au point bas de n'importe quel creux, 140 px de chaque côté (là où passe le bon joueur,
//   au sol, le jet réglé sur son passage) ; roche noire (« k ») au fond d'un creux de descente, 220 px de chaque côté.
// Monde 9 (0.43.0) : manchots luge (« m », [type, x début, x fin, t0]) au fond d'un creux de descente, 300 px de chaque côté ;
//   toboggan (« u ») sur la descente d'une bosse, comme une bosse d'élan.

/** Emplacements possibles de chaque objet : { t: [[x0, x1]…], p: […], g: […] }, dans l'ordre de la piste. */
export function candidats(points, finX, opts = {}) {
  const P = points;
  const cretes = [];
  for (let i = 1; i + 1 < P.length; i++) if (P[i][1] > P[i - 1][1] && P[i][1] > P[i + 1][1]) cretes.push(i);
  const pente = (a, b) => (P[b][1] - P[a][1]) / (P[b][0] - P[a][0]);
  const debut = 2500, fin = finX - 2500;   // ni au départ, ni juste avant l'arrivée
  // descentes : au moins 3 crêtes de suite qui descendent nettement (2 marches)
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
  const dans = ([a, b]) => a > debut && b < fin;
  return {
    // tremplin : la crête qui ouvre une descente (depuis le milieu de sa montée jusqu'un peu après le sommet)
    t: descentes.map(([k]) => { const c = cretes[k]; return [P[c][0] - (P[c][0] - P[c - 1][0]) * 0.55, P[c][0] + 60]; }).filter(dans),
    // poudreuse : de la 2e à la 4e crête d'une descente (on la survole)
    p: descentes.map(([k, j]) => [P[cretes[k + 1]][0] + 80, P[cretes[Math.min(j, k + 3)]][0] - 80]).filter(([a, b]) => b > a + 300).filter(dans),
    // glace : deux bosses d'un replat ou d'une remontée, d'un creux à l'autre
    g: plats.map((k) => [P[cretes[k] - 1][0], P[cretes[k + 1] + 1][0]]).filter(dans),
    // flaque : le fond d'un creux d'une descente (entre deux crêtes qui descendent), de 170 px avant le point bas à 230 px après (le bas de la montée suivante)
    e: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push(opts.flaqueLarge ? [P[c][0] - 300, P[c][0] + 330] : [P[c][0] - 170, P[c][0] + 230]); } return l; }).filter(dans),
    // rafale : toute une descente, de sa première crête à la dernière
    // (et chaque moitié : plus d'emplacements possibles, le constructeur garde ceux où le bon joueur reste propre)
    // monde 5 : pont de neige (« n », toute la crevasse au fond du creux) et phoque (« s », juste au point bas)
    n: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 260, P[c][0] + 300]); } return l; }).filter(dans),
    s: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 90, P[c][0] + 110]); } return l; }).filter(dans),
    r: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 200, P[c][0] + 60]); } return l; }).filter(dans),
    a: descentes.flatMap(([k, j]) => { const l = []; for (let q = k + 1; q <= j; q++) { const c = cretes[q]; l.push([P[c][0] - 60, P[c][0] + 60]); } return l; }).filter(dans),
    c: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 220, P[c][0] + 200]); } return l; }).filter(dans),
    // monde 8 : geyser (« y ») au point bas de chaque creux (le jet), roche noire (« k ») au fond d'un creux de descente
    y: cretes.filter((c) => c + 2 < P.length).map((c) => [P[c + 1][0] - 140, P[c + 1][0] + 140]).filter(dans),
    k: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 220, P[c][0] + 220]); } return l; }).filter(dans),
    // monde 9 : manchots luge (« m ») au fond d'un creux de descente, 300 px de chaque côté (ils vont et viennent)
    m: descentes.flatMap(([k, j]) => { const l = []; for (let q = k; q < j; q++) { const c = cretes[q] + 1; l.push([P[c][0] - 300, P[c][0] + 300]); } return l; }).filter(dans),
    // toboggan (« u ») : comme une bosse d'élan, la descente d'une bosse
    u: cretes.filter((c) => c + 1 < P.length).map((c) => [P[c][0] + 30, P[c + 1][0]]).filter(dans),
    // bosse d'élan : la descente de chaque bosse, de la crête au creux suivant
    o: cretes.filter((c) => c + 1 < P.length).map((c) => [P[c][0] + 30, P[c + 1][0]]).filter(dans),
    d: descentes.flatMap(([k, j]) => { const a = P[cretes[k]][0], b = P[cretes[j]][0], m = (a + b) / 2; return [[a, b], [a, m], [m, b]]; }).filter(dans),
  };
}
/** Une zone [a, b] laisse au moins 400 px avec chacune des autres. */
export const libre = (zones, a, b) => zones.every((z) => b < z[1] - 400 || a > z[2] + 400);
/** Ordre de préférence de n éléments parmi « nb » : répartis sur le niveau, puis tous les autres. */
export function ordreReparti(nb, n) {
  const ordre = [];
  for (let i = 0; i < n; i++) { const j = Math.round((i + 0.5) * nb / n - 0.5); if (!ordre.includes(j)) ordre.push(j); }
  for (let i = 0; i < nb; i++) if (!ordre.includes(i)) ordre.push(i);
  return ordre;
}
