# Plein Gaz

Simulateur sonore de moteurs, dans une seule page web. Le son est calculé en direct, allumage par allumage, sans aucun sample.

**Essayer : https://claude.ai/code/artifact/5264565c-302f-41f3-add4-fe7f1b712ac8**

Monte le son, touche l'écran pour démarrer, puis dose les gaz en glissant le pouce sur la pédale. Un casque ou des enceintes rendent mieux les graves.

## Véhicules

| Véhicule | Moteur | Cylindrée | Puissance | Rupteur ou régime maxi |
|---|---|---|---|---|
| Porsche 911 (997.1) Carrera S | M97.01, flat-6 atmosphérique | 3824 cm³ | 355 ch | 7300 tr/min |
| Honda S2000 (AP1) | F20C, 4 en ligne atmosphérique, VTEC | 1997 cm³ | 240 ch | 9000 tr/min |
| Ford Mustang GT (2015) | Coyote, V8 crossplane atmosphérique | 4951 cm³ | 435 ch | 7000 tr/min |
| Toyota Supra Turbo (JZA80) | 2JZ-GTE, 6 en ligne turbo | 2997 cm³ | 330 ch | 6800 tr/min |
| Renault Mégane II 1.5 dCi 105 | K9K 732, 4 en ligne turbo diesel | 1461 cm³ | 106 ch | 4800 tr/min |
| BMW M3 (E92) | S65B40, V8 crossplane atmosphérique | 3999 cm³ | 420 ch | 8400 tr/min |
| Volkswagen Golf IV 1.9 TDI 130 | ASZ, 4 en ligne turbo diesel à injecteurs-pompes | 1896 cm³ | 130 ch | 4900 tr/min |
| Audi A3 1.9 TDI 90 | AGR, 4 en ligne turbo diesel | 1896 cm³ | 90 ch | 4800 tr/min |

Tous ont une boîte à six rapports, sauf l'Audi A3, qui en a cinq. Les valeurs non officielles (inertie, frottements, longueurs d'échappement, etc.) sont marquées `ESTIMATION` dans le code.

## Fonctionnalités

- **Conduite** : accélérateur et frein progressifs, embrayage, cinq ou six rapports, coup de gaz automatique au rétrogradage, antipatinage. Un rapport qui mettrait le moteur en surrégime est refusé.
- **Régulateur de vitesse** : de 20 à 300 km/h, par pas de 1 km/h, ou de 5 en 5 en maintenant le bouton. Freiner le coupe, mais la vitesse reste mémorisée.
- **Compteur kilométrique** : distance parcourue, tous véhicules confondus, à côté du régulateur. Toucher le compteur le remet à 0.
- **Valves d'échappement** : fermées, ouvertes ou automatiques selon le régime et la charge.
- **Trois écoutes** : arrière, habitacle, moteur.
- **Carburant** : consommation instantanée et moyenne, réservoir qui se vide, panne sèche.
- **Affichage** : moteur filaire animé, compte-tours, vitesse et rapport. L'animation du moteur est volontairement ralentie pour rester lisible.
- **Instruments sur grand écran** : ordre d'allumage, état du moteur, spectre, oscilloscope, régime en fonction de la vitesse.
- **Réglages** : courbe d'accélérateur, volume de chaque source sonore, crépitements, ralenti, inertie du volant moteur, adhérence, durée de passage des rapports, rendu pour téléphone ou pour casque et enceintes.

Les réglages, le véhicule choisi, le niveau d'essence de chaque véhicule et le compteur kilométrique sont conservés dans le navigateur (`localStorage`).

## Commandes

Au tactile, un pouce posé dans la moitié basse d'une pédale part de 0 % et ouvre en glissant vers le haut. Posé plus haut, il donne directement la position.

