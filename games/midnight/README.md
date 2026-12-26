# Midnight

You have the last minute of the year. Tap the sky to launch fireworks from the harbor barge. Every lantern a burst touches goes up too, and sets off its neighbors. The preview is a real run. Select it for the MP4 with sound.

**[▶ Play now in your browser](https://raw.githack.com/alexnaughtonjr/HIVEMIND/main/games/midnight/index.html)**

Free, no install.

[![Midnight gameplay: chained fireworks over a harbor, then 2027 written in sparks](media/preview.gif)](media/gameplay.mp4)

## Play

WebGL is required. This folder runs on its own, so it can be hosted by itself: `vendor/` holds copies of Three.js, the bloom pass, and the mobile and high score helpers from `../../shared` and `../shared`. Nothing is loaded from a CDN, and there is no build step.

### Run locally (optional)

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/games/midnight/>. Add `?demo` to watch it play itself.

## Controls

- Tap or click the sky to launch a shell there. It takes a moment to climb, so lead the lanterns.
- The arrows or `WASD` move the aim ring and `Space` fires.
- You hold three shells. One reloads every 1.8 seconds.
- In the final ten seconds shells are free. Hold and drag to keep firing.
- `P` or `Esc` pauses. `R` starts over. `M` mutes.

## Lanterns

- Most lanterns make a small burst that sets off anything close by.
- Gold lanterns burst wide and pay double.
- Violet lanterns throw five sparks, and each spark pops at the end of its flight.
- Lanterns fill the cheer meter, and long chains fill it faster. A full meter makes your next shell a giant.

## Scoring

The first lantern in a chain is worth 50, the second 100, and so on up to 500 for the tenth and every one after it. Gold pays double. At midnight every lantern still in the sky goes up for 50 each, and the new year is written in sparks. The year comes from the clock on your device.

## High scores

The best score stays in this browser only, on this device (`localStorage` key `hivemind.highscore.midnight`). Higher is better. The end card has a button that opens a post on X with your score filled in. Nothing is sent unless you post it.
