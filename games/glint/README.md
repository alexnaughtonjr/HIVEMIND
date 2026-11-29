# Glint

Flick a flat stone across a dusk lake. Time each skip, kiss the lilies, ride the gold vein, and tag the far lamp before the glide dies. A clean crossing takes about a minute. Hunting every lily takes longer.

**[▶ Play now in your browser](https://thehivemindsolutions.com/games/glint/)**

Free, no install.

[![Glint gameplay: a perfect skip on the gold vein](media/preview.gif)](media/gameplay.mp4)

## Play

**[▶ Play now in your browser](https://thehivemindsolutions.com/games/glint/)**

Free, no install. WebGL is required. Three.js is the shared copy at `../../shared/vendor/three.min.js`. Bloom comes from `../../shared/bloom.js`. Nothing is loaded from a CDN, and there is no build step.

### Run locally (optional)

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/games/glint/>. `npx serve .` works the same way.

## Controls

- `A` `D` or the left and right arrows steer. Move the mouse over the lake. On a touch screen, drag the stick.
- `Space`, click the lake, or Flick throws the skip. A soft chime marks the beat, when the moving ring meets the gold ring. The gold mark on the water is where a perfect skip will land.
- The bright center of the lake is the vein. Landing in it adds 50 points and a little glide. A lily is 200 points and restores more glide. Kiss the inner petal and you keep the vein as well.
- Dark reed clumps with a red ribbon snag the landing. A snag is worth 10, breaks a perfect streak, and takes 30 glide.
- A perfect skip is 120, a good one is 70, and a slip is 25. Three perfects in a row add an 80-point Glint bonus. Miss the beat and the stone slips a short hop on its own. Waiting past the beat also drains glide.
- Wind gusts in the second half of the lake shove the stone sideways. Steer back before you land.
- Reach the lamp while glide remains. The lamp adds 600, plus 10 for each point of glide left. Wide of the lamp, the stone washes onto the dark bank.
- `P` or `Esc` pauses. `R` starts over from the dock. `M` mutes.

## High scores

The best score stays in this browser only, on this device (`localStorage` key `hivemind.highscore.glint`). Higher is better. Flick, vein, lily, and streak points are added as you cross. Reaching the lamp adds the finish bonus. If the glide dies or the stone misses the lamp, the run keeps the points already earned. The best is shown in the HUD during the crossing and on the title card. Beating it paints NEW HIGH SCORE! on the end screen. An older save under `games.glint.best` is copied across the first time the game looks.

## Scoring

| Event | Points | Glide |
|---|---|---|
| Perfect skip | 120 | +10 |
| Good skip | 70 | +3 |
| Slip | 25 | −18 |
| Gold vein, on a clean landing | +50 | +6 |
| Lily | +200 | +14 |
| Three perfects in a row | +80 | — |
| Reed snag | 10, and the streak breaks | −30 |
| The lamp | 600 + 10 × glide left | — |

Glide starts at 82 and never rises past 100. At 0 on a landing, the lake keeps the stone.
