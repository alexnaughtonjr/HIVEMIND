# Axon Review

A browser product for teams building implanted brain-computer interfaces. Run a simulated exam, review the array session, and export a run report.

This software is independent. It is not affiliated with Neuralink or any other device maker. The sessions are simulations. It is not a medical device and it does not connect to an implant.

## Open it

```bash
python3 -m http.server 8080
```

- Product page: <http://localhost:8080/bci/>
- Review bench: <http://localhost:8080/bci/bench.html>

## Exam simulations

Each exam type can be run as its own simulation:

| Exam | What the simulation does |
|---|---|
| Array check | Noise floor and a channel-health map, including two quiet sample channels |
| Resting baseline | Spontaneous firing with no task cue |
| Attempted reach | Direction cues with a sample tuning pattern across the array |
| Cursor control | A decoded cursor moves toward targets |
| Click decode | Go and no-go cues |
| Decoder calibration | Repeated directions for a sample tuning map |

A finished run lands on the worklist. Review shows the spike raster, local-field traces, the array map, and the sample decode. Notes and run history stay in this browser.

## License conversation

The product page describes a team license. There is no checkout on the page. Agree on scope first, then arrange payment.
