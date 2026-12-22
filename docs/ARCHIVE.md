# Archive de la première version

Les quinze branches de la première version sont toujours sur GitHub, ni modifiées ni supprimées. Le tableau fixe l’état de chacune au 22 décembre 2026.

Une copie hors ligne (`the-law-archive-2026-12-22.bundle`, remise à Ryad) contient tout l’historique, y compris les têtes des demandes de fusion. Elle a été restaurée et comparée branche par branche.

Les étiquettes `archive/2026-12-22/*` existent dans cette copie mais **pas encore sur GitHub** : l’envoi d’étiquettes a été refusé à Claude. Tant qu’elles n’y sont pas, ne supprimer aucune branche. Pour les envoyer :

```sh
git fetch the-law-archive-2026-12-22.bundle 'refs/tags/archive/*:refs/tags/archive/*'
git push origin 'refs/tags/archive/*'
```

| Branche                               | Commit         |
| ------------------------------------- | -------------- |
| `backup/claude-26-octobre`            | `2b2491b4b761` |
| `claude/clever-feynman-k63n2k`        | `6f3c167d4108` |
| `claude/friendly-cannon-96ldmd`       | `3573c3b13ead` |
| `claude/playtest-reporting-wip`       | `8e2dff2bc781` |
| `codex/halloween-integration`         | `2b232f9653d7` |
| `codex/sixieme-place-opening`         | `8c8e13c317d9` |
| `codex/tribunal-opening`              | `2f6acfafa9a7` |
| `design/tribunal-accused-experience`  | `64bcbded18f3` |
| `feat/black-veil-immersive-gameplay`  | `c5df8e33059c` |
| `feat/dinner-family-presence-preview` | `015c3d6e49fb` |
| `feat/landing-red-cinematic-opening`  | `dcb99e30feda` |
| `feat/real-3d-horror-environments`    | `edf7ff232d02` |
| `feat/t0-examen`                      | `d18a177e784a` |
| `main`                                | `c3655e97d6c0` |
| `ux/intensive-pass-20260927`          | `17c614dc889e` |

Consulter une version :

```sh
git switch -c consultation <commit du tableau>
```

Restaurer depuis la copie hors ligne :

```sh
git clone the-law-archive-2026-12-22.bundle law-archive
```

## Ce qui mérite d’être relu avant d’être réécrit

- `src/engine/` sur `main` : le journal d’événements et la relecture ont inspiré `core/`.
- `src/content/sixieme-place-suite.ts` sur `feat/black-veil-immersive-gameplay` : dix scènes écrites, jamais fusionnées.
- `docs/rebirth/canon-2026/` sur `main` : la règle « ne jamais citer ce que le joueur n’a pas dit » en vient.
