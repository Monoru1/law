# THE LAW: REBIRTH — v2

Reconstruction depuis zéro. Le moteur est ici ; le contenu jouable reste privé et n'est pas déployé. La version publique est toujours celle de `main`.

| Où                      | Quoi                                                                           |
| ----------------------- | ------------------------------------------------------------------------------ |
| `core/`                 | Le système de loi, en TypeScript pur, sans moteur de rendu                     |
| `stage/`                | La mise en scène : acteurs, réalisateur, histoire longue, parcours automatique |
| `web/`                  | Le rendu, la route, le son, les menus, les sauvegardes                         |
| `tools/`                | Préparer portraits, poses, prises filmées et lieux                             |
| `docs/MISE-EN-SCENE.md` | Comment une scène vit, et comment en ajouter une                               |
| `docs/MECANIQUE.md`     | La mécanique signature et ses règles exactes                                   |
| `docs/ARCHITECTURE.md`  | Comparaison des moteurs, recommandation, langues                               |
| `docs/DECISIONS.md`     | Ce qui est décidé, ce qui attend Ryad                                          |
| `docs/COLLABORATION.md` | Qui fait quoi, comment reprendre le travail                                    |
| `docs/ARCHIVE.md`       | Où retrouver l'intégralité de la première version                              |

```sh
pnpm install
pnpm check   # format, types, tests
pnpm check:scene private/<scène>   # joue des milliers de parties sans écran
pnpm build:scene private/<scène>   # produit dist/ (SITE=https://… pour les liens partagés)
```

Ce dépôt est public. Le scénario, les révélations et les fins n'y figurent pas.

## Mise en ligne

`dist/` est le site complet : rien d’autre n’est publié. Il se dépose tel quel sur le projet Netlify `the-law-rebirth`, séparé de l’ancienne production. `dist/version.json` dit quel commit est en ligne. `web/_headers` ferme le site aux moteurs de recherche et n’autorise aucune ressource extérieure.
