# THE LAW: REBIRTH — v2

Reconstruction depuis zéro. Rien ici n'est jouable ni déployé : la version publique reste celle de `main`.

| Où                      | Quoi                                                             |
| ----------------------- | ---------------------------------------------------------------- |
| `core/`                 | Le système de loi, en TypeScript pur, sans moteur de rendu       |
| `stage/`                | La mise en scène : acteurs autonomes et réalisateur à neuf états |
| `web/`                  | Le rendu plein écran, le son, les commandes                      |
| `tools/`                | Préparer un personnage à partir d’un portrait                    |
| `docs/MISE-EN-SCENE.md` | Comment une scène vit, et comment en ajouter une                 |
| `docs/MECANIQUE.md`     | La mécanique signature et ses règles exactes                     |
| `docs/ARCHITECTURE.md`  | Comparaison des moteurs, recommandation, langues                 |
| `docs/DECISIONS.md`     | Ce qui est décidé, ce qui attend Ryad                            |
| `docs/COLLABORATION.md` | Qui fait quoi, comment reprendre le travail                      |
| `docs/ARCHIVE.md`       | Où retrouver l'intégralité de la première version                |

```sh
pnpm install
pnpm check   # format, types, tests
pnpm build:scene private/<scène>   # produit dist/
```

Ce dépôt est public. Le scénario, les révélations et les fins n'y figurent pas.
