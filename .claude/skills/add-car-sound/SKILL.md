---
name: add-car-sound
description: Add a car's engine sound to Plein Gaz from its make and model, or make an existing car sound closer to the real one, using openly licensed recordings as the reference. Use this whenever the user names a car, engine or motorbike they want in the app ("ajoute la Golf GTI", "add a BMW M3 E92", "il manque un V10"), says a car sounds wrong or not realistic, or brings an engine recording or a YouTube, Dailymotion or Freesound link for Plein Gaz, even if they never say "skill" or "sample".
---

# Add a car sound to Plein Gaz

Plein Gaz contains no audio files. `index.html` computes every sound from a car's entry in `CARS`: firing order, exhaust lengths, resonances. The app even says "Aucun sample" on screen. So adding a car means writing an entry, and a recording serves to measure the real car and tune that entry. Never embed or commit audio: it would break what the app promises, and usually someone's licence.

`S` below stands for this skill's `scripts` folder. Scripts need Node, plus macOS `afconvert` (built in) or `ffmpeg`.

## 1. Pin down the exact car

Sound depends on engine, not badge: a Golf GTI is a different car in 1984 and 2020. If the make and model leave several engines open, ask which one; if one version is the obvious icon, take it and say so.

The model covers four-stroke piston engines, petrol or diesel, atmospheric or turbo, with two exhaust groups and a redline up to 9500 rpm. Rotary, two-stroke and electric cars need new synthesis code: tell the user instead of faking one.

## 2. Collect the facts

Search for: engine code, layout, firing order, bore, stroke, compression, peak torque and power with their rpm, redline, idle, gear ratios and final drive, mass, drag, tank, tyre size, driven wheels, 0-100 km/h. Prefer two agreeing sources. Whatever stays unofficial gets the comment `ESTIMATION`, as in the existing entries, so that nobody later takes a guess for a fact.

## 3. Find a recording

```bash
node S/find.mjs "BMW M3 E92"
```

It searches the Internet Archive and Wikimedia Commons and prints links for elsewhere. Try the engine code or another spelling when it finds nothing. "Could not be searched" means busy, not empty: retry. Judge each hit by title and description: right car and engine, stock exhaust, no music or talking. Be wary of a "free" licence on what looks like a game, film or TV rip, since the uploader could not grant it.

**YouTube and Dailymotion** are for listening only. Both forbid downloading without written permission, and a Creative Commons label on YouTube does not lift that. So do not use yt-dlp, converter sites, stream addresses or recordings of the playing tab. Commons does host some Creative Commons videos' sound, already imported and reviewed there: those are fine to fetch, and `find.mjs` shows them. Otherwise give the user the link; what they hear ("rough idle, loud induction above 5000") is useful for step 6. If the video is theirs, they can export it from YouTube Studio; if its author agrees, they can ask for the file. The same applies to any site not covered by `fetch.mjs`: the user downloads it under that site's terms (Freesound needs a free account) and gives you the path. Then note its author, licence and page.

**No usable recording?** Common, and fine. Skip to step 5, tune by physics and by comparison with the closest existing car, and tell the user the timbre is an estimate that was not checked against a real one.

## 4. Fetch and measure

```bash
node S/fetch.mjs "archive:<item>/<file>" --car m3e92
```

This shows file, source, author, licence and size, and downloads nothing. Show the user those facts and ask. After a yes, run it again with `--yes`. A yes covers the files you named, not later ones. Prefer WAV or FLAC: MP3 dulls the top end. For `NC` or `ND` licences, ask whether their use fits. The script accepts only the two sites above, checks licence, size and checksum, and saves to `~/.cache/pleingaz-sounds/<car>/`, outside the repository.

```bash
node S/analyze.mjs <audio> --cyl 8 --min 500 --max 8500
```

