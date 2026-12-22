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

## Le décor

Les personnages sont détourés et posés dans une seule pièce. La continuité ne dépend donc plus du fond de chaque portrait. Tourner la tête, c’est se déplacer le long de cette pièce ; ce qu’on ne regarde pas perd sa lumière et sa netteté.

## Commandes

|         | Tourner la tête | Se pencher               | Choisir              | Passer une réplique |
| ------- | --------------- | ------------------------ | -------------------- | ------------------- |
| Souris  | Vers les bords  | Molette                  | Clic                 | Clic                |
| Clavier | ← →             | Espace ou E              | ↑ ↓ Entrée, ou 1 à 9 | Entrée              |
| Tactile | Glisser         | Toucher pendant un choix | Toucher              | Toucher             |
| Manette | Stick           | Gâchettes                | Croix, A             | A                   |

Regarder un détail un peu plus d’une seconde le fait remarquer. Un détail peut offrir une nouvelle raison au moment du choix. La manette est codée mais n’a pas été essayée avec un appareil réel.

## Ajouter une scène

1. Un portrait par personnage : 1086 × 1448, même caméra, même bord de table.
2. `python tools/prepare_character.py portrait.png private/<scène>/assets nom`, puis placer les mains dans le fichier produit.
3. Écrire `production.ts` : répliques, placements, temps, choix.
4. `checkScene()` signale les répliques manquantes et les temps inaccessibles.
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

**Ce qui est mesuré :** le portrait vivant, dans la scène laboratoire. **Ce qui ne l’est pas :** la vidéo et la 3D, faute de ressources. Le lecteur de prises fonctionne (essayé avec une vidéo factice).

**Recommandation provisoire.** Portrait vivant partout, poses clés pour les changements d’expression, une à trois prises vidéo par chapitre pour les gestes que la photo ne sait pas faire. 3D pour les objets et les lieux où l’on marche, pas pour les visages.

**Ce qui trancherait :** la même réaction, jouée en portrait vivant puis en vidéo, montrée à cinq personnes sans dire laquelle est laquelle.

## Limites connues

- Pas de rotation franche de la tête : quelques degrés, au-delà la photo se trahit.
- Un regard baissé sur la photo ne peut pas devenir un vrai regard levé : il faut une pose clé.
- La bouche s’ouvre, mais ne forme pas les sons.
- Les performances n’ont été vérifiées que sur un processeur sans carte graphique. La définition baisse d’elle-même si l’affichage ralentit. À mesurer sur un vrai téléphone.