| Action | Clavier AZERTY | Clavier QWERTY | Manette (disposition Xbox) |
|---|---|---|---|
| Gaz | Z ou ↑ | W ou ↑ | RT |
| Plein gaz ou freinage maximal | Maj + pédale | Maj + pédale | |
| Frein | S ou ↓ | S ou ↓ | LT |
| Rapport supérieur | E ou → | E ou → | RB |
| Rapport inférieur | A ou ← | Q ou ← | LB |
| Embrayage | Espace | Espace | A |
| Démarrer ou arrêter le moteur | Entrée | Entrée | Start |
| Valves | V | V | Y |
| Écoute | C | C | X |
| Régulateur | R | R | B |
| Vitesse du régulateur | + et − | + et − | croix haut et bas |

## Fonctionnement

Tout tient dans `index.html`, sans dépendance ni étape de compilation.

1. **Description** : chaque véhicule est un objet de `CARS` (ordre d'allumage, courbe de couple, longueurs d'échappement, rapports de boîte, masse, etc.).
2. **Physique** : `engineCore` calcule, tous les 16 échantillons, l'admission, le couple, l'embrayage, la transmission, l'adhérence et la vitesse de la voiture. Il gère aussi le turbo et l'injection diesel.
3. **Son** : chaque ouverture de soupape d'échappement envoie une impulsion de pression dans un modèle de l'échappement (collecteurs, silencieux, sorties) fait de guides d'ondes. S'y ajoutent l'admission, la mécanique, la transmission, le vent, les pneus et, sur le diesel, le claquement de combustion.
4. **Sortie** : filtres selon l'écoute choisie, saturation douce, limiteur. En mode téléphone, des harmoniques recréent les graves que le petit haut-parleur ne peut pas produire.
5. **Affichage** : le moteur audio transmet son état (régime, vitesse, couple, etc.) à la page, qui dessine le tout sur des `canvas`.

Le calcul tourne dans un `AudioWorklet`, séparé de l'affichage. Si le navigateur ne le permet pas, la page passe à un `ScriptProcessor`.

## Utilisation locale

Ouvre `index.html` dans un navigateur récent, ou sers le dossier :

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

puis va sur http://localhost:8000.

## Tests

Les tests n'ont aucun paquet à installer. Il faut Node.js 22 ou plus récent, et Chromium pour le second.

```sh
node tests/render.mjs   # son et physique, hors navigateur (plusieurs minutes possibles)
node tests/touch.mjs    # interface tactile et repli audio, dans Chromium
```

`touch.mjs` cherche le Chromium de Playwright dans `~/.cache/ms-playwright`. Pour en utiliser un autre : `CHROME=/chemin/vers/chrome node tests/touch.mjs`.

## Ajouter un véhicule

Ajoute un objet à `CARS` dans `index.html`, en partant du véhicule le plus proche. Il apparaît automatiquement dans le sélecteur. Ajuste ensuite les valeurs estimées à l'oreille, et ajoute ses valeurs attendues dans `tests/render.mjs`.

## Crédit

Inspiré de [keir.is/revving](https://keir.is/revving).

Le ralenti de la Ford Mustang GT est réglé d'après [Ford Mustang GT (S550) - engine and exhaust sound](https://commons.wikimedia.org/wiki/File:Ford_Mustang_GT_(S550)_-_engine_and_exhaust_sound_(YouTube_2ceiDjGgpI8).opus), par Cestni dirkač, sous licence [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Le timbre de la BMW M3 E92 est réglé d'après l'enregistrement de ralenti de [2008 BMW M3 E92 s65 V8 Exhaust Sound Recordings](https://archive.org/details/2008-bmw-m3-e92-s65-exhaust-sound-recordings), par Nate Lee, sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Le claquement diesel de la Renault Mégane est réglé d'après [le tracteur John Deere 5820](https://commons.wikimedia.org/wiki/File:WWS_JohnDeereTractor.ogg) de Work With Sounds / Werstas, sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Celui de la Volkswagen Golf IV est réglé d'après [une Passat B5 1.9 TDI](https://commons.wikimedia.org/wiki/File:Volkswagen_Passat_B5_1.9_TDI_(remapped,_185_hp)_-_engine_and_exhaust_sound_(YouTube_12P7SQ_48k4).opus), par tomeko0o3769, sous licence [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Les enregistrements ont servi aux mesures ; ils ne sont pas inclus dans l'application.
