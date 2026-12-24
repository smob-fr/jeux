// Kit — écran de l'autopromotion : la vidéo d'un autre de nos jeux, sa démo jouable et le lien du store.
// Utilisé par ads.js (Ads.maybeInterstitial). Les fichiers viennent de jeux/<dossier>/promo/ :
// video.mp4 (720 × 1280, sans son), affiche.jpg (image fixe) et demo.html (mini-partie autonome).
// Sans ces fichiers, ou s'ils ne se chargent pas, une fiche simple s'affiche : icône, nom, accroche.

/** Message envoyé par la démo quand le joueur y touche « Télécharger ». */
const MESSAGE_TELECHARGER = "kit-promo:telecharger";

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

/** Vidéo et démo. Résout "video" ou "demo" (d'où le joueur a touché « Télécharger »), false, ou null si les fichiers manquent. */
function videoEtDemo(el, j, surDemo) {
  return new Promise((resolve) => {
    el.className = "kit-promo-video";
    const flou = creer("div", "kit-promo-flou");
    flou.style.backgroundImage = `url("${j.affiche}")`;
    const film = creer("div", "kit-promo-film"), cadre = creer("div", "kit-promo-cadre");
    const video = creer("video");
    video.muted = true; video.loop = true; video.autoplay = true; video.playsInline = true;
    video.poster = j.affiche; video.src = j.video;
    const tele = creer("button", "kit-promo-zone");   // posé sur le bouton « Télécharger gratuitement » dessiné dans la vidéo
    tele.setAttribute("aria-label", `Télécharger ${j.nom} gratuitement`);
    cadre.append(video, tele);
    film.append(cadre);
    const bas = creer("div", "kit-promo-bas"), titre = creer("div", "kit-promo-titre");
    titre.append(creer("h3", "", j.nom), creer("p", "", j.accroche));
    const jouer = creer("button", "kit-btn kit-promo-jouer", "Jouer la démo"), non = creer("button", "kit-btn kit-promo-non", "Plus tard");
    jouer.hidden = !j.demo;
    non.dataset.non = "";
    bas.append(titre, jouer, non);
    el.replaceChildren(flou, film, bas);

    // La vidéo garde ses proportions (9/16) dans la place disponible ; « large » : téléphone en paysage.
    // On mesure l'écran de promo, pas la fenêtre : Max affiche tout son jeu tourné quand le téléphone est droit.
    const placer = () => {
      const l = el.clientWidth, h = el.clientHeight, large = l > h;
      el.classList.toggle("large", large);
      const haut = large ? h : Math.min(h - 88, (l * 16) / 9);
      cadre.style.height = `${haut}px`;
      cadre.style.width = `${(haut * 9) / 16}px`;
    };
    let demo = null, fini = false;
    const surMessage = (e) => { if (demo && e.source === demo.contentWindow && e.data === MESSAGE_TELECHARGER) finir("demo"); };
    const finir = (v) => {
      if (fini) return;
      fini = true;
      globalThis.removeEventListener("message", surMessage);
      globalThis.removeEventListener("resize", placer);
      video.pause();
      if (demo) prevenir(false);
      resolve(v);
    };
    const prevenir = (ouverte) => { try { surDemo(ouverte); } catch (e) { console.warn(e); } };
    globalThis.addEventListener("message", surMessage);
    globalThis.addEventListener("resize", placer);
    placer();
    // vidéo illisible : l'affiche reste, avec les mêmes boutons ; fichiers absents (l'affiche non plus) : fiche simple
    const essai = new Image();
    essai.onerror = () => { if (!demo) finir(null); };
    essai.src = j.affiche;
    const lecture = video.play();
    if (lecture) lecture.catch(() => { /* lecture automatique refusée : l'affiche reste */ });

    tele.onclick = () => finir("video");
    non.onclick = () => finir(false);
    jouer.onclick = () => {
      video.pause();
      const haut = creer("div", "kit-promo-haut"), fermer = creer("button", "kit-btn kit-promo-non", "✕ Revenir au jeu");
      fermer.dataset.fermer = "";
      fermer.onclick = () => finir(false);
      haut.append(fermer);
      demo = creer("iframe", "kit-promo-demo");
      demo.title = `Démo jouable : ${j.nom}`;
      demo.allow = "autoplay";
      demo.src = j.demo;
      demo.onload = () => demo.contentWindow?.focus();
      el.classList.add("demo");
      prevenir(true);
      el.replaceChildren(haut, demo);
    };
  });
}

/**
 * Montre un autre jeu de l'équipe et attend la réponse du joueur.
 * Résout "video", "demo" ou "fiche" (l'endroit où il a choisi de découvrir le jeu), ou false.
 * parent : élément où poser l'écran (body par défaut) ; surDemo(ouverte) : la démo, qui a ses propres sons, s'ouvre ou se ferme.
 */
export async function ecranPromo(j, { parent = null, surDemo = () => {} } = {}) {
  const el = creer("div");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", j.nom);
  // les gestes et les touches ne doivent pas atteindre le jeu, resté dessous
  for (const nom of ["pointerdown", "pointerup", "touchstart", "touchend", "keydown", "keyup"]) el.addEventListener(nom, (e) => e.stopPropagation());
  (parent || document.body).appendChild(el);
  try {
    const choix = j.video ? await videoEtDemo(el, j, surDemo) : null;
    return choix === null ? await fiche(el, j) : choix;
  } finally { el.remove(); }
}
