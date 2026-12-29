# First Day Back

It's Monday after the holidays and your brain forgot how legs work. Tap the left and right legs, keep your balance, and get to the office before 9:00.

[![First Day Back gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/first-day-back/>. WebGL is required. Add `?demo` to watch it walk itself. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: tap the left or right button, or the left or right half of the screen.
- Computer: `A` or the left arrow moves the left leg. `D` or the right arrow moves the right leg.
- Alternate legs. The same leg twice is a short, wobbly step. Standing still makes you sway.

The best time stays in this browser (`localStorage` key `hivemind.highscore.first-day-back`). "Dare a friend" makes a link with your time to beat.

Built with Three.js r160 (MIT). The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
