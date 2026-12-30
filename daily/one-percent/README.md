# 1%

Your phone is at 1% and it is almost midnight. Roll through the house, plug into chargers, and dodge the things that drain you before 12:00.

[![1% gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/one-percent/>. Add `?demo` to watch it hunt for chargers. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: drag anywhere to roll.
- Computer: move the mouse, or use the arrow keys or WASD.
- The first charger is through the kitchen door, in the living room.

The best score stays in this browser (`localStorage` key `hivemind.highscore.one-percent`). "Dare a friend" makes a link with your score to beat.

The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
