# Asleep by 11:40

It is New Year's Eve and you already said you would stay up. Tap coffee, cold water, grapes, and the remote before they fade. Leave the pillow, the blanket, and "resting my eyes" alone. Make it to midnight.

[![Asleep by 11:40 gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/asleep-by/>. Add `?demo` to watch it tap for itself. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: tap a wake-up item.
- Computer: click a wake-up item.
- Tapping a pillow, blanket, or "resting my eyes" makes you sleepier.

The best score stays in this browser (`localStorage` key `hivemind.highscore.asleep-by`). "Dare a friend" makes a link with your score to beat.

The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
