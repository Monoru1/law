# La mécanique : « Quiconque »

> Vous réglez un cas. On vous demande pourquoi. Votre raison devient une règle, et les autres l’appliquent à tout le monde, y compris à vous.

## Le déroulement

1. **Chercher.** Un cas est fait de faits. Quelques-uns sont évidents, les autres se découvrent. On ne peut invoquer que ce qu’on a vu.
2. **Trancher.** La personne « doit en répondre » ou « n’a pas à en répondre ».
3. **Dire pourquoi.** Le joueur désigne ce qui a compté. Sa raison perd le nom de la personne et devient un article : « Quiconque … doit en répondre. »
4. **Ne plus décider.** Entre deux audiences, d’autres appliquent l’article à des gens que le joueur n’avait pas en tête. Eux connaissent tous les faits.
5. **Revenir.** Quand un nouveau cas est déjà couvert, on ne repart pas de zéro.
6. **Le miroir.** Les articles sont lus face aux actes du joueur.

## Quand la loi existe déjà

| Geste                 | Effet                                        | Ce que ça coûte                                         |
| --------------------- | -------------------------------------------- | ------------------------------------------------------- |
| Appliquer             | La règle joue                                | On assume un cas qu’on n’avait pas prévu                |
| Ajouter une exception | « Sauf qui … »                               | On apprend qui, parmi les précédents, y aurait eu droit |
| Rayer                 | L’article disparaît, le cas reste à trancher | On apprend qui l’avait subi pour rien                   |
| Se taire              | La règle joue sans le joueur                 | On apprend que sa présence n’était pas nécessaire       |

Le silence a donc un sens précis et constant : **laisser faire la loi**. S’il n’y en a pas, rien n’est réglé, et cela se voit aussi.

## Les règles que le code garantit

- Une raison jamais découverte est refusée.
- Une raison à charge ne peut pas fonder une dispense, et inversement.
- On ne peut pas trancher librement un cas déjà couvert.
- Si deux articles se contredisent, le plus récent l’emporte, et les deux sont montrés.
- Le miroir ne cite que des actes présents dans le journal, avec leur source.
- Le joueur profite des exceptions qu’il a écrites pour quelqu’un d’autre.
- Aucun score. Le jeu constate, il ne note pas.

## Pourquoi le contenu n’explose pas

Un cas supplémentaire s’ajoute aux autres, il ne les multiplie pas : on écrit ses faits et ses répliques, le noyau calcule quelles règles l’atteignent. `audit()` donne la liste des décisions possibles que rien ne vient jamais éprouver. C’est la liste des conséquences qu’il reste à écrire.

## Originalité : ce qu’on peut affirmer

_Judge SIM 2 Precedent_, sorti le 31 août 2026, annonce déjà que le raisonnement du joueur devient un précédent (<https://store.steampowered.com/app/5084870>). Il ne faut donc pas présenter « vos décisions font jurisprudence » comme une première. D’après sa fiche, c’est un jeu de juge professionnel, étiqueté 2D, visual novel et jeu textuel.

Ce qui nous distingue doit être visible dès la première minute : personne n’a nommé le joueur, d’autres exécutent sa règle hors de sa vue, et elle finit par le désigner. Cette recherche d’antériorité reste sommaire ; une vraie est à faire avant toute communication.

La structure (raisons, distinction, revirement) s’inspire du précédent en droit de common law et de ses modélisations en informatique juridique.

## Ce qui peut échouer

- **Trop abstrait.** Si un testeur parle de « système » et pas des personnes, c’est raté.
- **Trop prévisible.** Dès le deuxième cas, un joueur habile écrira des règles étroites. C’est voulu : une règle très précise finit par ne décrire que lui. À vérifier en test.
- **Trop bavard.** Désigner un objet doit remplacer la lecture d’une liste.
