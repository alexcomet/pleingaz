# Idle roughness

A real engine never fires twice the same way, above all at idle: little air, much leftover exhaust gas. Two parts, both measured by `compare.mjs`:
- **random**: the same cylinder differs from one cycle to the next (about 0.55 to 0.65 dB on the two real V8s measured, 0.2 on a synth without roughness);
- **pattern**: some cylinders are always a little stronger (about 0.7 to 1.2 dB on the same cars).

An entry sets them with an optional field, which fades out completely by 1900 rpm:

```js
idleRough: { cycle: 0.18, cyl: [0.06, -0.23, 0.05, -0.05, 0.19, -0.03, -0.19, 0.22] },
```

`cycle` is the random part, 0.1 to 0.2 for a V8, less for a smooth six. `cyl` has one value per cylinder, averaging about zero, with no regular alternation: a repeating pattern sounds like a fault. Values above 0.25 sound like a misfire.

## If the app does not have it

Check with `grep -c idleRough index.html`. If it is missing, the engine needs this change in `fire(c)`, replacing the line that computes `v`. Tell the user, since it touches code shared by all cars; without the field a car sounds exactly as before.

```js
const ir = car.idleRough, k = ir ? sst((1900 - z[W] * RPM) / 1000) : 0;      // irrégularité du ralenti : entière sous 900 tr/min, nulle dès 1900
rnd(); const v = (1 + z[RND] * (0.025 + 0.03 * (1 - z[FILL]) + (ir ? k * ir.cycle : 0))) * (ir ? 1 + k * ir.cyl[c] : 1);
```

Afterwards the idle test of that car may show a wider speed range. That is the point, within the test's limits.

## Diesels: the clatter

People want to hear the "tac-tac-tac" of a tractor. Two real tractors (John Deere 5820, Ursus C 342, from Work With Sounds on Wikimedia Commons) showed what makes it:
- **It never stops.** Between two hits, the clatter stays at about 0.58 of its average level. Valves, injectors and pistons knock too. Separate bursts with silence between them (0.23) sound wrong.
- **It rings.** The strongest part after the bass is 600 to 1300 Hz, from a block that resonates (Q of 10 to 20), not a click.
- **It is not hiss.** A knock made only of noise sounds like saturation.

How much clatter depends on the car. The user approved both `megane` (about half of the sound at idle, a deliberate tractor effect) and `golf4tdi` (about a quarter, fitted to a real 1.9 TDI). Follow the recording when there is one, and start from `golf4tdi` for a modern car diesel.

If no recording of the exact diesel exists, a tractor with the same number of cylinders and a similar idle speed is a good reference. Search Commons for "WWS" plus the machine. Search one query at a time: several at once get refused.
