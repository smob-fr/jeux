// Kit — écran de l'autopromotion : la démo jouable d'un autre de nos jeux, tout de suite, et le lien du store.
// La démo est imposée pendant DUREE_IMPOSEE secondes (compteur), puis une croix permet de fermer. Le bouton
// « Télécharger » fait partie de la démo : il reste visible en permanence.
// Utilisé par ads.js (Ads.maybeInterstitial). Les fichiers viennent de jeux/<dossier>/promo/ :
// demo.html (mini-partie autonome) et affiche.jpg (fond pendant le chargement).
// Sans ces fichiers, ou s'ils ne se chargent pas, une fiche simple s'affiche : icône, nom, accroche.

/** Message envoyé par la démo quand le joueur y touche « Télécharger ». */
const MESSAGE_TELECHARGER = "kit-promo:telecharger";
/** Secondes avant la croix. Google Play interdit une pub plein écran impossible à fermer après 15 secondes. */
const DUREE_IMPOSEE = 10;

function creer(balise, classe, texte) {
  const el = document.createElement(balise);
  if (classe) el.className = classe;
  if (texte) el.textContent = texte;
  return el;
}

/** Fiche simple. Résout "fiche" si le joueur veut découvrir le jeu, sinon false. */
function fiche(el, j) {
  return new Promise((resolve) => {
    el.className = "kit-pub kit-promo";
    const boite = creer("div", "kit-pub-boite");
    boite.append(creer("small", "", "Un autre jeu de l'équipe"));
    if (j.icone) {
      const img = creer("img", "kit-promo-icone");
      img.alt = ""; img.width = 96; img.height = 96; img.src = j.icone;
      boite.append(img);
    }
    const oui = creer("button", "kit-btn", "Découvrir ▶"), non = creer("button", "kit-btn kit-promo-non", "Plus tard");
    oui.dataset.oui = ""; non.dataset.non = "";
    boite.append(creer("h3", "", j.nom), creer("p", "kit-promo-texte", j.accroche), oui, " ", non);
    el.replaceChildren(boite);
    oui.onclick = () => resolve("fiche");
    non.onclick = () => resolve(false);
  });
}

/** Démo jouable. Résout "demo" (le joueur a touché « Télécharger »), false (croix), ou null si les fichiers manquent. */
function demoJouable(el, j, { surDemo, surJeu, duree }) {
  return new Promise((resolve) => {
    el.className = "kit-promo-ecran";
    const flou = creer("div", "kit-promo-flou");
    flou.style.backgroundImage = `url("${j.affiche}")`;
    const demo = creer("iframe", "kit-promo-demo");
    demo.title = `Démo jouable : ${j.nom}`;
    demo.allow = "autoplay";
    demo.src = j.demo;
    // le compteur, puis la croix au même endroit : un seul bouton, inactif jusqu'à la fin du compte à rebours
    const croix = creer("button", "kit-promo-croix"), compte = creer("span", "", String(duree));
    croix.disabled = true;
    croix.setAttribute("aria-label", "Fermer la pub (bientôt disponible)");
    croix.append(compte);
    el.replaceChildren(flou, demo, creer("small", "kit-promo-etiquette", "Pub"), croix);

    let fini = false, reste = duree;
    const prevenir = (ouverte) => { try { surDemo(ouverte); } catch (e) { console.warn(e); } };
    const surMessage = (e) => { if (e.source === demo.contentWindow && e.data === MESSAGE_TELECHARGER) finir("demo"); };
    const avancer = () => {
      croix.style.setProperty("--part", `${duree > 0 ? ((duree - reste) / duree) * 100 : 100}%`);
      compte.textContent = reste;
      if (reste > 0) return;
      clearInterval(minuteur);
      compte.textContent = "✕";
      croix.disabled = false;
      croix.dataset.fermer = "";
      croix.setAttribute("aria-label", "Fermer la pub");
    };
    const minuteur = setInterval(() => { reste--; avancer(); }, 1000);
    const finir = (v) => {
      if (fini) return;
      fini = true;
      clearInterval(minuteur);
      globalThis.removeEventListener("message", surMessage);
      prevenir(false);
      resolve(v);
    };
    avancer();
    globalThis.addEventListener("message", surMessage);
    prevenir(true);
    croix.onclick = () => finir(false);
    demo.onload = () => {
      try {
        demo.contentWindow.focus();
        demo.contentWindow.addEventListener("pointerdown", () => surJeu(), { once: true, capture: true });
      } catch (e) { /* démo servie d'une autre origine : pas de mesure */ }
    };
    // fichiers absents (l'affiche non plus) : fiche simple
    const essai = new Image();
    essai.onerror = () => finir(null);
    essai.src = j.affiche;
  });
}

/**
 * Montre un autre jeu de l'équipe et attend la réponse du joueur.
 * Résout "demo" ou "fiche" (l'endroit où il a choisi de découvrir le jeu), ou false.
 * parent : élément où poser l'écran (body par défaut) ; surDemo(ouverte) : la démo, qui a ses propres sons, s'ouvre ou se ferme ;
 * surJeu() : le joueur touche la démo pour la première fois ; duree : secondes avant la croix.
 */
export async function ecranPromo(j, { parent = null, surDemo = () => {}, surJeu = () => {}, duree = DUREE_IMPOSEE } = {}) {
  const el = creer("div");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", j.nom);
  // les gestes et les touches ne doivent pas atteindre le jeu, resté dessous
  for (const nom of ["pointerdown", "pointerup", "touchstart", "touchend", "keydown", "keyup"]) el.addEventListener(nom, (e) => e.stopPropagation());
  (parent || document.body).appendChild(el);
  try {
    const choix = j.demo ? await demoJouable(el, j, { surDemo, surJeu, duree }) : null;
    return choix === null ? await fiche(el, j) : choix;
  } finally { el.remove(); }
}
