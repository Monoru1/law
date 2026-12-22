# Architecture et moteurs

## Le choix structurant

Le jeu alterne deux situations qui n’ont pas les mêmes besoins.

- **L’audience** : le joueur est assis, le cadre ne bouge presque pas, un visage est en face de lui. Il faut un humain crédible.
- **La marche** : le joueur se déplace dans un lieu modeste. Il faut de la liberté, de la matière et du son.

Vouloir les deux au même niveau en temps réel, c’est devoir produire des visages numériques animés. C’est le poste le plus cher d’un jeu narratif, et celui où l’échec se voit le plus. L’architecture proposée l’évite : **audiences filmées ou précalculées, marche en temps réel, même noyau de règles.**

## Comparaison

Notes de 1 (faible) à 5 (fort). Ce sont des jugements, pas des mesures. Les prix et limites viennent des sources en bas de page.

| Critère                                    | Web, Three.js | Unreal 5           | Unity 6 | Godot 4 |
| ------------------------------------------ | ------------- | ------------------ | ------- | ------- |
| Qualité visuelle atteignable               | 3             | 5                  | 4       | 3       |
| Liberté de gameplay                        | 4             | 5                  | 5       | 5       |
| Simplicité de production pour nous         | 5             | 1                  | 2       | 4       |
| Compatibilité matérielle                   | 4             | 2                  | 4       | 4       |
| Coût                                       | 5             | 4                  | 4       | 5       |
| Maintenabilité (texte, tests, relecture)   | 5             | 2                  | 3       | 5       |
| Distribution                               | 5 : un lien   | 3 : téléchargement | 4       | 4       |
| Capacité à produire les chapitres suivants | 4             | 4                  | 4       | 4       |
| Accessibilité pour l’équipe                | 5             | 1                  | 2       | 3       |

- **Unreal** est gratuit jusqu’à 1 M$ de revenus par produit, puis prélève 5 %. Meilleure image. Ses cartes et ses Blueprints sont des fichiers binaires : ni Claude ni Astra ne peuvent les relire ou les corriger dans une revue de code, et tout reposerait sur le poste de Ryad.
- **Unity** est gratuit jusqu’à 200 000 $ de revenus et financements, puis 2 310 $ par poste et par an. Aucun avantage décisif pour ce jeu.
- **Godot** est libre et ses scènes sont en texte. Mais son export web se limite à WebGL 2 et à son moteur de rendu allégé : on perdrait l’image haut de gamme et la simplicité du navigateur à la fois. C’est le meilleur repli pour une version de bureau.
- **Three.js** offre WebGL 2 et WebGPU, un lien suffit pour jouer, et l’équipe le connaît. Il ne donnera pas l’image d’Alan Wake 2.

## Recommandation

**Web et Three.js pour la première expérience**, avec audiences filmées ou précalculées. Emballage de bureau ensuite pour les boutiques.

Ce qui me ferait changer d’avis : si la marche libre dans des décors photoréalistes devient le cœur du jeu, Unreal redevient le bon choix, avec une personne qui le maîtrise dans l’équipe.

## Comment trancher vraiment

Une seule scène, la même des deux côtés : une cuisine, une lampe, une chaise, une personne qui lève les yeux.

1. Version web hybride. Version Unreal, sur le poste de Ryad.
2. Mesurer le temps passé, les images par seconde sur un portable sans carte graphique dédiée et sur un téléphone milieu de gamme, le poids du téléchargement.
3. Montrer les deux à cinq personnes, sans dire laquelle est laquelle.
4. Unreal ne l’emporte que si la préférence est nette **et** que le temps passé reste tenable.

Rien n’est perdu dans l’intervalle : `core/` n’échange que du JSON, et ses tests décrivent le comportement attendu d’un portage.

## Couches

```
contenu (JSON validé)  ->  core/ (règles, journal)  ->  mise en scène  ->  rendu, son, vidéo
                                   ^                          |
                                   +---- choix du joueur -----+
```

- Le contenu ne connaît pas le rendu. Le rendu ne décide de rien.
- La sauvegarde est la liste des événements, avec un numéro de version.
- Les décisions du joueur restent sur sa machine.

## Langues

- Français d’abord, anglais dès le premier jour. `audit()` signale toute phrase absente d’une langue.
- Chaque langue construit ses propres phrases : l’article français et l’article anglais sont deux fonctions, pas une phrase traduite morceau par morceau.
- Aucun texte dans les images ni les vidéos : tout écrit est posé par-dessus.
- Voix : une langue bien jouée vaut mieux que deux médiocres. Sous-titres partout.

## Boutique

Sur Steam, les contenus générés par IA livrés avec le jeu (images, sons, voix, textes, traductions) se déclarent comme « pré-générés », et la mention est publique. Il faut donc tenir le registre des ressources dès maintenant.

## Sources, consultées le 22 décembre 2026

- <https://ai-game.dev/blog/unity-vs-unreal-vs-godot>
- <https://gamedevproducer.com/posts/best-game-engine-for-a-solo-developer/>
- <https://threejsresources.com/compare/three-js-vs-godot>
- <https://egmatic.com/blog/steam-ai-disclosure-guide>

Ce sont des sources secondaires : relire les conditions officielles avant tout engagement.
