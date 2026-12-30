# Nomadic

A web app for travelers who want to find other travelers in the same town, without showing where anyone is parked.

Safety is the default:

- Location is optional. You can choose a state instead.
- The app keeps the town only. It does not show a campsite, a parking spot, or a live pin.
- Nobody can message you unless you both accept.
- Report or block removes that person from your list.
- The people in this demo are sample travelers, not real users.

The screens use large type and plain buttons so they are easier to read for adults in their 30s through 60s.

## Open it

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080/nomadic/>.

Try the Oklahoma path: continue, save a traveler card, choose Oklahoma, and you will see sample travelers in Oklahoma City. Ask to connect, then open Messages. Report or block someone and confirm they disappear.

If you allow location, Nomadic uses it only to name a town, then drops the precise reading.
