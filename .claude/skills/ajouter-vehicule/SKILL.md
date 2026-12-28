---
name: ajouter-vehicule
description: Ajoute un véhicule au simulateur Plein Gaz, ou recale le son d'un véhicule existant. À utiliser dès que l'utilisateur veut ajouter, créer ou intégrer une voiture ou un moteur (« ajoute une Golf GTI », « mets un V12 »), ou rendre le son d'un véhicule plus fidèle.
---

# Ajouter un véhicule

Un véhicule est un objet de `CARS` dans `index.html`. La page, le sélecteur et le dessin du moteur le lisent automatiquement. Le travail consiste à trouver les bonnes valeurs, puis à mettre à jour les tests et la documentation.

Avant toute modification, créer une branche : `git switch -c vehicule-<id>`. Ne jamais travailler sur `master`.

## 1. Fixer la version exacte

Modèle, année, code moteur, marché, boîte. La puissance, les rapports et le son en dépendent. Si la demande laisse plusieurs versions très différentes, demander laquelle ; sinon prendre la plus emblématique et le dire.

## 2. Chercher les données

Recouper chaque valeur sur deux sources, constructeur ou fiche technique de préférence. Ne jamais présenter une valeur devinée comme officielle : la marquer `ESTIMATION` en commentaire, comme dans les objets existants.

- **À trouver** : cylindrée, alésage, course, compression, ordre d'allumage, régime maxi, ralenti, couple maxi et puissance maxi avec leurs régimes, rapports et pont, masse, Cx, réservoir, pneus, empattement, répartition des masses, 0 à 100 km/h.
- **À estimer** en partant du véhicule existant le plus proche : inertie, frottements, longueurs d'échappement, transmission, niveaux sonores.
- **Son** : 3 à 5 enregistrements de la voiture avec échappement d'origine, si possible. Relever le ralenti, les harmoniques dominantes et les résonances fixes. Garder les mesures dans un commentaire, jamais l'audio dans le dépôt. Sans référence réelle, l'écrire en commentaire et dans le compte rendu.

## 3. Écrire l'objet

Copier l'objet le plus proche et l'ajouter à la fin de `CARS` :

| Moteur | Partir de |
|---|---|
| 4 cylindres atmosphérique | `s2000` |
| 6 cylindres atmosphérique, moteur à plat | `c997` |
| V8 ou V atmosphérique | `mustang` |
| Essence turbo | `supra` |
| Diesel | `megane` |

Lire les commentaires de `c997` pour le sens et l'unité de chaque champ. Les pièges :

- **Unités** : `displacement` en m³ (1997 cm³ = `1.997e-3`), alésage et course en mm, longueurs en m, `turbo.boost` en bar relatif.
- **`order` et `fireAngles`** vont ensemble : `order[k]` s'allume à `fireAngles[k]`, sur 720°. Un moteur à allumage irrégulier a des angles irréguliers.
- **`bank`, `header`, `cylGain`** sont indexés par numéro de cylindre, pas par ordre d'allumage.
- **`bank`** : toujours deux groupes, 0 et 1, aussi égaux que possible, même pour un moteur en ligne (groupes du collecteur). Tout mettre dans un seul groupe fait diverger le son (`NaN`).
- **`header`** : longueurs légèrement différentes d'un cylindre à l'autre, sinon le son est trop propre.
- **`torqueNm`** : couple au frein à pleine charge, à pleine pression pour un turbo. Vérifier que `Nm × tr/min / 7023,5` redonne la puissance officielle en ch. Le premier point est à 0 tr/min et le dernier dépasse le rupteur.
- **Traction** : `rearShare` est la part de masse sur l'essieu moteur, donc avant, et `cgH` est négatif (voir `megane`).
- **`meshTeeth`** : autant de valeurs que de rapports.
- **`tags`** : mots de recherche, la casse et les accents sont ignorés (configuration, turbo, origine, génération, année).
- **`intro`** se place devant « calculé en direct… » : « Un V8 crossplane ».
- **Sans calage de cames à seuil** : `camRpm: 99999, camName: ''`.

