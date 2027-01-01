# Don't Text Your Ex

It is New Year's Eve and the old drafts are coming back. Tap each text before it crosses the line and sends.

[![Don't Text Your Ex gameplay](media/preview.gif)](media/gameplay.mp4)

## Play

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/daily/dont-text/>. Add `?demo` to watch it delete the drafts. Every file it needs is in this folder and nothing loads from a CDN.

## Controls

- Phone: tap a text to delete it.
- Computer: click a text to delete it.
- Three texts getting through ends the round. Lasting until midnight wins.

The best score stays in this browser (`localStorage` key `hivemind.highscore.dont-text`). "Dare a friend" makes a link with your score to beat.

The font is Fredoka, under the SIL Open Font License in `vendor/fredoka-OFL.txt`.