It lists steady passages with their engine speed. Check them for sense: idle should land near the known idle. Half or double means a wrong `--cyl` or range. Low confidence means noise; do not use it. High confidence is not proof either: music scores best of all, so avoid passages marked `MUSIC?` or `CLIPPED`, and distrust a loaded uneven engine (V8, flat-6) that reads at an odd fraction of the likely speed.

## 5. Write the entry

Read `references/car-entry.md`, then copy the closest existing car in `CARS` and change it. Comments stay in French, like the file. Then:

```bash
node S/check.mjs <id>
```

## 6. Tune against the recording

Write a segments file with the passages from step 4. `throttle` is 0 for idle, else 0 to 1; `valve` 0 closed, 1 open; `view` 0 rear, 1 cabin, 2 engine bay, matching where the microphone was.

```json
[{ "file": "/path/idle.wav", "start": 12, "dur": 3, "rpm": 680, "throttle": 0, "valve": 0, "view": 0 }]
```

```bash
node S/compare.mjs --car <id> --segments segs.json --fit --wav <scratch folder>
```

It reports two separate things, and listeners care most about the second.
- **Colour**, the table: per frequency band, where the synth is too loud (+) or too quiet (-).
- **Life**: rhythm gap, crest, and beat to beat. "Too clean", "no character" or "no depth" means `random` and `pattern` are far below the recording's: a synth that repeats itself exactly sounds dead even with perfect colour. In a listening test the user preferred a Mustang with the right beat-to-beat variation over one that scored better on colour. `idleRough` cures it, and `references/engine-idle.md` explains it.

`references/car-entry.md` maps other symptoms to fields.

`--fit` proposes `voices`, `bankMix` and `idleRough` to paste in. Treat it as a draft: gains stuck at 3.5 or -0.95, or two rows at nearly the same frequency, mean the cause lies elsewhere. With idle recordings only, it holds the driving sound near where it was, since a rich idle bought with strong midrange or a high `bankMix` makes a petrol engine sound like a diesel on the road. After pasting, compare the car with the others:

```bash
node S/levels.mjs <id>
```

It is also the main check when there is no recording: a similar engine should land near its cousins, unless the real one is known to differ.

A recording also contains its microphone, wind and street. Do not chase a perfect match: a gap of 3 to 5 dB is good against a real recording, and passages at several speeds beat a better score on one. With one recording only, say so: the result leans on that microphone.

`--wav` writes files that play the recording and then the synth at equal loudness. Give the user their paths: their ear decides, you cannot hear, and when it disagrees with the numbers, the numbers are missing something. "Saturated" has two causes. Crest under about 6.5 dB at full throttle in `levels.mjs`, well below similar cars, means the output stage is overdriven: lower `exhaustLevel`. If crest is high, look for noise pulsing with the engine, such as a diesel knock made only of noise. Two versions to choose from teach more than one. So far the user has preferred a lively idle with the driving sound left alone over a stronger idle that also colours the road sound. Keep these files out of the repository too.

## 7. Update the tests and README, then run everything

A new car breaks tests that count cars. `references/car-entry.md` lists each place. Run `node tests/render.mjs` first, then `node tests/touch.mjs` in the background. It plays in real time for two to four minutes, needs a quiet machine, and leaves a Chrome process behind if killed. Start it with `CHROME=<skill>/scripts/chrome-test.sh`, which keeps Chrome from opening windows that hide the test pages and freeze them. Split in two halves run together, `ONLY=0,2,3,6` and `ONLY=1,4,5,7`, it takes about a minute and a half. If one check fails, read what it did before calling it flaky: with more cars, a tap can land on the wrong row of a list that now scrolls. It accepts an installed Chrome: `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`. If there is no browser, say it was not run. If a test fails, fix the entry rather than loosening the test.

## 8. Report

Tell the user: which exact version, what is official and what is estimated, which recordings were used with author and licence, the gap before and after, test results, and how to listen. Credit the recordings in the README's `Crédit` section when their licence asks for it. Leave committing to the user.
