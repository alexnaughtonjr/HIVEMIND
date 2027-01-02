# Still Writing 2026

It's 2027 and your hand disagrees. Cross out every wrong year on the paperwork before it gets filed.

[![Still Writing 2026 gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/still-2026/>. Add `?demo` to watch it play itself. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: drag a finger across a form to cross out the year.
- Computer: hold the mouse button and drag across a form.
- Leave forms that already say 2027 alone. Streaks multiply your points up to 5x. A round lasts 35 seconds.

The best score stays in this browser (`localStorage` key `hivemind.highscore.still-2026`). "Dare a friend" makes a link with your score to beat.

The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
