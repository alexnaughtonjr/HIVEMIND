# What Day Is It?

It's the week between Christmas and New Year. You are asleep on a flying couch. Grab leftovers, dodge responsibilities, and reach January without learning what day it is.

[![What Day Is It gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/what-day-is-it/>. WebGL is required. Add `?demo` to watch it play itself. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: drag anywhere to steer.
- Computer: move the mouse, or use the arrow keys or `WASD`.
- `P` or `Esc` pauses. The note button mutes.

## Rules

- A run lasts 40 seconds. You have three blankets, and each responsibility you hit takes one.
- Leftovers are 50 points times your combo, up to ×10. A hit resets the combo.
- Ignoring a responsibility at close range is worth 100.
- The moon turns on Do Not Disturb: leftovers come to you for double points and nothing can wake you.
- The final question is worth 2,000. The real day is the wrong answer.

"Dare a friend" makes a link with the same course and your score to beat. The best score stays in this browser (`localStorage` key `hivemind.highscore.what-day-is-it`).

Built with Three.js r160 (MIT). The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
