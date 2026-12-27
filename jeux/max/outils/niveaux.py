#!/usr/bin/env python3
"""Générateur + vérificateur des 100 niveaux du Temple qui Triche.

    python3 outils/niveaux.py        # écrit jeu/levels.js et vérifie chaque niveau

Les niveaux sont décrits par des « recettes » : une suite de segments (sol plat,
fosse, ressort, mur fissuré, piège…) posés de gauche à droite. Chaque segment est
franchissable par construction ; le vérificateur rejoue ensuite un parcours
simplifié (marche, saut de 2 cases de haut et 4 de long, ressorts) sur la carte
où tous les pièges se sont déclenchés, pour 0 à 3 morts dans la salle.

Légende des cartes :
  #  pierre            B  mur fissuré (dynamite)   ^  pics au sol    v  pics au plafond
  P  départ            D  porte                     J  ressort        x  fausse dalle (s'effondre)
  F  faux mur          <  >  lance-flèches          m  momie          s  serpent
  b  chauve-souris     a  pièce d'or               t  dynamite (+1)  .  vide
"""
import json, os, sys

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "..", "levels.js")

ACTES = [
    {"nom": "La jungle", "palette": "jungle"},
    {"nom": "La crypte", "palette": "crypte"},
    {"nom": "Les mines", "palette": "mines"},
    {"nom": "Les cascades", "palette": "cascades"},
    {"nom": "Le sanctuaire", "palette": "sanctuaire"},
    {"nom": "Les catacombes", "palette": "catacombes"},
    {"nom": "La cité engloutie", "palette": "engloutie"},
    {"nom": "Le volcan", "palette": "volcan"},
    {"nom": "Les jardins suspendus", "palette": "jardins"},
    {"nom": "La chambre du trésor", "palette": "tresor"},
]

SOLIDE = set("#BxJ<>cgG")

# Numéro du niveau en cours de construction (les actes sont construits dans l'ordre).
NUMERO = [0]
# compteurs de variantes : un même piège ne revient jamais deux fois de suite sous la même forme
VARIANTES = {"stal": 0, "pics": 0}
# Un niveau « Défi » tous les 3 niveaux ; quand ça tombe sur un niveau Histoire (15, 30, 45),
# c'est le niveau juste avant qui devient le défi.
HISTOIRE = {n for n in range(1, 101) if n % 10 in (5, 0)}
DEFIS = {(n - 1 if n in HISTOIRE else n) for n in range(3, 101, 3)}


