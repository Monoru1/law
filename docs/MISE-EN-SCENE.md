# Mise en scène

Une scène plein écran où les personnages vivent tant que le joueur réfléchit. Trois couches, qui ne se mélangent pas.

| Couche             | Rôle                                     | Dépendances                  |
| ------------------ | ---------------------------------------- | ---------------------------- |
| `stage/`           | Qui fait quoi, quand le joueur peut agir | Aucune : testable sans écran |
| `web/`             | Image, son, commandes, textes            | WebGL 2, Web Audio           |
| `private/<scène>/` | Répliques, portraits, gestes, choix      | Des données                  |

## Les neuf états

`ENTER_SCENE` → `AMBIENT_IDLE` ⇄ `CHARACTER_SPEAKING` → `WAITING_FOR_DECISION` ⇄ `PLAYER_OBSERVING` → `PLAYER_DECISION` → `CHARACTER_REACTION` → `CONSEQUENCE` → `EXIT_SCENE`

Une scène est un graphe de temps (`Beat`). Chaque temps joue une liste d’indications (`Cue`), puis enchaîne ou attend un choix.

**Règle garantie par le code :** le choix transmis ne contient aucune durée. Attendre dix secondes ou une heure donne le même résultat, et l’écran le dit au joueur.

## Un personnage

Chaque acteur a sa propre horloge : respiration irrégulière, clignements, regard, déglutition, habitudes. Une humeur (`calm`, `ashamed`, `afraid`…) règle ces rythmes. Les yeux bougent avant la tête. Personne ne cligne en même temps que le voisin : un test le vérifie.

L’image, elle, est **un portrait fixe déformé en direct** par la carte graphique : paupières, iris, sourcils, mâchoire, cou, épaules, mains, objet tenu. Aucune vidéo n’est nécessaire pour l’attente, et elle ne boucle jamais.

Trois niveaux, du plus léger au plus lourd :

1. **Geste** (`gesture`) : une courbe appliquée au portrait.
2. **Pose clé** (`pose`) : une autre image de la même personne, échangée pendant un clignement.
3. **Prise** (`take`) : une vidéo courte. Si elle n’est pas téléchargée, le jeu direct écrit dans `else` prend sa place. Personne n’attend un chargement.

Les poses clés d’un visage sont rangées côte à côte dans un atlas. Chaque case ne contient que la zone qui change (yeux, bouche ou visage entier) : le raccord ne se voit pas. Un acteur prend la case `front` quand il regarde le joueur, `open` quand sa voix monte. **Les lèvres s’ouvrent donc pour de vrai**, au rythme de la voix.

Les prises vidéo sont détourées (`tools/prepare_take.py`) : l’image à gauche, la découpe à droite, dans le même fichier. Elles se fondent dans n’importe quelle pièce, devant n’importe quelle foule.

## Les lieux

Un lieu (`SetDef`) est une donnée. Trois sortes :

- `room` : une table, des gens assis. Tourner la tête, c’est se déplacer le long de la pièce ; ce qu’on ne regarde pas perd sa lumière et sa netteté.
- `place` : une image avec son relief. Elle bouge avec la tête, il y pleut, la brume passe, les ampoules vacillent, les foules peintes respirent. Les choix sont posés sur les choses.
- `road` : la route de nuit, calculée. Tant que le joueur réfléchit, les derniers mètres s’étirent sans jamais finir.

`overlays` ajoute des éléments à une image selon la partie : le même endroit peut se remplir ou se vider. On change de lieu avec `{ do: 'set', id, how }`.

## Une longue histoire

- Un temps peut calculer ses indications, sa suite et ses choix à partir de ce qui s’est passé (`Live`).
- `mark` retient un fait qui n’est pas une preuve ; `learn` retient une preuve.
- `save: 'chapitre'` sauvegarde. On reprend exactement là, et revenir à un chapitre efface les suivants.
- Les cinq lieux suivants se chargent pendant qu’on joue. Si l’un d’eux manque, le temps de l’histoire s’arrête au lieu de sauter.

