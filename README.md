# Jeux mobiles smob-fr

Tous les jeux mobiles de smob-fr, dans un seul dépôt : même technique (web + Capacitor), même code de
publicité et d'achats (`kit/`), mêmes conventions.

| Jeu | Dossier | Genre | Statut (`jeu.json`) et état |
|---|---|---|---|
| Mélo Pop | `jeux/melopop` | match-3 musical, 500 niveaux | production : complet, pubs et achats en mode test |
| Ça Roule | `jeux/ca-roule` | casse-tête de parking : Course, Casse-tête, défi du jour | production : version web en test, pubs et achats en mode test |
| Max et l'Œil de Jade | `jeux/max` | plateforme en paysage, 5 mondes, 100 niveaux | production : jouable de bout en bout, mondes 4 et 5 en test, pubs et achats en mode test |
| Pingo Glisse | `jeux/pingo` | glisse sur la banquise : mode sans fin et aventure (3 mondes, 30 niveaux) | **prototype** (ne touche jamais au code commun, voir `CLAUDE.md`), kit pour la sauvegarde et les statistiques, pas encore de pubs ni d'achats |
| Mécabille | `jeux/billes` | casse-tête de billes en réaction en chaîne, des centaines de niveaux | production : pas encore sur Google Play, pubs et achats en mode test |

- Notes pour le développement avec Claude Code : `CLAUDE.md`, puis `jeux/<nom>/CLAUDE.md`.
- Monétisation : `docs/monetisation.md`. Publication : `docs/publication.md`. Idées : `docs/idees.md`.

```bash
npm install                     # Playwright pour les tests de bout en bout
npx playwright install chromium # une seule fois
npm test                        # tests du kit, conventions, puis tests de chaque jeu
```