class Niveau:
    def __init__(self, nom, type_, h=17, ammo=(6, 1), sol=None, **opts):
        NUMERO[0] += 1
        self.num = NUMERO[0]
        self.defi = self.num in DEFIS
        self._defi_fait = False
        self.nom, self.type, self.h = nom, type_, h
        self.ammo = list(ammo)
        self.cols = []
        self.y = (h - 2) if sol is None else sol  # ligne où se tient le joueur
        self.trig = []
        self.opts = opts
        self.tnt_besoin = 0
        self.movers, self.crushers, self.winds = [], [], []
        self.vines, self.flames, self.beams, self.secrets, self.liens, self.glacons = [], [], [], [], [], []
        self.monde = opts.pop("monde", None)
        self._mur()

    # ---------- colonnes ----------
    def _mur(self):
        self.cols.append(["#"] * self.h)

    def colonne(self, sol=None, plafond=0, fond="plein"):
        """Ajoute une colonne : pierre de 0..plafond, vide, sol sous la ligne `sol`.
        fond = plein | pics | vide (fosse mortelle) | plateforme (une seule épaisseur)."""
        sol = self.y if sol is None else sol
        c = ["."] * self.h
        for r in range(0, plafond + 1):
            c[r] = "#"
        if fond == "plein":
            for r in range(sol + 1, self.h):
                c[r] = "#"
        elif fond == "plateforme":
            c[sol + 1] = "#"
        elif fond == "pics":
            c[self.h - 1] = "#"
            c[self.h - 2] = "^"
            if sol + 1 < self.h - 2:
                pass
        # fond == "vide" : rien en dessous, on tombe hors de la carte
        self.cols.append(c)
        return len(self.cols) - 1

    @property
    def x(self):
        return len(self.cols)

    def put(self, x, y, ch):
        self.cols[x][y] = ch

    def Z(self, x, w=1):
        return [x, 1, w, self.h - 2]

    def t(self, act, zone=None, **kw):
        tr = {"act": act}
        if zone is not None:
            tr["zone"] = zone
        tr.update(kw)
        self.trig.append(tr)
        return tr

    # ---------- segments ----------
    def plat(self, n, plafond=0, ennemi=None, objet=None):
        x0 = self.x
        for _ in range(n):
            self.colonne(plafond=plafond)
        if ennemi:
            for i, e in enumerate(ennemi):
                ex = x0 + n // 2 + i * 2 - len(ennemi) + 1
                ex = max(x0, min(x0 + n - 1, ex))
                yy = self.y - 2 if e == "b" else self.y - 5 if e == "A" else self.y
                self.put(ex, yy, e)
        if objet:
            self.put(x0 + max(0, n // 2 - 1) if not ennemi else x0, self.y, objet)
        return x0

    def depart(self, n=4):
        # un niveau sur trois cache un trésor derrière le mur de gauche (faux mur)
        if self.num % 3 == 1 and len(self.cols) == 1 and self.y >= 4 and not self.monde:
            self.cachette()
        x0 = self.plat(n)
        self.put(x0 + 1, self.y, "P")
        return x0

    def cachette(self):
        """Petite salle secrète à gauche du départ, entièrement cachée par un faux mur."""
        for i in range(3):
            c = self.colonne()
            for r in range(1, self.y + 1):
                self.put(c, r, "F")
            self.put(c, self.y, "$" if i == 0 else "a")
        return c

    def corde(self, haut=5):
        """Corde accrochée au bord d'une corniche haute : SAUT maintenu pour grimper."""
        haut = min(haut, self.y - 3)
        if haut < 3:
            return self.plat(2)
        x0 = self.colonne()
        for r in range(self.y - haut, self.y + 1):
            self.put(x0, r, "|")
        self.y -= haut
        self.plat(3)
        self.astuce("Corde : maintiens SAUT pour grimper, ◀ ou ▶ pour sauter de côté", x0 - 2, max=0)
        return x0

    def corde_secrete(self):
        """Corde qui monte vers une plateforme cachée en hauteur, avec des pièces et un trésor."""
        if self.y < 8:
            return self.plat(3)
        x0 = self.plat(7)
        top = self.y - 5
        for r in range(top, self.y + 1):
            self.put(x0 + 1, r, "|")
        for c in range(x0 + 2, x0 + 6):
            self.put(c, top, "#")
        self.put(x0 + 3, top - 1, "a"); self.put(x0 + 4, top - 1, "a"); self.put(x0 + 5, top - 1, "$")
        return x0

    def porte(self, n=4):
        if getattr(self, "motifs", None) and not getattr(self, "_allonge", False):
            self._allonge = True
            allonger(self)
        if self.defi and not self._defi_fait:
            self._defi_fait = True
            self.passage_defi()
        # un niveau sur quatre a une corde vers une plateforme secrète juste avant la porte
        if self.num % 4 == 2 and not getattr(self, "_corde_faite", False) and self.y >= 8 and not self.monde:
            self._corde_faite = True
            self.corde_secrete()
        x0 = self.plat(n)
        self.put(x0 + n - 2, self.y, "D")
        self.porte_x = x0 + n - 2
        return x0

    def monte(self, k):
        self.y -= k

    def descend(self, k):
        self.y += k

    def fosse(self, n, fond="pics"):
        x0 = self.x
        for _ in range(n):
            self.colonne(fond=fond)
        return x0

    def pics(self, n):
        x0 = self.x
        for _ in range(n):
            c = self.colonne()
            self.put(c, self.y, "^")
        return x0

    def ressort(self, monte=4):
        """Un ressort au sol puis un mur de `monte` cases (max 4)."""
        x0 = self.colonne()
        self.put(x0, self.y, "J")
        self.y -= 1  # on se tient sur le ressort
        self.y -= (monte - 1)
        return x0

    def dynamite_avant(self):
        """Pose un bâton de dynamite deux cases avant l'obstacle : jamais bloqué faute de dynamite."""
        for d in (2, 3, 1):
            c = self.x - d
            if c > 0 and self.cols[c][self.y] == "." and self.y + 1 < self.h and self.cols[c][self.y + 1] == "#":
                self.put(c, self.y, "t")
                return

    def mur_fissure(self, haut=2):
        self.dynamite_avant()
        x0 = self.colonne()
        for r in range(1, self.y + 1):
            self.put(x0, r, "#")
        for r in range(self.y - haut + 1, self.y + 1):
            self.put(x0, r, "B")
        self.tnt_besoin += 1
        return x0

    def sol_fissure(self, n=3, chute=3):
        """Sol fissuré au-dessus d'un couloir plus bas ; un mur bloque le chemin du haut."""
        self.dynamite_avant()
        x0 = self.x
        for _ in range(n):
            c = ["."] * self.h
            c[0] = "#"
            c[self.y + 1] = "B"
            for r in range(self.y + 1 + chute, self.h):
                c[r] = "#"
            self.cols.append(c)
        self.tnt_besoin += 1
        ancien = self.y
        self.y += chute
        # mur qui bloque le passage du haut
        c = ["#"] * self.h
        for r in range(ancien + 2, self.y + 1):
            c[r] = "."
        self.cols.append(c)
        return x0

    def faux_mur(self, n=2):
        x0 = self.x
        for _ in range(n):
            c = self.colonne()
            for r in range(1, self.y + 1):
                self.put(c, r, "F")
        return x0

    def pont(self, motif, fond="pics"):
        """Pont d'une épaisseur au-dessus d'une fosse ; 'x' = fausse dalle."""
        x0 = self.x
        for ch in motif:
            c = self.colonne(fond=fond)
            self.cols[c][self.y + 1] = "#" if ch == "#" else "x"
        return x0

    def plateformes(self, liste, fond="pics"):
        """liste de (écart, largeur, dy) : fosse d'`écart` cases puis plateforme décalée de dy."""
        x0 = self.x
        for ecart, larg, dy in liste:
            for _ in range(ecart):
                self.colonne(fond=fond)
            self.y += dy
            for _ in range(larg):
                self.colonne(fond="plateforme" if fond != "plein" else "plein")
                if fond == "pics":
                    self.cols[-1][self.h - 1] = "#"
                    self.cols[-1][self.h - 2] = "^" if self.y + 1 < self.h - 2 else self.cols[-1][self.h - 2]
        return x0

    def fleches(self, n=6, monte=1):
        """Course de n cases, puis marche montante avec un lance-flèches dans la contremarche."""
        x0 = self.plat(n)
        ancien = self.y
        self.y -= monte
        c = self.colonne()
        self.put(c, ancien, "<")
        return x0

    def plafond_bas(self, n, chutes=(), hauteur=4, pics_plafond=()):
        """Couloir bas ; chutes = [(décalage, délai)] blocs du plafond qui tombent."""
        x0 = self.x
        p = self.y - hauteur
        for _ in range(n):
            self.colonne(plafond=p)
        for dx, delai in chutes:
            zx = max(x0, x0 + dx - 3)
            self.t([["fall", x0 + dx, p, 1, 1, delai]], self.Z(zx))
        for dx in pics_plafond:
            self.put(x0 + dx, p + 1, "v")
        return x0

    # ---------- nouveaux pièges ----------
    def ressort_pique(self):
        """Ressort qui projette droit dans des pics au plafond : il faut filer de côté sur la corniche."""
        if self.y < 10:
            return self.sprint()
        bas = self.y
        x0 = self.ressort(3)
        for c in (x0 - 1, x0):
            self.put(c, bas - 6, "v")
            for r in range(1, bas - 6):
                self.put(c, r, "#")
        self.plat(3)
        self.astuce("Au sommet du rebond, file sur la corniche !", x0 - 2, min=1)
        return x0

    def clignote(self, n=6):
        """Plateformes qui apparaissent et disparaissent en rythme au-dessus du vide."""
        x0 = self.x
        for i in range(n):
            c = self.colonne(fond="vide")
            self.cols[c][self.y + 1] = "c"
        self.astuce("Les planches disparaissent en rythme…", x0 - 2, max=0)
        return x0

    def fantome(self, n=5):
        """Un vide trop large… dont les plateformes n'apparaissent qu'une fois qu'on a sauté."""
        x0 = self.x
        for i in range(n):
            c = self.colonne(fond="vide")
            self.cols[c][self.y + 1] = "o"
        self.t([["appear", x0, self.y + 1, n, 1], ["say", "Un saut dans le vide ? Tu me fais confiance ? Ha !"]], [x0 - 1, 1, 2, self.h - 2], air=True)
        self.astuce("Trop large ? Saute quand même…", x0 - 3, min=1)
        return x0

    def stalactites(self, n=9, pas=3, variante=None):
        """Couloir bas avec des stalactites qui tombent. Six comportements, jamais deux fois
        le même d'affilée : normal, fausse alerte, cascade, au saut, au retour, mémoire."""
        noms = ["normal", "fausse", "cascade", "saut", "retour", "memoire"]
        if variante is None:
            variante = noms[VARIANTES["stal"] % len(noms)]
            VARIANTES["stal"] += 1
        x0 = self.x
        p = self.y - 4
        for _ in range(n):
            self.colonne(plafond=p)
        cols = list(range(2, n - 1, pas))
        for dx in cols:
            self.put(x0 + dx, p + 1, "v")
        Z = lambda dx: self.Z(max(x0, x0 + dx))
        if variante == "normal":
            for dx in cols:
                self.t([["dropspike", x0 + dx, p + 1, 10]], Z(dx - 2))
        elif variante == "fausse":
            # la première tremble longtemps… et ne tombe pas ; la suivante tombe d'un coup
            self.t([["wobble", x0 + cols[0], p + 1, 70]], Z(cols[0] - 2))
            for dx in cols[1:]:
                self.t([["dropspike", x0 + dx, p + 1, 3]], Z(dx - 1))
        elif variante == "cascade":
            # en arrivant au milieu, elles tombent l'une après l'autre en partant de derrière
            for i, dx in enumerate(cols):
                self.t([["dropspike", x0 + dx, p + 1, 12 + i * 14]], Z(cols[len(cols) // 2] - 1))
            self.astuce("Elles tombent en cascade : cours !", x0, max=0)
        elif variante == "saut":
            # elles ne tombent que si Max saute en dessous
            for dx in cols:
                self.t([["dropspike", x0 + dx, p + 1, 6]], [x0 + dx - 1, 1, 3, self.h - 2], air=True)
            self.astuce("Ne saute pas sous les stalactites…", x0, max=0)
        elif variante == "retour":
            # rien à l'aller ; elles tombent si Max revient sur ses pas
            for dx in cols:
                self.t([["dropspike", x0 + dx, p + 1, 4]], Z(dx - 1), dir=-1)
        else:  # mémoire : la première fois elles tombent tôt, ensuite au dernier moment
            for dx in cols:
                self.t([["dropspike", x0 + dx, p + 1, 10]], Z(dx - 2), max=0)
                self.t([["dropspike", x0 + dx, p + 1, 2]], Z(dx), min=1)
        return x0

    def stalactite_marche(self):
        """Un bloc pend du plafond devant une corniche trop haute : en tombant, il fait une marche."""
        x0 = self.plat(3)
        b = self.colonne()
        top = self.y - 5
        for r in range(1, top + 1):
            self.put(b, r, "#")
        self.t([["fall", b, top, 1, 1, 16], ["say", "Oups, mon plafond s'effondre. Ah zut, ça t'aide."]], self.Z(x0))
        self.monte(3)
        self.plat(3)
        self.astuce("Approche-toi : le bloc va tomber et te servir de marche", x0, min=1)
        return x0

    def glissant(self, n=6):
        """Sol mouillé et glissant qui finit au bord de pics : il faut anticiper le saut."""
        x0 = self.x
        for _ in range(n):
            c = self.colonne()
            self.cols[c][self.y + 1] = "g"
        self.pics(2); self.plat(2)
        self.astuce("Sol glissant : Max freine mal !", x0, max=0)
        return x0

    def mobile(self, n=6, vitesse=1.0):
        """Fosse traversée par une plateforme qui fait l'aller-retour."""
        x0 = self.x
        for _ in range(n):
            self.colonne(fond="vide")
        self.movers.append([x0, self.y + 1, 2, n - 2, 0, vitesse])
        return x0

    def ascenseur(self, haut=4, vitesse=0.9):
        """Monte-charge qui monte et descend le long d'une paroi."""
        x0 = self.x
        for _ in range(2):
            self.colonne(fond="vide")
        self.movers.append([x0, self.y + 1, 2, 0, -haut, vitesse])
        self._lift = (x0, self.y + 1, haut)
        self.y -= haut
        return x0

    def ecraseurs(self, n=10, k=3, pas=3):
        """Couloir bas où des blocs à pointes s'abattent en rythme."""
        x0 = self.x
        p = self.y - 4
        for _ in range(n):
            self.colonne(plafond=p)
        for i in range(k):
            self.crushers.append([x0 + 2 + i * pas, p + 1, (i * 47) % 170])
        self.astuce("Passe sous les écraseurs quand ils remontent", x0, max=0)
        return x0

    def vent(self, liste=((2, 3, 0), (2, 3, 0), (2, 3, 0)), force=-0.45):
        """Plateformes au-dessus du vide, balayées par un courant d'air."""
        x0 = self.x
        self.plateformes(list(liste), fond="vide")
        self.winds.append([x0, self.x - 1, force])
        self.astuce("Attention au vent !" if force < 0 else "Le vent te pousse… trop fort ?", x0 - 1, max=0)
        return x0

    def leviers(self):
        """Deux dalles à pression devant une grille : une seule l'ouvre, l'autre est piégée.
        Après une mort, les deux dalles échangent leur rôle."""
        x0 = self.plat(2)
        a = self.colonne(); self.put(a, self.y, "_")
        self.plat(3)
        b = self.colonne(); self.put(b, self.y, "_")
        self.plat(2)
        gx = self.colonne()
        for r in range(1, self.y + 1):
            self.put(gx, r, "G" if r >= self.y - 2 else "#")
        self.plat(2)
        y = self.y
        ouvre = [["set", gx, y - 2, 1, 3, "."], ["gate"], ["say", "Clac ! La grille s'ouvre."]]
        piege = [["spikes", gx - 1, y, 1, 1], ["say", "Mauvaise dalle ! Ha ha !"]]
        self.t([["press", a, y]] + ouvre, [a, y, 1, 1], max=0)
        self.t([["press", b, y]] + piege, [b, y, 1, 1], max=0)
        self.t([["press", a, y]] + piege, [a, y, 1, 1], min=1)
        self.t([["press", b, y]] + ouvre, [b, y, 1, 1], min=1)
        self.astuce("Une seule dalle ouvre la grille…", x0, max=0)
        self.astuce("Archibald a échangé les dalles !", x0, min=1)
        return x0

    def minuterie(self, marge=2.2):
        """Compte à rebours sur tout le niveau (calculé une fois le niveau construit)."""
        self.opts["_timer"] = marge

    def crue(self, nature="eau", vitesse=0.16, texte=None, colle=0):
        depart = 0 if nature == "plafond" else self.h + 4   # le plafond part du haut, l'eau de bien plus bas (temps de réaction)
        # colle : la crue ne reste jamais à plus de `colle` cases sous Max (crue tendue, voir game.js)
        self.t([["flood", nature, vitesse, depart] + ([colle] if colle else [])] + ([["say", texte]] if texte else []))

    def sprint(self):
        x0 = self.pics(2); self.plat(1); self.fosse(3, "vide"); self.plat(1); self.pics(2); self.plat(1)
        return x0

    def passage_defi(self):
        """Section difficile ajoutée avant la porte des niveaux Défi, variée d'un défi à l'autre."""
        k = self.num // 3
        menu = [self.sprint, self.clignote, self.ressort_pique, self.fantome, self.leviers]
        self.plat(2)
        menu[k % 5]()
        if self.num > 20:
            self.plat(2)
            menu[(k + 2) % 5]()
        self.plat(2)
        self.astuce("Défi : dernier passage avant la porte !", self.x - 1, max=0)

    # ---------- monde inca : nouvelles mécaniques ----------
    def liane(self, ecart=8, longueur=5, amp=0.8, fond="vide", ph=None):
        """Liane qui se balance au-dessus du vide : on s'y accroche en sautant, SAUT pour lâcher."""
        x0 = self.x
        for _ in range(ecart):
            self.colonne(fond=fond)
        ax = x0 + ecart // 2
        self.vines.append([ax, self.y - longueur, longueur, amp] + ([ph] if ph is not None else []))
        a, b = (x0 - 1, self.y), (x0 + ecart, self.y)
        self.liens += [[a, b], [b, a]]
        return x0

    def tete_feu(self, n=7, monte=2, longueur=None):
        """Couloir qui finit sur une marche ; une tête de jaguar sculptée dans la marche crache du feu."""
        x0 = self.plat(n, plafond=self.y - 5)
        c = self.colonne(sol=self.y - monte, plafond=self.y - 5)
        self.flames.append([c, self.y, -1, longueur or n - 1, (c * 37) % 200])
        self.y -= monte
        self.plat(2, plafond=self.y - 4)
        self.astuce("Attends que la tête de jaguar ait fini de cracher", x0, max=0)
        return x0

    def tete_feu_plafond(self, n=8):
        """Deux têtes de jaguar se font face au ras du sol : il faut passer entre les deux jets."""
        x0 = self.plat(1)
        g = self.colonne(sol=self.y - 2)
        self.flames.append([g, self.y, 1, 3, 0])
        self.plat(n)
        d = self.colonne(sol=self.y - 2)
        self.flames.append([d, self.y, -1, 3, 100])
        self.plat(2)
        self.astuce("Saute par-dessus les flammes, ou passe entre deux jets", x0, max=0)
        return x0

    def soleil(self, n=20, piliers=(5, 10, 15), haut=2, periode=360):
        """Salle du dieu Soleil : un miroir au plafond balaie la salle d'un rayon brûlant ;
        on se cache dans l'ombre des piliers."""
        x0 = self.x
        for i in range(n):
            c = self.colonne()
            if i in piliers:
                for r in range(self.y - haut + 1, self.y + 1):
                    self.put(c, r, "#")
        self.beams.append([x0 + 1, 1, 0.2, 1.1, periode])
        self.astuce("Attention aux éclairs : cache-toi derrière les piliers !", x0 - 1, max=0)
        return x0

    def salle_secrete(self, genre="bloc_faux", larg=6):
        """Salle secrète cachée (pièces + trésor). Genres : bloc_faux (faux mur au dos d'un bloc),
        bloc_fissure (mur fissuré au dos d'un bloc), plafond (corde vers une salle au-dessus),
        sol (une dalle cède sur une salle en dessous, une corde pour remonter)."""
        y = self.y
        if genre.startswith("bloc"):
            self.colonne(sol=y - 1)
            cols = [self.colonne(sol=y - 3) for _ in range(larg)]
            for c in cols[1:-1]:
                for r in (y - 1, y):
                    self.put(c, r, ".")
            for r in (y - 1, y):
                self.put(cols[-1], r, "F" if genre == "bloc_faux" else "B")
            self.put(cols[1], y, "$")
            for c in cols[2:-1]:
                self.put(c, y, "a")
            if genre == "bloc_fissure":
                self.put(cols[2], y - 3, "t")
            self.secrets.append([cols[1], y - 1, larg - 2, 2])
            return cols[0]
        if genre == "plafond" and y >= 9:
            x0 = self.x
            for _ in range(7):
                self.colonne(plafond=y - 4)
            c = x0 + 3
            for xx in range(c - 2, c + 3):
                for r in range(y - 7, y - 4):
                    self.put(xx, r, ".")
            for r in range(y - 6, y + 1):
                self.put(c, r, "|")
            self.put(c - 2, y - 5, "$"); self.put(c - 1, y - 5, "a"); self.put(c + 1, y - 5, "a"); self.put(c + 2, y - 5, "a")
            self.secrets.append([c - 2, y - 7, 5, 3])
            return x0
        if genre == "sol" and y + 5 < self.h:
            x0 = self.plat(7)
            c = x0 + 2
            for xx in range(c - 1, c + 4):
                for r in (y + 2, y + 3):
                    self.put(xx, r, ".")
            self.put(c, y + 1, "x")
            for r in (y + 2, y + 3):
                self.put(c, r, "|")
            self.put(c + 3, y + 3, "$"); self.put(c + 1, y + 3, "a"); self.put(c + 2, y + 3, "a"); self.put(c - 1, y + 3, "a")
            self.t([["set", c, y + 1, 1, 1, "|"]], [c - 1, y + 2, 5, 2])
            self.secrets.append([c - 1, y + 2, 5, 2])
            return x0
        return self.salle_secrete("bloc_faux", larg)

    def ressort_fragile(self, monte=4):
        """Ressort qui casse après un rebond ; une corde à côté permet toujours de monter."""
        bas = self.y
        x0 = self.colonne()
        self.put(x0, bas, "q")
        c = self.colonne()
        for r in range(bas - monte + 1, bas + 1):
            self.put(c, r, "|")
        self.y -= monte
        return x0

    def coule(self, liste=((2, 2), (2, 2), (2, 2)), fond="vide"):
        """Radeaux de bois qui s'enfoncent quand on reste dessus."""
        x0 = self.x
        for ecart, larg in liste:
            for _ in range(ecart):
                self.colonne(fond=fond)
            for _ in range(larg):
                c = self.colonne(fond=fond)
                self.put(c, self.y + 1, "n")
        self.astuce("Les radeaux coulent : ne t'attarde pas !", x0 - 1, max=0)
        return x0

    def fleche_marche(self, monte=3, n=6):
        """Mur trop haut pour sauter. Un lance-flèches, de l'autre côté du couloir, tire dessus :
        la flèche en bois reste plantée dans la pierre et sert de marche."""
        bloc = self.colonne(sol=self.y - 2)
        self.put(bloc, self.y - 1, ">")
        x0 = self.plat(n)
        mur = self.colonne(sol=self.y - monte)
        self.opts["planter"] = True
        self.liens += [[(x0 + n - 2, self.y), (mur, self.y - monte)]]
        self.y -= monte
        self.plat(3)
        self.astuce("Trop haut ? Attends qu'une flèche se plante dans le mur…", x0 + 1, max=1)
        return x0

    def fuite_effondrement(self, n=18):
        """Le sol s'effondre derrière Max à mesure qu'il court."""
        x0 = self.plat(n)
        for i in range(0, n - 3, 3):
            self.t([["collapse", x0 + i, self.y + 1, 3, self.h - self.y - 1, 6]], self.Z(x0 + i + 4))
        self.astuce("Tout s'effondre : ne t'arrête pas !", x0, max=0)
        return x0

    # ---------- monde de l'Himalaya ----------
    def neige(self, n=6, ennemi=None, objet=None):
        """Neige profonde : Max y court moins vite et saute moins haut."""
        x0 = self.plat(n, ennemi=ennemi, objet=objet)
        for c in range(x0, x0 + n):
            self.cols[c][self.y + 1] = "z"
        return x0

    def glace_crevasse(self, n=6, trou=2):
        """Glace vive qui finit au bord d'une crevasse : on glisse, il faut sauter à temps."""
        x0 = self.x
        for _ in range(n):
            c = self.colonne()
            self.cols[c][self.y + 1] = "g"
        self.fosse(trou, "vide"); self.plat(2)
        return x0

    def pont_corde(self, n=8):
        """Pont de corde au-dessus du vide : chaque planche lâche peu après le passage de Max."""
        x0 = self.x
        for _ in range(n):
            c = self.colonne(fond="vide")
            self.cols[c][self.y + 1] = "y"
        self.astuce("Les planches lâchent derrière toi : ne t'arrête pas !", x0 - 2, max=0)
        return x0

    def lac(self, n=10):
        """Lac gelé : la glace fine craque et cède si Max reste immobile."""
        x0 = self.x
        for _ in range(n):
            c = self.colonne(fond="vide")
            self.cols[c][self.y + 1] = "i"
        self.astuce("Glace fine : ne reste jamais immobile dessus !", x0 - 2, max=0)
        return x0

    def geyser(self, monte=5):
        """Une source chaude crache de la vapeur en rythme et propulse Max sur une corniche haute."""
        x0 = self.plat(2)
        c = self.colonne()
        self.cols[c][self.y + 1] = "V"
        self.y -= monte
        self.plat(3)
        self.astuce("Attends le jet du geyser pour monter", x0, max=0)
        return x0

    def ski(self, pentes=5, longueur=5, obstacles=("pics", "trou")):
        """Pente de ski : Max glisse tout seul vers la droite, on ne gère que les sauts."""
        x0 = self.x
        for i in range(pentes):
            self.plat(longueur)
            o = obstacles[i % len(obstacles)] if obstacles else None
            if o == "pics":
                self.pics(1); self.plat(2)
            elif o == "trou":
                self.fosse(2, "vide"); self.plat(2)
            if self.y + 2 < self.h - 1:
                self.descend(1)
        self.opts.setdefault("ski", []).append([x0, self.x - 1])
        self.astuce("Pente de ski ! Tu glisses tout seul : saute au bon moment", x0 - 1, max=0)
        self.plat(6)
        return x0

    def crevasse_cachee(self, n=10, trous=(2, 3, 6, 7)):
        """La neige cache des crevasses ; les traces des chèvres montrent le bon chemin."""
        x0 = self.x
        for i in range(n):
            if i in trous:
                c = self.colonne(fond="vide")
                self.cols[c][self.y + 1] = "x"
            else:
                c = self.colonne()
                self.opts.setdefault("traces", []).append([c, self.y])
        self.astuce("Suis les traces des chèvres…", x0 - 2, max=0)
        return x0

    # ---------- pièges ----------
    def effondrement(self, n=2, avance=2, delai=0, **kw):
        """Sol plat ; en arrivant, les n cases devant s'effondrent (fosse mortelle)."""
        x0 = self.plat(avance + n + 1)
        self.t([["collapse", x0 + avance, self.y + 1, n, self.h - self.y - 1, delai]], self.Z(x0), **kw)
        return x0

    def pics_surprise(self, n=2, avance=2, variante=None, **kw):
        """Pics qui jaillissent du sol : devant (classique), loin devant, ou derrière Max une fois passé."""
        noms = ["devant", "derriere", "loin"]
        if variante is None:
            variante = noms[VARIANTES["pics"] % 3]
            VARIANTES["pics"] += 1
        if variante == "derriere":
            x0 = self.plat(n + 4)
            self.t([["spikes", x0 + 1, self.y, n, 1], ["say", "Pas de retour possible, Max !"]], self.Z(x0 + n + 2), **kw)
            return x0
        if variante == "loin":
            avance = avance + 2
        x0 = self.plat(avance + n + 1)
        self.t([["spikes", x0 + avance, self.y, n, 1]], self.Z(x0), **kw)
        return x0

    def rocher(self, x, y, sens=1, vitesse=1.4, zone=None, **kw):
        self.t([["boulder", x, y, sens, vitesse], ["shake", 6]], zone or self.Z(x + 3 * sens), **kw)

    def dit(self, texte, x=None, **kw):
        self.t([["say", texte]], None if x is None else self.Z(x), **kw)

    def astuce(self, texte, x, **kw):
        self.t([["hint", texte]], self.Z(x), **kw)

    # ---------- fin ----------
    def fini(self):
        self._mur()
        w = len(self.cols)
        rows = ["".join(self.cols[x][y] for x in range(w)) for y in range(self.h)]
        marge = self.opts.pop("_timer", None)
        if marge:
            secondes = int(w * 16 / 1.8 / 60 * marge) + 6
            self.trig.insert(0, {"act": [["timer", secondes], ["say", f"J'ai allumé une mèche, Max ! Tu as {secondes} secondes. Ha ha !"]]})
        d = {"name": self.nom, "type": self.type, "ammo": self.ammo, "map": rows, "triggers": self.trig}
        d.update(self.opts)
        if self.defi:
            d["defi"] = True
        for k in ("movers", "crushers", "winds", "vines", "flames", "beams", "secrets", "glacons"):
            if getattr(self, k):
                d[k] = getattr(self, k)
        if self.liens:
            d["_liens"] = self.liens
        if self.monde:
            d["monde"] = self.monde
        if getattr(self, "_palette", None):
            d["palette"] = self._palette
        d["_tnt"] = self.tnt_besoin
        return d


def brut(nom, type_, rows, triggers, **opts):
    NUMERO[0] += 1
    if NUMERO[0] in DEFIS:
        opts["defi"] = True
    d = {"name": nom, "type": type_, "ammo": opts.pop("ammo", [6, 1]), "map": rows, "triggers": triggers}
    d.update(opts)
    d["_tnt"] = opts.get("_tnt", 0)
    return d


# =====================================================================
#  ACTE 1 — LA JUNGLE
# =====================================================================
def acte1():
    L = []
    L.append(brut("Le seuil", "exploration", [
        "##############################",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................#....#",
        "#.......................B....#",
        "#.......................B....#",
        "#.......................B....#",
        "#.......t...............B....#",
        "#.P...####^^####...s....B..D.#",
        "##############################",
    ], [
        {"max": 0, "act": [["say", "Ha ! Max ! Tu arrives trop tard : l'Œil de Jade sera à moi !"]]},
        {"min": 1, "act": [["say", "Déjà ? On n'a même pas commencé."]]},
        {"zone": [4, 1, 1, 15], "act": [["hint", "Saute par-dessus les pics"]]},
        {"zone": [9, 1, 1, 15], "act": [["hint", "Ramasse la dynamite"]]},
        {"zone": [15, 1, 1, 15], "act": [["hint", "Saute sur le serpent, ou assomme-le avec ta massue"]]},
        {"zone": [21, 1, 1, 15], "act": [["hint", "Pose la dynamite contre le mur fissuré, puis recule"]]},
    ], _tnt=1))
    L.append(brut("Le couloir honnête", "trahison", ["##############################"] * 11 + [
        "#............................#",
        "#............................#",
        "#............................#",
        "#............................#",
        "#.P.........................D#",
        "##############################",
    ], [
        {"max": 0, "act": [["say", "Un simple couloir. Rien de suspect."]]},
        {"min": 1, "max": 2, "act": [["say", "Tu reviens ? J'ai un peu changé la déco."]]},
        {"min": 3, "act": [["say", "Indice : la porte a peur de toi."]]},
        {"max": 0, "lethal": True, "zone": [8, 11, 1, 5], "act": [["collapse", 10, 16, 4, 1, 0]]},
        {"min": 1, "zone": [10, 11, 2, 5], "act": [["collapse", 13, 16, 3, 1, 0], ["say", "Pas la même blague deux fois."]]},
        {"zone": [22, 11, 1, 5], "act": [["door", 2, 15], ["say", "Oups. La porte avait froid aux pieds."]]},
    ]))
    L.append(brut("La salle des gardes", "exploration", [
        "##############################",
        "#........##..................#",
        "#........##..................#",
        "#........##..................#",
        "#.Pa.....##..................#",
        "#######..##..................#",
        "#........##..................#",
        "#............................#",
        "#........t.....m.............#",
        "#....################........#",
        "#............................#",
        "#....................#BBBB####",
        "#....................#....####",
        "#....................#....####",
        "#....................#....####",
        "#^^^^^^^^^^^^^^^^^^^^#..D.####",
        "##############################",
    ], [
        {"max": 0, "act": [["say", "Les momies de ce temple ne dorment jamais. Enfin, presque."]]},
        {"min": 2, "act": [["say", "Le toit de la porte a l'air fragile, non ?"]]},
        {"zone": [9, 8, 1, 1], "act": [["fall", 9, 6, 2, 1, 28], ["hint", "Ça tremble au-dessus…"]]},
        {"zone": [21, 1, 7, 10], "act": [["hint", "La porte est en dessous…"]]},
    ], _tnt=1))
    L.append(brut("La course", "action", [
        "##############################",
        "#............................#",
        "#............................#",
        "#............................#",
        "#..P.......^^................#",
        "##########################...#",
        "#............................#",
        "#............................#",
        "#............................#",
        "#............................#",
        "#...##########################",
        "#............................#",
        "#............................#",
        "#............................#",
        "#............................#",
        "#..........................D.#",
        "##############################",
    ], [
        {"max": 0, "act": [["say", "Tu aimes le sport ?"]]},
        {"min": 1, "act": [["spikes", 10, 9, 2, 1]]},
        {"min": 1, "max": 2, "act": [["say", "Cette fois, je te montre les pics. Je suis bon joueur."]]},
        {"max": 2, "zone": [6, 1, 1, 4], "act": [["boulder", 1, 2, 1, 1.5], ["shake", 6]]},
        {"min": 3, "zone": [6, 1, 1, 4], "act": [["boulder", 1, 2, 1, 1.15], ["shake", 6]]},
        {"max": 0, "zone": [13, 6, 1, 4], "act": [["spikes", 10, 9, 2, 1]]},
        {"zone": [14, 11, 1, 5], "act": [["collapse", 17, 16, 2, 1, 16]]},
    ]))
    L.append(brut("La rencontre", "histoire", ["##############################"] + ["#............................#"] * 14 + [
        "#.P........................D.#",
        "##############################",
    ], [
        {"max": 0, "act": [["say", "Tu es arrivé jusqu'ici ? Impressionnant."]]},
        {"min": 1, "act": [["say", "Bon. Celle-là, c'était un piège. Mais c'est fini, juré."]]},
        {"max": 0, "zone": [7, 1, 1, 15], "act": [["say", "Professeur Archibald, pour te servir. Le trésor, c'est pour moi. Les pièges, c'est pour toi."]]},
        {"max": 0, "zone": [14, 1, 1, 15], "act": [["say", "Cette salle n'a aucun piège. Parole d'archéologue."]]},
        {"max": 0, "lethal": True, "zone": [19, 1, 1, 15], "act": [["collapse", 21, 16, 4, 1, 0]]},
        {"min": 1, "zone": [19, 1, 1, 15], "act": [["say", "…"]]},
        {"min": 1, "zone": [24, 1, 1, 15], "act": [["say", "Tu vois ? Je tiens parole. Parfois."]]},
    ], decor="pillars"))

    # 6 — ressorts
    n = Niveau("Les ressorts", "exploration", h=22)
    n.depart(4); n.dit("Les lianes ? Non, des ressorts. On fait avec ce qu'on a.", max=0)
    n.plat(2); n.astuce("Monte sur le ressort", n.x - 2)
    n.ressort(4); n.plat(5, ennemi="s")
    n.ressort(4); n.plat(3); n.fosse(2); n.plat(4, objet="a")
    n.descend(3); n.plat(3); n.pics(2); n.plat(3)
    n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    # 7 — le pont
    n = Niveau("Le pont", "trahison", sol=11)
    n.depart(4); n.dit("Un joli pont. Il a l'air solide, non ?", max=0)
    x0 = n.pont("####xx####x####")
    n.dit("J'ai déplacé les fausses dalles. Bonne chance.", min=1)
    n.t([["set", x0 + 4, n.y + 1, 2, 1, "#"], ["set", x0 + 7, n.y + 1, 2, 1, "x"]], min=1)
    n.astuce("Une dalle qui tremble va tomber : ne t'arrête pas dessus", x0 + 1, min=2)
    n.plat(3); n.porte(4)
    L.append(n.fini())

    # 8 — les flèches
    n = Niveau("Les flèches", "exploration", ammo=(6, 0), arrowRate=100)
    n.depart(3); n.plat(4, objet="t"); n.astuce("Ramasse la dynamite, tu en auras besoin", n.x - 3)
    n.plat(6, ennemi="m"); n.fleches(7, 1); n.astuce("Flèche en bois : casse-la d'un coup de massue, ou rebondis dessus !", n.x - 6)
    n.plat(3); n.mur_fissure(); n.plat(3); n.porte(4)
    n.dit("Attention, j'ai investi dans l'archerie.", max=0)
    L.append(n.fini())

    # 9 — le toboggan
    n = Niveau("Le toboggan", "action", sol=6)
    n.depart(4); n.dit("Encore un rocher. J'en ai acheté un lot.", max=0)
    n.plat(8); n.rocher(1, 3, 1, 1.4, zone=n.Z(7))
    n.descend(2); n.plat(6); n.pics(2); n.plat(5)
    n.descend(2); n.plat(4); n.fosse(1, "vide"); n.plat(6)
    n.descend(2); n.effondrement(2, 3, 14); n.plat(5); n.porte(4)
    L.append(n.fini())

    # 10 — la statue
    n = Niveau("La statue", "histoire", decor="pillars")
    n.depart(4); n.dit("Fin de l'acte 1. Je t'ai préparé une petite fête.", max=0)
    n.dit("Encore toi ! Tu es tenace, mon petit Max.", min=1)
    n.plat(6); n.t([["invert", 300], ["say", "Cadeau : je t'inverse les commandes !"]], n.Z(n.x - 2))
    n.plat(3); n.pics(1); n.plat(6)
    n.dit("La crypte t'attend. Elle sent un peu le renfermé.", n.x - 2)
    n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 2 — LA CRYPTE
# =====================================================================
def acte2():
    L = []
    n = Niveau("L'antichambre", "exploration", ammo=(4, 1))
    n.depart(4); n.dit("Bienvenue dans la crypte. Essuie tes pieds.", max=0)
    n.plat(6, ennemi="m"); n.monte(2); n.plat(5, objet="t"); n.mur_fissure()
    n.plat(3); n.descend(2); n.plat(6, ennemi="m"); n.fleches(6, 1); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le faux mur", "trahison")
    n.depart(4); n.dit("Une porte, là, juste devant. Facile.", max=0)
    n.plat(10); n.pics_surprise(2, 2, max=0, lethal=True)
    n.plat(3); x = n.x
    n.plat(4)
    fx = n.faux_mur(2); n.plat(2)
    n.porte(3)
    # la porte commence devant le mur puis file se cacher derrière
    n.opts["doorStart"] = [x + 2, n.y]
    n.t([["door", n.porte_x, n.y], ["say", "Elle est partie se cacher. Elle est timide."]], n.Z(x))
    n.astuce("Les murs aussi peuvent mentir…", x + 2, min=1)
    L.append(n.fini())

    n = Niveau("Les sarcophages", "exploration", ammo=(3, 2))
    n.depart(4); n.dit("Toute une famille de momies. Saute-leur dessus, si tu l'oses.", max=0)
    n.plat(8, ennemi="mm"); n.monte(1); n.plat(6, ennemi="ms"); n.fosse(2)
    n.plat(6, ennemi="m", objet="a"); n.plat(3); n.descend(1); n.plat(3); n.mur_fissure(); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le couloir des flèches", "action", arrowRate=125)
    n.depart(3); n.dit("Cours. Vraiment. Cours.", max=0)
    n.fleches(5, 1); n.plat(2)
    n.t([["collapse", 1, 16, 4, 1, 70], ["say", "Derrière toi, le sol s'en va."]], n.Z(n.x - 1))
    n.fleches(5, 1); n.pics(1); n.fleches(5, 1); n.plat(2); n.fleches(4, 1)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le scribe", "histoire", decor="glyphs")
    n.depart(4); n.dit("Un scribe a gravé ici le chemin du trésor. Je l'ai un peu raturé.", max=0)
    n.plat(6); n.dit("Il a aussi gravé : « Archibald est un tricheur ». Calomnie !", n.x - 2)
    n.plat(8); n.dit("J'étais professeur, avant. Renvoyé pour « tricherie ». Pff.", n.x - 3)
    n.plat(4); x = n.x; n.porte(5)
    n.t([["door", n.porte_x + 1, n.y], ["say", "Pardon, réflexe."]], n.Z(x), max=0)
    L.append(n.fini())

    n = Niveau("Le puits", "exploration", h=22, sol=5, ammo=(6, 1), dark=True)
    n.depart(4); n.dit("Il faut descendre. Tout en bas. Comme ton moral.", max=0)
    n.plateformes([(2, 3, 2), (2, 3, 2), (1, 3, 2), (2, 4, 2)])
    n.plat(2); n.sol_fissure(3, 3); n.plat(5, ennemi="s"); n.porte(4)
    n.astuce("Le sol est fissuré : dynamite !", n.x - 12)
    L.append(n.fini())

    n = Niveau("Les dalles", "trahison", sol=11)
    n.depart(4); n.dit("Le sol de cette salle est… original.", max=0)
    a = n.pont("##x###xx###x##")
    n.t([["set", a + 2, n.y + 1, 1, 1, "#"], ["set", a + 4, n.y + 1, 1, 1, "x"]], min=1)
    n.dit("J'ai remélangé les dalles. Je m'ennuyais.", min=1)
    n.plat(2); n.pics_surprise(1, 2); n.plat(2)
    b = n.pont("###xx###")
    n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La chambre du serpent", "exploration", h=22, ammo=(8, 0))
    n.depart(3); n.dit("Ce sont des serpents. Pourquoi faut-il toujours des serpents ?", max=0)
    n.plat(6, ennemi="s"); n.ressort(4); n.plat(5, ennemi="s"); n.fosse(2)
    n.plat(6, ennemi="ss"); n.descend(4); n.plat(6, ennemi="s", objet="a"); n.pics(2); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("L'éboulement", "action")
    n.depart(3); n.dit("Le plafond est un peu fatigué aujourd'hui.", max=0)
    n.plafond_bas(26, chutes=[(4, 22), (8, 18), (12, 16), (15, 14), (19, 12), (22, 10)])
    n.plat(2); n.stalactites(10, 3)
    n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le pharaon déguisé", "histoire", decor="glyphs")
    n.depart(4); n.dit("Fin de l'acte 2. Le pharaon voulait te dire au revoir.", max=0)
    n.plat(6); n.dit("En fait, le pharaon, c'est moi avec un faux nez.", n.x - 2)
    n.plat(5); x = n.x; n.plat(6)
    n.t([["invert", 240], ["say", "Allez, une dernière pour la route."]], n.Z(x))
    n.pics(1); n.plat(4); n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 3 — LES MINES
# =====================================================================
def acte3():
    L = []
    n = Niveau("Le puits de mine", "exploration", ammo=(5, 0))
    n.depart(4); n.dit("Les mines. Attention aux chauves-souris, elles mordent.", max=0)
    n.plat(8, ennemi="b"); n.monte(2); n.plat(6, ennemi="b"); n.fosse(2, "vide")
    n.plat(5, objet="t"); n.mur_fissure(); n.plat(6, ennemi="m"); n.plat(3, ennemi="b"); n.stalactite_marche(); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les étais", "trahison")
    n.depart(3); n.dit("Les étais sont neufs. Je les ai achetés d'occasion.", max=0)
    n.plafond_bas(10, chutes=[(6, 8)])
    n.t([["dark", 1], ["say", "Oups. J'ai soufflé les torches. Quelle maladresse !"]], n.Z(n.x - 2))
    n.effondrement(2, 2, 0, max=0, lethal=True)
    n.dit("La même ? Non, pas la même.", min=1)
    n.effondrement(2, 3, 10, min=1)
    n.plafond_bas(8, chutes=[(3, 12), (6, 6)])
    n.pics_surprise(2, 3); n.plat(3); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les chauves-souris", "exploration", ammo=(8, 1))
    n.depart(4); n.dit("Elles adorent les chapeaux. Surtout avec une tête dedans.", max=0)
    n.plateformes([(2, 4, 0), (2, 4, -1), (2, 3, 0), (3, 4, 1)], fond="vide")
    n.plat(6, ennemi="b"); n.plateformes([(2, 3, -1), (2, 3, 0), (2, 4, 1)], fond="vide")
    n.plat(3, ennemi="b"); n.plat(2); n.corde(5); n.porte(4)
    for x in range(len(n.cols)):
        pass
    L.append(n.fini())

    n = Niveau("La poursuite", "action", sol=5, h=20)
    n.depart(4); n.dit("Mon rocher a un nom : Gérard. Dis bonjour à Gérard.", max=0)
    n.plat(6); n.rocher(1, 2, 1, 1.5, zone=n.Z(6))
    n.descend(2); n.plat(5); n.fosse(1, "vide"); n.plat(4); n.pics(1); n.plat(4)
    n.descend(2); n.plat(5); n.fosse(1, "vide"); n.plat(5)
    n.descend(3); n.plat(4); n.pics(2); n.plat(4); n.descend(2)
    n.effondrement(2, 3, 12); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le contremaître", "histoire", decor="beams")
    n.depart(4); n.dit("Il n'y a jamais eu de mineurs ici.", max=0)
    n.plat(7); n.dit("Juste moi, une pioche, et beaucoup trop de temps libre.", n.x - 3)
    n.plat(6); x = n.x; n.plat(4)
    n.t([["spikes", x + 2, n.y, 1, 1], ["say", "Oups, mon coude a glissé."]], n.Z(x))
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("La dynamite", "exploration", ammo=(2, 3), sol=10)
    n.depart(4); n.dit("Trois bâtons de dynamite. Ne fais pas de bêtise. Fais-en plein.", max=0)
    n.plat(4, ennemi="m"); n.mur_fissure(); n.plat(4); n.sol_fissure(3, 3); n.plat(5, ennemi="s")
    n.mur_fissure(); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le plafond bas", "trahison")
    n.depart(3); n.dit("Ne saute pas trop haut. Ou alors si. Je ne sais plus.", max=0)
    x = n.plafond_bas(6, hauteur=4); n.pics(1)
    n.t([["spikes", x + 7, n.y - 3, 4, 1, "v"]], [x + 4, 1, 3, n.h - 2], air=True)
    n.plafond_bas(6, hauteur=4); n.pics(2)
    n.plafond_bas(8, hauteur=4, pics_plafond=(2, 3, 6)); n.pics_surprise(1, 2)
    n.plat(2); n.stalactites(10, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les ressorts fous", "exploration", h=24, ammo=(6, 1))
    n.depart(3); n.dit("Ressorts, chauves-souris, vide. Mon trio préféré.", max=0)
    n.plat(2); n.ressort(4); n.plat(3); n.ressort_pique(); n.fosse(2, "vide"); n.plat(2)
    n.ressort(4); n.plat(4, ennemi="b"); n.fosse(2, "vide"); n.plat(3, objet="a")
    n.ressort(4); n.plat(5, ennemi="m"); n.descend(6); n.plat(3); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Deux rochers", "action", sol=6)
    n.depart(4); n.dit("Gérard a un frère. Il s'appelle aussi Gérard.", max=0)
    n.plat(6); n.rocher(1, 3, 1, 1.4, zone=n.Z(6))
    n.descend(2); n.plat(8)
    x = n.x; n.fosse(2, "vide"); n.monte(1); n.plat(10)
    n.rocher(x + 9, n.y - 1, -1, 1.2, zone=n.Z(x - 3))
    n.dit("Il arrive par devant ! Ne bouge pas, il va tomber.", x - 3, max=1)
    n.descend(3); n.plat(5); n.fosse(1, "vide"); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("La galerie", "histoire", decor="beams")
    n.depart(4); n.dit("Fin de l'acte 3. Tu sens l'eau ? Ce sont les cascades.", max=0)
    n.plat(8); n.dit("Là-bas, j'ai inversé le sens de l'eau. Et parfois le tien.", n.x - 3)
    n.plat(6); x = n.x; n.plat(5)
    n.t([["door", 3, n.y], ["say", "La porte a eu peur du noir."]], n.Z(x), max=0)
    n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 4 — LES CASCADES
# =====================================================================
def acte4():
    L = []
    n = Niveau("Le gué", "exploration", ammo=(6, 0))
    n.depart(4); n.dit("Ne tombe pas à l'eau. Il n'y a pas d'eau, mais ne tombe pas.", max=0)
    n.plateformes([(2, 3, 0), (3, 3, 0), (2, 2, -1), (3, 4, 1)], fond="vide")
    n.plat(6, ennemi="s", objet="a"); n.fantome(5); n.plat(3)
    n.plateformes([(3, 3, 0), (2, 3, -1), (3, 4, 0)], fond="vide")
    n.plat(4, ennemi="s"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le miroir", "trahison")
    n.depart(4); n.dit("Ici, gauche et droite se disputent souvent.", max=0)
    n.plat(4); x = n.x; n.plat(3); n.pics(2)
    n.t([["invert", 200]], n.Z(x), max=0)
    n.t([["invert", 200], ["say", "Je préviens, cette fois : ça s'inverse."]], n.Z(x - 2), min=1)
    n.plat(5); x = n.x; n.plat(2); n.pics(2); n.plat(3)
    n.t([["invert", 150]], n.Z(x))
    n.plat(4); x = n.x; n.plat(3); n.fosse(2, "vide"); n.plat(3)
    n.t([["invert", 180]], n.Z(x))
    n.porte(4)
    L.append(n.fini())

    n = Niveau("Les marches", "exploration", arrowRate=90, ammo=(5, 1))
    n.depart(3); n.dit("Un escalier avec des flèches. L'architecte était un artiste.", max=0)
    n.fleches(5, 2); n.plat(4, ennemi="m"); n.fleches(4, 2); n.plat(5, objet="t")
    n.fleches(4, 2); n.plat(4, ennemi="s"); n.clignote(5); n.plat(2); n.mur_fissure(); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("La chute", "action", sol=4, h=22)
    n.depart(4); n.dit("Gérard est de retour. Il a fait du sport.", max=0)
    n.plat(6); n.rocher(1, 1, 1, 1.6, zone=n.Z(6))
    n.descend(2); n.effondrement(2, 3, 10); n.descend(2); n.plat(5); n.pics(2); n.plat(3)
    n.descend(3); n.plat(4); n.fosse(1, "vide"); n.plat(3); n.descend(2); n.pics_surprise(2, 3)
    n.plat(3); n.descend(2); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("L'écho", "histoire", decor="water")
    n.depart(4); n.dit("Écho… écho… écho…", max=0)
    n.plat(6); n.dit("Tu croyais que c'était l'écho ? C'était moi.", n.x - 3)
    n.plat(6); n.dit("Je fais aussi les bruits de pas derrière toi.", n.x - 3)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les piliers", "exploration", h=22, ammo=(6, 2), dark=True)
    n.depart(3); n.dit("Des piliers, du vide, et quelques chauves-souris pour l'ambiance.", max=0)
    n.plateformes([(2, 2, 0), (3, 2, 0), (2, 2, -1)], fond="vide")
    n.plat(2); n.ressort(4); n.plat(4, ennemi="b"); n.mur_fissure(); n.plat(3)
    n.plateformes([(3, 2, 0), (2, 2, 1), (3, 3, 0)], fond="vide")
    n.plat(4, ennemi="m"); n.mur_fissure(); n.plat(3); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le doute", "trahison", sol=11)
    n.depart(4); n.dit("Cette salle est parfaitement normale. Je te le jure sur ma tête.", max=0)
    n.pont("###x###")
    n.plat(3); n.effondrement(2, 2, 0, max=0, lethal=True); n.effondrement(2, 3, 12, min=1)
    n.plat(2); x = n.x; n.plat(6)
    fx = n.faux_mur(1); n.plat(2); n.porte(3)
    n.opts["doorStart"] = [x + 4, n.y]
    n.t([["door", n.porte_x, n.y], ["invert", 120], ["say", "Où est la porte ? Où est la droite ?"]], n.Z(x))
    L.append(n.fini())

    n = Niveau("La cascade", "action", sol=5, h=20, arrowRate=80)
    n.depart(4); n.dit("Gérard a appris à nager. Enfin, à rouler mouillé.", max=0)
    n.plat(6); n.rocher(1, 2, 1, 1.5, zone=n.Z(6))
    n.descend(2); n.plat(6, ennemi="b"); n.fosse(1, "vide"); n.plat(4)
    n.descend(2); n.plat(5); n.pics(2); n.plat(4, ennemi="b"); n.descend(3)
    n.effondrement(2, 3, 10); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les gardiens", "exploration", ammo=(6, 2))
    n.depart(4); n.dit("J'ai réveillé les gardiens du temple. Ils sont nuls, mais nombreux.", max=0)
    n.plat(8, ennemi="mm"); n.fosse(2); n.plat(6, ennemi="ss", objet="a"); n.monte(2)
    n.plat(6, ennemi="mb"); n.mur_fissure(); n.plat(5, ennemi="ms"); n.descend(2); n.plat(6, ennemi="mm", objet="t")
    n.mur_fissure(); n.plat(3); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le seuil du trésor", "histoire", decor="water")
    n.depart(4); n.dit("Fin de l'acte 4. Derrière cette porte, le sanctuaire de l'Œil de Jade.", max=0)
    n.plat(8); n.dit("Personne n'est jamais allé aussi loin. À part moi. Et Gérard.", n.x - 3)
    n.plat(5); x = n.x; n.plat(4)
    n.t([["spikes", x + 2, n.y, 2, 1], ["say", "Ah non, pas ça ! Bon, saute."]], n.Z(x))
    n.plat(4); n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 5 — LE SANCTUAIRE
# =====================================================================
def acte5():
    L = []
    n = Niveau("L'entrée sacrée", "exploration", ammo=(6, 2), arrowRate=90)
    n.depart(4); n.dit("Le sanctuaire ! Enlève ton chapeau. Non, garde-le, il est ridicule.", max=0)
    n.plat(6, ennemi="m"); n.fleches(5, 1); n.fosse(2); n.plat(4, ennemi="b")
    n.ressort(4); n.plat(5, objet="t"); n.mur_fissure(); n.descend(3); n.plat(5, ennemi="ms")
    n.pics(2); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Archibald s'amuse", "trahison")
    n.depart(4); n.dit("Je vais déplacer la porte. Plusieurs fois. Parce que je peux.", max=0)
    n.plat(6); x1 = n.x; n.plat(4); n.pics(2); n.plat(6); x2 = n.x; n.plat(5); n.fosse(2, "vide"); n.plat(4); x3 = n.x
    n.porte(4)
    n.t([["door", 3, n.y], ["say", "Hop ! Derrière toi."]], n.Z(x3 - 2))
    n.t([["door", x2 + 1, n.y], ["say", "Non, en fait, là."]], n.Z(5))
    n.t([["door", n.porte_x, n.y], ["say", "Bon, d'accord, tout au bout."]], n.Z(x2 - 1))
    n.t([["spikes", x1 + 1, n.y, 1, 1]], n.Z(x1 - 1), max=0)
    L.append(n.fini())

    n = Niveau("Les épreuves", "exploration", h=22, sol=12, ammo=(6, 2), arrowRate=85)
    n.depart(3); n.dit("Trois épreuves : sauter, assommer, exploser. Comme un mardi.", max=0)
    n.plateformes([(2, 3, 0), (3, 3, -1), (2, 3, 0)])
    n.plat(5, ennemi="m"); n.fleches(5, 2); n.plat(4, ennemi="b"); n.ressort(4); n.plat(5, objet="t")
    n.t([["dark", 1], ["say", "Et si on éteignait la lumière ? Ha ha !"]], n.Z(n.x - 2))
    n.mur_fissure(); n.plat(3); n.sol_fissure(3, 3); n.plat(5, ennemi="ss"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le grand rocher", "action", sol=4, h=22)
    n.depart(4); n.dit("Je te présente la maman de Gérard.", max=0)
    n.plat(6); n.rocher(1, 1, 1, 1.65, zone=n.Z(6))
    n.descend(2); n.plat(5); n.fosse(1, "vide"); n.plat(4); n.pics(2); n.plat(3)
    n.descend(2); n.effondrement(2, 2, 8); n.plat(3); n.descend(3); n.plat(4, ennemi="b"); n.fosse(1, "vide")
    n.plat(4); n.descend(2); n.pics_surprise(2, 3); n.plat(3); n.descend(2); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("La confidence", "histoire", decor="pillars")
    n.depart(4); n.dit("Je peux te dire un secret ?", max=0)
    n.plat(6); n.dit("Je n'ai jamais rien trouvé tout seul. Toujours en suivant quelqu'un.", n.x - 3)
    n.plat(6); n.dit("Alors cette fois, je voulais être le premier. Quitte à tricher un peu.", n.x - 3)
    n.plat(5); n.dit("Beaucoup.", n.x - 2)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le labyrinthe", "exploration", h=22, sol=6, ammo=(4, 3), dark=True)
    n.depart(4); n.dit("Un labyrinthe. Si tu te perds, c'est normal. C'est fait pour.", max=0)
    n.plat(4, ennemi="m"); n.sol_fissure(3, 4); n.plat(5, ennemi="s"); n.faux_mur(1); n.plat(4, objet="t")
    n.sol_fissure(3, 4); n.plat(4, ennemi="b"); n.mur_fissure(); n.plat(4); n.porte(4)
    n.astuce("Certains murs ne sont que des illusions", 12, min=2)
    L.append(n.fini())

    n = Niveau("Tout est faux", "trahison", sol=11)
    n.depart(4); n.dit("Dans cette salle, tout est faux. Même cette phrase.", max=0)
    n.pont("##x##x#")
    n.effondrement(2, 2, 0, max=0, lethal=True); n.effondrement(2, 3, 10, min=1)
    n.plat(2); x = n.x; n.plat(4); n.t([["invert", 150]], n.Z(x))
    n.pics(2); n.plat(3); n.pont("#xx##"); n.plat(2); x = n.x; n.plat(5)
    n.faux_mur(1); n.plat(2); n.stalactites(9, 3); n.plat(2); n.porte(3)
    n.opts["doorStart"] = [x + 3, n.y]
    n.t([["door", n.porte_x, n.y], ["say", "La porte aussi était fausse. Enfin, ailleurs."]], n.Z(x))
    L.append(n.fini())

    n = Niveau("L'armée", "exploration", ammo=(8, 2), arrowRate=80)
    n.depart(4); n.dit("Tous les gardiens du temple sont là. Ils ont mis leurs plus beaux bandages.", max=0)
    n.plat(8, ennemi="mms"); n.fleches(5, 1); n.plat(6, ennemi="bm", objet="a"); n.fosse(2)
    n.plat(7, ennemi="smm"); n.mur_fissure(); n.plat(6, ennemi="bs", objet="a"); n.fleches(5, 1)
    n.plat(5, ennemi="mm"); n.porte(4)
    L.append(n.fini())

    n = Niveau("La fuite", "action", sol=3, h=24, arrowRate=90)
    n.depart(4); n.dit("Toute la famille Gérard est venue te dire au revoir.", max=0)
    n.plat(6); n.rocher(1, 1, 1, 1.6, zone=n.Z(6))
    n.descend(2); n.plat(5, ennemi="b"); n.fosse(1, "vide"); n.plat(4); n.pics(2); n.plat(3)
    n.descend(3); n.effondrement(2, 2, 8); n.plat(3); n.descend(2); n.plafond_bas(8, chutes=[(4, 6)])
    n.descend(2); n.plat(4); n.fosse(1, "vide"); n.plat(4); n.pics_surprise(2, 3)
    n.descend(3); n.plat(5); n.porte(4)
    L.append(n.fini())

    # 50 — finale : détruire les trois idoles pour faire apparaître la porte
    n = Niveau("Le faux Œil", "histoire", ammo=(6, 3), decor="eye", doorHidden=True)
    n.depart(4); n.dit("Le coffre de l'Œil de Jade est fermé par trois sceaux de pierre.", max=0)
    n.dit("J'ai oublié ma dynamite. Toi, non ? Zut, zut et zut.", 6)
    n.plat(6); i1 = n.mur_fissure(1); n.plat(3, objet="t"); n.fosse(2)
    n.plat(5, ennemi="m"); i2 = n.mur_fissure(1); n.plat(4); n.pics(1); n.plat(3, objet="t")
    n.plat(4, ennemi="b"); i3 = n.mur_fissure(1); n.plat(4); n.porte(4)
    n.t([["showdoor"], ["say", "L'Œil de Jade… en plâtre ?! C'est un FAUX ! Le vrai est plus bas. Rendez-vous en bas, Max !"], ["shake", 10]], allB=True)
    L.append(n.fini())
    return L


# =====================================================================
#  Outils pour les actes 6 à 10
# =====================================================================
def grimpe(n, marches=6, ressorts=(), ennemis=()):
    """Montée en escalier vers la droite (pour fuir l'eau, le sable ou la lave)."""
    for i in range(marches):
        if i in ressorts:
            n.ressort(4); n.plat(3)
        else:
            n.monte(2); n.plat(3, ennemi=("b" if i in ennemis else None))


def miroir(nom, type_, pics_reflet, pics_max=(), largeur=40, dits=()):
    """Max en haut ; sous la surface de l'eau, son reflet à l'envers.
    Quand Max saute, le reflet plonge vers les pics du bas : il faut sauter par-dessus
    ses propres pics sans planter son reflet dans les siens (les petits sauts passent)."""
    NUMERO[0] += 1
    h = 12
    rows = [["#"] * largeur for _ in range(h)]
    for y in list(range(1, 6)) + list(range(7, 10)):
        for x in range(1, largeur - 1):
            rows[y][x] = "."
    rows[5][2] = "P"; rows[5][largeur - 3] = "D"
    for x in pics_reflet:
        rows[9][x] = "^"
    for x in pics_max:
        rows[5][x] = "^"
    trig = [{"act": [["say", t]]} if i == 0 else {"zone": [z, 1, 1, h - 2], "act": [["say", t]]} for i, (z, t) in enumerate(dits)]
    trig.append({"zone": [4, 1, 1, h - 2], "max": 0, "act": [["hint", "Si tu sautes trop haut, ton reflet plonge dans ses pics !"]]})
    d = {"name": nom, "type": type_, "ammo": [6, 0], "map": ["".join(r) for r in rows], "triggers": trig, "mirror": 6.5, "decor": "water", "_tnt": 0}
    if NUMERO[0] in DEFIS:
        d["defi"] = True
    return d


# =====================================================================
#  ACTE 6 — LES CATACOMBES
# =====================================================================
def acte6():
    L = []
    n = Niveau("Les ossements", "exploration", ammo=(6, 1))
    n.depart(4); n.dit("Bienvenue dans les catacombes, Max. Les anciens locataires sont restés.", max=0)
    n.plat(6, ennemi="m"); n.leviers(); n.plat(3); n.ecraseurs(10, 2); n.plat(5, ennemi="m"); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le plafond qui descend", "trahison")
    n.depart(4); n.crue("plafond", 0.12, "J'ai trouvé un levier « plafond ». Je l'ai tiré. Pour voir.")
    n.plat(6); n.pics(2); n.plat(5); n.fosse(2, "vide"); n.plat(4); n.effondrement(2, 2, 10)
    n.plat(4); n.pics(1); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("La crypte aux leviers", "exploration", ammo=(6, 2), sol=10)
    n.depart(4); n.dit("Des dalles, des grilles. Choisis bien. Ou pas, ça m'amuse aussi.", max=0)
    n.leviers(); n.plat(4, ennemi="s"); n.sol_fissure(3, 3); n.plat(3, objet="t"); n.leviers(); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les pilons", "action", sol=6)
    n.depart(4); n.dit("Gérard est revenu. Et il a des amis qui tapent fort.", max=0)
    n.plat(6); n.rocher(1, 3, 1, 1.4, zone=n.Z(6))
    n.descend(2); n.plat(3); n.ecraseurs(10, 3); n.descend(2); n.plat(4); n.fosse(1, "vide"); n.plat(3)
    n.ecraseurs(9, 3); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("L'ossuaire", "histoire", dark=True, decor="glyphs")
    n.depart(4); n.dit("Max, je vais te dire un secret : le faux Œil, c'est moi qui l'avais acheté au marché.", max=0)
    n.plat(8); n.dit("Je voulais te faire croire que j'avais gagné. Raté.", n.x - 3)
    n.plat(8); n.dit("Le vrai est au fond du temple. Et j'y serai avant toi !", n.x - 3)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les gardiens de pierre", "exploration", h=22, ammo=(6, 1))
    n.depart(3); n.dit("Des momies, des pilons, des ressorts. Une journée normale.", max=0)
    n.plat(5, ennemi="m"); n.ecraseurs(9, 2); n.ressort(4); n.plat(5, ennemi="mm"); n.ecraseurs(10, 3)
    n.descend(4); n.plat(5, ennemi="s", objet="a"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("La dalle de trop", "trahison", sol=11)
    n.depart(4); n.dit("Ici, chaque dalle a une personnalité. Certaines sont méchantes.", max=0)
    n.leviers(); n.pont("##x##x###"); n.plat(2); n.pics_surprise(2, 2); n.leviers(); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le couloir sombre", "exploration", dark=True, ammo=(6, 1))
    n.depart(4); n.dit("Il fait noir. Tu entends ce battement d'ailes ? Moi non plus.", max=0)
    n.plat(8, ennemi="b"); n.ecraseurs(10, 3); n.plat(6, ennemi="mb"); n.fosse(2, "vide"); n.plat(5, ennemi="b"); n.stalactites(10, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La fuite des catacombes", "action")
    n.depart(3); n.crue("plafond", 0.18, "Le plafond tombe ! Cours, Max, cours !")
    n.plat(4); n.sprint(); n.plat(3); n.pics(2); n.plat(3); n.fosse(3, "vide"); n.plat(3); n.ecraseurs(9, 2); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le passage secret", "histoire")
    n.depart(4); n.dit("Fin des catacombes. Il y a un passage secret par ici… je ne te dirai pas où.", max=0)
    n.plat(8); x = n.x; n.plat(4); n.faux_mur(2); n.plat(3); n.porte(3)
    n.dit("Tu l'as trouvé ? Bon. La cité engloutie t'attend. Prends un maillot.", x)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 7 — LA CITÉ ENGLOUTIE
# =====================================================================
def acte7():
    L = []
    n = Niveau("Les quais", "exploration", ammo=(6, 0))
    n.depart(4); n.dit("La cité engloutie ! Attention, ça glisse. Moi, j'ai des semelles spéciales.", max=0)
    n.plat(3); n.glissant(6); n.plat(4, ennemi="s"); n.mobile(6, 1.0); n.plat(4, objet="a"); n.glissant(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("La marée", "trahison", h=26, sol=24)
    n.depart(4); n.crue("eau", 0.15, "Oups, j'ai ouvert les vannes. L'eau monte, Max !")
    grimpe(n, 7, ressorts=(3,)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les canaux", "exploration", h=22, ammo=(6, 1))
    n.depart(4); n.dit("Des canaux, des barques… enfin, des planches. Ça flotte, je crois.", max=0)
    n.mobile(6, 0.9); n.plat(4, ennemi="s"); n.ascenseur(4); n.plat(4); n.glissant(5); n.plat(3, ennemi="m"); n.stalactite_marche(); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le grand déluge", "action", h=26, sol=24)
    n.depart(4); n.crue("eau", 0.22, "Tout le lac arrive ! Nage, Max ! Enfin, grimpe !")
    grimpe(n, 8, ressorts=(2, 5), ennemis=(4,)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le palais noyé", "histoire", decor="water")
    n.depart(4); n.dit("Ce palais était magnifique, avant que je casse la digue.", max=0)
    n.plat(8); n.dit("Bon, d'accord, la digue était déjà fissurée. J'ai juste soufflé dessus.", n.x - 3)
    n.plat(6); n.glissant(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les écluses", "exploration", h=22, ammo=(6, 1))
    n.depart(4); n.dit("Une écluse, ça s'ouvre avec la bonne dalle. La bonne… ou l'autre.", max=0)
    n.leviers(); n.mobile(7, 1.1); n.plat(3, ennemi="s"); n.ascenseur(4, 1.0); n.plat(4, ennemi="b"); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le pont flottant", "trahison")
    n.depart(4); n.dit("Un pont flottant. Il flotte. Parfois.", max=0)
    n.mobile(7, 1.2); n.plat(3); n.fantome(5); n.plat(3); n.clignote(5); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les monte-charges", "exploration", h=26, sol=24, ammo=(6, 0))
    n.depart(4); n.dit("Trois monte-charges. Un seul a été entretenu. Je ne sais plus lequel.", max=0)
    n.ascenseur(5); n.plat(4, ennemi="b"); n.ascenseur(5, 1.1); n.plat(4, ennemi="s"); n.ascenseur(5, 1.2); n.plat(4); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("La vague", "action", h=26, sol=24)
    n.depart(4); n.crue("eau", 0.28, "La vague ! LA VAGUE ! Ha ha ha !")
    grimpe(n, 7, ressorts=(1, 4)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le temple immergé", "histoire", decor="water")
    n.depart(4); n.dit("Fin de la cité engloutie. Tu es trempé, Max. Moi, je suis sec. Le secret ? Je triche.", max=0)
    n.plat(8); n.dit("Prochaine étape : le volcan. Tu vas sécher très vite.", n.x - 3)
    n.plat(5); n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 8 — LE VOLCAN
# =====================================================================
def acte8():
    L = []
    n = Niveau("Les cendres", "exploration", ammo=(6, 1))
    n.depart(4); n.dit("Le volcan ! Il fait un peu chaud. Enlève ta veste. Non, garde-la.", max=0)
    n.plat(4); n.mobile(6, 1.0); n.plat(4, ennemi="s"); n.ecraseurs(9, 2); n.plat(2); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La coulée", "trahison", h=26, sol=24)
    n.depart(4); n.crue("lave", 0.17, "Ce n'est pas de l'eau, cette fois. C'est de la lave. Bonne chance !")
    grimpe(n, 7, ressorts=(3,), ennemis=(5,)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La forge", "exploration", arrowRate=80, ammo=(6, 1))
    n.depart(4); n.dit("La forge des anciens. Les marteaux marchent encore. Très bien, même.", max=0)
    n.ecraseurs(10, 3); n.fleches(5, 1); n.plat(3, ennemi="m"); n.ecraseurs(12, 4); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("La mèche", "action")
    n.depart(3); n.minuterie(1.7)
    n.plat(3); n.sprint(); n.plat(3); n.pics(2); n.plat(3); n.fosse(3, "vide"); n.plat(3); n.pics(1); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le cœur du volcan", "histoire", decor="eye")
    n.depart(4); n.dit("Le cœur du volcan. On l'entend battre. Ou c'est le tien ?", max=0)
    n.plat(8); n.dit("Tu sais, Max, tu me rappelles moi, jeune. En moins tricheur.", n.x - 3)
    n.plat(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les cheminées", "exploration", h=26, sol=24, ammo=(6, 0))
    n.depart(4); n.crue("lave", 0.10, "La lave monte doucement. Prends ton temps. Enfin, pas trop.")
    n.ascenseur(5); n.plat(3, ennemi="b"); n.ressort(4); n.plat(3); n.ascenseur(5, 1.1); n.plat(3); n.ressort(4); n.plat(3); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le sol brûlant", "trahison", sol=11)
    n.depart(4); n.dit("Le sol est brûlant. Les dalles sont fausses. Le reste est vrai. Peut-être.", max=0)
    n.pont("###xx##x###"); n.plat(2); n.stalactites(9, 3); n.pics_surprise(2, 2); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les pistons", "exploration", ammo=(6, 1))
    n.depart(4); n.dit("Pistons, grilles, dalles. Le volcan est très bien équipé.", max=0)
    n.ecraseurs(10, 3); n.leviers(); n.ecraseurs(12, 4, 3); n.plat(3, ennemi="m"); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("L'éruption", "action", h=26, sol=24)
    n.depart(4); n.crue("lave", 0.26, "ÉRUPTION ! Ce n'est pas moi, cette fois. Promis. Enfin, un peu.")
    grimpe(n, 8, ressorts=(2, 6), ennemis=(4,)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La sortie de lave", "histoire")
    n.depart(4); n.dit("Fin du volcan. Tu as survécu ? Mince.", max=0)
    n.plat(8); n.dit("Les jardins suspendus sont juste au-dessus. Il y a du vent. Beaucoup.", n.x - 3)
    n.plat(5); n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 9 — LES JARDINS SUSPENDUS
# =====================================================================
def acte9():
    L = []
    n = Niveau("Les terrasses", "exploration", ammo=(6, 0))
    n.depart(4); n.dit("Les jardins suspendus ! Ne regarde pas en bas. Moi, je regarde, c'est drôle.", max=0)
    n.vent(((2, 3, 0), (2, 3, 0), (2, 4, 0)), 0.35); n.plat(3, ennemi="s"); n.mobile(6, 1.0); n.plat(4, objet="a"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    L.append(miroir("Le miroir d'eau", "trahison", pics_reflet=(8, 9, 16, 24, 25, 31), pics_max=(12, 20, 28), dits=((0, "Voici ton reflet, Max. S'il se pique, tu perds. C'est la règle. Ma règle."),)))

    n = Niveau("Les ponts de lianes", "exploration", ammo=(6, 0))
    n.depart(4); n.dit("Des ponts de lianes. Enfin, ce qu'il en reste.", max=0)
    n.vent(((2, 3, 0), (2, 3, -1), (2, 3, 1)), -0.4); n.plat(3, ennemi="b"); n.clignote(5); n.plat(3); n.fantome(5); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("La tempête", "action", sol=6)
    n.depart(4); n.dit("La tempête ET Gérard. Quelle belle journée !", max=0)
    n.plat(6); n.rocher(1, 3, 1, 1.5, zone=n.Z(6))
    x = n.x; n.descend(2); n.plat(6); n.pics(2); n.plat(5); n.descend(2); n.plat(4); n.fosse(1, "vide"); n.plat(5)
    n.winds.append([x, n.x - 1, 0.35])
    n.descend(2); n.effondrement(2, 3, 10); n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("La fontaine", "histoire", decor="water")
    n.depart(4); n.dit("Une fontaine magique. On dit qu'elle exauce les vœux.", max=0)
    n.plat(8); n.dit("J'ai souhaité que tu tombes. Ça marche souvent.", n.x - 3)
    n.plat(5); n.porte(4)
    L.append(n.fini())

    L.append(miroir("Le double", "exploration", pics_reflet=(6, 7, 13, 14, 15, 22, 27, 28, 35), pics_max=(10, 18, 24, 31, 32), largeur=42, dits=((0, "Ton reflet est revenu. Et toi aussi tu as des pics, maintenant."),)))

    n = Niveau("Les nuages", "trahison")
    n.depart(4); n.dit("On marche sur les nuages ici. Enfin, sur ce qu'on croit être des nuages.", max=0)
    n.fantome(5); n.plat(3); n.clignote(6); n.plat(3); n.vent(((2, 3, 0), (3, 3, 0)), -0.4); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les balançoires", "exploration", ammo=(6, 0))
    n.depart(4); n.dit("Des planches qui se balancent. Comme ma morale.", max=0)
    n.mobile(6, 1.0); n.plat(3, ennemi="b"); n.mobile(7, 1.2); n.plat(3, ennemi="s"); n.mobile(7, 1.4); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("La grande bourrasque", "action")
    n.depart(3); n.minuterie(1.9)
    n.vent(((2, 3, 0), (2, 3, 0), (2, 3, 0), (2, 4, 0)), -0.45); n.plat(3); n.pics(2); n.plat(3)
    n.vent(((2, 3, 0), (2, 3, 0)), 0.5); n.plat(3); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le belvédère", "histoire", decor="pillars")
    n.depart(4); n.dit("Fin des jardins. D'ici, on voit la chambre du trésor.", max=0)
    n.plat(8); n.dit("Dernière ligne droite, Max. Que le meilleur tricheur gagne !", n.x - 3)
    n.plat(5); n.porte(4)
    L.append(n.fini())
    return L


# =====================================================================
#  ACTE 10 — LA CHAMBRE DU TRÉSOR
# =====================================================================
def acte10():
    L = []
    n = Niveau("Les gardiens d'or", "exploration", ammo=(6, 2))
    n.depart(4); n.dit("Les derniers gardiens. Ils sont en or. Enfin, plaqués or.", max=0)
    n.plat(6, ennemi="mm"); n.leviers(); n.ecraseurs(10, 3); n.plat(5, ennemi="ms"); n.mur_fissure(); n.plat(3); n.stalactite_marche(); n.plat(2); n.porte(4)
    L.append(n.fini())

    L.append(miroir("Le miroir d'or", "trahison", pics_reflet=(5, 6, 11, 12, 16, 22, 23, 29, 34, 35), pics_max=(8, 14, 19, 26, 31, 37), largeur=42, dits=((0, "Le miroir d'or. Ton reflet est plus beau que toi. Et plus prudent, j'espère."),)))

    n = Niveau("L'escalier sans fin", "exploration", h=28, sol=26, ammo=(6, 0))
    n.depart(4); n.crue("sable", 0.14, "Du sable ! Le sablier géant s'est renversé. Grimpe !")
    n.ascenseur(5); n.plat(3, ennemi="b"); n.ressort(4); n.plat(3); n.ascenseur(5, 1.1); n.plat(3); grimpe(n, 3); n.plat(2); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("Le sablier", "action", h=26, sol=24)
    n.depart(4); n.crue("sable", 0.22, "Le sablier est retourné. Il te reste… pas beaucoup de sable.")
    n.minuterie(3.2)
    grimpe(n, 8, ressorts=(3, 6), ennemis=(1, 5)); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("Les aveux", "histoire", decor="eye")
    n.depart(4); n.dit("Max… je vais t'avouer quelque chose.", max=0)
    n.plat(6); n.dit("Je n'ai jamais voulu l'Œil pour l'argent. Je voulais qu'on parle de moi dans les livres.", n.x - 3)
    n.plat(6); n.dit("Mais bon, je vais quand même essayer de te battre. Par principe.", n.x - 3)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    n = Niveau("Tous les pièges", "exploration", h=22, ammo=(6, 2), arrowRate=80)
    n.depart(4); n.dit("J'ai rassemblé tous mes pièges préférés. C'est mon album souvenir.", max=0)
    n.glissant(5); n.mobile(6, 1.2); n.plat(3); n.ecraseurs(9, 2); n.leviers(); n.fleches(5, 1); n.clignote(5); n.plat(3)
    n.ressort_pique(); n.plat(3, ennemi="m"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    n = Niveau("La dernière trahison", "trahison")
    n.depart(4); n.dit("Pour la dernière trahison, j'ai mis le paquet.", max=0)
    n.leviers(); x = n.x; n.plat(4); n.t([["invert", 220], ["say", "Gauche, droite… tout se mélange !"]], n.Z(x))
    n.pics(2); n.plat(4); x2 = n.x; n.plat(6); n.fosse(2, "vide"); n.plat(4)
    n.porte(4)
    n.t([["door", 3, n.y], ["say", "La porte retourne au début. Je plaisante. Ou pas."]], n.Z(x2))
    n.t([["door", n.porte_x, n.y], ["say", "Bon, d'accord, elle est revenue."]], n.Z(4))
    L.append(n.fini())

    n = Niveau("Le labyrinthe d'or", "exploration", h=22, sol=6, ammo=(4, 3), dark=True)
    n.depart(4); n.dit("Un labyrinthe dans le noir. Je t'ai laissé une lampe. Elle est éteinte.", max=0)
    n.plat(4, ennemi="m"); n.sol_fissure(3, 4); n.plat(4, ennemi="b"); n.faux_mur(1); n.plat(4, objet="t"); n.ecraseurs(9, 2)
    n.sol_fissure(3, 4); n.plat(4, ennemi="s"); n.stalactites(9, 3); n.plat(2); n.porte(4)
    L.append(n.fini())

    n = Niveau("La course finale", "action", sol=5, h=24)
    n.depart(4); n.dit("La course finale ! Gérard, le plafond et moi, on est tous là.", max=0)
    n.plat(6); n.rocher(1, 2, 1, 1.6, zone=n.Z(6)); n.crue("plafond", 0.06)
    n.descend(2); n.plat(5); n.fosse(1, "vide"); n.plat(4); n.pics(2); n.plat(3); n.descend(3); n.ecraseurs(9, 2)
    n.descend(2); n.effondrement(2, 2, 8); n.plat(3); n.descend(2); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 100 — finale : briser les quatre sceaux du coffre de l'Œil de Jade
    n = Niveau("L'Œil de Jade", "histoire", ammo=(6, 2), decor="eye", doorHidden=True)
    n.depart(4); n.dit("Le vrai coffre de l'Œil de Jade ! Quatre sceaux. Et cette fois, j'ai ma dynamite !", max=0)
    n.dit("… Elle est mouillée. Depuis la cité engloutie. Zut.", 6)
    n.plat(6); n.mur_fissure(1); n.plat(3, objet="t"); n.ecraseurs(8, 2); n.mur_fissure(1); n.plat(3, ennemi="m")
    n.leviers(); n.mur_fissure(1); n.plat(3, objet="t"); n.fosse(2); n.plat(4, ennemi="b"); n.mur_fissure(1); n.plat(4); n.porte(4)
    n.t([["showdoor"], ["say", "Tu as gagné, Max. L'Œil de Jade est à toi. … On fait équipe pour le prochain trésor ?"], ["shake", 10]], allB=True)
    L.append(n.fini())
    return L





# =====================================================================
#  Rallonge des niveaux : 2 ou 3 parties de plus, faites avec les mécaniques du niveau
# =====================================================================
def _haut(n, k):
    return n.y - k >= 2


def _m_pics(n, d, r): n.plat(2); n.pics(1 + (d > 0)); n.plat(2)
def _m_fosse(n, d, r): n.plat(2); n.fosse(2 + (d > 1)); n.plat(2)
def _m_vide(n, d, r): n.plat(2); n.fosse(2 + (d > 0), "vide"); n.plat(2)
def _ennemi(e, long=6):
    def f(n, d, r): n.plat(long + d, ennemi=e * (1 + (d > 1 and e not in "jYA")))
    return f
def _m_liane(n, d, r):
    if not _haut(n, 6): return False
    n.plat(2); n.liane(7 + d, 5, ph=r.random() * 6); n.plat(2)
def _m_liane2(n, d, r):
    if not _haut(n, 6): return False
    n.plat(2); n.liane(7, 5, ph=r.random() * 6); n.plat(2); n.liane(8, 5, ph=r.random() * 6); n.plat(2)
def _m_ressort(n, d, r):
    if not _haut(n, 7): return False
    n.plat(2); n.ressort(4); n.plat(3 + d, ennemi=r.choice([None, None, "s"])); n.descend(4); n.plat(2)
def _m_fragile(n, d, r):
    if not _haut(n, 7): return False
    n.plat(2); n.ressort_fragile(4); n.plat(3); n.descend(4); n.plat(2)
def _m_corde(n, d, r):
    if not _haut(n, 8): return False
    n.plat(2); n.corde(5); n.plat(3); n.descend(5); n.plat(2)
def _m_fleches(n, d, r): n.fleches(5 + d, 1); n.plat(2); n.descend(1); n.plat(2)
def _m_mur(n, d, r): n.plat(3, objet="t"); n.mur_fissure(); n.plat(2)
def _m_effondre(n, d, r): n.effondrement(2, 2 + (d == 0), delai=(2 - d) * 6)
def _m_surprise(n, d, r):
    # jamais plus de 2 cases : 3 cases de pics qui jaillissent devant Max ne se sautent pas (retour du 1-9).
    # Plus difficile = les pics jaillissent un peu plus près du saut, pas plus larges.
    n.pics_surprise(2, 2)
def _m_plateformes(n, d, r): n.plateformes([(2, 3 - (d > 1), 0), (2 + (d > 0), 3, 0), (2, 3, 0)], fond=r.choice(["pics", "vide"]))
def _m_fantome(n, d, r): n.plat(2); n.fantome(5 + (d > 1)); n.plat(2)
def _m_clignote(n, d, r): n.plat(2); n.clignote(5 + d); n.plat(2)
def _m_stalactites(n, d, r):
    if not _haut(n, 5): return False
    n.stalactites(9 + d, 3)
def _m_plafond(n, d, r):
    if not _haut(n, 5): return False
    n.plafond_bas(10 + 2 * d, chutes=[(3, 18 - 3 * d), (7, 14 - 2 * d)] + ([(10, 10)] if d > 0 else []))
def _m_feu(n, d, r):
    if not _haut(n, 7): return False
    n.tete_feu(6 + d); n.plat(2); n.descend(2); n.plat(2)
def _m_feu2(n, d, r): n.tete_feu_plafond(7 + d)
def _m_soleil(n, d, r):
    if not _haut(n, 5): return False
    n.soleil(16 + 2 * d, piliers=(4, 9, 14) if d < 2 else (4, 8, 12, 16))
def _m_coule(n, d, r): n.coule(tuple((2, 2 - (d > 1)) for _ in range(3 + d)))
def _m_ecraseurs(n, d, r):
    if not _haut(n, 5): return False
    n.ecraseurs(9 + 2 * d, 2 + d)
def _m_rocher(n, d, r):
    if not _haut(n, 4): return False
    n.plat(3); x = n.x; n.plat(14 + 2 * d)
    n.rocher(x + 1, n.y - 3, 1, 1.35 + 0.05 * d, zone=n.Z(x + 8)); n.fosse(2, "vide"); n.plat(3)
def _m_glissant(n, d, r): n.glissant(5 + d)
def _m_fleche_marche(n, d, r):
    if not _haut(n, 6): return False
    n.fleche_marche(3); n.plat(2); n.descend(3); n.plat(2)
def _m_torche(n, d, r): n.plat(2, objet="T"); n.plateformes([(2, 3, 0), (2, 3, 0)])
def _m_sablier(n, d, r): n.plat(3, objet="w")
def _m_inversion(n, d, r):
    x = n.x; n.plat(3); n.pics(2); n.plat(3)
    n.t([["invert", 150 + 30 * d]] + ([["hint", "⇄ Inversé !"]] if r.random() < 0.5 else []), n.Z(x))
def _m_pont(n, d, r): n.pont(r.choice(["##x##x###", "###xx###", "#x###x#x##"]))
def _m_faux_mur(n, d, r): n.plat(2); n.faux_mur(2); n.plat(2, ennemi=r.choice([None, "s"]))
# Himalaya
def _m_neige(n, d, r): n.neige(6 + 2 * d, ennemi=r.choice([None, "S"]))
def _m_glace(n, d, r): n.glace_crevasse(5 + 2 * d, 2 + (d > 1))
def _m_pont_corde(n, d, r): n.plat(2); n.pont_corde(8 + 2 * d); n.plat(2)
def _m_lac(n, d, r): n.plat(2); n.lac(8 + 2 * d); n.plat(2)
def _m_geyser(n, d, r):
    if not _haut(n, 8): return False
    n.geyser(5); n.plat(2 + d); n.descend(5); n.plat(2)
def _m_ski(n, d, r):
    if n.y + 4 > n.h - 3: return False
    n.ski(3, 4, ("pics", "trou"))
def _m_avalanche(n, d, r):
    if not _haut(n, 4): return False
    n.plat(3); x = n.x; n.plat(14 + 2 * d)
    n.t([["boulder", x + 1, n.y - 2, 1, 1.4 + 0.05 * d, 0, 1], ["shake", 8]], n.Z(x + 8)); n.fosse(3, "vide"); n.plat(3)
def _m_crevasse(n, d, r): n.crevasse_cachee(8 + 2 * d, tuple(sorted(r.sample(range(1, 7 + 2 * d), 2 + d))))
def _m_aigle(n, d, r): n.plat(3, ennemi="A"); n.plateformes([(2, 3, 0), (2 + (d > 0), 3, 0)], fond="vide")
def _m_vent(n, d, r): n.vent(((2, 3, 0), (2, 3, 0), (2, 3, 0)), r.choice([-0.35, 0.35]) * (1 + 0.15 * d))
def _m_vent_tourne(n, d, r): n.vent(((2, 3, 0), (2, 3, 0), (2, 3, 0)), 0.4); n.winds[-1].append(150 - 20 * d)
def _m_mobile(n, d, r): n.plat(2); n.mobile(7 + d, 0.9 + 0.15 * d); n.plat(2)
def _m_brasero(n, d, r): n.plat(3, objet="f")
def _m_sauts(n, d, r):
    """Piliers au-dessus du vide, à des hauteurs différentes : il faut sauter en rythme."""
    liste, y = [], n.y
    for _ in range(3 + d):
        dy = r.choice((-1, 0, 0, 1, 1)) if 7 <= y <= n.h - 4 else (1 if y < 7 else -1)
        ecart = r.choice((1, 2, 2) + ((3,) if d and dy > 0 else ()))
        if dy < 0:
            ecart = min(ecart, 2)
        liste.append((ecart, r.choice((1, 2, 2, 3)), dy)); y += dy
    n.plat(1); n.plateformes(liste, fond="vide"); n.plat(1)

MOTIFS = {
    "pics": _m_pics, "fosse": _m_fosse, "vide": _m_vide, "serpent": _ennemi("s"), "momie": _ennemi("m"), "singe": _ennemi("k"),
    "jaguar": _ennemi("j", 7), "chauve": _ennemi("b", 7), "liane": _m_liane, "liane2": _m_liane2, "ressort": _m_ressort,
    "fragile": _m_fragile, "corde": _m_corde, "fleches": _m_fleches, "mur": _m_mur, "effondre": _m_effondre,
    "surprise": _m_surprise, "plateformes": _m_plateformes, "fantome": _m_fantome, "clignote": _m_clignote,
    "stalactites": _m_stalactites, "plafond": _m_plafond, "feu": _m_feu, "feu2": _m_feu2, "soleil": _m_soleil,
    "coule": _m_coule, "ecraseurs": _m_ecraseurs, "rocher": _m_rocher, "glissant": _m_glissant,
    "fleche_marche": _m_fleche_marche, "torche": _m_torche, "sablier": _m_sablier, "inversion": _m_inversion,
    "pont": _m_pont, "faux_mur": _m_faux_mur,
    "neige": _m_neige, "glace": _m_glace, "pont_corde": _m_pont_corde, "lac": _m_lac, "geyser": _m_geyser, "ski": _m_ski,
    "avalanche": _m_avalanche, "crevasse": _m_crevasse, "loup": _ennemi("L", 9), "aigle": _m_aigle, "yeti": _ennemi("Y", 6),
    "chevre": _ennemi("C", 7), "bonhomme": _ennemi("S", 6), "vent": _m_vent, "vent_tourne": _m_vent_tourne,
    "mobile": _m_mobile, "brasero": _m_brasero, "sauts": _m_sauts,
}

# mécaniques de chaque niveau (la première est la vedette : elle revient le plus souvent)
MOTIFS_NIVEAUX = {
    (1, 1): ["liane", "pics", "serpent", "mur", "fosse"],
    (1, 2): ["effondre", "surprise", "pics", "singe", "fosse"],
    (1, 3): ["momie", "singe", "plafond", "mur", "fosse"],
    (1, 4): ["rocher", "surprise", "pics", "effondre", "fosse"],
    (1, 5): ["ressort", "fragile", "corde", "liane", "serpent"],
    (1, 6): ["pont", "jaguar", "fosse", "pics", "plateformes"],
    (1, 7): ["fleches", "fleche_marche", "feu", "momie", "mur"],
    (1, 8): ["rocher", "fantome", "singe", "pics", "effondre"],
    (1, 9): ["faux_mur", "soleil", "serpent", "surprise", "fosse"],
    (1, 10): ["torche", "serpent", "fosse", "ressort"],
    (1, 11): ["plafond", "stalactites", "jaguar", "effondre", "pics"],
    (1, 12): ["liane2", "chauve", "mur", "ressort", "vide"],
    (1, 13): ["plafond", "stalactites", "feu", "singe", "surprise"],
    (1, 14): ["coule", "fantome", "liane", "serpent", "plateformes"],
    (1, 15): ["inversion", "jaguar", "liane", "pics"],
    (1, 16): ["jaguar", "surprise", "fosse", "pics", "serpent"],
    (1, 17): ["ecraseurs", "momie", "feu2", "surprise", "pics"],
    (1, 18): ["clignote", "sablier", "soleil", "pics", "vide"],
    (2, 1): ["neige", "glissant", "bonhomme", "chevre", "fosse"],
    (2, 2): ["glace", "chevre", "surprise", "neige", "vide"],
    (2, 3): ["pont_corde", "loup", "vide", "neige"],
    (2, 4): ["avalanche", "pics", "neige", "fosse"],
    (2, 5): ["mobile", "brasero", "ressort", "bonhomme"],
    (2, 6): ["stalactites", "yeti", "glace", "fosse"],
    (2, 7): ["crevasse", "chevre", "neige", "bonhomme"],
    (2, 8): ["loup", "ressort", "mur", "neige", "fosse"],
    (2, 9): ["ski", "bonhomme", "neige"],
    (2, 10): ["vent", "bonhomme", "brasero", "vide"],
    (2, 11): ["geyser", "yeti", "fosse", "bonhomme"],
    (2, 12): ["lac", "loup", "neige", "vide"],
    (2, 13): ["aigle", "plateformes", "chevre"],
    (2, 14): ["neige", "chevre", "bonhomme", "glissant", "fosse"],
    (2, 16): ["corde", "vent", "aigle", "chevre"],
    (2, 17): ["plafond", "stalactites", "yeti", "effondre"],
    (2, 18): ["vent_tourne", "loup", "vide", "vent"],
    (2, 19): ["neige", "glace", "pont_corde", "geyser", "lac", "stalactites", "loup", "yeti", "aigle", "crevasse"],
}


def allonger(n):
    """Ajoute 2 ou 3 parties au niveau, faites de ses propres mécaniques, de plus en plus difficiles."""
    import random
    rng = random.Random(n.monde * 1000 + n.num)
    motifs = n.motifs
    cible = n.cible
    n.plat(4)
    debut = n.x
    total = max(1, cible - debut)
    prec, garde, compte = None, 0, {}
    dernier_brasero = n.x
    while n.x < cible and garde < 80:
        garde += 1
        d = min(2, int(3 * (n.x - debut) / total))
        if getattr(n, "doux", False):
            d = 0   # premier niveau du jeu : pas de passage difficile (fosses de 2, pics seuls)
        choix = [m for m in motifs if m != prec and compte.get(m, 0) < (4 if m == motifs[0] else 2)] or [m for m in motifs if m != prec] or motifs
        # la mécanique vedette revient plus souvent
        poids = [3 if m == motifs[0] else 1 for m in choix]
        m = rng.choices(choix, poids)[0]
        if MOTIFS[m](n, d, rng) is False:
            prec = m
            continue
        prec = m
        compte[m] = compte.get(m, 0) + 1
        n.plat(rng.choice((1, 2, 2, 3)))
        if n.opts.get("ski"):
            continue
        # une ligne droite innocente… qui recevra un piège surprise (voir pimenter)
        if rng.random() < 0.55:
            n.plat(rng.choice((8, 9, 10, 11)))
        # entre deux passages : des piliers à sauter, ou au moins une marche à monter ou descendre
        if rng.random() < 0.4 and prec != "sauts":
            _m_sauts(n, d, rng); prec = "sauts"; n.plat(2)
        elif rng.random() < 0.75:
            k = rng.choice((-2, -1, -1, 1, 1, 2))
            if k < 0 and n.y + k >= 7:
                n.monte(-k); n.plat(rng.choice((2, 3, 4)))
            elif k > 0 and n.y + k <= n.h - 2:
                n.descend(k); n.plat(rng.choice((2, 3, 4)))
        if n.opts.get("froid") and n.x - dernier_brasero > 22:
            n.plat(2, objet="f"); dernier_brasero = n.x
    n.plat(3)


# =====================================================================
#  MONDE 1 — L'EMPIRE INCA (20 niveaux, validés dans l'Atlas)
# =====================================================================
DEFIS_MONDE = {3, 6, 9, 12, 18}
FIN_INCA = {
    1: "Archibald, essoufflé : « Pas mal, pour un débutant. Mais l'Œil de Jade m'attend au bout de ce temple ! »",
    2: "Archibald referme une porte derrière lui. « Une porte qui fuit, c'est pratique. Je l'ai dressée moi-même. »",
    3: "Archibald compte ses momies : « Une, deux… Hé ! Il en manque une ! »",
    4: "Archibald caresse son rocher : « Gérard, tu as été parfait. Max a juste été… plus rapide. »",
    5: "Histoire. Archibald déplie le carnet de son grand-père : « L'Œil de Jade a été brisé en cinq fragments, cachés aux quatre coins du monde. Le premier dort au fond de ce temple, sous la patte du Jaguar de pierre. » Il referme le carnet. « Évidemment, je ne t'ai rien dit. »",
    6: "Archibald, vexé : « Mes fausses dalles étaient parfaites ! Tu as dû tricher. »",
    7: "Archibald retire une flèche de son chapeau. « Mes archers sont un peu maladroits, aujourd'hui. »",
    8: "Archibald, de loin : « Gérard a cassé un mur ? Il faudra que je le dédommage. »",
    9: "Archibald soupire : « Trois murs, un seul faux. Tu as choisi le bon. Évidemment. »",
    10: "Histoire. Au fond du puits, une fresque montre un jaguar géant couché sur un éclat de pierre verte. Archibald l'a déjà photographiée. « Le Jaguar de pierre ne dort que d'un œil, Max. Et ce fragment, ce sera le mien. »",
    11: "Archibald époussette sa veste. « Ce temple tombe en ruine. Ce n'est pas moi, je le jure. Enfin, pas tout. »",
    12: "Archibald, suspendu à une liane : « Toi aussi, tu aimes te balancer ? On a au moins ça en commun. »",
    13: "Archibald se cogne au plafond. « Aïe. Bon, d'accord, ce piège-là était bête. »",
    14: "Archibald essore son pantalon. « Mes radeaux coulent. J'aurais dû lire la notice. »",
    15: "Histoire. Archibald regarde son reflet : « Tu sais, Max, avant, on était collègues. Puis j'ai eu une idée géniale : tricher. » Il repart en courant.",
    16: "Archibald tient la porte à bout de bras. « Bon. Elle reste là. Promis. Peut-être. »",
    17: "Archibald s'éloigne en sifflotant. « Les momies te passent le bonjour. Les écraseurs aussi. »",
    18: "Archibald regarde sa montre. « Encore à l'heure ? Tu commences à m'agacer. »",
    19: "Archibald, couvert de sable : « La salle du Jaguar est juste derrière. S'il te plaît, ne le réveille pas trop fort. »",
    20: "Le Jaguar de pierre ronfle comme un volcan. Max tient le premier fragment de l'Œil de Jade : le fragment du Soleil ! Archibald, caché derrière un pilier, applaudit à moitié. « Un sur cinq… Le deuxième est caché dans les neiges de l'Himalaya. Et cette fois, j'arrive le premier ! »",
}


def _cible(n):
    return 150 if n.type == "histoire" else 195 if n.defi else 180


def I(nom, type_, **kw):
    n = Niveau(nom, type_, monde=1, **kw)
    n.defi = n.num in DEFIS_MONDE
    n.motifs = MOTIFS_NIVEAUX.get((1, n.num)); n.cible = _cible(n)
    return n


def trois_murs(n):
    """Fin de niveau : trois couloirs superposés finissent sur un mur ; un seul est faux et mène à la porte."""
    y = n.y
    x0 = n.x
    for i in range(8):
        c = n.colonne()
        for r in range(1, n.h):
            n.put(c, r, "#")
        for base in (y, y - 4, y - 8):
            for r in (base - 2, base - 1, base):
                n.put(c, r, ".")
    for r in range(y - 9, y + 1):
        n.put(x0 + 1, r, "|")
    mur = n.colonne()
    for r in range(1, y + 1):
        n.put(mur, r, "#")
    for r in (y - 10, y - 9, y - 8):
        n.put(mur, r, "F")
    for _ in range(5):
        n.colonne()
    n.put(n.x - 2, y, "D")
    n.porte_x = n.x - 2
    n.astuce("Un seul de ces murs est faux…", x0 + 2, min=1)
    n.astuce("Grimpe à la corde pour essayer les autres étages", x0 + 2, max=0)


def monde_inca():
    NUMERO[0] = 0
    L = []

    # 1 — Le seuil : les bases, puis les lianes et une première salle secrète
    n = I("Le seuil", "exploration", ammo=(6, 0))
    # retours de décembre : le 1-1 était plus dur que les suivants (fosse à 3 pics, sols qui s'effondrent
    # juste après). Il reste une découverte : plus court, sans passage difficile, peu de pièges surprises.
    # 21/12 : encore trop rude. Plus de suite générée (piliers au-dessus du vide), sol plein après la
    # seconde liane, pics toujours sur une seule case, une seule surprise.
    n.doux = True; n.motifs = None
    n.depart(4); n.plat(4); n.astuce("Saute par-dessus les pics", n.x - 3)
    n.pics(1); n.plat(5, objet="t"); n.astuce("Ramasse la dynamite", n.x - 4)
    n.plat(7, ennemi="s"); n.astuce("Saute sur le serpent, ou assomme-le avec ta massue", n.x - 8)
    n.plat(2); n.mur_fissure(3); n.astuce("Pose la dynamite contre le mur fissuré, puis recule", n.x - 4)
    n.plat(5); n.liane(7, 5); n.astuce("Saute sur la liane, puis appuie sur SAUT pour lâcher", n.x - 9)
    n.plat(5); n.salle_secrete("plafond"); n.astuce("Une corde monte dans le plafond…", n.x - 6, max=0)
    n.plat(4, ennemi="s"); n.pics(1); n.plat(4)
    n.liane(7, 5); n.plat(6); n.pics(1); n.plat(5); n.monte(1); n.plat(5, objet="t")
    n.descend(1); n.plat(6, ennemi="s"); n.pics(1); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 2 — Le couloir honnête : le sol cède, la porte s'enfuit deux fois (la seconde vers le haut)
    n = I("Le couloir honnête", "trahison")
    n.depart(4); n.plat(6); e1 = n.x; n.plat(8)
    n.t([["collapse", e1 + 2, n.y + 1, 3, n.h - n.y - 1, 0]], n.Z(e1), max=0, lethal=True)
    n.t([["collapse", e1 + 5, n.y + 1, 2, n.h - n.y - 1, 0]], n.Z(e1 + 3), min=1)
    y0 = n.y; n.plat(4); d1 = n.x - 2; n.plat(3)
    n.plat(4); n.pics_surprise(2, 2); n.plat(5); n.pics(2); n.plat(4)
    n.effondrement(2, 3, 10); n.plat(4); d2 = n.x + 1; n.plat(6)
    n.salle_secrete("bloc_faux")
    n.plat(3); n.corde(6); n.plat(5, ennemi="s"); n.porte(4)
    fx, fy = n.porte_x, n.y
    n.put(fx, fy, "."); n.put(d1, y0, "D")
    n.t([["door", d2, y0], ["hint", "La porte s'enfuit !"]], n.Z(d1 - 5))
    n.t([["door", fx, fy], ["hint", "Elle grimpe, maintenant ?!"]], n.Z(d2 - 5))
    L.append(n.fini())

    # 3 — La salle des gardes (Défi) : momies, singe voleur, bloc qui fait une marche, porte sous un sol fissuré
    n = I("La salle des gardes", "exploration", sol=11, ammo=(6, 1))
    n.depart(3); n.plat(6, ennemi="m"); n.astuce("Les momies : saute-leur dessus ou assomme-les", n.x - 7)
    n.stalactite_marche(); n.plat(6, ennemi="k")
    n.plat(3); n.fosse(2); n.plat(5, ennemi="m")
    n.salle_secrete("bloc_fissure")
    n.plat(4); n.pics(2); n.plat(5, ennemi="m"); n.plat(3, objet="t")
    n.sol_fissure(3, 3); n.plat(5, ennemi="s"); n.porte(4)
    L.append(n.fini())

    # 4 — La course : deux poursuites du rocher, séparées par un drapeau
    n = I("La course", "action", h=22, sol=5)
    n.depart(4); n.plat(6); n.rocher(1, n.y - 3, 1, 1.4, zone=n.Z(6))
    n.descend(2); n.plat(6); n.pics(2); n.plat(4)
    n.descend(2); n.plat(5); n.pics_surprise(2, 2, variante="devant"); n.plat(3)
    n.descend(2); n.effondrement(2, 3, 14); n.plat(5)
    n.fosse(2, "vide"); n.astuce("Le rocher tombe dans le trou : ouf !", n.x - 6, max=0)
    x = n.x; n.plat(14)
    n.rocher(x + 1, n.y - 3, 1, 1.5, zone=n.Z(x + 9))
    n.descend(2); n.plat(5); n.fosse(1, "vide"); n.plat(5, ennemi="s")
    n.descend(2); n.pics(1); n.plat(6); n.descend(2); n.plat(4); n.pics(2); n.plat(5)
    n.fosse(2, "vide"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 5 — Les ressorts (Histoire) : ressorts, ressort piège, ressort fragile, liane, salle sous le sol
    n = I("Les ressorts", "histoire", h=22)
    n.depart(4); n.plat(3); n.astuce("Monte sur le ressort", n.x - 2)
    n.ressort(4); n.plat(5, ennemi="s")
    n.ressort_pique(); n.plat(3); n.fosse(2); n.plat(4)
    n.ressort_fragile(4); n.astuce("Si le ressort casse, prends la corde", n.x - 3, min=1)
    n.plat(4); n.descend(4); n.plat(3); n.liane(8, 5); n.plat(4)
    n.salle_secrete("sol"); n.plat(3); n.pics(2); n.plat(3); n.corde(5); n.plat(2); n.porte(4)
    L.append(n.fini())

    # 6 — Le pont (Défi) : fausses dalles qui changent de place, second pont au-dessus d'un serpent
    n = I("Le pont", "trahison", sol=11)
    n.depart(4)
    x0 = n.pont("####xx####x####")
    n.t([["set", x0 + 4, n.y + 1, 2, 1, "#"], ["set", x0 + 7, n.y + 1, 2, 1, "x"]], min=1)
    n.astuce("Une dalle qui tremble va tomber : ne t'arrête pas dessus", x0 + 1, min=2)
    n.plat(5, ennemi="j"); n.astuce("Un bébé jaguar ! Il bondit quand tu passes devant lui", n.x - 8, max=0)
    y = n.y
    for i, ch in enumerate("##x###xx##x##"):
        c = n.colonne(sol=y + 3)
        n.put(c, y + 1, "#" if ch == "#" else "x")
        if i == 6:
            n.put(c, y + 3, "s")
    c = n.colonne(sol=y + 3); n.put(c, y + 3, "J")
    n.astuce("Tombé en dessous ? Le ressort te remonte", c - 4, min=1)
    n.plat(4); n.salle_secrete("bloc_faux"); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 7 — Les flèches : casser, rebondir, et se servir d'une flèche plantée comme marche
    n = I("Les flèches", "exploration", ammo=(6, 0), arrowRate=100)
    n.depart(3); n.plat(4, objet="t"); n.plat(6, ennemi="m")
    n.fleches(7, 1); n.astuce("Flèche en bois : casse-la d'un coup de massue, ou rebondis dessus !", n.x - 6)
    n.plat(3); n.mur_fissure(); n.plat(4)
    n.fleche_marche(3); n.plat(3); n.tete_feu(7)
    n.plat(4, ennemi="k"); n.fleches(5, 1); n.plat(3); n.salle_secrete("bloc_fissure"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 8 — Le toboggan : longue descente, le rocher casse un mur fissuré, plateformes qui apparaissent
    n = I("Le toboggan", "action", h=22, sol=4)
    n.depart(4); n.plat(8)
    n.t([["boulder", 1, n.y - 3, 1, 1.35, 1], ["shake", 6]], n.Z(7))
    n.descend(2); n.plat(6); n.pics(2); n.plat(5)
    abri = n.colonne(sol=n.y + 1)
    n.astuce("Un mur ! Cache-toi dans le trou et laisse passer le rocher…", abri - 2)
    n.plat(4)
    m = n.colonne()
    for r in range(1, n.y + 1):
        n.put(m, r, "#")
    for r in (n.y - 1, n.y):
        n.put(m, r, "B")
    n.plat(4); n.fosse(2, "vide"); n.plat(4)
    n.fantome(5); n.plat(5, ennemi="k")
    n.descend(2); n.plat(4); n.pics(2); n.plat(3); n.salle_secrete("sol")
    n.descend(2); n.effondrement(2, 3, 14); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 9 — Le faux mur (Défi) : dalles et grille, salle du Soleil, trois murs dont un seul est faux
    n = I("Le faux mur", "trahison")
    n.depart(4); n.plat(4); n.leviers(); n.plat(3)
    n.soleil(20, piliers=(5, 11, 16)); n.plat(3, ennemi="s"); n.salle_secrete("bloc_faux"); n.plat(3)
    n._allonge = True; allonger(n)
    n.passage_defi(); n._defi_fait = True
    trois_murs(n)
    L.append(n.fini())

    # 10 — Le puits (Histoire) : dans le noir, on allume les torches en descendant
    n = I("Le puits", "histoire", h=30, sol=5, ammo=(6, 1), dark=True)
    n.depart(3); n.plat(2, objet="T"); n.astuce("Touche les torches pour les allumer", 3)
    n.plateformes([(2, 3, 2), (2, 3, 2), (1, 3, 2), (2, 4, 2)])
    n.plat(3, objet="T"); n.plateformes([(2, 3, 2), (2, 3, 2)])
    n.plat(4, ennemi="s"); n.plat(2, objet="T"); n.sol_fissure(3, 3); n.plat(3, objet="T")
    n.salle_secrete("sol"); n.plateformes([(2, 3, 2), (2, 3, 1)])
    n.plat(5, ennemi="s"); n.plat(2, objet="T"); n.porte(4)
    L.append(n.fini())

    # 11 — L'éboulement : plafond qui tombe en rythme, jaguar, stalactites, puis tout s'effondre
    n = I("L'éboulement", "action")
    n.depart(3); n.plafond_bas(26, chutes=[(4, 22), (8, 18), (12, 16), (15, 14), (19, 12), (22, 10)])
    n.plat(3); n.plat(5, ennemi="j")
    # pics identiques à chaque essai (retour du 27/12) : après une chute, la variante « mémoire » ne laissait
    # que 0,23 s, ni reculer ni sauter ne marchait. Le compteur avance quand même : les autres niveaux ne changent pas.
    n.stalactites(10, 3, "normal"); VARIANTES["stal"] += 1; n.plat(4)
    n.salle_secrete("plafond"); n.plat(3)
    x = n.fuite_effondrement(21)
    for tr in n.trig:
        if tr.get("zone") and tr["act"][0][0] == "collapse" and tr["act"][0][1] >= x:
            tr["lethal"] = True
    n.plat(3); n.porte(4)
    L.append(n.fini())

    # 12 — Le puits de mine (Défi) : chauves-souris, murs fissurés, lianes au-dessus du vide
    n = I("Le puits de mine", "exploration", ammo=(5, 0))
    n.depart(4); n.plat(8, ennemi="b"); n.monte(2); n.plat(6, ennemi="b"); n.fosse(2, "vide")
    n.plat(5, objet="t"); n.mur_fissure(); n.plat(6, ennemi="m")
    n.plat(2); n.liane(8, 5); n.plat(2); n.liane(8, 5, ph=1.6); n.plat(4, ennemi="b")
    n.ressort(4); n.plat(4); n.salle_secrete("bloc_faux"); n.plat(3, ennemi="b")
    n.stalactite_marche(); n.plat(2); n.porte(4)
    L.append(n.fini())

    # 13 — Le plafond bas : couloirs bas et salles hautes, pics du plafond au saut, tête de jaguar
    n = I("Le plafond bas", "trahison")
    n.depart(3); x = n.plafond_bas(6, hauteur=4); n.pics(1)
    n.t([["spikes", x + 7, n.y - 3, 4, 1, "v"]], [x + 4, 1, 3, n.h - 2], air=True)
    n.plat(6); n.plafond_bas(6, hauteur=4); n.pics(2)
    n.tete_feu(7); n.plat(6, ennemi="k")
    n.plafond_bas(8, hauteur=4, pics_plafond=(2, 3, 6)); n.pics_surprise(1, 2)
    n.plat(5); n.stalactites(10, 3); n.plat(3); n.salle_secrete("plafond"); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 14 — Le gué : plateformes fantômes, radeaux qui coulent, singe, liane
    n = I("Le gué", "exploration", ammo=(6, 0))
    n.depart(4); n.plateformes([(2, 3, 0), (3, 3, 0), (2, 2, -1), (3, 4, 1)], fond="vide")
    n.plat(6, ennemi="s"); n.fantome(5); n.plat(3)
    n.coule(((2, 2), (2, 2), (3, 2), (2, 2))); n.plat(5, ennemi="k"); n.liane(8, 5); n.plat(3)
    n.coule(((2, 1), (2, 1), (2, 1), (2, 2))); n.plat(3); n.salle_secrete("bloc_faux")
    n.plat(4, ennemi="s"); n.plat(2); n.corde(5); n.porte(4)
    L.append(n.fini())

    # 15 — Le miroir (Histoire) : les commandes s'inversent ; une fois sur deux, un pictogramme prévient
    n = I("Le miroir", "histoire", decor="pillars")
    n.depart(4); n.plat(4); x = n.x; n.plat(3); n.pics(2)
    n.t([["invert", 200], ["hint", "⇄ Commandes inversées !"]], n.Z(x))
    n.plat(5); x = n.x; n.plat(2); n.pics(2); n.plat(3)
    n.t([["invert", 150]], n.Z(x), max=0)
    n.t([["invert", 150], ["hint", "⇄ Encore inversé !"]], n.Z(x), min=1)
    n.plat(4, ennemi="j"); x = n.x; n.plat(3); n.fosse(2, "vide"); n.plat(3)
    n.t([["invert", 180], ["hint", "⇄ Inversé !"]], n.Z(x))
    n.plat(4); x = n.x; n.plat(2); n.liane(7, 5); n.plat(3)
    n.t([["invert", 220]], n.Z(x), max=0)
    n.t([["invert", 220], ["hint", "⇄ Inversé, même sur la liane !"]], n.Z(x), min=1)
    n.plat(3); n.salle_secrete("bloc_fissure"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 16 — Archibald s'amuse : la porte change quatre fois de place, il faut la suivre
    n = I("Archibald s'amuse", "trahison")
    n.depart(4); n.plat(6); x1 = n.x; n.plat(4); n.pics(2); n.plat(6, ennemi="j"); x2 = n.x
    n.plat(5); n.fosse(2, "vide"); n.plat(4); x3 = n.x; n.plat(5)
    y0 = n.y
    n.plat(3); n.ressort(4); n.plat(6); x4 = n.x; y4 = n.y; n.plat(4); n.pics_surprise(2, 2); n.plat(4)
    n.descend(4); n.plat(5, ennemi="s"); n.salle_secrete("bloc_faux"); n.plat(3); n.porte(4)
    fx, fy = n.porte_x, n.y
    n.put(fx, fy, "."); n.put(x3 + 2, y0, "D")
    t1 = len(n.trig); n.t([["door", 3, y0], ["hint", "La porte est retournée au départ !"]], n.Z(x3 - 2))
    t2 = len(n.trig); n.t([["door", x2 + 1, y0]], n.Z(5), after=t1)
    t3 = len(n.trig); n.t([["door", x4 + 2, y4]], n.Z(x2 - 1), after=t2)
    n.t([["door", fx, fy], ["hint", "Elle file tout au bout…"]], n.Z(x4 - 1), after=t3)
    n.t([["spikes", x1 + 1, y0, 1, 1]], n.Z(x1 - 1), max=0)
    L.append(n.fini())

    # 17 — Les ossements : écraseurs, momies, têtes de jaguar face à face
    n = I("Les ossements", "action", ammo=(6, 1))
    n.depart(4); n.plat(6, ennemi="m"); n.pics_surprise(2, 2); n.plat(3); n.ecraseurs(10, 2); n.plat(5, ennemi="m")
    n.tete_feu_plafond(8); n.plat(3); n.ressort(4); n.plat(4, ennemi="m")
    n.ecraseurs(12, 3); n.plat(3); n.salle_secrete("bloc_fissure"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 18 — La mèche (Défi) : compte à rebours, sabliers qui redonnent du temps, salle du Soleil
    n = I("La mèche", "action")
    n.depart(3); n.minuterie(1.6)
    n.plat(3); n.sprint(); n.plat(3, objet="w"); n.astuce("Sablier : +10 secondes !", n.x - 4, max=0)
    n.clignote(6); n.plat(3); n.pics(2); n.plat(3, objet="w")
    n.soleil(16, piliers=(4, 9, 13)); n.plat(3); n.fosse(3, "vide"); n.plat(3, objet="w")
    n.corde(5); n.plat(3); n.pics(1); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 19 — Le sablier (grande épreuve) : le sable monte, on grimpe par ressorts, cordes et liane
    n = I("Le sablier", "action", h=50, sol=48)
    n.motifs = None
    n.depart(4); n.crue("sable", 0.22, colle=5)   # retour du testeur : trop tranquille ; le sable colle aux talons de Max
    grimpe(n, 3, ressorts=(1,), ennemis=(0,)); n.plat(2, ennemi="j"); n.corde(5); n.plat(3, ennemi="b")
    n.liane(7, 4); n.plat(3); grimpe(n, 2, ressorts=(1,), ennemis=(1,)); n.plat(2, ennemi="j"); n.corde(5); n.plat(3)
    n.liane(7, 4); n.plat(3); grimpe(n, 2, ressorts=(0,)); n.salle_secrete("bloc_faux")
    n.plat(2); n.ressort_fragile(4); n.plat(3, ennemi="b"); n.corde(5); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 20 — Le Jaguar de pierre : le boss (on l'assomme, on ne le tue pas)
    L.append(boss_jaguar())

    for i, lv in enumerate(L):
        lv["fin"] = FIN_INCA[i + 1]
    return L


def boss_jaguar():
    NUMERO[0] += 1
    W, h, y = 44, 17, 15
    rows = [["#"] * W for _ in range(h)]
    for r in range(1, y + 1):
        for x in range(1, W - 1):
            rows[r][x] = "."
    rows[y][3] = "P"
    rows[y][W - 4] = "D"
    lv = {"name": "Le Jaguar de pierre", "type": "histoire", "ammo": [6, 0], "map": ["".join(r) for r in rows],
          "triggers": [], "nouveau": ["boss_jaguar"],
          "vines": [[4, 8, 5, 0.45, 0], [22, 8, 5, 0.45, 2.1], [39, 8, 5, 0.45, 4.2]],
          "boss": "jaguar", "doorHidden": True, "decor": "pillars", "monde": 1, "_tnt": 0}
    return lv




# =====================================================================
#  MONDE 3 — LES ABYSSES : 3 niveaux d'essai (nage, oxygène, bulles)
# =====================================================================
class Mer:
    """Niveau dessiné sur une grille : on pose le sol, des rochers, des grottes, puis les objets.
    Tout ce qui est sous la ligne `eau` est sous l'eau."""
    def __init__(self, nom, type_, largeur, h=22, eau=8):
        self.nom, self.type, self.W, self.h, self.eau = nom, type_, largeur, h, eau
        self.g = [["." for _ in range(largeur)] for _ in range(h)]
        for x in range(largeur):
            self.g[0][x] = "#"; self.g[h - 1][x] = "#"
        for y in range(h):
            self.g[y][0] = "#"; self.g[y][largeur - 1] = "#"
        self.trig, self.secrets, self.winds = [], [], []
        self.tnt = 0

    def sol(self, x0, x1, haut, ch="#"):
        """Sol plein de la colonne x0 à x1 (exclu), à partir de la ligne `haut`."""
        for x in range(x0, x1):
            for y in range(haut, self.h):
                self.g[y][x] = ch

    def bloc(self, x0, y0, w, h, ch="#"):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                self.g[y][x] = ch

    def vide(self, x0, y0, w, h):
        self.bloc(x0, y0, w, h, ".")

    def put(self, x, y, ch):
        self.g[y][x] = ch

    def astuce(self, texte, x, **kw):
        self.trig.append(dict({"zone": [x, 1, 1, self.h - 2], "act": [["hint", texte]]}, **kw))

    def fini(self, **opts):
        d = {"name": self.nom, "type": self.type, "ammo": opts.pop("ammo", [6, 0]), "map": ["".join(r) for r in self.g],
             "triggers": self.trig, "eau": self.eau, "palette": "abysses", "monde": 3, "essai": True, "_tnt": self.tnt}
        if self.secrets:
            d["secrets"] = self.secrets
        if self.winds:
            d["winds"] = self.winds
        d.update(opts)
        return d


FIN_ABYSSES = {
    1: "Archibald, en maillot rayé : « L'eau est bonne, hein ? J'ai oublié de te dire qu'il faut respirer. »",
    2: "Archibald essore sa moustache : « Les anguilles, ce n'est pas moi. Les courants non plus. Enfin, presque. »",
    3: "Histoire. Dans la cabine du capitaine, Max trouve le journal de bord : « Le grand-père d'Archibald cherchait déjà l'Œil de Jade. Il a coulé avec. » Archibald, tout bas : « …Ne le dis à personne. »",
}


def abysses_essai():
    L = []
    # 1 — La plongée : apprendre à nager, respirer, sortir de l'eau ; grotte avec une poche d'air
    m = Mer("La plongée", "exploration", 96)
    m.sol(1, 11, 7); m.put(3, 6, "P")
    m.astuce("Saute dans l'eau ! SAUT = une brasse. Surveille ta réserve d'AIR", 8, max=0)
    m.sol(11, 31, 18); m.put(16, 17, "^"); m.put(17, 17, "^"); m.put(22, 17, "r")
    m.sol(24, 27, 15); m.put(25, 14, "a"); m.put(13, 14, "a"); m.put(20, 12, "a")
    m.sol(31, 38, 7); m.astuce("Près de la surface, SAUT te fait sortir de l'eau", 30, max=0)
    m.sol(38, 59, 18); m.bloc(40, 1, 19, 10)          # toit de la grotte, sous l'eau
    m.vide(47, 5, 4, 6)                                  # poche d'air dans le plafond
    m.put(48, 6, "a"); m.put(49, 6, "a")
    m.astuce("Une grotte ! Remonte respirer dans la poche d'air au plafond", 39, max=0)
    m.put(44, 17, "^"); m.put(52, 17, "^"); m.put(53, 17, "^")
    m.put(56, 17, "u"); m.astuce("Les colonnes de bulles redonnent de l'air et font monter", 54, max=0)
    m.sol(59, 73, 18); m.put(63, 12, "e"); m.put(68, 10, "e"); m.put(70, 17, "u")
    m.astuce("Méduse : passe quand elle n'est pas chargée (ou assomme-la)", 58, max=0)
    m.put(61, 17, "^"); m.put(65, 17, "r")
    m.sol(73, 79, 13); m.sol(79, 95, 7); m.put(92, 6, "D")
    L.append(m.fini())

    # 2 — Le récif : îles et plongées en alternance, anguilles, courant, mur fissuré, grotte secrète
    m = Mer("Le récif", "exploration", 112)
    m.sol(1, 9, 7); m.put(3, 6, "P")
    m.sol(9, 25, 16); m.sol(14, 17, 11); m.put(14, 10, "^"); m.put(15, 10, "^"); m.put(13, 13, "l")
    m.put(20, 15, "r"); m.put(11, 15, "a"); m.put(22, 12, "a")
    m.astuce("Attention aux trous dans le rocher : il y a des anguilles", 10, max=0)
    m.sol(25, 31, 7); m.put(28, 6, "t"); m.put(27, 6, "a")
    m.sol(31, 51, 19); m.winds.append([31, 50, -0.35]); m.put(40, 18, "u"); m.put(36, 13, "e"); m.put(45, 11, "e")
    m.put(34, 18, "^"); m.put(46, 18, "^"); m.put(47, 18, "^")
    m.astuce("Un courant te pousse en arrière : nage fort !", 30, max=0)
    m.sol(51, 57, 7); m.put(54, 6, "r")
    m.sol(57, 85, 18); m.bloc(60, 8, 2, 7); m.put(62, 12, "l"); m.bloc(68, 12, 3, 6); m.put(67, 15, "l")
    m.put(64, 17, "^"); m.put(65, 17, "^"); m.put(74, 17, "r"); m.put(72, 10, "e"); m.put(80, 17, "u")
    m.bloc(78, 8, 1, 10, "B"); m.tnt += 1
    m.astuce("Un mur fissuré sous l'eau : pose la dynamite et recule !", 74, max=0)
    m.sol(85, 91, 20); m.put(87, 19, "u")
    m.sol(91, 111, 7); m.put(106, 6, "D")
    # grotte secrète sous la plage, derrière un faux mur
    m.bloc(91, 11, 4, 2, "F"); m.vide(95, 10, 5, 4)
    m.put(95, 13, "$"); m.put(96, 13, "a"); m.put(97, 13, "a"); m.put(98, 13, "a")
    m.secrets.append([95, 10, 5, 4])
    L.append(m.fini(ammo=[6, 1]))

    # 3 — L'épave : le bateau englouti, la cabine pleine d'air, la cale, le trésor du capitaine
    m = Mer("L'épave", "histoire", 100, h=24, eau=6)
    m.sol(1, 9, 5); m.put(3, 4, "P")
    m.sol(9, 100, 22)
    # coque : fond, murs, pont avec écoutilles
    m.bloc(20, 18, 61, 4); m.bloc(20, 9, 1, 10); m.bloc(80, 9, 1, 10)
    m.bloc(20, 9, 61, 1)
    for hx in (30, 31, 52, 53, 70, 71):
        m.put(hx, 9, ".")
    # cloisons de la cale
    m.bloc(40, 10, 1, 5); m.bloc(60, 10, 1, 8, "B"); m.tnt += 1; m.put(56, 17, "t")
    # cabine sur le pont (une poche d'air)
    m.bloc(44, 2, 13, 1); m.bloc(44, 2, 1, 5); m.bloc(56, 2, 1, 7)
    m.put(50, 4, "a"); m.put(52, 4, "a")
    # cabine du capitaine (secrète) derrière un faux mur
    m.bloc(75, 10, 1, 3, "F"); m.vide(76, 10, 4, 3); m.put(78, 12, "$"); m.put(77, 12, "a"); m.put(76, 12, "a")
    m.secrets.append([76, 10, 4, 3])
    # habitants
    m.put(26, 17, "r"); m.put(48, 17, "r"); m.put(41, 12, "l")
    m.put(14, 12, "e"); m.put(86, 12, "e"); m.put(65, 13, "e")
    m.put(35, 17, "u"); m.put(66, 17, "u"); m.put(12, 21, "u")
    m.put(24, 17, "^"); m.put(46, 17, "^"); m.put(73, 17, "^")
    m.put(33, 15, "a"); m.put(63, 11, "a"); m.put(68, 16, "a")
    m.astuce("Entre dans l'épave par l'écoutille du pont", 12, max=0)
    m.astuce("La cabine sur le pont est pleine d'air !", 42, max=0)
    # sortie
    m.sol(88, 99, 5); m.put(96, 4, "D")
    L.append(m.fini(ammo=[6, 1], decor="abysses"))

    for i, lv in enumerate(L):
        lv["fin"] = FIN_ABYSSES[i + 1]
    return L




# =====================================================================
#  MONDE 3 — LES ABYSSES (20 niveaux) : on alterne la surface (îles, radeaux) et la plongée
# =====================================================================
EAU, FOND = 7, 18
ECART_AIR = 18   # en plongée : colonnes au plus entre deux sources d'air, au début d'un niveau (moins ensuite)


class Ocean:
    """Niveau sous-marin construit colonne par colonne. Lignes >= eau : sous l'eau."""
    def __init__(self, nom, type_, num, h=22, eau=EAU, fond=FOND, ammo=(6, 1), plongee=True, **opts):
        self.nom, self.type, self.num, self.h, self.eau, self.fond = nom, type_, num, h, eau, fond
        # plongée : un plafond de roche juste au-dessus de l'eau ; on ne respire qu'aux bulles et aux poches d'air
        # (retour de test : en restant à la surface, il suffisait d'avancer)
        self.plongee = plongee
        self.ammo, self.opts = list(ammo), opts
        self.defi = num in DEFIS_MONDE
        self.cols, self.trig, self.winds, self.sas, self.tourb, self.secrets = [], [], [], [], [], []
        self.lanterne = False
        self.cols.append(["#"] * h)

    @property
    def x(self):
        return len(self.cols)

    def col(self, fond, plafond=0):
        c = ["."] * self.h
        for r in range(0, plafond + 1):
            c[r] = "#"
        for r in range(fond, self.h):
            c[r] = "#"
        self.cols.append(c)
        return len(self.cols) - 1

    def put(self, x, y, ch):
        self.cols[x][y] = ch

    def Z(self, x):
        return [x, 1, 1, self.h - 2]

    def t(self, act, zone=None, **kw):
        tr = {"act": act}
        if zone is not None:
            tr["zone"] = zone
        tr.update(kw)
        self.trig.append(tr)

    def astuce(self, texte, x, **kw):
        self.t([["hint", texte]], self.Z(x), **kw)

    # ---------- segments de base ----------
    def ile(self, n, ennemi=None, objet=None, relief=None):
        """Île au-dessus de l'eau ; relief = hauteurs (0, 1 ou 2 cases de plus) colonne par colonne."""
        x0 = self.x
        for k in range(n):
            self.col(self.eau - 1 - (relief[k] if relief else 0))
        if ennemi:
            self.put(x0 + n // 2, self.eau - 2, ennemi)
        if objet:
            self.put(x0 + max(0, n // 2 - 1), self.eau - 2, objet)
        return x0

    def mer(self, n, fond=None, plafond=None):
        if plafond is None:
            plafond = self.eau - 1 if self.plongee else 0
        x0 = self.x
        for _ in range(n):
            self.col(fond or self.fond, plafond)
        return x0

    def poche(self, n=3):
        """Poche d'air : la roche s'ouvre, Max peut remonter respirer."""
        return self.mer(n, plafond=0)

    def bulles(self, n=4):
        """Quelques colonnes d'eau sous la roche, avec une colonne de bulles pour respirer."""
        x0 = self.mer(n)
        self.put(x0 + n // 2, self.fond - 1, "u")
        return x0

    def refuge(self):
        """Île refuge au milieu du niveau (le drapeau y est planté), entre deux poches d'air."""
        self.poche(2); self.ile(6); self.poche(2)

    def dernier_air(self):
        """Dernière colonne où l'on peut respirer : bulles, eau à l'air libre, ou terre ferme."""
        for x in range(len(self.cols) - 1, -1, -1):
            c = self.cols[x]
            if self.respire(c):
                return x
        return 0

    def depart(self):
        x0 = self.ile(5)
        self.put(x0 + 1, self.eau - 2, "P")
        if self.plongee:
            self.poche(3)   # on plonge ici

    def porte(self):
        if self.plongee:
            self.poche(3)   # on remonte ici
        x0 = self.ile(6)
        self.put(x0 + 4, self.eau - 2, "D")

    def milieu(self):
        return (self.eau + self.fond) // 2

    def respire(self, c):
        """Colonne où Max respire : bulles, eau ouverte sur le ciel, ou île (terre ferme sous le ciel)."""
        return "u" in c or c[self.eau - 1] == "." or (c[self.eau - 1] == "#" and c[self.eau - 2] == ".")

    def bulles_manquantes(self, ecart=16):
        """En plongée : jamais plus de `ecart` colonnes sans air. Sinon, une colonne de bulles monte du fond."""
        def degagee(c):
            """Colonne d'eau libre de la roche jusqu'au fond : renvoie la case du fond, sinon None."""
            for y in range(self.eau, self.h - 1):
                if c[y] != ".":
                    return None
                if c[y + 1] == "#":
                    return y if y - self.eau >= 3 else None
            return None
        dernier = 0
        for x in range(1, len(self.cols)):
            c = self.cols[x]
            if self.respire(c):
                dernier = x
            elif x - dernier > ecart:
                y = degagee(c)
                if y is not None:
                    c[y] = "u"; dernier = x

    def fini(self):
        if self.plongee:
            self.bulles_manquantes()
        self.cols.append(["#"] * self.h)
        rows = ["".join(c[y] for c in self.cols) for y in range(self.h)]
        d = {"name": self.nom, "type": self.type, "ammo": self.ammo, "map": rows, "triggers": self.trig, "eau": self.eau,
             "palette": "abysses", "decor": "abysses", "monde": 3, "_tnt": 0}
        if self.defi:
            d["defi"] = True
        if self.plongee:
            d["_plongee"] = True
        for k, v in (("winds", self.winds), ("sas", self.sas), ("tourbillons", self.tourb), ("secrets", self.secrets)):
            if v:
                d[k] = v
        if self.lanterne:
            d["dark"] = True
            d["lanterne"] = self._chemin_lanterne(rows)
        d.update(self.opts)
        return d

    def _chemin_lanterne(self, rows):
        """Points du poisson-lanterne : une case d'eau libre toutes les 7 colonnes, au plus près du milieu."""
        pts, W = [], len(rows[0])
        for x in range(4, W - 3, 7):
            libres = [y for y in range(1, self.h - 1) if rows[y][x] in ".Q" and rows[y - 1][x] in ".Q" and rows[y + 1][x] in ".Q"]
            if libres:
                cible = self.milieu() if any(y >= self.eau for y in libres) else self.eau - 3
                pts.append([x, min(libres, key=lambda y: abs(y - cible))])
        return pts


def _o_rocher(o, x, haut, corail=True):
    """Rocher qui monte du fond jusqu'à la ligne `haut`, coiffé de corail urticant."""
    for y in range(haut, o.fond):
        o.put(x, y, "#")
    if corail:
        o.put(x, haut - 1, "^")


def _o_coraux(o, d, r):
    x0 = o.mer(10 + 2 * d)
    for k in range(2, 10 + 2 * d, 3):
        if r.random() < 0.6:
            o.put(x0 + k, o.fond - 1, "^")
    for k in r.sample(range(3, 9 + 2 * d), 1 + d // 2 + 1):
        _o_rocher(o, x0 + k, o.fond - r.choice((3, 4, 5, 6)))
    o.put(x0 + 1, o.milieu(), "a")


def _o_iles(o, d, r):
    if o.plongee:
        return _o_coraux(o, d, r)   # sous la roche, pas d'îles : un récif à la place
    for k in range(3 + d):
        o.mer(r.choice((2, 3, 3)), fond=o.fond)
        if r.random() < 0.35:
            x = o.mer(2)
            o.put(x, o.eau - 1, "n"); o.put(x + 1, o.eau - 1, "n")   # radeau qui coule
        else:
            o.ile(r.choice((2, 3)), ennemi="r" if r.random() < 0.25 else None)
    if r.random() < 0.5:
        o.put(o.x - 4, o.fond - 1, "^")


def _o_grotte(o, d, r):
    n = 12 + 3 * d
    o.mer(3)   # entrée à l'air libre
    x0 = o.mer(n, plafond=o.eau + 1)
    for k in range(3, n, 9):
        o.put(x0 + k, o.fond - 1, "u")
    for k in range(5, n - 2, 6):
        if r.random() < 0.5:
            o.put(x0 + k, o.fond - 1, "^")
    if d:
        o.put(x0 + n // 2, o.eau + 4, r.choice("eh"))
    o.mer(3)   # sortie à l'air libre (une île collée à la grotte la boucherait)


def _o_meduses(o, d, r):
    n = 11 + 2 * d
    x0 = o.mer(n)
    for k in range(2, n - 1, 4 - (d > 1)):
        o.put(x0 + k, r.randint(o.eau + 1, o.fond - 4), "e")
    o.put(x0 + n - 2, o.fond - 1, "u")


def _o_anguilles(o, d, r):
    x0 = o.mer(13 + 2 * d)
    for k in (3, 8) + ((12,) if d else ()):
        haut = o.fond - r.choice((4, 5, 6))
        for y in range(haut, o.fond):
            o.put(x0 + k, y, "#"); o.put(x0 + k + 1, y, "#")
        o.put(x0 + k - 1, r.randint(haut, o.fond - 2), "l")
        o.put(x0 + k, haut - 1, "^")


def _o_crabes(o, d, r):
    n = 10 + 2 * d
    x0 = o.mer(n, fond=o.fond)
    for k in range(3, n - 1, 4):
        o.put(x0 + k, o.fond - 1, "r")
    o.put(x0 + 1, o.fond - 1, "^")
    if d:
        o.put(x0 + n - 2, o.fond - 1, "^")


def _o_courant(o, d, r):
    n = 12 + 2 * d
    x0 = o.mer(n)
    for k in range(2, n, 4):
        o.put(x0 + k, o.fond - 1, "^")
    _o_rocher(o, x0 + n // 2, o.fond - 4)
    o.winds.append([x0, x0 + n - 1, r.choice((-1, 1)) * (0.3 + 0.07 * d)])


def _o_globes(o, d, r):
    n = 12 + 2 * d
    x0 = o.mer(n)
    for k in range(3, n - 1, 5):
        o.put(x0 + k, r.randint(o.eau + 2, o.fond - 3), "h")
        o.put(x0 + k + 1, o.fond - 1, "^"); o.put(x0 + k - 1, o.fond - 1, "^")


def _o_mine_mur(o, d, r):
    x0 = o.mer(8)
    ym = o.milieu()
    o.put(x0 + 2, ym, "M")
    x = o.col(o.fond)
    for y in range(1, o.fond):
        o.put(x, y, "B")
    o.mer(3)
    o.put(x - 7, o.fond - 1, "^")


def _o_mines(o, d, r):
    n = 12 + 2 * d
    x0 = o.mer(n)
    for k in range(2, n - 1, 3):
        o.put(x0 + k, r.randint(o.eau + 1, o.fond - 2), "M")


def _o_algues(o, d, r):
    n = 12 + 2 * d
    x0 = o.mer(n)
    for k in range(n):
        for y in range(o.fond - r.choice((2, 3, 4)), o.fond):
            o.put(x0 + k, y, "Q")
    for k in range(3, n, 5):
        o.put(x0 + k, o.fond - 1, r.choice("r^"))
    if d:
        o.put(x0 + n - 3, o.fond - 3, "e")


def _o_tourbillon(o, d, r):
    n = 13
    x0 = o.mer(n)
    o.tourb.append([x0 + 6, o.milieu(), 2.6 + 0.3 * d])
    for k in (1, 2, 10, 11):
        o.put(x0 + k, o.fond - 1, "^")


def _o_sas(o, d, r):
    o.mer(3)
    x = o.col(o.fond)
    gy = r.randint(o.eau + 2, o.fond - 4)
    for y in range(1, o.fond):
        o.put(x, y, "." if gy <= y < gy + 3 else "#")
    o.sas.append([x, gy, 3, r.choice((220, 240, 260)) - 20 * d, r.randint(0, 200)])
    o.mer(4)


def _o_coffres(o, d, r):
    n = 11
    x0 = o.mer(n)
    for k in (3, 7):
        o.put(x0 + k, o.fond - 1, "X")
    o.put(x0 + 5, o.fond - 1, "a"); o.put(x0 + 9, o.fond - 1, "a")


def _o_torpilles(o, d, r):
    n = 14 + 2 * d
    x0 = o.mer(n)
    for k in range(3, n - 1, 5 - (d > 1)):
        o.put(x0 + k, o.fond - 1, "K")


def _o_requin(o, d, r):
    x0 = o.mer(3)
    o.put(x0 + 1, o.milieu(), "Z")
    n = 18 + 2 * d
    x1 = o.mer(n)
    for a in (3, 11) + ((16,) if d else ()):   # petites grottes : le requin est trop gros pour y entrer
        for k in range(4):
            o.put(x1 + a + k, o.fond - 2, "#")
            o.put(x1 + a + k, o.fond - 3, "^" if k in (1, 2) and d > 1 else ".")
    for k in (8, 9):
        o.put(x1 + k, o.fond - 1, "^")


def _o_epave(o, d, r):
    """Une coque de bateau posée au fond : on entre par une écoutille, la cabine du pont est pleine d'air."""
    n = 26
    x0 = o.mer(n)
    pont = o.eau + 1
    for k in range(1, n - 1):
        o.put(x0 + k, pont, "#")
        o.put(x0 + k, o.fond - 1, "#")
    for y in range(pont, o.fond):
        o.put(x0 + 1, y, "#"); o.put(x0 + n - 2, y, "#")
    for k in (4, 5, 18, 19):
        o.put(x0 + k, pont, ".")
    for y in range(pont + 1, o.fond - 3):
        o.put(x0 + 12, y, "#")
    o.put(x0 + 9, o.fond - 2, "u"); o.put(x0 + 15, o.fond - 2, "r"); o.put(x0 + 21, o.fond - 2, "X")
    o.put(x0 + 7, o.fond - 2, "a"); o.put(x0 + 16, o.fond - 2, "a")
    # sortie par le flanc
    for y in range(o.fond - 4, o.fond - 1):
        o.put(x0 + n - 2, y, ".")


def _o_stalactite(o, x, bas):
    """Rocher qui pend de la roche jusqu'à la ligne `bas`, hérissé d'oursins au bout."""
    for y in range(o.eau, bas):
        o.put(x, y, "#")
    o.put(x, bas, "v")


def _o_mur_mines(o, d, r):
    """Rideaux de mines en travers de l'eau : un seul passage, à une hauteur différente à chaque rideau."""
    o.mer(3)
    for k in range(2 + d):
        x = o.mer(1)
        haut, bas = o.eau, o.fond - 1
        trou = r.randint(haut + 1, bas - 3)
        for y in range(haut, bas + 1, 2):
            if not (trou - 1 <= y <= trou + 3):
                o.put(x, y, "M")
        o.mer(4 if d < 2 else 3)


def _o_chicanes(o, d, r):
    """Chicanes : un rocher à oursins pend de la roche, puis un rocher de corail monte du fond, etc."""
    o.mer(2)
    for k in range(3 + d):
        x = o.mer(2)
        prof = min(r.choice((4, 5, 6)), o.fond - o.eau - 5)
        for j in range(2):
            if k % 2 == 0:
                _o_stalactite(o, x + j, o.eau + prof)
            else:
                _o_rocher(o, x + j, o.fond - prof)
        o.mer(2 + (d < 2))


def _o_eboulement(o, d, r):
    """La roche s'effrite au-dessus de Max : des blocs tremblent, puis tombent au fond."""
    n = 12 + 2 * d
    x0 = o.mer(n)
    for k in range(3, n - 1, 3):
        o.t([["fall", x0 + k, o.eau - 1, 1, 1, 14 + (k * 7) % 12], ["shake", 2]], o.Z(x0 + k - 2))
    o.astuce("La roche s'effrite… regarde au-dessus de toi !", x0 - 2, max=0)


MOTIFS_MER = {"mur_mines": _o_mur_mines, "chicanes": _o_chicanes, "eboulement": _o_eboulement,
              "coraux": _o_coraux, "iles": _o_iles, "grotte": _o_grotte, "meduses": _o_meduses, "anguilles": _o_anguilles,
              "crabes": _o_crabes, "courant": _o_courant, "globes": _o_globes, "mine_mur": _o_mine_mur, "mines": _o_mines,
              "algues": _o_algues, "tourbillon": _o_tourbillon, "sas": _o_sas, "coffres": _o_coffres,
              "torpilles": _o_torpilles, "requin": _o_requin, "epave": _o_epave}


def _air_si_besoin(o, r, d):
    """En plongée : une source d'air (le plus souvent des bulles, parfois une poche d'air) quand la dernière est loin."""
    if o.x - o.dernier_air() > ECART_AIR - 4 * d:
        o.mer(r.choice((2, 3)))
        if r.random() < 0.25:
            o.poche(3)
        else:
            o.bulles(r.choice((3, 4)))


def remplir_mer(o, motifs, cible, d0=0, dabord=None):
    """Enchaîne les passages du niveau jusqu'à sa longueur ; entre deux, une île ou une ligne droite piégée."""
    import random
    r = random.Random(3000 + o.num)
    debut = o.x
    base = o.fond
    prec, compte, garde = None, {}, 0
    refuge_fait = False
    while o.x < cible and garde < 80:
        garde += 1
        d = min(2, d0 + int(3 * (o.x - debut) / max(1, cible - debut)))
        choix = [m for m in motifs if m != prec and compte.get(m, 0) < (4 if m == motifs[0] else 2)] or [m for m in motifs if m != prec]
        m = r.choices(choix, [3 if c == motifs[0] else 1 for c in choix])[0]
        if dabord and garde == 1:
            m = dabord   # passage imposé en premier (ex. 3-2 : le premier mur de mine, juste après la fiche « Nouveauté »)
        if o.plongee:
            # sous la roche : une source d'air de loin en loin, à aller chercher (bulles, parfois une poche d'air)
            if not refuge_fait and o.x > cible * 0.55:   # le drapeau se plante entre 42 % et 62 % de la largeur finale
                o.refuge(); refuge_fait = True
            else:
                _air_si_besoin(o, r, d)
        MOTIFS_MER[m](o, d, r)
        prec = m; compte[m] = compte.get(m, 0) + 1
        # respirer : une île de temps en temps (la surface et la plongée alternent)
        # le fond change de profondeur d'un passage à l'autre
        o.fond = base - r.choice((0, 0, 1, 2, 3))
        tirage = r.random()
        if o.plongee:
            _air_si_besoin(o, r, d)
            if tirage >= 0.6:
                o.mer(r.choice((8, 9)))   # un peu d'eau libre sous la roche… qui recevra une surprise
            continue
        if tirage < 0.6:
            n = r.choice((3, 9, 10, 11))
            relief = None
            if n >= 9 and r.random() < 0.6:
                a = r.randint(2, 4); b = r.randint(a + 2, n - 2)
                hh = r.choice((1, 2))
                relief = [hh if a <= k < b else 0 for k in range(n)]
            o.ile(n, ennemi="r" if r.random() < 0.2 else None, relief=relief)
        if tirage >= 0.35:
            o.mer(r.choice((10, 11, 12)))   # eau libre… qui recevra une surprise
    o.fond = base


# ---------- pièges surprises des abysses ----------
def _pm_requin(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "Z", max(2, x - 9), (eau + fond) // 2], ["hint", "Un requin !"]]}]
def _pm_meduse(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "e", x + 4, eau + 1]]}]
def _pm_courant(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["courant", x - 6, x + 9, r.choice((-0.5, 0.5)), 150]]}]
def _pm_coraux(lv, x, y, H, r, eau, fond):
    fs = y   # profondeur du fond colonne par colonne
    return [{"zone": [x, 1, 1, H - 2], "act": [["spikes", x + k, fs[k] - 1, 1, 1] for k in range(2, 6)]}]
def _pm_mine(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "M", x + 6, r.randint(eau + 1, fond - 2)]]}]
def _pm_globe(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "h", x + 5, r.randint(eau + 2, fond - 3)]]}]
def _pm_oursins(lv, x, y, H, r, eau, fond):
    k = r.choice((3, 4, 5))
    return [{"zone": [x, 1, 1, H - 2], "act": [["spikes", x + k, eau, 2, 1, "v"], ["shake", 2]]}]
def _pm_eboulement(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["shake", 5], ["fall", x + 4, eau - 1, 1, 1, 10], ["fall", x + 6, eau - 1, 1, 1, 22]]}]
def _pm_rideau(lv, x, y, H, r, eau, fond):
    trou = r.randint(eau + 1, fond - 4)
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "M", x + 8, yy] for yy in range(eau, fond - 1, 2) if not (trou - 1 <= yy <= trou + 3)]}]
def _pm_requin_face(lv, x, y, H, r, eau, fond):
    return [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "Z", x + 16, r.randint(eau + 1, fond - 3)], ["hint", "Un requin, droit devant !"]]}]
PIEGES_MER = {"oursins": _pm_oursins, "eboulement": _pm_eboulement, "rideau": _pm_rideau, "requin_face": _pm_requin_face,
              "requin": _pm_requin, "meduse": _pm_meduse, "courant": _pm_courant, "coraux": _pm_coraux, "mine": _pm_mine, "globe": _pm_globe}


def pimenter_mer(lv, graine):
    """Surprises des abysses : dans l'eau libre (requin, méduse qui tombe, courant, coraux, mine, globe)
    et sur les îles (pics qui jaillissent)."""
    import random
    r = random.Random(graine)
    g = lv["map"]; H = len(g); W = len(g[0]); eau = lv["eau"]
    occ = _occupees(lv)
    px = next(x for y in range(H) for x in range(W) if g[y][x] == "P")
    porte = next(x for y in range(H) for x in range(W) if g[y][x] == "D")
    def eau_libre(x):
        if x in occ or x < px + 8 or x > W - 10 or abs(x - porte) < 6:
            return None
        col = [g[y][x] for y in range(H)]
        dessus = col[1:eau]
        if lv.get("_plongee"):
            # sous la roche : il suffit que le haut de l'eau soit dégagé et l'eau assez profonde
            if not all(c == "#" for c in dessus) or any(c != "." for c in col[eau:eau + 4]):
                return None
            f = next((y for y in range(eau, H) if col[y] == "#"), None)
            return f if f is not None and f - eau >= 6 else None
        if col[0] != "#" or not (all(c == "." for c in dessus) or all(c == "#" for c in dessus)) or col[eau] != "." or col[eau + 1] != ".":
            return None
        f = next((y for y in range(eau, H) if col[y] != "."), None)
        if f is None or f - eau < 6 or any(c not in "#" for c in col[f:]):
            return None
        return f
    num = graine - 2999   # numéro du niveau dans le monde (graine = 3000 + indice)
    poses, prec, x = 0, None, 1
    while x < W - 10:
        fs = [eau_libre(x + k) for k in range(6)]
        if all(f is not None for f in fs):
            noms = [k for k in PIEGES_MER if k != prec and k not in SANS_PIEGES_MER.get(num, ())]
            nom = r.choice(noms)
            trs = PIEGES_MER[nom](lv, x, fs, H, r, eau, min(fs))
            lv["triggers"].extend(trs)
            if _jouable(lv):
                poses += 1; prec = nom; x += 8; continue
            del lv["triggers"][-len(trs):]
        x += 1
    # îles : pics qui jaillissent (pas en plongée : l'île est alors le refuge où l'on plante le drapeau)
    for x0, L, y in ([] if lv.get("_plongee") else lignes_droites(lv, 6)):
        if y >= eau:
            continue
        k = r.choice((2, 3))
        tr = {"zone": [x0, 1, 1, H - 2], "act": [["spikes", x0 + k, y, 2, 1]]}
        lv["triggers"].append(tr)
        if _jouable(lv):
            poses += 1
        else:
            lv["triggers"].pop()
    return poses


FIN_ABYSSES = {
    1: "Archibald, en maillot rayé : « L'eau est bonne, hein ? J'ai oublié de te dire qu'il faut respirer. »",
    2: "Archibald retire un oursin de son mollet : « Ce récif est magnifique. Et très piquant. Surtout piquant. »",
    3: "Archibald, emporté par le courant : « Je ne nage pas, Max, je me laisse porter ! C'est une stratégie ! »",
    4: "Archibald, les cheveux dressés sur la tête : « Les méduses, c'est comme l'électricité. Il ne faut pas toucher. Je viens de vérifier. »",
    5: "Histoire. Dans la cabine du capitaine, Max trouve le journal de bord : « Le grand-père d'Archibald cherchait déjà l'Œil de Jade. Il a coulé avec. » Archibald, tout bas : « …Ne le dis à personne. »",
    6: "Archibald, mordu au derrière : « Ces anguilles n'ont aucune éducation. »",
    7: "Archibald contemple une statue engloutie : « Une cité entière sous l'eau. Et pas un seul panneau pour indiquer la sortie. »",
    8: "Archibald, tout noir de suie : « J'ai poussé la mine du mauvais côté. Ça arrive aux meilleurs. »",
    9: "Archibald, caché dans une grotte : « Le requin ? Un vieil ami. Il m'a juste… un peu poursuivi. »",
    10: "Histoire. Dans le noir, le poisson-lanterne éclaire une fresque : un palais englouti, gardé par une pieuvre géante, et un fragment de l'Œil gravé sur sa porte. Archibald, derrière Max : « Ah. Une pieuvre. Évidemment. »",
    11: "Archibald remonte dans une colonne de bulles : « Ascenseur sous-marin ! Sans musique d'ascenseur, hélas. »",
    12: "Archibald a un crabe accroché au nez : « Tout va bien. On fait connaissance. »",
    13: "Archibald, qui tourne encore sur lui-même : « Où est le haut ? Pourquoi la mer est au plafond ? »",
    14: "Archibald compte ses doigts : « Huit… neuf… dix. Ouf. Ce coffre m'a seulement fait peur. »",
    15: "Histoire. Au milieu des algues, Archibald s'assoit enfin : « Tout le monde croyait que l'Œil de Jade n'était qu'une légende. Mon grand-père, lui, a retrouvé sa trace… » Il se tait, puis repart en nageant très vite.",
    16: "Archibald, coincé dans un sas : « Elle s'ouvre toutes les quatre secondes. Je compte. Un… deux… »",
    17: "Archibald sort de son sous-marin, tout penaud : « Ce n'étaient que des torpilles d'entraînement ! Enfin, presque. »",
    18: "Archibald, tout au fond de la fosse : « Il fait noir, il fait froid, et j'ai oublié mon goûter. »",
    19: "Archibald, devant la porte du palais : « La pieuvre est derrière. Tu passes en premier ? Je te couvre. De loin. »",
    20: "La pieuvre géante ronfle dans sa grotte, entourée de bulles. Max serre le fragment de Corail : trois sur cinq ! Archibald, trempé jusqu'aux os : « Le quatrième est… au-dessus des nuages ? Mais qui cache des choses là-haut ? » Rendez-vous dans le royaume des nuages !",
}

NIVEAUX_MER = [
    # nom, type, motifs (le premier est la vedette), options
    ("La plongée", "exploration", ["coraux", "chicanes", "meduses", "crabes"], {}),
    ("Le récif de corail", "exploration", ["coraux", "globes", "chicanes", "eboulement"], {"_dabord": "mine_mur"}),
    ("Les courants", "action", ["courant", "chicanes", "mur_mines", "meduses"], {}),
    ("Les méduses", "action", ["meduses", "eboulement", "grotte", "requin"], {}),
    ("L'épave", "histoire", ["epave", "crabes", "eboulement", "chicanes"], {}),
    ("Les anguilles", "action", ["anguilles", "grotte", "requin", "chicanes"], {}),
    ("La cité engloutie", "exploration", ["sas", "anguilles", "eboulement", "mur_mines"], {}),
    ("Les mines flottantes", "action", ["mine_mur", "mur_mines", "mines", "eboulement"], {}),
    ("Le requin", "action", ["requin", "chicanes", "mur_mines", "grotte"], {}),
    ("Les abysses noirs", "histoire", ["grotte", "chicanes", "meduses", "anguilles"], {"_noir": True}),
    ("Les bulles ascenseur", "exploration", ["grotte", "meduses", "eboulement", "globes"], {"_profond": True}),
    ("Les crabes", "action", ["crabes", "requin", "chicanes", "globes"], {}),
    ("Le tourbillon", "trahison", ["tourbillon", "mur_mines", "courant", "meduses"], {}),
    ("Les coffres piégés", "trahison", ["coffres", "crabes", "eboulement", "requin"], {}),
    ("Le jardin d'algues", "histoire", ["algues", "crabes", "meduses", "chicanes"], {}),
    ("Les sas", "action", ["sas", "grotte", "mur_mines", "requin"], {}),
    ("Les torpilles d'Archibald", "action", ["torpilles", "mur_mines", "eboulement", "mines"], {}),
    ("La fosse", "action", ["grotte", "meduses", "anguilles", "requin"], {"_profond": True}),
    ("Le palais englouti", "exploration", ["sas", "mine_mur", "requin", "tourbillon", "algues", "torpilles", "coffres", "anguilles", "chicanes", "eboulement", "mur_mines"], {}),
]

# Fiches « Nouveauté » (game.js, NOUVEAUTES) : montrées une seule fois, à l'arrivée du premier niveau
# qui apporte la mécanique ; le jeu attend « OK ». Les surprises des premiers niveaux évitent donc
# les mines et les requins avant leur fiche (SANS_PIEGES_MER).
NOUVEAU_MER = {
    1: ["plongee", "meduse"],
    2: ["mine"],
    3: ["requin"],
    5: ["coffre"],
    7: ["sas"],
    10: ["lanterne"],
    13: ["tourbillon"],
}
SANS_PIEGES_MER = {1: {"rideau", "mine", "requin", "requin_face"}, 2: {"requin", "requin_face"}}
# Les rares aides restantes (texte bref en jeu)
INTRO_MER = {
    5: ["L'épave : entre par une écoutille"],
}


# L'histoire qui ouvre chaque monde : affichée avant son premier niveau, une seule fois (game.js, montrerIntro).
INTROS_MONDES = [
    ("L'Œil brisé", "L'Œil de Jade est une clé : elle ouvre la porte d'un fabuleux trésor. On a longtemps cru que ce n'était qu'une légende… jusqu'à ce qu'on retrouve sa trace. La clé a été brisée en cinq fragments, cachés aux quatre coins du monde. Le professeur Archibald veut les réunir avant toi. Le premier est au fond d'un temple inca, sous la patte du Jaguar de pierre."),
    ("Le fragment de Glace", "Un fragment brille dans ton sac. Le deuxième est caché tout en haut de l'Himalaya, dans la caverne du Yéti. Archibald est déjà parti… en pantoufles. Couvre-toi bien : le froid fait baisser ta jauge, réchauffe-toi près des braseros."),
    ("Le fragment de Corail", "Deux fragments ! Le troisième repose au fond de l'océan, dans le palais englouti d'une pieuvre géante. Sous la roche, pas d'air : tu iras de bulle en bulle. Prends ton souffle, Max."),
    ("Le fragment d'Orage", "Trois fragments. Le quatrième est au-dessus des nuages, dans le nid d'un grand oiseau. Là-haut, il n'y a pas de sol : seulement des nuages, et certains fondent sous les pieds. Archibald a loué un ballon. Toi, tu sauteras."),
    ("Le fragment de Feu", "Quatre fragments ! Le dernier est au cœur du volcan, dans la cité d'or. Archibald y a construit une machine énorme pour creuser jusqu'à lui. Sans le dernier fragment, l'Œil ne sera jamais entier… et sans toi, Archibald non plus ne le trouvera pas."),
]


def monde_abysses():
    L = []
    for i, (nom, type_, motifs, opts) in enumerate(NIVEAUX_MER):
        num = i + 1
        profond = opts.pop("_profond", False) if isinstance(opts, dict) else False
        noir = opts.pop("_noir", False)
        dabord = opts.pop("_dabord", None)
        h, fond = (30, 27) if profond else (22, FOND)
        o = Ocean(nom, type_, num, h=h, fond=fond)
        o.depart()
        for k, txt in enumerate(INTRO_MER.get(num, [])):
            o.astuce(txt, 4 + k * 14, max=0)
        cible = 150 if type_ == "histoire" else 195 if o.defi else 180
        remplir_mer(o, motifs, cible, d0=1 if o.defi else 0, dabord=dabord)
        o.porte()
        if noir:
            o.lanterne = True
        lv = o.fini()
        lv["fin"] = FIN_ABYSSES[num]
        if num in NOUVEAU_MER:
            lv["nouveau"] = NOUVEAU_MER[num]
        L.append(lv)
    L.append(boss_pieuvre())
    L[-1]["fin"] = FIN_ABYSSES[20]
    return L


def boss_pieuvre():
    W, h, eau = 40, 17, 3
    rows = [["#"] * W for _ in range(h)]
    for r in range(1, h - 1):
        for x in range(1, W - 1):
            rows[r][x] = "."
    rows[h - 2][3] = "P"; rows[h - 2][W - 4] = "D"
    for bx in (1, 11, 19, W - 12):
        rows[h - 2][bx] = "u"
    return {"name": "La pieuvre géante", "type": "histoire", "ammo": [6, 0], "map": ["".join(r) for r in rows],
            "triggers": [], "nouveau": ["boss_pieuvre"], "boss": "pieuvre", "doorHidden": True, "eau": eau, "monde": 3,
            "palette": "abysses", "decor": "abysses", "_tnt": 0}


# =====================================================================
#  MONDE 4 — LE ROYAUME DES NUAGES (20 niveaux) : pas de sol, on va de nuage en nuage
# =====================================================================
class Ciel:
    """Niveau dans le ciel construit colonne par colonne. Max se tient sur la ligne `y`, le nuage est en y+1.
    En dessous : le vide (tomber, c'est repartir du drapeau)."""
    def __init__(self, nom, type_, num, h=20, y=12, ammo=(6, 1), **opts):
        self.nom, self.type, self.num, self.h, self.y = nom, type_, num, h, y
        self.ammo, self.opts = list(ammo), opts
        self.defi = num in DEFIS_MONDE
        self.cols, self.trig = [], []
        self.movers, self.winds, self.eclairs, self.souffleurs, self.pluies, self.grele, self.moulins, self.liens = [], [], [], [], [], [], [], []
        self.cols.append(["#"] * h)

    @property
    def x(self):
        return len(self.cols)

    def put(self, x, y, ch):
        self.cols[x][y] = ch

    def Z(self, x):
        return [x, 1, 1, self.h - 2]

    def t(self, act, zone=None, **kw):
        tr = {"act": act}
        if zone is not None:
            tr["zone"] = zone
        tr.update(kw)
        self.trig.append(tr)

    def astuce(self, texte, x, **kw):
        self.t([["hint", texte]], self.Z(x), **kw)

    def borne(self, y):
        return max(5, min(self.h - 4, y))

    def vide(self, n):
        x0 = self.x
        for _ in range(n):
            self.cols.append(["."] * self.h)
        return x0

    def nuage(self, n, y=None, ch="~", ennemi=None, objet=None):
        if y is not None:
            self.y = self.borne(y)
        x0 = self.x
        for _ in range(n):
            c = ["."] * self.h
            c[self.y + 1] = ch
            self.cols.append(c)
        if ennemi:
            self.put(x0 + n // 2, self.y, ennemi)
        if objet:
            self.put(x0 + max(0, n // 2 - 1), self.y, objet)
        return x0

    def depart(self):
        x0 = self.nuage(5)
        self.put(x0 + 1, self.y, "P")

    def porte(self):
        self.vide(2)
        x0 = self.nuage(6)
        self.put(x0 + 4, self.y, "D")

    def fini(self):
        self.cols.append(["#"] * self.h)
        rows = ["".join(c[y] for c in self.cols) for y in range(self.h)]
        d = {"name": self.nom, "type": self.type, "ammo": self.ammo, "map": rows, "triggers": self.trig,
             "palette": "nuages", "decor": "nuages", "monde": 4, "_tnt": 0}
        if self.defi:
            d["defi"] = True
        for k, v in (("movers", self.movers), ("winds", self.winds), ("eclairs", self.eclairs), ("souffleurs", self.souffleurs),
                     ("pluies", self.pluies), ("grele", self.grele), ("moulins", self.moulins), ("_liens", self.liens)):
            if v:
                d[k] = v
        if self.eclairs:
            d["orage"] = True
        d.update(self.opts)
        return d


def _dy(r, *choix):
    return r.choice(choix)


def _c_sauts(c, d, r):
    for _ in range(3 + d):
        c.vide(r.choice((2, 2, 3)))
        c.nuage(r.choice((2, 3, 3, 4)), c.y + _dy(r, -1, 0, 0, 1))
    c.vide(2); c.nuage(3)


def _c_fondants(c, d, r):
    c.astuce("Nuages roses : ils fondent sous tes pieds !", c.x - 3, max=0)
    for _ in range(3 + d):
        c.vide(r.choice((1, 2, 2)))
        c.nuage(r.choice((2, 3)), c.y + _dy(r, -1, 0, 0, 1), ch="%")
    c.vide(2); c.nuage(4)


def _c_voyageurs(c, d, r):
    for _ in range(1 + (d > 0)):
        n = 7 + d
        x0 = c.vide(n)
        c.movers.append([x0, c.y + 1, 2, n - 2, 0, round(0.8 + 0.15 * d, 2)])
        c.nuage(3)


def _c_orage(c, d, r):
    n = 10 + 2 * d
    x0 = c.nuage(n)
    per = r.choice((150, 170, 190))
    for k, xx in enumerate(range(x0 + 2, x0 + n - 1, 4)):
        c.eclairs.append([xx, per, (k * 55) % per])
    c.vide(2); c.nuage(3)


def _c_arcs(c, d, r):
    n = 6 + d
    x0 = c.vide(n)
    for k in range(n):
        c.put(x0 + k, c.y + 1, "c")
    c.astuce("Les arcs-en-ciel apparaissent et disparaissent…", x0 - 2, max=0)
    c.nuage(4)


def _c_ballons(c, d, r):
    haut = min(r.choice((4, 5, 6)), c.y - 5)
    if haut < 3:
        return _c_chute(c, d, r)
    c.vide(1)
    x0 = c.vide(2)
    c.movers.append([x0, c.y + 1, 2, 0, -haut, 0.8, "ballon"])
    c.y -= haut
    c.nuage(4)


def _c_oiseaux(c, d, r):
    x0 = c.nuage(12 + 2 * d)
    y = c.y
    c.vide(2); c.nuage(3)
    for k, (dx, dy) in enumerate(((10, 0), (13, -3), (15, -4), (17, -3))[:2 + d]):
        c.put(x0 + dx, y + dy, "O")


def _c_chute(c, d, r):
    for _ in range(3 + d):
        c.vide(1)
        n = r.choice((2, 3, 4))
        x0 = c.nuage(n, c.y + r.choice((2, 3)))
        if n == 4 and r.random() < 0.5:
            c.put(x0 + 3, c.y, "^")   # épine d'orage au bout : on s'arrête avant
    c.vide(1); c.nuage(4)


def _c_vent(c, d, r):
    x0 = c.x
    for _ in range(3):
        c.vide(2); c.nuage(2 + (r.random() < 0.5), c.y + _dy(r, -1, 0, 1))
    f = r.choice((-0.4, 0.4)) * (1 + 0.15 * d)
    c.winds.append([x0, c.x - 1, round(f, 2), r.choice((0, 0, 160))])
    c.vide(2); c.nuage(3)


def _c_trampolines(c, d, r):
    if c.y < 10:
        return _c_chute(c, d, r)
    x0 = c.nuage(3)
    c.put(x0 + 2, c.y + 1, "*")
    c.vide(1)
    c.nuage(3, c.y - 4)
    if d and c.y >= 10:
        c.put(c.x - 1, c.y + 1, "*")
        c.vide(1); c.nuage(3, c.y - 4)
    c.vide(1); c.nuage(2, c.y + 2); c.vide(1); c.nuage(3, c.y + 2)


def _c_pluie(c, d, r):
    x0 = c.x
    for _ in range(4 + d):
        c.vide(2); c.nuage(r.choice((2, 3)), c.y + _dy(r, 0, 0, 1))
    c.pluies.append([x0, c.x - 1])
    c.astuce("La pluie te plaque vers le bas : petits sauts !", x0 - 2, max=0)
    c.vide(2); c.nuage(3)


def _c_faux(c, d, r):
    """Un nuage tout pareil… qui ne porte rien. Le vrai chemin passe au-dessus."""
    x0 = c.nuage(6, ch=":")
    y = c.y
    for k in range(1, 6, 3):
        c.put(x0 + k, y - 1, "~"); c.put(x0 + k + 1, y - 1, "~")
    c.vide(1); c.nuage(3, y)


def _c_moulin(c, d, r):
    if c.y < 9:
        return _c_chute(c, d, r)
    rr = 3
    a = (c.x - 1, c.y)
    c.vide(1)
    x0 = c.vide(2 * rr + 3)
    cx, cy = x0 + rr + 1, c.y - 1
    c.moulins.append([cx, cy, rr, round(0.9 + 0.15 * d, 2), 4])
    c.nuage(4, c.y - 3)
    c.liens.append([list(a), [c.x - 4, c.y]])
    c.astuce("Moulin céleste : monte sur une pale, laisse-toi porter", x0 - 3, max=0)


def _c_cerfs(c, d, r):
    for _ in range(1 + (d > 0)):
        a = (c.x - 1, c.y)
        n = 8
        x0 = c.vide(n)
        c.movers.append([x0, c.y + 1, 2, n - 2, -2, 0.7, "cerf"])
        c.nuage(3, c.y - 2)
        c.liens.append([list(a), [c.x - 3, c.y]])


def _c_grele(c, d, r):
    n = 12 + 2 * d
    x0 = c.nuage(n)
    c.grele.append([x0, x0 + n - 1, 140 - 20 * d, r.randint(0, 60)])
    c.vide(2); c.nuage(3)


def _c_etincelles(c, d, r):
    c.vide(2); c.nuage(8, ennemi="E")
    c.vide(2); c.nuage(6, c.y + _dy(r, -1, 0, 1), ennemi="E" if d else None)
    c.vide(2); c.nuage(3)


def _c_souffleur(c, d, r):
    x0 = c.nuage(4)
    c.vide(2)
    x1 = c.nuage(6 + d)
    c.souffleurs.append([x1 + 6 + d, c.y - 2, -1, 12, r.randint(0, 200)])
    c.vide(2); c.nuage(3)


def _c_escalier(c, d, r):
    if c.y < 9:
        return _c_chute(c, d, r)
    x0 = c.x
    for _ in range(3 + d):
        if c.y <= 6:
            break
        u = r.choice((1, 2))
        c.vide(1 if u == 2 else r.choice((1, 2)))
        c.nuage(2, c.y - u)
    per = 170
    for k, xx in enumerate(range(x0 + 2, c.x, 5)):
        c.eclairs.append([xx, per, (k * 60) % per])
    c.vide(1); c.nuage(3)


def _c_palais(c, d, r):
    """Terrasse de marbre, avec ses colonnes."""
    n = 12
    x0 = c.x
    for k in range(n):
        col = ["."] * c.h
        col[c.y + 1] = "#"; col[c.y + 2] = "#"
        if 1 <= k <= 10:
            col[c.y - 5] = "#"   # le toit du palais
        c.cols.append(col)
    c.put(x0 + 6, c.y, "a")
    c.vide(2); c.nuage(3)


MOTIFS_CIEL = {"sauts": _c_sauts, "fondants": _c_fondants, "voyageurs": _c_voyageurs, "orage": _c_orage, "arcs": _c_arcs,
               "ballons": _c_ballons, "oiseaux": _c_oiseaux, "chute": _c_chute, "vent": _c_vent, "trampolines": _c_trampolines,
               "pluie": _c_pluie, "faux": _c_faux, "moulin": _c_moulin, "cerfs": _c_cerfs, "grele": _c_grele,
               "etincelles": _c_etincelles, "souffleur": _c_souffleur, "escalier": _c_escalier, "palais": _c_palais}
MONTEES = {"ballons", "trampolines", "escalier", "moulin"}


def remplir_ciel(c, motifs, cible, d0=0):
    import random
    r = random.Random(4000 + c.num)
    c.vide(2); c.nuage(6)   # un peu de calme au départ
    debut = c.x
    prec, compte, garde = None, {}, 0
    while c.x < cible and garde < 80:
        garde += 1
        d = min(2, d0 + int(3 * (c.x - debut) / max(1, cible - debut)))
        choix = [m for m in motifs if m != prec and compte.get(m, 0) < (4 if m == motifs[0] else 2)] or [m for m in motifs if m != prec]
        if c.y <= 7:
            choix = [m for m in choix if m not in MONTEES] or ["chute"]
        # la mécanique vedette revient un passage sur deux
        m = motifs[0] if motifs[0] in choix and prec != motifs[0] else r.choice([x for x in choix if x != motifs[0]] or choix)
        MOTIFS_CIEL[m](c, d, r)
        prec = m; compte[m] = compte.get(m, 0) + 1
        # entre deux passages : un long nuage tranquille… qui recevra une surprise
        if r.random() < 0.55:
            c.vide(2)
            c.nuage(r.choice((9, 10, 11)), c.y + _dy(r, -1, 0, 0, 1, 2 if c.y < 9 else 0))


# ---------- pièges surprises du ciel ----------
def nuages_droits(lv, mini=6):
    """Suites de cases où Max marche sur des nuages, sans rien autour."""
    g = lv["map"]; H = len(g); W = len(g[0])
    occ = _occupees(lv)
    for e in lv.get("eclairs", []): occ.update(range(e[0] - 2, e[0] + 3))
    for e in lv.get("souffleurs", []): occ.update(range(e[0] - 14, e[0] + 14))
    for e in lv.get("moulins", []): occ.update(range(e[0] - e[2] - 3, e[0] + e[2] + 4))
    for k in ("pluies", "grele"):
        for e in lv.get(k, []): occ.update(range(e[0] - 1, e[1] + 2))
    px = next(x for y in range(H) for x in range(W) if g[y][x] == "P")
    porte = next(x for y in range(H) for x in range(W) if g[y][x] == "D")
    runs = []
    for y in range(4, H - 2):
        cur = []
        for x in range(1, W - 1):
            ok = (x not in occ and px + 6 <= x <= W - 8 and abs(x - porte) > 5 and g[y + 1][x] == "~"
                  and all(g[yy][x] == "." for yy in range(y - 3, y + 1)) and all(g[yy][x] == "." for yy in range(y + 2, min(H, y + 4))))
            if ok:
                cur.append(x); continue
            if len(cur) >= mini: runs.append((cur[0], len(cur), y))
            cur = []
        if len(cur) >= mini: runs.append((cur[0], len(cur), y))
    return sorted(runs)


def _pc_fond(lv, g, x, L, y, r, H):
    k = r.choice((2, 3, 4))
    if L < k + 4: return None
    return k + 3, [{"zone": [x, 1, 1, H - 2], "act": [["fond", x + k, y + 1, 2]]}]
def _pc_faux(lv, g, x, L, y, r, H):
    k = r.choice((3, 4))
    if L < k + 4: return None
    rows = [list(l) for l in g]
    rows[y + 1][x + k] = ":"; rows[y + 1][x + k + 1] = ":"
    g[:] = ["".join(l) for l in rows]
    return k + 3, []
def _pc_eclair(lv, g, x, L, y, r, H):
    if L < 7: return None
    return 7, [{"zone": [x, 1, 1, H - 2], "act": [["eclair", x + 5]]}]
def _pc_oiseau(lv, g, x, L, y, r, H):
    if L < 6: return None
    return 6, [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "O", x + 15, y]]}]
def _pc_rafale(lv, g, x, L, y, r, H):
    if L < 8: return None
    return 8, [{"zone": [x, 1, 1, H - 2], "act": [["courant", x - 2, x + L + 2, r.choice((-0.6, 0.6)), 80]]}]
def _pc_pics(lv, g, x, L, y, r, H):
    k = r.choice((2, 3, 4))
    if L < k + 3: return None
    return k + 2, [{"zone": [x, 1, 1, H - 2], "act": [["spikes", x + k, y, 1, 1]]}]
def _pc_etincelle(lv, g, x, L, y, r, H):
    if L < 9: return None
    return 9, [{"zone": [x, 1, 1, H - 2], "act": [["spawn", "E", x + 7, y]]}]
PIEGES_CIEL = {"fond": _pc_fond, "faux": _pc_faux, "eclair": _pc_eclair, "oiseau": _pc_oiseau, "rafale": _pc_rafale,
               "pics": _pc_pics, "etincelle": _pc_etincelle}


def pimenter_ciel(lv, graine):
    import random
    r = random.Random(graine)
    H = len(lv["map"])
    poses, prec = 0, None
    for x0, L, y in nuages_droits(lv, 5):
        x, fin = x0, x0 + L
        while fin - x >= 6:
            noms = [k for k in PIEGES_CIEL if k != prec]
            r.shuffle(noms)
            fait = False
            for nom in noms:
                avant = list(lv["map"])
                res = PIEGES_CIEL[nom](lv, lv["map"], x, fin - x, y, r, H)
                if res is None:
                    lv["map"] = avant; continue
                pas, trs = res
                lv["triggers"].extend(trs)
                if _jouable(lv):
                    poses += 1; prec = nom; x += pas + 1; fait = True; break
                if trs:
                    del lv["triggers"][-len(trs):]
                lv["map"] = avant
                REJETS[nom] = REJETS.get(nom, 0) + 1
            if not fait:
                x += 2
    # petits nuages : un oiseau ou un éclair surgit pendant qu'on saute de l'un à l'autre
    g = lv["map"]; W = len(g[0])
    occ = _occupees(lv)
    for e in lv.get("eclairs", []): occ.update(range(e[0] - 3, e[0] + 4))
    for e in lv.get("souffleurs", []): occ.update(range(e[0] - 14, e[0] + 14))
    for e in lv.get("moulins", []): occ.update(range(e[0] - e[2] - 3, e[0] + e[2] + 4))
    for k in ("pluies", "grele"):
        for e in lv.get(k, []): occ.update(range(e[0] - 1, e[1] + 2))
    px = next(x for y in range(H) for x in range(W) if g[y][x] == "P")
    porte = next(x for y in range(H) for x in range(W) if g[y][x] == "D")
    x = px + 10
    while x < W - 14 and poses < 9:
        if any(xx in occ for xx in range(x - 4, x + 8)) or abs(x - porte) < 10:
            x += 1; continue
        ys = [y for y in range(3, H - 2) if g[y + 1][x] in "~%" and g[y][x] == "."]
        if not ys:
            x += 1; continue
        y = ys[0]
        nom = r.choice(("oiseau", "eclair")) if prec != "oiseau" else "eclair"
        act = [["spawn", "O", x + 14, y - r.choice((0, 0, 1))]] if nom == "oiseau" else [["eclair", x + 4]]
        lv["triggers"].append({"zone": [x, 1, 1, H - 2], "act": act})
        occ.update(range(x - 2, x + 3))
        poses += 1; prec = nom
        x += 16
    return poses


FIN_NUAGES = {
    1: "Archibald, accroché à un nuage : « C'est mou, c'est blanc, c'est froid. Et il n'y a RIEN en dessous. »",
    2: "Archibald, les pieds mouillés : « Mon nuage a fondu. Comme une glace à la vanille. En moins bon. »",
    3: "Archibald, sur un nuage qui s'éloigne : « Je ne pars pas, Max. C'est le nuage qui part. Au revoir ! »",
    4: "Archibald, les cheveux tout droits : « La foudre ne tombe jamais deux fois au même endroit. Sauf ici. Trois fois. »",
    5: "Histoire. Assis sur un nuage, Archibald relit le carnet de son grand-père : « Le dernier fragment de l'Œil est au cœur du volcan. » Il recopie tout dans son propre carnet… à l'envers.",
    6: "Archibald, assis sur un arc-en-ciel qui disparaît : « Il était là il y a une seconde, je te jure ! »",
    7: "Archibald s'envole accroché à un ballon : « Max ! Comment on descend ?! MAX ! »",
    8: "Archibald, couvert de plumes : « Les oiseaux migrateurs ne respectent pas les priorités. »",
    9: "Archibald, la tête en bas : « J'ai fait une chute libre. Enfin, surtout une chute. Pas très libre. »",
    10: "Histoire. Le vent céleste se calme. Archibald regarde la terre, tout en bas : « Mon grand-père disait que d'ici on voit le volcan d'or. » Max le voit aussi : une montagne qui fume, au loin.",
    11: "Archibald rebondit encore : « Boing ! Je n'arrive plus à m'arrêter ! Boing ! »",
    12: "Archibald, trempé : « Il pleut dans le ciel. Logique. Mais pas sur MOI, quand même ! »",
    13: "Archibald passe à travers un faux nuage : « Ce nuage était un menteur ! Je porterai plainte ! »",
    14: "Archibald tourne sur une pale de moulin : « C'est un manège ! Ça tourne ! Je vais être malaaaade… »",
    15: "Histoire. Au bout de l'arc-en-ciel perdu, une porte de lumière s'ouvre sur le volcan. Archibald hésite : « Et si… on y allait ensemble ? » Puis il se reprend : « Non. Bien sûr que non. Moi d'abord ! »",
    16: "Archibald pend sous un cerf-volant : « Celui-là a essayé de voler mon chapeau. Je l'ai attrapé. Ou c'est lui qui m'a attrapé. »",
    17: "Archibald, des grêlons plein la moustache : « On dirait des glaçons. Il ne manque que la limonade. »",
    18: "Archibald, tout essoufflé en haut de l'escalier céleste : « Qui a construit un escalier SANS ascenseur ? »",
    19: "Archibald, caché derrière le nid : « Le grand oiseau dort là-haut. Tu sonnes les cloches, je… je surveille. »",
    20: "Le grand oiseau dort, la tête sous l'aile. Dans son nid, Max ramasse le fragment d'Orage, posé sur une vieille carte qui montre le volcan d'or. Archibald : « Le dernier est là-bas. Et cette fois, j'ai une machine ! » Rendez-vous dans la cité d'or !",
}

NIVEAUX_CIEL = [
    ("Les premiers nuages", "exploration", ["sauts", "voyageurs", "fondants"], {}),
    ("Les nuages fondants", "action", ["fondants", "sauts", "voyageurs"], {}),
    ("Les nuages voyageurs", "action", ["voyageurs", "sauts", "fondants", "arcs"], {}),
    ("L'orage", "action", ["orage", "sauts", "voyageurs", "fondants"], {}),
    ("Les terrasses de marbre", "histoire", ["palais", "sauts", "arcs", "etincelles"], {}),
    ("Les arcs-en-ciel", "action", ["arcs", "fondants", "sauts", "orage"], {}),
    ("Les ballons", "exploration", ["ballons", "chute", "sauts", "oiseaux"], {}),
    ("Les oiseaux", "action", ["oiseaux", "sauts", "voyageurs", "etincelles"], {}),
    ("La chute libre", "action", ["chute", "ballons", "oiseaux", "fondants"], {"_haut": True}),
    ("Le vent céleste", "histoire", ["vent", "souffleur", "sauts", "arcs"], {}),
    ("Les trampolines", "action", ["trampolines", "chute", "sauts", "etincelles"], {}),
    ("La pluie", "trahison", ["pluie", "sauts", "fondants", "orage"], {}),
    ("Les faux nuages", "trahison", ["faux", "sauts", "fondants", "voyageurs"], {}),
    ("Les moulins célestes", "exploration", ["moulin", "chute", "sauts", "vent"], {}),
    ("L'arc-en-ciel perdu", "histoire", ["arcs", "palais", "fondants", "souffleur"], {}),
    ("Les cerfs-volants", "action", ["cerfs", "chute", "oiseaux", "sauts"], {}),
    ("La grêle", "action", ["grele", "sauts", "fondants", "etincelles"], {}),
    ("L'escalier céleste", "action", ["escalier", "chute", "ballons", "orage"], {"_haut": True}),
    ("Le nid du grand oiseau", "exploration", ["orage", "faux", "moulin", "grele", "souffleur", "cerfs", "trampolines", "arcs"], {}),
]

INTRO_CIEL = {
    1: ["Pas de sol ici : va de nuage en nuage. Si tu tombes, tu repars du drapeau !"],
    2: ["Les nuages roses fondent peu après qu'on se pose dessus"],
    3: ["Les nuages voyageurs t'emmènent de l'autre côté"],
    4: ["Orage ! Une ombre sur le nuage annonce l'éclair : ne reste pas dessous"],
    5: ["Les terrasses de marbre : saute de colonne en colonne"],
    6: ["Les arcs-en-ciel s'effacent en clignotant : traverse vite !"],
    7: ["Monte dans la nacelle du ballon : elle t'emmène là-haut"],
    8: ["Volées d'oiseaux ! Saute par-dessus, ou un COUP de massue"],
    9: ["La chute libre : on descend, on descend… sans rater les nuages !"],
    10: ["Les nuages souffleurs gonflent les joues… puis soufflent fort !"],
    11: ["Nuage-trampoline : chaque rebond enchaîné monte plus haut"],
    12: ["Sous la pluie, Max saute moins haut"],
    13: ["Certains nuages ne portent rien… Ils brillent un tout petit peu"],
    14: ["Moulin céleste : monte sur une pale, laisse-toi porter"],
    15: ["L'arc-en-ciel perdu mène à la porte du volcan"],
    16: ["Les cerfs-volants te portent… s'ils le veulent bien"],
    17: ["Grêle ! Les ombres annoncent où tombent les grêlons"],
    18: ["L'escalier céleste : on monte, on monte, sous l'orage"],
    19: ["Le nid du grand oiseau : tout le ciel réuni. Courage !"],
}


def monde_nuages():
    L = []
    for i, (nom, type_, motifs, opts) in enumerate(NIVEAUX_CIEL):
        num = i + 1
        opts = dict(opts)
        haut = opts.pop("_haut", False)
        c = Ciel(nom, type_, num, h=30 if haut else 20, y=(8 if nom == "La chute libre" else 25) if haut else 12)
        c.depart()
        for k, txt in enumerate(INTRO_CIEL.get(num, [])):
            c.astuce(txt, 4 + k * 14, max=0)
        cible = 150 if type_ == "histoire" else 195 if c.defi else 180
        if nom == "La chute libre":
            # on commence tout en haut : de longues descentes, puis des ballons pour remonter
            remplir_ciel(c, motifs, cible, d0=0)
        else:
            remplir_ciel(c, motifs, cible, d0=1 if c.defi else 0)
        c.porte()
        lv = c.fini()
        lv["fin"] = FIN_NUAGES[num]
        L.append(lv)
    L.append(boss_oiseau())
    L[-1]["fin"] = FIN_NUAGES[20]
    return L


def boss_oiseau():
    """Arène du boss : un sol de nuages, trois cloches sur des nuages à trois hauteurs, le nid au milieu."""
    W, h = 44, 18
    rows = [["."] * W for _ in range(h)]
    for y in range(h):
        rows[y][0] = rows[y][W - 1] = "#"
    sol = h - 3
    for x in range(1, W - 1):
        rows[sol][x] = "~"
    cloches = []
    for (x, y) in ((8, sol - 4), (21, sol - 7), (34, sol - 4)):
        for k in range(-2, 3):
            rows[y + 1][x + k] = "~"
        cloches.append([x, y])
    # marches de nuages pour monter aux cloches
    for (x, y) in ((4, sol - 2), (13, sol - 2), (16, sol - 4), (25, sol - 4), (28, sol - 2), (38, sol - 2)):
        rows[y][x] = rows[y][x + 1] = "~"
    rows[sol - 1][3] = "P"; rows[sol - 1][W - 4] = "D"
    return {"name": "Le grand oiseau", "type": "histoire", "ammo": [6, 0], "map": ["".join(r) for r in rows],
            "triggers": [], "nouveau": ["boss_oiseau"],
            "cloches": cloches, "nid": [21, sol], "boss": "oiseau", "doorHidden": True, "monde": 4,
            "palette": "nuages", "decor": "nuages", "orage": True, "_tnt": 0}


# =====================================================================
#  MONDE 5 — LA CITÉ D'OR (20 niveaux) : la lave, et des mécanismes dorés qui bougent tout le temps
# =====================================================================
def _lave_fond(n, c):
    """Colonne au-dessus du vide… avec de la lave tout au fond."""
    n.put(c, n.h - 2, "R"); n.put(c, n.h - 1, "#")


def _fosse_possible(n):
    """Il faut au moins deux cases de vide sous le sol pour une fosse de lave : sinon on monte d'abord."""
    while n.y > n.h - 5:
        n.monte(min(2, n.y - (n.h - 5))); n.plat(2)


def _v_lave(n, d, r):
    n.plat(2)
    for _ in range(2 + (d > 0 and r.random() < 0.5)):
        c = n.colonne(); n.put(c, n.y + 1, "R")
    n.plat(2)


def _v_tapis(n, d, r):
    sens = r.choice("{}}")
    x0 = n.plat(1)
    for _ in range(6 + 2 * d):
        c = n.colonne(); n.put(c, n.y + 1, sens)
    for _ in range(2):
        c = n.colonne(); n.put(c, n.y + 1, "R")
    n.plat(2)
    n.astuce("Tapis roulant : il t'emporte… jusqu'à la lave !" if sens == "}" else "Ce tapis roule à l'envers : prends de l'élan !", x0, max=0)


def _v_jets(n, d, r):
    long = 9 + 2 * d
    x0 = n.plat(long)
    per = r.choice((160, 180))
    for k, x in enumerate(range(x0 + 2, x0 + long - 1, 3)):
        n.opts.setdefault("jets", []).append([x, n.y, 3, per, (k * 50) % per])
    n.astuce("Quand la grille fume, le feu va jaillir !", x0 - 2, max=0)


def _v_wagon(n, d, r):
    if n.y < 7:
        return False
    _fosse_possible(n)
    n.plat(2)
    L = 14 + 2 * d
    x0 = n.x
    for k in range(L):
        c = n.colonne(fond="vide"); _lave_fond(n, c)
        if d and k in (5, 6, 10, 11):
            n.put(c, n.y - 4, "#"); n.put(c, n.y - 3, "v")   # pics au plafond : ne saute pas ici
    n.movers.append([x0, n.y + 1, 3, L - 3, 0, 0, "wagon"])
    n.plat(4)
    n.astuce("Monte dans le wagonnet ! Il bascule au bout des rails : saute avant !", x0 - 2, max=0)


def _v_magma(n, d, r):
    long = 12 + 2 * d
    x0 = n.plat(long)
    n.opts.setdefault("grele", []).append([x0, x0 + long - 1, 130 - 15 * d, r.randint(0, 60), 1])
    n.astuce("Pluie de magma : regarde les ombres au sol", x0 - 2, max=0)


def _v_pont(n, d, r):
    _fosse_possible(n)
    x0 = n.plat(2)
    for _ in range(5 + d):
        c = n.colonne(fond="vide"); n.put(c, n.y + 1, "%"); _lave_fond(n, c)
    n.plat(2)
    n.astuce("Les dalles d'or fondent sous tes pieds : cours !", x0, max=0)


def _v_engrenage(n, d, r):
    if n.y < 9:
        return False
    _fosse_possible(n)
    rr = 3
    a = (n.x - 1, n.y)
    x0 = n.x
    for _ in range(2 * rr + 3):
        c = n.colonne(fond="vide"); _lave_fond(n, c)
    cx, cy = x0 + rr + 1, n.y - 1
    n.opts.setdefault("moulins", []).append([cx, cy, rr, round(0.9 + 0.15 * d, 2), 4, "engrenage"])
    n.y -= 3
    n.plat(4)
    n.liens.append([list(a), [n.x - 4, n.y]])
    n.astuce("Engrenage : monte sur une dent, laisse-toi porter", x0 - 3, max=0)


def _v_effondre(n, d, r):
    avant = len(n.trig)
    n.fuite_effondrement(14 + 2 * d)
    for tr in n.trig[avant:]:
        if any(a[0] == "collapse" for a in tr["act"]):
            tr["lethal"] = True   # le sol tombe derrière Max : le vérificateur regarde le chemin, pas l'après


def _v_leviers(n, d, r):
    if n.y < 6:
        return False
    n.leviers()


MOTIFS.update({"lave": _v_lave, "tapis": _v_tapis, "jets": _v_jets, "wagon": _v_wagon, "magma": _v_magma,
               "pont_or": _v_pont, "engrenage": _v_engrenage, "effondre_or": _v_effondre, "leviers": _v_leviers,
               "golem": _ennemi("N", 8), "salamandre": _ennemi("I", 10), "gardien": _ennemi("U", 8), "robot": _ennemi("d", 10),
               "pistons": _m_ecraseurs, "vapeur": _m_geyser, "miroirs": _m_soleil})

NIVEAUX_OR = [
    ("Les portes d'or", "exploration", ["tapis", "lave", "jets", "salamandre"], {}),
    ("La rivière de lave", "action", ["lave", "pont_or", "engrenage", "salamandre"], {}),
    ("Les jets de feu", "action", ["jets", "lave", "tapis", "golem"], {}),
    ("Le wagonnet", "action", ["wagon", "lave", "jets", "salamandre"], {}),
    ("La salle des trésors", "histoire", ["gardien", "leviers", "tapis", "lave"], {}),
    ("Les tapis roulants", "trahison", ["tapis", "jets", "lave", "robot"], {}),
    ("Les golems", "action", ["golem", "lave", "pistons", "tapis"], {}),
    ("La pluie de magma", "action", ["magma", "lave", "golem", "jets"], {}),
    ("La fournaise", "action", ["jets", "lave", "tapis", "pont_or"], {"_timer": True}),
    ("Les miroirs solaires", "histoire", ["miroirs", "gardien", "lave", "tapis"], {}),
    ("Les salamandres", "action", ["salamandre", "lave", "jets", "pont_or"], {}),
    ("Les engrenages", "exploration", ["engrenage", "lave", "tapis", "golem"], {}),
    ("Les pistons d'or", "trahison", ["pistons", "tapis", "lave", "salamandre"], {}),
    ("La vapeur", "exploration", ["vapeur", "jets", "lave", "golem"], {}),
    ("Le marché aux trésors", "histoire", ["gardien", "tapis", "pont_or", "robot"], {}),
    ("Les ponts qui fondent", "action", ["pont_or", "lave", "magma", "salamandre"], {}),
    ("La forge d'Archibald", "action", ["robot", "pistons", "tapis", "jets"], {}),
    ("L'effondrement", "action", ["effondre_or", "lave", "magma", "golem"], {}),
    ("Le cœur du volcan", "exploration", ["lave", "wagon", "engrenage", "magma", "pont_or", "gardien", "robot", "jets", "tapis"], {}),
]

INTRO_OR = {
    1: ["La cité d'or ! Ici, tout bouge : tapis, engrenages, jets de feu… Et la lave brûle !"],
    2: ["Lave : ne tombe pas dedans. Les dalles d'or fondent sous les pieds"],
    3: ["Jets de feu : quand la grille fume, attends"],
    4: ["Le wagonnet t'emmène au-dessus de la lave. Saute avant qu'il bascule !"],
    5: ["La salle des trésors… Les gardiens d'or bougent quand tu leur tournes le dos"],
    6: ["Certains tapis roulent vers la lave, d'autres à l'envers"],
    7: ["Golem de lave : il faut deux coups pour l'assommer"],
    8: ["Pluie de magma ! Les ombres annoncent les pierres en fusion"],
    9: ["La fournaise : Archibald a allumé une mèche. Vite !"],
    10: ["Les miroirs d'or lancent des éclairs : reste à l'abri des piliers"],
    11: ["Salamandre : elle file et laisse une traînée de feu"],
    12: ["Engrenage : monte sur une dent, laisse-toi porter"],
    13: ["Pistons d'or : passe quand ils remontent"],
    14: ["La vapeur te propulse vers le haut"],
    15: ["Le marché aux trésors : ne tourne pas le dos aux gardiens !"],
    16: ["Les dalles d'or fondent : cours sans t'arrêter"],
    17: ["Robots d'Archibald : s'ils te voient, ALARME et pluie de magma !"],
    18: ["Tout s'effondre derrière toi : fonce !"],
    19: ["Le cœur du volcan : tout le jeu réuni. Courage, Max !"],
}

FIN_OR = {
    1: "Archibald, devant une porte d'or : « Une cité entière en or ! Je vais être riche ! Enfin… plus riche. Enfin… riche. »",
    2: "Archibald souffle sur ses bottes qui fument : « La lave, c'est comme le chocolat chaud. Ça a l'air bon, mais ça brûle. »",
    3: "Archibald, les sourcils roussis : « Ma moustache ! Ma belle moustache ! Il en reste la moitié. »",
    4: "Archibald sort du wagonnet, tout ébouriffé : « Encore ! Encore un tour ! Non. En fait non. »",
    5: "Histoire. Dans la salle des trésors, Archibald retrouve la dernière page du carnet de son grand-père. Elle montre le cœur du volcan… et une phrase : « Ensemble, ou pas du tout. » Il range vite la page dans sa poche.",
    6: "Archibald court à reculons sur un tapis : « J'avance ! Je recule ! Je ne sais plus ! »",
    7: "Archibald, assis sur un golem endormi : « Il ronfle. Comme mon oncle Gérard. »",
    8: "Archibald, avec une casserole sur la tête : « Un chapeau, c'est bien. Une casserole, c'est mieux. »",
    9: "Archibald, en sueur : « Il fait chaud, il fait chaud, il fait CHAUD ! Quelqu'un a de la glace ? »",
    10: "Histoire. Les miroirs d'or s'alignent et éclairent une fresque : deux explorateurs qui portent ensemble l'Œil de Jade. Archibald regarde longtemps. « Mon grand-père… et le tien, Max ? »",
    11: "Archibald saute d'un pied sur l'autre : « Ces salamandres laissent du feu partout ! Aucune politesse ! »",
    12: "Archibald, coincé dans un engrenage : « Je suis devenu une pièce de la machine. Une pièce très importante. »",
    13: "Archibald, aplati comme une crêpe : « Je vais bien. Je suis juste… plus large. »",
    14: "Archibald, propulsé par la vapeur : « Je voooole ! Comme le grand oiseau ! En moins gracieux ! »",
    15: "Histoire. Au marché aux trésors, Archibald tend la main : « Max, je te propose un marché. L'Œil de Jade… on le prend à deux ? » Puis il se ravise : « Non ! Il est à moi ! Rendez-vous au cœur du volcan ! »",
    16: "Archibald, sur une dalle qui fond : « Ma dalle fond. Ma dalle fond ! Pourquoi c'est toujours MA dalle ? »",
    17: "Archibald, au milieu de ses robots : « Ils sont gentils, en vrai. Ils sonnent juste un peu fort. »",
    18: "Archibald, couvert de poussière : « Tout s'est effondré. Sauf mon moral. Enfin, un peu mon moral aussi. »",
    19: "Archibald, devant une énorme machine à vapeur : « Tu aimes mon Fouisseur ? Il creuse jusqu'à l'Œil de Jade ! Recule, Max ! »",
    20: "La cabine d'Archibald s'écrase dans un nuage de suie. Le dernier fragment roule aux pieds de Max, et les cinq morceaux s'assemblent dans ses mains : l'Œil de Jade, enfin entier ! Archibald sort de la ferraille, tout noir, et tousse : « Mon grand-père disait : ensemble, ou pas du tout… » Max lui tend la main. Ensemble, ils glissent l'Œil de Jade dans la serrure du trésor.",
}


def monde_or():
    NUMERO[0] = 0
    L = []
    for i, (nom, type_, motifs, opts) in enumerate(NIVEAUX_OR):
        opts = dict(opts)
        timer = opts.pop("_timer", False)
        n = Niveau(nom, type_, monde=5, sol=12)
        n.defi = n.num in DEFIS_MONDE
        n._palette = "cite"
        n.motifs = motifs
        n.cible = 150 if type_ == "histoire" else 195 if n.defi else 180
        n.depart(4)
        for k, txt in enumerate(INTRO_OR.get(n.num, [])):
            n.astuce(txt, 4 + k * 14, max=0)
        allonger(n)
        n.porte(4)
        if timer:
            n.minuterie(2.4)
        lv = n.fini()
        lv["decor"] = "cite"
        lv["fin"] = FIN_OR[n.num]
        L.append(lv)
    L.append(boss_fouisseur())
    L[-1]["fin"] = FIN_OR[20]
    return L


def boss_fouisseur():
    """Arène du boss : la machine d'Archibald à droite, trois cheminées sur son toit, des marches pour y monter."""
    W, h, sol = 44, 17, 14
    rows = [["#"] * W for _ in range(h)]
    for y in range(1, sol + 1):
        for x in range(1, W - 1):
            rows[y][x] = "."
    for y in range(9, sol + 1):
        for x in range(30, 42):
            rows[y][x] = "8"
    for x in (32, 35, 38):
        rows[7][x] = rows[8][x] = "8"
    for (x, y) in ((21, 13), (24, 11), (27, 10)):
        rows[y][x] = rows[y][x + 1] = "#"
    rows[sol][2] = "P"; rows[sol][10] = "D"; rows[sol][7] = "t"
    return {"name": "Le Fouisseur d'Archibald", "type": "histoire", "ammo": [6, 1], "map": ["".join(r) for r in rows],
            "triggers": [], "nouveau": ["boss_fouisseur"],
            "machine": [30, 9, 12, 6], "cheminees": [[32, 7], [35, 7], [38, 7]], "caisse": [7, sol],
            "boss": "fouisseur", "doorHidden": True, "monde": 5, "palette": "cite", "decor": "cite", "_tnt": 0,
            "manches": [{}, manche_poursuite(), manche_duel()]}


# Le combat final se joue en 3 manches dans le même niveau (game.js : game.manche, mancheSuivante) :
# 1 le Fouisseur (ci-dessus), 2 la poursuite, 3 le duel. Une chute fait recommencer la manche en cours.
def manche_poursuite():
    """Manche 2 : la machine éventrée creuse vers Max ; il grimpe pendant que la lave (et la foreuse) monte."""
    sauve = NUMERO[0]
    n = Niveau("La poursuite (manche 2 sur 3)", "action", h=40, sol=38, monde=5)
    NUMERO[0] = sauve
    n.motifs = None
    n.depart(4); n.crue("lave", 0.24, colle=5)
    grimpe(n, 3, ressorts=(1,)); n.corde(5); n.plat(3)
    grimpe(n, 2); n.ressort_fragile(4); n.plat(3); n.corde(5); n.plat(3)
    grimpe(n, 3, ressorts=(0, 2)); n.corde(5); n.plat(3); n.porte(4)
    d = n.fini()
    d["triggers"] = [t for t in d["triggers"] if not any(a[0] == "hint" for a in t["act"])]   # pas d'aide en texte : la fiche suffit
    assert _jouable(d), "manche 2 (poursuite) infaisable"
    d.update({"boss": None, "doorHidden": False, "nouveau": ["poursuite"], "poursuite": True, "palette": "cite", "decor": "cite",
              "machine": None, "cheminees": None})
    return d


def manche_duel():
    """Manche 3 : Archibald dans la cabine de sa machine, avec les pièges des quatre mondes."""
    W, h, sol = 44, 17, 14
    rows = [["#"] * W for _ in range(h)]
    for y in range(1, sol + 1):
        for x in range(1, W - 1):
            rows[y][x] = "."
    for x in list(range(7, 11)) + list(range(33, 37)):
        rows[10][x] = "#"
    rows[sol][3] = "P"; rows[sol][W - 4] = "D"
    d = {"name": "Le duel (manche 3 sur 3)", "map": ["".join(r) for r in rows], "triggers": [], "nouveau": ["duel"],
         "boss": "archibald", "doorHidden": True, "machine": None, "cheminees": None}
    return d


# =====================================================================
#  MONDE 2 — LES NEIGES DE L'HIMALAYA (20 niveaux)
# =====================================================================
FIN_HIMALAYA = {
    1: "Archibald, emmitouflé jusqu'au nez : « Il fait moins quarante, Max. Ma moustache a gelé. Rentre chez toi ! »",
    2: "Archibald glisse sur les fesses : « Cette glace est très bien. Je l'ai cirée moi-même. »",
    3: "Archibald, de l'autre côté du gouffre : « Le pont ? Il tenait très bien. Pour une personne. »",
    4: "Archibald, tout blanc : « J'ai juste éternué. Je ne savais pas qu'une montagne était aussi susceptible. »",
    5: "Histoire. Les habitants du village ont vu passer Archibald : il cherche le deuxième fragment de l'Œil, caché au sommet, dans la caverne du Yéti. « Ne réveillez pas le Yéti », disent-ils. Archibald n'écoute jamais personne.",
    6: "Archibald se gratte la tête : « Une stalactite m'est tombée dessus. Je l'ai prise pour un compliment. »",
    7: "Archibald, coincé dans une crevasse : « Ne me regarde pas. Je cherchais… un caillou. »",
    8: "Archibald court plus vite que d'habitude : « Les loups sont de mon côté ! Enfin, je crois. »",
    9: "Archibald, les skis à l'envers : « Je descends toujours comme ça. C'est une technique. »",
    10: "Histoire. Dans la tempête, Max entend une voix : c'est Archibald, perdu. Il crie : « Max ! Par où est le sommet ? » Max lui montre le chemin. Archibald file sans dire merci.",
    11: "Archibald sort d'un bain chaud : « Ne juge pas. Même les tricheurs ont besoin de vacances. »",
    12: "Archibald pêche dans un trou de la glace : « Silence, ça mord ! … Ah non, c'est un phoque. »",
    13: "Archibald se protège la tête : « Ces aigles en veulent à mon chapeau. Ils ont bon goût. »",
    14: "Archibald claque des dents : « J'ai brûlé ma carte pour me réchauffer. C'était une copie. Presque sûr. »",
    15: "Histoire. Dans la grotte, Max trouve une vieille photo prise dans la glace : Archibald enfant, avec son grand-père, devant une carte. Max comprend que l'Œil est une histoire de famille.",
    16: "Archibald, accroché à un drapeau : « Ces drapeaux portent bonheur. Pas à moi, visiblement. »",
    17: "Archibald, sous un bloc de glace : « Je vais très bien. Je me rafraîchis. »",
    18: "Archibald, retourné comme un parapluie : « Le vent change tout le temps ! C'est de la triche ! »",
    19: "Archibald, à l'entrée de la caverne : « Le Yéti dort. Vas-y en premier, toi. Moi, je… surveille. »",
    20: "Le Yéti ronfle, une bosse sur la tête. Archibald tend la main vers le fragment de Glace… trop tard, Max l'a déjà dans son sac ! « Bon. Le troisième fragment est sous la mer, d'après le carnet. Tu sais nager, toi ? » Rendez-vous dans les abysses !",
}


def H_(nom, type_, palette="himalaya", **kw):
    n = Niveau(nom, type_, monde=2, **kw)
    n.defi = n.num in DEFIS_MONDE
    n._palette = palette
    n.motifs = MOTIFS_NIVEAUX.get((2, n.num)); n.cible = _cible(n)
    return n


def boss_yeti():
    NUMERO[0] += 1
    W, h, y = 40, 17, 15
    rows = [["#"] * W for _ in range(h)]
    for r in range(1, y + 1):
        for x in range(1, W - 1):
            rows[r][x] = "."
    rows[y][3] = "P"; rows[y][W - 4] = "D"
    return {"name": "Le Yéti grognon", "type": "histoire", "ammo": [6, 0], "map": ["".join(r) for r in rows],
            "triggers": [], "nouveau": ["boss_yeti"],
            "glacons": [[9, 1], [19, 1], [29, 1]], "boss": "yeti", "doorHidden": True, "monde": 2, "palette": "glace", "decor": "glace", "_tnt": 0}


def monde_himalaya():
    NUMERO[0] = 0
    L = []

    # 1 — Le camp de base : la neige profonde ralentit, premières glissades
    n = H_("Le camp de base", "exploration")
    n.depart(4); n.plat(2, objet="f"); n.neige(6); n.astuce("Neige profonde : Max avance moins vite et saute moins haut", 6)
    n.plat(3); n.glissant(5); n.plat(4, ennemi="S"); n.astuce("Un bonhomme de neige ! Saute-lui dessus", n.x - 6, max=0)
    n.neige(8); n.salle_secrete("bloc_faux"); n.plat(4)
    n.plat(5, ennemi="C"); n.astuce("Les chèvres foncent ! Rebondis sur leur dos", n.x - 7, max=0)
    n.plat(3); n.fosse(2); n.plat(3, objet="f"); n.neige(6); n.monte(1); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 2 — La glace vive : on glisse jusqu'au bord des crevasses
    n = H_("La glace vive", "trahison")
    n.depart(4); n.glace_crevasse(6); n.plat(3); n.glace_crevasse(8, 3)
    n.plat(4, ennemi="C"); n.salle_secrete("plafond"); n.plat(3)
    n.glace_crevasse(10, 2); n.pics_surprise(1, 2); n.plat(3); n.glissant(6); n.plat(3)
    n.neige(5); n.glace_crevasse(7, 3); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 3 — Le pont de cordes (Défi) : les planches lâchent derrière Max
    n = H_("Le pont de cordes", "action")
    n.depart(4); n.plat(3); n.pont_corde(8); n.plat(4)
    n.pont_corde(11); n.plat(5, ennemi="L"); n.astuce("Un loup ! Il fonce sur toi dès qu'il te voit", n.x - 7, max=0)
    n.salle_secrete("bloc_fissure"); n.plat(3); n.pont_corde(14); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 4 — L'avalanche : une boule de neige qui grossit en roulant
    n = H_("L'avalanche", "action", h=22, sol=5)
    n.depart(4); n.plat(6)
    n.t([["boulder", 1, n.y - 2, 1, 1.4, 0, 1], ["shake", 8]], n.Z(6))
    n.descend(2); n.plat(6); n.pics(1); n.plat(5); n.descend(2); n.neige(4); n.plat(4)
    n.descend(2); n.plat(6); n.fosse(3, "vide"); n.astuce("La boule est trop grosse : elle tombe dans le trou !", n.x - 6, max=0)
    x = n.x; n.plat(12); n.salle_secrete("bloc_faux"); n.plat(3)
    n.t([["boulder", x + 1, n.y - 2, 1, 1.5, 0, 1], ["shake", 8]], n.Z(x + 10))
    n.descend(2); n.plat(5); n.pics(2); n.plat(5); n.descend(2); n.plat(6); n.fosse(3, "vide"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 5 — Le village (Histoire) : moulins qui servent de plateformes
    n = H_("Le village", "histoire", h=20)
    n.depart(4); n.plat(3, objet="f"); n.mobile(7, 0.9); n.plat(4); n.ascenseur(4); n.plat(4, objet="f")
    n.mobile(8, 1.0); n.plat(3); n.salle_secrete("bloc_fissure"); n.plat(3)
    n.ressort(4); n.plat(4); n.mobile(7, 1.2); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 6 — Les stalactites de glace (Défi) : toutes les façons de tomber
    n = H_("Les stalactites de glace", "trahison", palette="glace")
    n.depart(3); n.stalactites(9, 3); n.plat(3); n.stalactites(10, 3); n.plat(4, ennemi="Y")
    n.astuce("Petit yéti : il lance des boules de neige", n.x - 6, max=0)
    n.stalactites(9, 3); n.plat(3); n.salle_secrete("plafond"); n.stalactites(10, 3); n.plat(3)
    n.stalactites(9, 3); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 7 — La crevasse cachée : suivre les traces des chèvres
    n = H_("La crevasse cachée", "trahison")
    n.depart(4); n.plat(3); n.crevasse_cachee(10, (2, 3, 6, 7)); n.plat(5, ennemi="C")
    n.neige(6); n.crevasse_cachee(12, (1, 4, 5, 8, 9)); n.plat(3); n.salle_secrete("bloc_faux"); n.plat(3, ennemi="S")
    n.crevasse_cachee(10, (3, 4, 7)); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 8 — La meute : des loups qui chassent à plusieurs
    n = H_("La meute", "action", ammo=(6, 1))
    n.depart(4); n.plat(6); n.ressort(3); n.plat(3); n.descend(3); n.plat(10, ennemi="L"); n.ressort(4); n.plat(5); n.descend(4)
    n.plat(12, ennemi="LL"); n.astuce("Saute-leur dessus, ou monte hors de leur portée", n.x - 14, max=0)
    n.plat(3, objet="t"); n.mur_fissure(); n.plat(4); n.salle_secrete("bloc_fissure")
    n.plat(10, ennemi="LL"); n.fosse(2); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 9 — La pente de ski (Défi) : Max glisse tout seul
    n = H_("La pente de ski", "action", h=30, sol=4)
    n.depart(4); n.plat(4); n.ski(6, 5, ("pics", "trou", None)); n.salle_secrete("bloc_faux")
    n.plat(3, ennemi="S"); n.ski(5, 4, ("trou", "pics")); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 10 — Le blizzard (Histoire) : vent et visibilité réduite
    n = H_("Le blizzard", "histoire", blizzard=True)
    n.depart(4); n.plat(3, objet="f")
    n.vent(((2, 3, 0), (2, 3, 0), (2, 4, -1)), -0.35); n.plat(5, ennemi="S"); n.plat(3, objet="f")
    n.vent(((2, 3, 0), (3, 3, 1), (2, 3, 0)), -0.4); n.plat(4); n.salle_secrete("bloc_faux")
    n.plat(3, objet="f"); n.vent(((2, 4, 0), (2, 3, 0)), -0.3); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 11 — Les sources chaudes : geysers qui propulsent, vapeur
    n = H_("Les sources chaudes", "exploration", h=24)
    n.depart(4); n.plat(3); n.geyser(5); n.plat(4, ennemi="Y"); n.fosse(2); n.plat(3)
    n.geyser(5); n.plat(5, ennemi="S"); n.salle_secrete("bloc_fissure"); n.plat(3); n.descend(6); n.plat(4)
    n.geyser(6); n.plat(4, ennemi="Y"); n.porte(4)
    L.append(n.fini())

    # 12 — Le lac gelé (Défi) : la glace craque si on reste immobile
    n = H_("Le lac gelé", "trahison")
    n.depart(4); n.plat(3); n.lac(10); n.plat(4, ennemi="L"); n.lac(14); n.plat(3)
    n.salle_secrete("plafond"); n.lac(12); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 13 — Les aigles : ils piquent pendant les sauts
    n = H_("Les aigles", "action")
    n.depart(4); n.plat(4, ennemi="A"); n.astuce("Les aigles piquent quand tu sautes : saute quand ils sont loin", 4, max=0)
    n.plateformes([(2, 3, 0), (3, 3, -1), (2, 3, 0)], fond="vide"); n.plat(4, ennemi="A")
    n.plateformes([(3, 3, 1), (2, 2, 0), (3, 3, -1)], fond="vide"); n.plat(4, ennemi="C")
    n.salle_secrete("bloc_faux"); n.plat(3, ennemi="A"); n.plateformes([(2, 3, 0), (3, 4, 0)], fond="vide"); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 14 — Le froid mordant : de brasero en brasero
    n = H_("Le froid mordant", "exploration", froid=True)
    n.depart(4); n.plat(2, objet="f"); n.astuce("Le froid te gagne : réchauffe-toi aux braseros", 3)
    n.neige(10); n.plat(3, ennemi="C"); n.plat(3, objet="f"); n.neige(8, ennemi="S"); n.fosse(2); n.neige(8)
    n.plat(2, objet="f"); n.salle_secrete("bloc_fissure"); n.neige(10); n.glissant(5); n.plat(2, objet="f")
    n.neige(8, ennemi="C"); n.plat(4); n.porte(4)
    L.append(n.fini())

    # 15 — La grotte de glace (Histoire) : le reflet de Max dans le sol gelé
    lv = miroir("La grotte de glace", "histoire", pics_reflet=(9, 10, 18, 27, 28, 37, 46, 47, 58, 59, 70, 81, 82, 93, 104, 105, 116, 127, 128),
                pics_max=(13, 23, 32, 41, 51, 63, 75, 87, 98, 110, 121, 132), largeur=140)
    lv["monde"] = 2; lv["palette"] = "glace"; lv["decor"] = "glace"
    lv["triggers"].append({"zone": [4, 1, 1, 10], "max": 0, "act": [["hint", "La glace reflète Max… et son reflet a ses propres pics !"]]})
    L.append(lv)

    # 16 — Les drapeaux du col : grimper aux cordes dans le vent
    n = H_("Les drapeaux du col", "exploration", h=22)
    n.depart(4); n.plat(3); n.corde(5); n.plat(3, ennemi="A"); n.vent(((2, 3, 0), (2, 3, 0)), 0.35)
    n.plat(3); n.corde(5); n.plat(4, ennemi="C"); n.salle_secrete("bloc_faux"); n.plat(3)
    n.descend(6); n.plat(3); n.corde(6); n.plat(3, ennemi="A"); n.vent(((2, 3, 0), (3, 3, 0)), -0.35); n.plat(3); n.porte(4)
    L.append(n.fini())

    # 17 — La chute de séracs : des blocs de glace tombent en cascade
    n = H_("La chute de séracs", "action", palette="glace")
    n.depart(3); n.plafond_bas(24, chutes=[(4, 20), (8, 16), (12, 14), (16, 12), (20, 10)])
    n.plat(3, ennemi="Y"); n.stalactites(10, 3, "cascade"); n.plat(3); n.salle_secrete("plafond"); n.plat(2)
    x = n.fuite_effondrement(18)
    for tr in n.trig:
        if tr.get("zone") and tr["act"][0][0] == "collapse" and tr["act"][0][1] >= x:
            tr["lethal"] = True
    n.plat(3); n.porte(4)
    L.append(n.fini())

    # 18 — Le col du vent (Défi) : le vent change de sens
    n = H_("Le col du vent", "action")
    n.depart(4); n.plat(3)
    x = n.vent(((2, 3, 0), (2, 3, 0), (2, 3, -1)), 0.4); n.winds[-1].append(150)
    n.plat(5, ennemi="L"); n.salle_secrete("bloc_faux"); n.plat(3)
    x = n.vent(((2, 3, 0), (3, 3, 1), (2, 3, 0), (2, 3, 0)), -0.45); n.winds[-1].append(120)
    n.plat(4); n.porte(4)
    L.append(n.fini())

    # 19 — La caverne du yéti (grande épreuve) : tout le monde de la neige réuni
    n = H_("La caverne du yéti", "action", palette="glace", h=22)
    n.depart(4); n.neige(6); n.glace_crevasse(6); n.plat(3, ennemi="L"); n.pont_corde(9); n.plat(3, ennemi="Y")
    n.geyser(5); n.plat(3); n.lac(8); n.plat(3, ennemi="C"); n.stalactites(9, 3); n.salle_secrete("bloc_fissure")
    n.plat(3, ennemi="A"); n.crevasse_cachee(8, (2, 5)); n.plat(4, ennemi="L"); n.porte(4)
    L.append(n.fini())

    L.append(boss_yeti())
    for i, lv in enumerate(L):
        lv["fin"] = FIN_HIMALAYA[i + 1]
        lv.setdefault("monde", 2)
    return L


# =====================================================================
#  Vérification
# =====================================================================
def appliquer(lv, morts):
    g = [list(r) for r in lv["map"]]
    H, W = len(g), len(g[0])
    porte = None
    for y in range(H):
        for x in range(W):
            if g[y][x] == "D":
                porte = (x, y)
    # plateformes mobiles : un trajet horizontal sert de pont ; un monte-charge relie le bas et le haut
    liens = []
    for (mx, my, mw, dx, dy, _v, *_s) in lv.get("movers", []):
        if dy == 0:
            for xx in range(mx, mx + mw + dx):
                if g[my][xx] == ".":
                    g[my][xx] = "="
        else:
            for yy in (my, my + dy):
                for xx in range(mx, mx + mw):
                    if g[yy][xx] == ".":
                        g[yy][xx] = "="
            for xx in range(mx, mx + mw):
                liens.append(((xx, my - 1), (xx, my + dy - 1)))
                liens.append(((xx, my + dy - 1), (xx, my - 1)))
    # lianes qui se balancent, flèches plantées… : passages décrits par le générateur
    for a_, b_ in lv.get("_liens", []):
        liens.append((tuple(a_), tuple(b_)))
    for tr in lv["triggers"]:
        if tr.get("lethal"):
            continue
        if tr.get("min") is not None and morts < tr["min"]:
            continue
        if tr.get("max") is not None and morts > tr["max"]:
            continue
        acts = []
        for a in tr["act"]:
            acts.extend(a[2:] if a[0] == "later" else [a])
        for a in acts:
            k = a[0]
            if k == "appear":
                x0, y0, w, h = a[1:5]
                for yy in range(y0, y0 + h):
                    for xx in range(x0, x0 + w):
                        g[yy][xx] = "#"
                continue
            if k == "dropspike":
                x0, y0 = a[1], a[2]
                g[y0][x0] = "."
                yy = y0
                while yy + 1 < H and g[yy + 1][x0] not in "#BJ<>c":
                    yy += 1
                if yy + 1 < H:
                    g[yy][x0] = "^"
                continue
            if k == "fall":
                x0, y0, w, h = a[1:5]
                for xx in range(x0, x0 + w):
                    g[y0][xx] = "."
                    yy = y0
                    while yy + 1 < H and g[yy + 1][xx] not in "#BJ<>cgG":
                        yy += 1
                    if yy + 1 < H:
                        g[yy][xx] = "#"
                continue
            if k == "wobble":
                continue
            if k == "fond":
                for xx in range(a[1], a[1] + (a[3] if len(a) > 3 else 1)):
                    g[a[2]][xx] = "."
                continue
            if k in ("collapse", "set", "spikes", "fall"):
                x0, y0, w, h = a[1:5]
                ch = {"collapse": ".", "fall": ".", "spikes": a[5] if len(a) > 5 else "^", "set": a[5] if len(a) > 5 else "."}[k]
                for yy in range(y0, y0 + h):
                    for xx in range(x0, x0 + w):
                        if 0 <= yy < H and 0 <= xx < W:
                            g[yy][xx] = ch
            elif k == "door":
                porte = (a[1], a[2])
    return g, porte, liens


O2_CASES = 40   # cases qu'on peut nager sans respirer (le jeu en permet ~70 : bonne marge)


FROID_CASES = 70   # cases parcourues loin d'un brasero (le jeu en permet bien plus)


def accessible(g, porte, liens=(), depart=None, eau=None, bulles=(), chaud=None, pluie=frozenset()):
    H, W = len(g), len(g[0])
    air_bulles = set(bulles)

    def mouille(x, y):
        return eau is not None and y >= eau and 0 <= x < W and 0 <= y < H and libre(x, y)

    def libre(x, y):
        if x < 0 or x >= W or y < 0:
            return False
        if y >= H:
            return True
        return g[y][x] not in "#J<>()^vcgG=qnziyVK~%*{}8"  # B, x, F, o, _ sont traversables (dynamite / chute / illusion / fantôme / dalle)

    def mortel(x, y):
        return 0 <= y < H and 0 <= x < W and g[y][x] in "^vR"

    def porteur(x, y):
        return 0 <= y < H and 0 <= x < W and g[y][x] in "#BJ<>()cgG=qnziyVK~%*{}8"   # q (ressort fragile) compte comme un simple sol

    def debout(x, y):
        if 0 <= y < H and 0 <= x < W and g[y][x] == "|":
            return True
        if mouille(x, y) and not mortel(x, y):
            return True   # sous l'eau, on peut se tenir n'importe où
        return y < H - 0 and libre(x, y) and y + 1 < H and porteur(x, y + 1) and not mortel(x, y)

    def chute(x, y):
        while y < H:
            if mortel(x, y) or not libre(x, y):
                return None
            if debout(x, y):
                return (x, y)
            y += 1
        return None

    start = depart
    for y in range(H):
        for x in range(W):
            if g[y][x] == "P" and start is None:
                start = (x, y)
    if not start:
        return False, "pas de départ", set()
    vus = {start: FROID_CASES if chaud is not None else O2_CASES}
    pile = [start]
    while pile:
        x, y = pile.pop()
        o2 = vus[(x, y)]
        if (x, y) == porte:
            return True, "", set(vus)
        cibles = []
        dans_eau = mouille(x, y)
        if dans_eau:
            for ddx in (-1, 0, 1):
                for ddy in (-1, 0, 1):
                    if (ddx or ddy) and mouille(x + ddx, y + ddy) and not mortel(x + ddx, y + ddy):
                        if ddx and ddy and not (libre(x + ddx, y) and libre(x, y + ddy)):
                            continue
                        cibles.append((x + ddx, y + ddy))
            if y != eau:   # sous la surface : pas de saut, on nage
                cibles_sauts = False
            else:
                cibles_sauts = True
        else:
            cibles_sauts = True
        for dx in (-1, 1):
            if libre(x + dx, y) and not mortel(x + dx, y):
                c = chute(x + dx, y)
                if c:
                    cibles.append(c)
        ressort = y + 1 < H and g[y + 1][x] in "JV*"
        haut = (6 if ressort else 1 if x in pluie else 2) if cibles_sauts else 0
        for apex in range(haut, 0, -1):
            if all(libre(x, y - r) for r in range(1, apex + 1)):
                break
        else:
            apex = 0
        if apex:
            for dx in range(-4, 5):
                for dy in range(-apex, 8):
                    if dx == 0 and dy == 0:
                        continue
                    lim = 4 if dy >= -1 else (2 if dy >= -2 else 3)
                    if ressort:
                        lim = 3
                    if abs(dx) > lim:
                        continue
                    tx, ty = x + dx, y + dy
                    if not debout(tx, ty):
                        continue
                    a = y - apex
                    pas = 1 if dx > 0 else -1
                    ok = True
                    for c in range(x + pas, tx + pas, pas) if dx else []:
                        bas = ty if c == tx else y - 1
                        for r in range(a, bas + 1):
                            if not libre(c, r) or mortel(c, r):
                                ok = False
                                break
                        if not ok:
                            break
                    if ok and dx == 0:
                        ok = all(libre(x, r) for r in range(a, ty + 1)) if ty < y else ok
                    if ok:
                        cibles.append((tx, ty))
        if g[y][x] == "|":
            for dy in (-1, 1):
                if 0 <= y + dy < H and (g[y + dy][x] == "|" or debout(x, y + dy)):
                    cibles.append((x, y + dy))
        for a_, b_ in liens:
            if a_ == (x, y):
                cibles.append(b_)
        for c in cibles:
            if chaud is not None:
                no = FROID_CASES if c in chaud else o2 - max(1, abs(c[0] - x))
                if no < 0:
                    continue
            elif mouille(*c) and c not in air_bulles and (c[1] > eau or g[eau - 1][c[0]] not in ".o"):   # sous la roche : pas d'air
                no = (o2 if dans_eau and (x, y) not in air_bulles and (y > eau or g[eau - 1][x] not in ".o") else O2_CASES) - 1
                if no < 0:
                    continue
            else:
                no = O2_CASES
            if vus.get(c, -1) < no:
                vus[c] = no
                pile.append(c)
    return False, "porte inaccessible", set(vus)


def acces(lv, g, porte, liens, depart=None):
    bulles = []
    for y, row in enumerate(lv["map"]):
        for x, c in enumerate(row):
            if c == "u":
                yy = y
                while yy >= 0 and g[yy][x] not in "#B":
                    bulles.append((x, yy))
                    yy -= 1
    chaud = None
    if lv.get("froid"):
        chaud = set()
        for y, row in enumerate(lv["map"]):
            for x, c in enumerate(row):
                if c == "f":
                    chaud.update((x + dx, y + dy) for dx in range(-2, 3) for dy in range(-2, 3))
        for y, row in enumerate(lv["map"]):
            for x, c in enumerate(row):
                if c == "P":
                    chaud.add((x, y))
    pluie = set()
    for a, b in lv.get("pluies", []):
        pluie.update(range(a, b + 1))
    return accessible(g, porte, liens, depart, lv.get("eau"), bulles, chaud, pluie)


def verifier(niveaux):
    erreurs = 0
    for i, lv in enumerate(niveaux):
        rows = lv["map"]
        if len(set(len(r) for r in rows)) != 1:
            print(f"✗ {i+1:2d} {lv['name']}: lignes de longueurs différentes"); erreurs += 1; continue
        txt = "".join(rows)
        if txt.count("P") != 1 or txt.count("D") != 1:
            print(f"✗ {i+1:2d} {lv['name']}: P={txt.count('P')} D={txt.count('D')}"); erreurs += 1; continue
        tnt_dispo = lv["ammo"][1] + txt.count("t")
        if lv.get("_tnt", 0) > tnt_dispo:
            print(f"✗ {i+1:2d} {lv['name']}: dynamite {tnt_dispo} < {lv['_tnt']} nécessaires"); erreurs += 1
        for morts in range(4):
            g, porte, liens = appliquer(lv, morts)
            ok, pourquoi, _ = acces(lv, g, porte, liens)
            if not ok:
                print(f"✗ {i+1:2d} {lv['name']} (morts={morts}): {pourquoi}")
                erreurs += 1
                break
        # des pics de 3 cases ou plus qui jaillissent juste devant Max ne se sautent pas (retour du 1-9)
        for tr in lv["triggers"]:
            if "zone" not in tr or tr.get("air"):
                continue
            for a in tr["act"]:
                if a[0] == "spikes" and (a[5] if len(a) > 5 else "^") == "^" and a[3] >= 3 and 0 < a[1] - tr["zone"][0] <= 4:
                    print(f"✗ {i+1:2d} {lv['name']}: {a[3]} cases de pics jaillissent {a[1] - tr['zone'][0]} cases devant Max (x={a[1]}) : trop large pour un saut")
                    erreurs += 1
        if lv.get("eau") is None and lv.get("monde") != 4:
            ilots = ilots_pieges(lv)
            if ilots:
                print(f"✗ {i+1:2d} {lv['name']}: des pièges ne laissent qu'une case pour atterrir entre deux dangers en {sorted(ilots)[:4]}")
                erreurs += 1
    return erreurs


VITESSE_ROCHER = [1.3, 1.35, 1.45, 1.5, 1.55, 1.55, 1.6, 1.6, 1.65, 1.65]


def adoucir(lv):
    """Courbe de difficulté : flèches synchronisées et espacées au début, rochers et crues plafonnés."""
    a = lv["act"]
    lv["arrowRate"] = max(lv.get("arrowRate", 110), 105 if a < 4 else 90)
    if a < 4:
        lv["arrowSync"] = True
    for tr in lv["triggers"]:
        for act in tr["act"]:
            if act[0] == "boulder":
                act[4] = min(act[4], VITESSE_ROCHER[a])
            elif act[0] == "flood":
                act[2] = round(act[2] * 0.85, 3)


def fleches_poison(lv, deja):
    """Lanceurs ( et ) = flèches empoisonnées. Actes 1-3 : bois uniquement ; actes 4-5 : un sur deux ;
    actes 6-10 : surtout empoisonnées (tout empoisonné dans les Défis)."""
    a = lv["act"]
    rows = [list(r) for r in lv["map"]]
    n_poison = 0
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c not in "<>":
                continue
            if a < 3:
                poison = False
            elif a < 5:
                poison = (x + y) % 2 == 0 or lv.get("defi")
            else:
                poison = lv.get("defi") or x % 3 != 0
            if poison:
                r[x] = "(" if c == "<" else ")"
                n_poison += 1
    lv["map"] = ["".join(r) for r in rows]
    if n_poison and not deja[0]:
        deja[0] = True
        lv["triggers"].insert(0, {"zone": [3, 1, 1, len(rows) - 2], "act": [["hint", "Pointe rouge = flèche empoisonnée : impossible à casser, évite-la !"]]})


def pieces(lv):
    """Sème des pièces d'or sur des cases sûres et accessibles (elles servent à gagner des émeraudes)."""
    W = len(lv["map"][0])
    g, porte, liens = appliquer(lv, 0)
    ok, _, vus = acces(lv, g, porte, liens)
    if not ok:
        return
    rows = lv["map"]
    interdit = set()
    for tr in lv["triggers"]:
        if "zone" in tr:
            zx, _, zw, _ = tr["zone"]
            interdit.update(range(zx - 1, zx + zw + 1))
    def sur(x, y):
        return x not in interdit and rows[y][x] == "." and rows[y + 1][x] in "#~" and rows[y - 1][x] == "." \
            and all(rows[y][x + d] not in "^vx" for d in (-1, 1))
    cands = sorted(c for c in vus if sur(*c) and 3 < c[0] < W - 4)
    voulu = max(3, min(7, W // 12))
    if not cands:
        return
    pas = max(1, len(cands) // voulu)
    lv["coins"] = [list(c) for c in cands[pas // 2::pas][:voulu]]


def point_de_sauvegarde(lv, plage=(0.35, 0.7), deja=()):
    """Place un drapeau au milieu des niveaux longs, sur une case sûre, accessible,
    d'où la porte reste atteignable, loin des pièges et des zones de déclenchement."""
    W = len(lv["map"][0])
    if W < 40 or lv.get("mirror") or lv.get("boss"):
        return
    g, porte, liens = appliquer(lv, 0)
    ok, _, vus = acces(lv, g, porte, liens)
    if not ok:
        return
    interdit = set()
    for tr in lv["triggers"]:
        if "zone" in tr:
            zx, _, zw, _ = tr["zone"]
            interdit.update(range(zx - 1, zx + zw + 1))
    for c in lv.get("crushers", []):
        interdit.update(range(c[0] - 2, c[0] + 3))
    for m in lv.get("movers", []):
        interdit.update(range(m[0] - 1, m[0] + m[2] + m[3] + 1))
    for w in lv.get("winds", []):
        interdit.update(range(w[0] - 1, w[1] + 2))
    rows = lv["map"]
    def sur(x, y):
        if x in interdit or not (0 < y < len(rows) - 1):
            return False
        if lv.get("eau") is not None and y >= lv["eau"]:
            return False   # dans les abysses, le drapeau est toujours planté hors de l'eau
        for dx in (-1, 0, 1):
            if rows[y][x + dx] in "^vxcoJ<>" or rows[y + 1][x + dx] not in "#~":
                return False
        return rows[y - 1][x] == "." and rows[y][x] == "."
    cands = sorted((c for c in vus if sur(*c)), key=lambda c: abs(c[0] - W * (plage[0] + plage[1]) / 2))
    for c in cands:
        if not (plage[0] * W <= c[0] <= plage[1] * W):
            continue
        if any(abs(c[0] - d[0]) < 10 for d in deja):
            continue
        if acces(lv, g, porte, liens, depart=c)[0]:
            lv["checkpoint"] = list(c)
            return


# =====================================================================
#  Pièges surprises « à la Level Devil » : plus aucune ligne droite tranquille
# =====================================================================
def _occupees(lv):
    """Colonnes déjà prises par un piège, un déclencheur ou un objet mobile."""
    occ = set()
    for tr in lv["triggers"]:
        if "zone" in tr:
            zx, _, zw, _ = tr["zone"]
            occ.update(range(zx - 1, zx + zw + 1))
    for k in ("movers", "crushers", "winds", "vines", "flames", "beams", "secrets", "glacons", "jets", "moulins", "grele"):
        for e in lv.get(k, []):
            if k in ("winds", "grele"): occ.update(range(e[0] - 1, e[1] + 2))
            elif k == "moulins": occ.update(range(e[0] - e[2] - 3, e[0] + e[2] + 4))
            elif k == "movers": occ.update(range(e[0] - 1, e[0] + e[2] + e[3] + 2))
            elif k == "secrets": occ.update(range(e[0] - 1, e[0] + e[2] + 1))
            elif k == "vines": occ.update(range(e[0] - 6, e[0] + 7))
            else: occ.update(range(e[0] - 2, e[0] + 3))
    return occ


def lignes_droites(lv, mini=5):
    """Suites de colonnes où il ne se passe rien : un seul sol, à la même hauteur, sans ennemi ni piège."""
    g = lv["map"]; H = len(g); W = len(g[0])
    occ = _occupees(lv)
    px = next(x for y in range(H) for x in range(W) if g[y][x] == "P")
    porte = next(x for y in range(H) for x in range(W) if g[y][x] == "D")
    def sol(x):
        if x in occ or not (px + 5 <= x <= W - 6) or abs(x - porte) < 4:
            return None
        for xx in (x - 1, x, x + 1):
            if any(g[y][xx] not in ".#o" for y in range(H)):
                return None
        fl = [y for y in range(1, H - 1) if g[y][x] in ".o" and g[y + 1][x] == "#"]
        if len(fl) != 1:
            return None
        y = fl[0]
        if y < 4 or any(g[yy][x] != "#" for yy in range(y + 1, H)) or any(g[yy][x] not in ".o" for yy in range(y - 3, y + 1)):
            return None
        return y
    runs, cur = [], []
    for x in range(1, W - 1):
        y = sol(x)
        if y is not None and (not cur or cur[-1][1] == y):
            cur.append((x, y)); continue
        if len(cur) >= mini: runs.append(cur)
        cur = [(x, y)] if y is not None else []
    if len(cur) >= mini: runs.append(cur)
    return [(r[0][0], len(r), r[0][1]) for r in runs]


def _plafond(g, x, y):
    """Ligne du plafond au-dessus de (x, y) si c'est de la pierre pleine jusqu'en haut, sinon None."""
    c = y - 1
    while c >= 0 and g[c][x] in ".o":
        c -= 1
    if c < 0 or y - c < 4 or any(g[r][x] != "#" for r in range(0, c + 1)):
        return None
    return c


def _p_trou(lv, g, x, L, y, r, H):
    k = r.choice((2, 3, 3, 4)); w = 2
    if L < k + w + 2: return None
    return k + w + 1, [{"zone": [x, 1, 1, H - 2], "act": [["collapse", x + k, y + 1, w, H - y - 1, 0], ["shake", 3]]}]
def _p_sous_pieds(lv, g, x, L, y, r, H):
    if L < 7: return None
    return 6, [{"zone": [x + 1, 1, 1, H - 2], "act": [["collapse", x + 2, y + 1, 3, H - y - 1, 44], ["shake", 2]]}]
def _p_pics(lv, g, x, L, y, r, H):
    k = r.choice((2, 3, 4)); n = r.choice((1, 2, 2))
    if L < k + n + 2: return None
    return k + n + 1, [{"zone": [x, 1, 1, H - 2], "act": [["spikes", x + k, y, n, 1]]}]
def _p_mur_trou(lv, g, x, L, y, r, H):
    if L < 8: return None
    return 7, [{"zone": [x, 1, 1, H - 2], "act": [["appear", x + 3, y, 1, 1], ["collapse", x + 4, y + 1, 1, H - y - 1, 0]]}]
def _p_fausse_alerte(lv, g, x, L, y, r, H):
    if L < 11: return None
    return 10, [{"zone": [x, 1, 1, H - 2], "act": [["shake", 6], ["wobble", x + 3, y + 1, 50], ["wobble", x + 4, y + 1, 50]]},
                {"zone": [x + 5, 1, 1, H - 2], "act": [["collapse", x + 7, y + 1, 2, H - y - 1, 0]]}]
def _p_coince(lv, g, x, L, y, r, H):
    if L < 10: return None
    return 9, [{"zone": [x + 3, 1, 1, H - 2], "act": [["spikes", x, y, 2, 1], ["later", 12, ["spikes", x + 7, y, 2, 1]]]}]
def _p_bloc(lv, g, x, L, y, r, H):
    if L < 8: return None
    c = _plafond(g, x + 5, y)
    if c is None: return None
    return 7, [{"zone": [x, 1, 1, H - 2], "act": [["fall", x + 5, c, 1, 1, 8]]}]
def _p_change(lv, g, x, L, y, r, H):
    if L < 10: return None
    return 9, [{"zone": [x, 1, 1, H - 2], "act": [["collapse", x + 3, y + 1, 2, H - y - 1, 0]], "max": 0},
               {"zone": [x + 2, 1, 1, H - 2], "act": [["collapse", x + 6, y + 1, 2, H - y - 1, 0]], "min": 1}]
def _p_saut(lv, g, x, L, y, r, H):
    """Un petit trou visible ; dès qu'on saute, l'autre bord s'effondre et le trou s'élargit."""
    if L < 8: return None
    rows = [list(l) for l in g]
    for yy in range(y + 1, H):
        rows[yy][x + 2] = "."
    g[:] = ["".join(l) for l in rows]
    return 7, [{"zone": [x + 1, 1, 2, y + 1], "air": True, "act": [["collapse", x + 3, y + 1, 1, H - y - 1, 0]]}]


REJETS = {}


_SOL_ILOT = set("#BxJ<>cgGqnziyVK~%*{}8")


def _ilots(g):
    """Cases d'une seule largeur où l'on tient debout, coincées entre deux dangers (pics, lave ou trou)."""
    H, W = len(g), len(g[0])
    def danger(x, y):
        if g[y][x] in "^vR" or g[y + 1][x] in "^vR":
            return True
        return all(g[yy][x] not in _SOL_ILOT for yy in range(y + 1, min(H, y + 4)))
    r = set()
    for y in range(2, H - 1):
        for x in range(2, W - 2):
            if g[y][x] == "." and g[y + 1][x] in _SOL_ILOT and g[y][x - 1] not in _SOL_ILOT and g[y][x + 1] not in _SOL_ILOT \
                    and danger(x - 1, y) and danger(x + 1, y):
                r.add((x, y))
    return r


def ilots_pieges(lv):
    """Îlots d'une case qui n'existent pas sur la carte de départ : ce sont les pièges qui les créent."""
    base = _ilots([list(r) for r in lv["map"]])
    out = set()
    for morts in range(4):
        g, _, _ = appliquer(lv, morts)
        out |= _ilots(g) - base
    return out


def _jouable(lv):
    for morts in range(4):
        g, porte, liens = appliquer(lv, morts)
        if not acces(lv, g, porte, liens)[0]:
            return False
    # Les pièges surprises ne doivent jamais se combiner pour laisser une seule case où atterrir
    # entre deux dangers (ex. 1-9 : pics qui jaillissent puis trou juste derrière) : c'est infaisable en vrai.
    if "_ilots0" in lv and ilots_pieges(lv) - lv["_ilots0"]:
        return False
    return True


PIEGES = {"trou": _p_trou, "sous_pieds": _p_sous_pieds, "pics": _p_pics, "mur_trou": _p_mur_trou,
          "fausse_alerte": _p_fausse_alerte, "coince": _p_coince, "bloc": _p_bloc, "change": _p_change, "saut": _p_saut}


def pimenter(lv, graine, maximum=None):
    """Remplit chaque ligne droite d'au moins un piège surprise, toujours différent du précédent.
    `maximum` : nombre de surprises au plus (premier niveau du jeu)."""
    import random
    r = random.Random(graine)
    g = list(lv["map"]); H = len(g)
    prec = None
    poses = 0
    lv["_ilots0"] = ilots_pieges(lv)   # ceux du niveau dessiné à la main, avant les surprises
    for x0, L, y in lignes_droites(lv):
        x, reste = x0, L
        while reste >= 6 and (maximum is None or poses < maximum):
            noms = [k for k in PIEGES if k != prec]
            r.shuffle(noms)
            for nom in noms:
                avant = list(g)
                res = PIEGES[nom](lv, g, x, reste, y, r, H)
                if res:
                    used, trs = res
                    lv["triggers"].extend(trs)
                    lv["map"] = list(g)
                    if not _jouable(lv):
                        del lv["triggers"][-len(trs):]
                        g[:] = avant; lv["map"] = list(g)
                        REJETS[nom] = REJETS.get(nom, 0) + 1
                        continue
                    prec = nom; poses += 1
                    x += used + 1; reste -= used + 1
                    break
            else:
                break
    lv["map"] = g
    # trous et piliers visibles qui trahissent : le bord d'en face recule, le pilier s'écroule sous les pieds
    W = len(g[0])
    for x in range(3, W - 6) if maximum is None else ():
        if r.random() > 0.45:
            continue
        col = [g[yy][x] for yy in range(H)]
        # pilier fin (une épaisseur, vide dessous), large de 2 ou 3, entouré de vide
        if g[1][x] == ".":
            pass
        ys = [yy for yy in range(2, H - 2) if g[yy][x] == "#" and g[yy - 1][x] == "." and all(g[k][x] == "." for k in range(yy + 1, H))]
        if ys and g[ys[0]][x - 1] != "#":
            yy = ys[0]; w = 0
            while g[yy][x + w] == "#" and all(g[k][x + w] == "." for k in range(yy + 1, H)) and g[yy - 1][x + w] == ".":
                w += 1
            if 2 <= w <= 3 and not (set(range(x - 1, x + w + 1)) & _occupees(lv)):
                # « lethal » : le vérificateur garde le pilier (on a le temps de rebondir dessus)
                lv["triggers"].append({"zone": [x, yy - 2, w, 2], "act": [["collapse", x, yy, w, 1, 28]], "lethal": True})
                poses += 1
    # pics visibles qui glissent de deux cases quand on arrive
    for y in range(2, H - 1):
        ligne = g[y]
        x = 1
        while x < len(ligne) - 8:
            if ligne[x] == "^" and ligne[x - 1] != "^" and g[y + 1][x] == "#" and r.random() < 0.5:
                n = 1 + (ligne[x + 1] == "^")
                if ligne[x + n] != "^" and all(g[y][xx] in ".o" and g[y + 1][xx] == "#" and g[y - 1][xx] in ".o" for xx in list(range(x - 3, x)) + list(range(x + n, x + n + 4))):
                    occ = _occupees(lv)
                    if not (set(range(x - 3, x + n + 4)) & occ):
                        lv["triggers"].append({"zone": [x - 2, 1, 1, H - 2], "act": [["set", x, y, n, 1, "."], ["spikes", x + 2, y, n, 1]]})
                        if not _jouable(lv):
                            lv["triggers"].pop(); REJETS["glisse"] = REJETS.get("glisse", 0) + 1
                            x += 1; continue
                        poses += 1
                        x += n + 4
                        continue
            x += 1
    lv.pop("_ilots0", None)
    return poses


def drapeaux(lv):
    """Niveaux des mondes : un seul drapeau, au milieu du niveau."""
    W = len(lv["map"][0])
    lv.pop("checkpoint", None)
    if W < 40:
        return
    zones = [(0.42, 0.62)]
    pris = []
    for a, b in zones:
        lv["checkpoint"] = None
        point_de_sauvegarde(lv, (a, b), pris)
        c = lv.pop("checkpoint", None)
        if not c:
            # pas d'endroit sûr au milieu (sous la roche des abysses, seule l'île refuge convient) : on élargit
            point_de_sauvegarde(lv, (0.3, 0.75), pris)
            c = lv.pop("checkpoint", None)
        if c:
            pris.append(c)
    if pris:
        lv["checkpoints"] = pris


INCA_ORIG = [1, 2, 3, 4, 6, 7, 8, 9, 12, 16, 19, 21, 27, 31, 32, 42, 51, 74, 94, None]


def main():
    anciens = []
    for a, fn in enumerate([acte1, acte2, acte3, acte4, acte5, acte6, acte7, acte8, acte9, acte10]):
        for lv in fn():
            lv["act"] = a
            anciens.append(lv)
    assert len(anciens) == 100, len(anciens)
    deja = [False]
    for i, lv in enumerate(anciens):
        lv["orig"] = i + 1
        adoucir(lv)
        fleches_poison(lv, deja)
        point_de_sauvegarde(lv)
        pieces(lv)
    # Monde 1 : les 20 niveaux incas. Mondes 2 à 5 (provisoires) : les 80 autres anciens niveaux.
    retires = set(x for x in INCA_ORIG if x) | {10}
    autres = [lv for lv in anciens if lv["orig"] not in retires]
    inca = monde_inca()
    PALETTE_INCA = ["jungle", "jungle", "crypte", "jungle", "jungle", "jungle", "crypte", "jungle", "sanctuaire", "crypte",
                    "mines", "mines", "mines", "cascades", "sanctuaire", "jungle", "crypte", "jungle", "jungle", "sanctuaire"]
    for i, lv in enumerate(inca):
        lv["act"] = min(4, i // 4)
        lv["palette"] = PALETTE_INCA[i]
        if INCA_ORIG[i]:
            lv["orig"] = INCA_ORIG[i]
        # moins de bulles d'Archibald pendant le jeu : l'histoire est racontée en fin de niveau
        for tr in lv["triggers"]:
            tr["act"] = [a for a in tr["act"] if a[0] != "say"]
        lv["triggers"] = [tr for tr in lv["triggers"] if tr["act"]]
        adoucir(lv)
        if not lv.get("boss") and not lv.get("mirror"):
            lv["_pieges"] = pimenter(lv, 1000 + i, maximum=1 if i == 0 else None)
        drapeaux(lv)
        pieces(lv)
    # Monde 3 : les 3 premiers niveaux sont les essais des abysses (ils remplacent 3 anciens niveaux)
    mer = monde_abysses()
    for i, lv in enumerate(mer):
        lv["act"] = 3
        adoucir(lv)
        if not lv.get("boss"):
            lv["_pieges"] = pimenter_mer(lv, 3000 + i)
        drapeaux(lv)
        pieces(lv)
    nua = monde_nuages()
    for i, lv in enumerate(nua):
        lv["act"] = 4
        adoucir(lv)
        if not lv.get("boss"):
            lv["_pieges"] = pimenter_ciel(lv, 4000 + i)
        drapeaux(lv)
        pieces(lv)
    cite = monde_or()
    for i, lv in enumerate(cite):
        lv["act"] = 4
        adoucir(lv)
        if not lv.get("boss"):
            lv["_pieges"] = pimenter(lv, 5000 + i)
        drapeaux(lv)
        pieces(lv)
    him = monde_himalaya()
    for lv in him:
        lv["act"] = 2
        lv.setdefault("palette", "himalaya")
        for tr in lv["triggers"]:
            tr["act"] = [a for a in tr["act"] if a[0] != "say"]
        lv["triggers"] = [tr for tr in lv["triggers"] if tr["act"]]
        if lv["palette"] == "himalaya":
            # dehors : pas de plafond, on voit le ciel
            rows = [list(r) for r in lv["map"]]
            for x in range(1, len(rows[0]) - 1):
                if rows[1][x] == ".":
                    rows[0][x] = "."
            lv["map"] = ["".join(r) for r in rows]
            lv.setdefault("decor", "himalaya")
        adoucir(lv)
        if not lv.get("boss") and not lv.get("mirror") and not lv.get("ski"):
            lv["_pieges"] = pimenter(lv, 2000 + him.index(lv))
        drapeaux(lv)
        pieces(lv)
    # Mondes 3 à 5 : les essais des abysses, puis les anciens niveaux restants (les plus difficiles)
    # identifiants stables : la sauvegarde suit chaque niveau même s'il change de place
    for monde, (titre, texte) in zip((inca, him, mer, nua, cite), INTROS_MONDES):
        monde[0]["intro"] = {"titre": titre, "texte": texte}
    for i, lv in enumerate(inca): lv["id"] = f"inca-{i+1}"
    for i, lv in enumerate(him): lv["id"] = f"him-{i+1}"
    for i, lv in enumerate(mer): lv["id"] = f"aby-{i+1}"
    for i, lv in enumerate(nua): lv["id"] = f"nua-{i+1}"
    for i, lv in enumerate(cite): lv["id"] = f"or-{i+1}"
    for lv in autres: lv["id"] = f"old-{lv['orig']}"
    ordre_v2 = [lv["id"] for lv in inca] + [lv["id"] for lv in autres]
    ordre_v3 = [lv["id"] for lv in inca] + [lv["id"] for lv in autres[:20]] + ["mer-1", "mer-2", "mer-3"] + [lv["id"] for lv in autres[23:]]
    niveaux = inca + him + mer + nua + cite
    assert len(niveaux) == 100, len(niveaux)
    err = verifier(niveaux)
    print("Pièges refusés par le vérificateur :", REJETS)
    print("Pièges surprises :", " ".join(f"{lv['id']}:{lv.get('_pieges', 0)}" for lv in inca + him + mer + nua + cite))
    for lv in niveaux:
        lv.pop("_pieges", None)
        lv.pop("_tnt", None)
        lv.pop("_liens", None)
        lv.pop("_plongee", None)
    with open(SORTIE, "w", encoding="utf-8") as f:
        f.write("/* Généré par outils/niveaux.py — ne pas modifier à la main. */\n")
        f.write("window.TEMPLE_ACTS = " + json.dumps(ACTES, ensure_ascii=False) + ";\n")
        f.write("window.TEMPLE_ORDRE_V2 = " + json.dumps(ordre_v2) + ";\n")
        f.write("window.TEMPLE_ORDRE_V3 = " + json.dumps(ordre_v3) + ";\n")
        f.write("window.TEMPLE_LEVELS = [\n")
        for lv in niveaux:
            f.write("  " + json.dumps(lv, ensure_ascii=False) + ",\n")
        f.write("];\n")
    tailles = [len(lv["map"][0]) for lv in niveaux]
    print(f"{len(niveaux)} niveaux écrits, largeur {min(tailles)}–{max(tailles)} cases, {err} erreur(s)")
    print("Himalaya :", ", ".join(f"{i+1} {lv['name']} ({len(lv['map'][0])}×{len(lv['map'])})" for i, lv in enumerate(him)))
    print("Cité d'or :", ", ".join(f"{lv['name']} ({len(lv['map'][0])}×{len(lv['map'])})" for lv in cite))
    print("Nuages :", ", ".join(f"{lv['name']} ({len(lv['map'][0])}×{len(lv['map'])})" for lv in nua))
    print("Abysses :", ", ".join(f"{lv['name']} ({len(lv['map'][0])}×{len(lv['map'])})" for lv in mer))
    print("Monde inca :", ", ".join(f"{i+1} {lv['name']} ({len(lv['map'][0])}×{len(lv['map'])}, {len(lv.get('checkpoints', []))} drapeau(x))" for i, lv in enumerate(inca)))
    sys.exit(1 if err else 0)


if __name__ == "__main__":
    main()
