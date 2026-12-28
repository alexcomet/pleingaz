# Car entry reference

Contents: fields by origin, engine layouts, symptoms and fields, places to update.

## Fields by origin

| From | Fields |
|---|---|
| Published data | `cyl` `displacement` (m³) `bore` `stroke` (mm) `compression` `order` `redline` `gears` `final` `tank` (L) `mass` (kg, with driver) `cd` `wheelbase` (m) |
| Derived | `fireAngles` `bank` `torqueRpm`/`torqueNm` `wheelR` `tachMax` |
| Recording | `idle` `voices`, and `diesel.knock` for a diesel |
| Copied from the closest car, then adjusted | everything else: mark `ESTIMATION` |

- `torqueNm` is full-load torque at the crank, at full boost for a turbo. Curve must give the official torque and power at their official rpm (ch = Nm × rpm / 7023.5) and continue past the redline.
- `redline` is where the limiter acts, usually a little above the red zone.
- `wheelR`: tyre radius × about 0.97, under load.
- `rearShare` is the weight share on the *driven* axle. For front-wheel drive, `cgH` is negative, because acceleration unloads that axle (see `megane`). For four-wheel drive use a share near 1 and a small `cgH`.
- `camRpm: 99999` when no cam switch can be heard; a real one sets `camRpm`, `camName`, `camLoss`, `camSpan` (see `s2000`).
- `turbo` and `diesel` are objects present only when they apply.
- `name` `short` `sub` `tags` `intro` appear on screen, in French. `sub` ends with power as `420\u00a0ch`. `tags` feeds the search box: layout, cylinders, engine code, country, year.
- `id` is lowercase letters and digits. It is stored in the user's browser, so never rename an existing one.

## Engine layouts

`fireAngles[k]` is when cylinder `order[k]` fires, in crank degrees over 720. Even firing: steps of 720 / cylinders. Uneven engines use their true angles.

`bank[c]` says which of two exhaust groups cylinder `c + 1` feeds. Both groups must be used.
- Flat or vee: first half of the cylinders 0, second half 1. Renumber the cylinders if the maker counts differently, and convert `order` to match.
- Inline 4: pairs `[0, 1, 1, 0]`. Inline 6: `[0, 0, 0, 1, 1, 1]`. With a single pipe, use a short `crossover` (0.06) and large `crossArea` (2.2), which joins the groups.

Each bank's own rhythm makes the character. A crossplane V8 fires unevenly within each bank, hence the burble; a flat-plane V8 fires evenly, hence the scream. Getting `order` and `bank` right matters more than any tuning.

The drawing knows `flat`, `vee` (always drawn at 90°) and `inline`, and 1, 2 or 4 `tips`. A flat or vee needs an even cylinder count.

## Symptoms and fields

| The synth… | Try |
|---|---|
| is too clean or smooth, lacks burble (any view) | `bankMix` first for a V8 or flat-6: at 0 both banks are heard equally and their uneven beats cancel. 0.16 on the 997, up to 0.6 at most: it acts at every speed, and 0.8 sounded like a diesel to the user. Then `idleRough` (see `engine-idle.md`), which acts at idle only. Then wider `header` and `cylGain` spread |
| has the wrong rhythm | `order`, `fireAngles`, `bank` |
| is too dull or too bright everywhere | `valveCut` (Hz: closed, open), then `valveLoss` |
| lacks or has too much bass | `subLevel`, lowest `voices` |
| has a wrong hollow or nasal note | `voices`, `collector` and `muffler` lengths (m) |
| hisses | `tailNoise` |
| lacks induction noise under load | `intakeLevel`, `intake` ([Hz, Q, gain] × 3) |
| is too clean at idle, engine-bay view | `mechLevel`; diesel: `diesel.level`, `diesel.knock` |
| is louder or quieter than other cars | `exhaustLevel` |
| revs too fast or slowly in neutral | `inertia`, `friction` |
| misses the official 0-100 time | estimated fields only: `mu` and `launchRpm` (start), `driveEff`, `inertia`, `wheelJ`, mid-range torque. Never the official figures, nor the test's tolerance |

`voices` rows are `[Hz, Q, gain closed, gain open]`. Gain 0 changes nothing, negative values cut, -1 removes the band. Keep Q at 6 or less, or a note rings by itself.
Keep `valveLoss` below 0.95.

## Places to update

- `index.html`: the entry in `CARS` (add a comma after the previous last car). The car picker follows.
- `tests/render.mjs`: in section `vehicules`, add `id: [idle, Nm, rpm of that torque, 0-100 s]` to `V` and correct the number in its title, written as a word (« Les quatre autres véhicules »); at the end, add `'vehicules:id'` to `q.unshift(...)`. Without that second change the new car is silently not tested.
- `tests/touch.mjs`, all of these:
  - the picker count, `children.length===7` and « sept véhicules » (as of seven cars);
  - the filter counts (`['turbo', 2]`, `['v8', 2]`, `['', 7]`…), for every word that the new `name`, `sub` or `tags` contains;
  - the list of tanks (`'64,50,61,70,60'`, in `CARS` order, plus its message);
  - the keyboard filter check that types `v8` and expects `<=1` result, if the new car is a V8;
  - in phone landscape the list overflows from the sixth car on (`#list` needs `grid-auto-rows:max-content`, or the rows overlap): a test that taps a car must scroll it into view first. The finger-scroll check swipes until the list stops moving, so it adapts to more cars.
- `README.md`: the vehicle table (in French), the gearbox sentence below it if the car does not have six gears, and `Crédit` for recordings.

Single-car runs are quick, and independent ones can run side by side:

```bash
CAR=<id> node tests/render.mjs --vehicules & CAR=<id> node tests/render.mjs --conso & CAR=<id> node tests/render.mjs --regulateur & wait
```