## Commandes

|         | Tourner la tête | Se pencher               | Choisir              | Passer une réplique |
| ------- | --------------- | ------------------------ | -------------------- | ------------------- |
| Souris  | Vers les bords  | Molette                  | Clic                 | Clic                |
| Clavier | ← →             | Espace ou E              | ↑ ↓ Entrée, ou 1 à 9 | Entrée              |
| Tactile | Glisser         | Toucher pendant un choix | Toucher              | Toucher             |
| Manette | Stick           | Gâchettes                | Croix, A             | A                   |

Regarder un détail un peu plus d’une seconde le fait remarquer. Un détail peut offrir une nouvelle raison au moment du choix. La manette est codée mais n’a pas été essayée avec un appareil réel.

## Ajouter une scène

1. Un portrait par personnage : 1086 × 1448, même caméra, même bord de table. `tools/prepare_character.py`, puis `tools/prepare_poses.py` pour ses poses.
2. Une image par lieu : `tools/prepare_place.py`.
3. Écrire `production.ts` : distribution, lieux, répliques, temps, choix.
4. `pnpm check:scene private/<scène>` joue des milliers de parties sans écran. Il signale les répliques et les lieux absents, les temps que personne n’atteint, les histoires sans fin, les sauvegardes incomplètes.
5. `pnpm build:scene private/<scène>`.

Ni `stage/` ni `web/` ne changent.

## Comparaison des techniques

Estimation pour **une personne, une scène** : une attente et trois réactions, soit 20 secondes d’images. Les tarifs vidéo viennent de comparatifs publics de décembre 2026 ; ils sont à confirmer sur le bouton de génération.

|                                | Portrait vivant                | Vidéo générée                                            | 3D temps réel                                             |
| ------------------------------ | ------------------------------ | -------------------------------------------------------- | --------------------------------------------------------- |
| Coût par personne et par scène | 1 image, plus 1 à 3 poses clés | Environ 50 crédits (MAGI-2) à 140 (Seedance 2.5 en 720p) | Un modèle, puis un long travail de visage et d’animation  |
| Réalisme au repos              | Celui de la photo              | Très bon                                                 | Dépend entièrement du modèle ; le visage est le point dur |
| Grands gestes                  | Non                            | Oui                                                      | Oui                                                       |
| Parole                         | Mâchoire seulement             | Bonne, mais une prise par réplique et par langue         | Bonne avec des formes de visage                           |
| Réagit à tout moment           | Oui                            | Non : prises prévues d’avance                            | Oui                                                       |
| Attente sans boucle visible    | Oui                            | Non                                                      | Oui                                                       |
| Poids                          | 0,15 à 0,25 Mo par image       | Quelques Mo par prise                                    | Variable                                                  |
| Ajouter une langue             | Rien à refaire                 | Tout refaire dès que l’on voit les lèvres                | Resynchroniser                                            |

**Essayé le 23 décembre 2026.** Quatre prises MAGI-2 en 1080p, 10 crédits les 4 secondes. L’identité tient, le jeu est juste, le raccord avec le portrait passe. La 3D n’a pas été essayée.

**Retenu.** Portrait vivant partout, poses clés pour le regard et la parole, une à trois prises par chapitre pour les moments où tout le corps répond.

**Ce qui trancherait :** la même réaction, jouée en portrait vivant puis en vidéo, montrée à cinq personnes sans dire laquelle est laquelle.

## Limites connues

- Pas de rotation franche de la tête hors des prises filmées.
- La bouche s’ouvre et se ferme avec la voix, mais ne forme pas chaque son.
- Les performances n’ont été vérifiées que sur un processeur sans carte graphique. La définition baisse d’elle-même si l’affichage ralentit, et un mode allégé existe. À mesurer sur un vrai ordinateur et un vrai téléphone.
- La manette n’a jamais été essayée avec un appareil réel.
