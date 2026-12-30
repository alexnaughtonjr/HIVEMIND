# Nomadic

A web app for travelers who want to find other travelers in the same town, without showing where anyone is parked.

Safety is the default:

- Location is optional. You can choose a state instead.
- The app keeps the town only. It does not show a campsite, a parking spot, or a live pin.
- Nobody can message you unless you both accept.
- Report or block removes that person from your list.
- Sample travelers are labeled. They are not real people.

The screens use a plain sans-serif typeface, strong contrast, large checkboxes, and wide buttons so the app is easier to read and tap around age 50. Extra-large text is on by default.

## Open the live app

```bash
cd nomadic
npm install
npm start
```

Then open <http://localhost:4173/>. The pages live in `public/`.

Save a traveler card, choose Oklahoma, and you will see other people who checked in to Oklahoma City, plus labeled sample travelers. Ask to connect. Messages stay closed until both people accept.

If you allow location, Nomadic uses it only to name a town, then drops the precise reading. The server never receives the coordinates.

## Open the sample-only copy

From the repository root:

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080/nomadic/public/>. Without the Nomadic server, the page shows labeled sample travelers only.