Limites actuelles du moteur audio, à signaler avant de les contourner :

- Régime : la table de remplissage s'arrête à 9600 tr/min. Au-delà, agrandir `TN` dans `engineCore`.
- Seulement deux bancs, `layout` parmi `flat`, `inline`, `vee`, `tips` parmi 1, 2, 4.
- 3, 5, 10 et 12 cylindres tournent sans diverger, mais leur son et leur dessin n'ont jamais été validés.
- Pas de rotatif, de deux-temps, d'électrique ni de compresseur mécanique.

## 4. Contrôler l'objet

```sh
node .claude/skills/ajouter-vehicule/scripts/check.mjs <id>
```

Quelques secondes : champs manquants, tailles, unités, puissance, vitesse théorique, stabilité du son. Corriger tous les `ÉCHEC` avant de continuer.

## 5. Régler

Dans cet ordre, pour ne pas masquer une erreur physique par un filtre :

1. **Couple et ralenti**, puis **0 à 100 km/h** : `launchRpm`, `mu`, `clutchMax`, jamais en faussant la masse ou le couple officiels.
2. **Timbre** : `header`, `collector`, `crossover`, `muffler`, `tail`.
3. **Silencieux** : `valveLoss`, `valveCut`, `bypass`.
4. **Niveaux** : `exhaustLevel`, `intakeLevel`, `mechLevel`, `subLevel`, `turbo.whine`, `pops`. Volume comparable aux autres véhicules.
5. **`voices`** en dernier : c'est un égaliseur.

Pour écouter, `CAR=<id> node tests/render.mjs --vehicules <dossier>` écrit `route-<id>.wav` et `balayage-<id>.wav`. Claude ne peut pas juger un son à l'oreille : comparer des mesures, et demander à l'utilisateur d'écouter.

## 6. Mettre à jour les tests

Un véhicule ajouté casse des valeurs écrites en dur. Lancer `grep -nE "supra|megane|cinq|quatre|children.length" tests/*.mjs` et traiter :

- `tests/render.mjs` : ajouter `<id>: [ralenti, couple maxi, régime du couple maxi, 0-100]` à la table `V`, `'vehicules:<id>'` à la file `q`, et corriger le titre de la section. Les valeurs attendues viennent de la fiche technique, pas du résultat du simulateur. Le test accepte ±45 tr/min, ±5 % et ±0,35 s.
- `tests/touch.mjs` : nombre de véhicules (deux contrôles), nombre de résultats par filtre, plage de ralenti, liste des réservoirs, liste des `id` du contrôle de mise en page sur ordinateur. Garder `supra` en dernier dans la boucle de sélection : les contrôles suivants en dépendent.

Ne pas élargir une tolérance pour faire passer un véhicule.

## 7. Mettre à jour la documentation

- `README.md` : tableau des véhicules, et la phrase sur les six rapports si elle devient fausse.
- `index.html` : la balise `<meta name="claude:search">`, qui cite les véhicules.

## 8. Vérifier

Pendant le réglage, lancer en parallèle les sections utiles au seul véhicule ajouté :

```sh
CAR=<id> node tests/render.mjs --vehicules & CAR=<id> node tests/render.mjs --regulateur & CAR=<id> node tests/render.mjs --conso & wait
```

Chercher `ÉCHEC` dans les sorties : `wait` masque les codes de retour. À la fin, lancer les deux suites complètes. `render.mjs` répartit déjà ses sections sur plusieurs processus.

```sh
node tests/render.mjs
node tests/touch.mjs
```

Regarder aussi le dessin du moteur, le compte-tours et le sous-titre dans la page.

## 9. Rendre compte

Donner les sources, les valeurs estimées, les écarts entre mesures et fiche technique, et ce qui reste à valider à l'oreille. Ne pas committer ni pousser sans demande : une fusion sur `master` met le site en ligne.
