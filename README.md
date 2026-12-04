# tupasse

https://moneyfo.github.io/tupasse/

Choisis ta licence, puis ton semestre.

- Les **ECTS servent de coefficients** (une matière à 5 ECTS compte 5 fois).
- Tu remplis les notes que tu as déjà. Ce qui reste à passer, tu le laisses vide.
- Règles de compensation du [règlement général des études UPF 2025-2026](https://www.upf.pf/sites/default/files/2025-09/RGE%202025-2026.pdf) (art. 12.1), proposées par
  [hunixcode](https://github.com/hunixcode) dans la [PR 1](https://github.com/MoneyFo/tupasse/pull/1) :
  - le **bloc disciplinaire** (DS, ou DS-A et DS-B) doit avoir 10 : il n'est pas compensable ;
  - les autres blocs (TS, LS, ES) se compensent avec lui : la **moyenne du semestre** doit avoir 10 ;
  - un semestre sans bloc DS (licence pro) n'a que la condition de moyenne.

  Le site affiche la moyenne de chaque bloc et la note à avoir **sur chaque épreuve restante** pour la condition la plus serrée.
- Bouton **« validée ? »** sur chaque matière : pour une matière déjà acquise (redoublement).
  Elle sort du calcul : sa note ne compte pas.
- Chaque matière a **1 à 6 CC** (2 par défaut, qui comptent pareil sauf si tu changes leurs pourcentages avec le bouton « % », ex. 60 / 40 ou 25 / 65 / 10) et **1 rattrapage**. Le nombre se règle par matière (menu « épreuves », « 1 note » pour un stage ou un examen unique) ou pour tout le semestre (règles de calcul).
- Tant qu'il reste des CC à passer, le site donne la note à viser au(x) CC restant(s).
  Quand tous les CC sont notés et que le semestre n'est pas validé, il donne la note à viser au rattrapage
  (bouton « rattrapage ? » sur chaque matière ; celles sous 10 sont cochées par défaut).
- Les deux cas de rattrapage (seconde chance) du règlement (art. 5.2), choisis par l'enseignant de chaque UE : un cas par défaut
  dans les règles de calcul, et un bouton « cas 1 / cas 2 » sur chaque matière :
  - cas 1 : il remplace la moyenne des CC s'il est meilleur ;
  - cas 2 : il compte pour 50 % de la note si c'est mieux que la moyenne des CC.
- **Absence injustifiée à un CC** : le règlement dit que le rattrapage compte pour toute la note. Le site ne le gère pas ;
  à la place, choisir « 1 note » pour la matière et y mettre la note du rattrapage.
- **Compensation annuelle** (option, S1 + S2, S3 + S4, S5 + S6) : le bloc DS doit avoir 10 dans chacun des deux semestres,
  et la moyenne de l'année doit avoir 10. Le semestre peut aussi passer seul : le site garde le chemin le plus facile.
- **Matières à choix** (activité d'ouverture, option, LVE…) : un menu sous la matière pour indiquer ce que tu as pris.
- **Sauvegarder / restaurer** : un code court à copier (20 à 40 caractères par semestre rempli, lettres et chiffres) pour
  retrouver ses notes sur un autre appareil. Une faute de frappe est détectée. Si les noms ou l'ordre des matières d'un semestre
  changent dans `licences.js`, les codes de ce semestre faits avant sont refusés ; changer des ECTS ou un bloc ne gêne pas. Les anciens codes (`tupasse:…`) marchent toujours.
- **Une erreur dans la maquette ?** ouvre une issue GitHub pré-remplie avec la licence et le semestre.
- Thème auto / clair / sombre (bouton dans le pied de page).
- La maquette est modifiable : ajouter, renommer, supprimer des matières ou changer leurs ECTS.
- Une **maquette corrigée** arrive aussi chez les anciens visiteurs, avec leurs notes. Exceptions : le semestre a été modifié
  par l'étudiant, ou une matière déjà notée n'existe plus (le bouton « remettre la maquette d'origine » fait alors la mise à jour).
- Une confirmation est demandée avant d'effacer des notes.
- Les notes restent dans ton navigateur (localStorage), rien n'est envoyé nulle part.

Licences disponibles : 22 licences et parcours tirés des 18 maquettes officielles de licence UPF 2024-2028
« Autre licence » avec une maquette vide à remplir.

Les données sont dans `licences.js`, généré à partir des PDF.

Choix faits pour coller au calcul par bloc :
- une licence par parcours quand les semestres diffèrent (Droit général / Excellence, Économie-gestion MCI / CCA,
  Sciences de la vie Biologie / Chimie / Environnement avec la majeure de S4 correspondante) ;
- LAS S2 : le bloc « Santé 2 » (15 ECTS, UE selon la filière) est une seule ligne ;
- licence pro ERME : chaque UE est un bloc ;
- LLCER Anglais : la maquette donne 28 et 24 ECTS en L3 ; on a ajouté la LVE (2) en S5 et le stage (6) en S6 pour arriver à 30.

## Formule

Note d'une matière = `Σ (pourcentage × CC) / Σ pourcentages` (parts égales par défaut), puis le cas de rattrapage choisi.
Moyenne d'un bloc ou du semestre = `Σ (ECTS × note de la matière) / Σ ECTS`.

La note à viser est la plus petite note `x`, la même sur toutes les épreuves restantes, qui donne 10 au bloc DS et 10 à la moyenne du semestre (ou de l'année).
Sans rattrapage c'est direct : `x = (objectif × E − K) / U` (`E` total ECTS, `K` points déjà acquis, `U` poids des CC restants).
Avec un rattrapage, les deux cas (« si c'est mieux ») ne sont pas linéaires : `x` est donc toujours trouvé par dichotomie.
Un rattrapage déjà passé compte même s'il reste des CC ailleurs.

## Fichiers

| fichier | rôle |
|---|---|
| `index.html` | la page : accueil (licence + semestre) et calcul, dans le même fichier |
| `style.css` | le style néobrutaliste, rangé par sections, thème clair et sombre |
| `script.js` | état, calculs, affichage, événements (sommaire en tête de fichier) |
| `licences.js` | les maquettes, généré par `outils/` |
| `tests/calc.test.js` | tests des calculs |
| `outils/parse.py`, `outils/build.py` | extraction des maquettes depuis les PDF de l'UPF |

## Tests

```
node tests/calc.test.js
```

Aucune dépendance : le test charge `licences.js` et `script.js` dans un faux navigateur minimal et compare les
résultats à des valeurs calculées à la main (notes à viser, pourcentages, rattrapage, compensation du semestre et de l'année,
notes d'exemple, sauvegarde et restauration d'un code, maquettes corrigées, confirmations). À lancer après chaque modification des calculs ;
GitHub les lance aussi à chaque envoi (`.github/workflows/tests.yml`).

## Mettre à jour les maquettes

1. Mettre les PDF des maquettes dans un dossier et les convertir : `pdftotext -layout "LICENCE Maths 2024-2028.pdf"` (un `.txt` par PDF).
2. `python3 outils/parse.py DOSSIER` : extrait les matières et signale (`!!`) les semestres dont le total ne colle pas.
3. Corriger ces cas dans `outils/build.py`, puis `python3 outils/build.py DOSSIER` : réécrit `licences.js` et vérifie que chaque semestre fait 30 ECTS.
