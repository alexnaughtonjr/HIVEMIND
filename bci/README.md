# Axon Review

A session review bench for implanted brain-computer interface research. Run a simulated exam, or start the guided demo, then review channel yield, tuning, the sample decode, and a session report.

This software is independent. It is not affiliated with Neuralink or any other device maker. The sessions are simulations. It is not a medical device and it does not connect to an implant.

## Open it

```bash
python3 -m http.server 8080
```

- Overview: <http://localhost:8080/bci/>
- Guided demo: <http://localhost:8080/bci/demo.html>
- Pitch brief: <http://localhost:8080/bci/pitch.html>
- Session bench: <http://localhost:8080/bci/bench.html>

The talk track is in [PITCH.md](PITCH.md).

## Evaluation demo

| Exam | What the reviewer checks |
|---|---|
| Array check | Quiet channels and one noisy channel |
| Resting baseline | Spontaneous firing with no cue |
| Decoder calibration | Cue versus sample decode, and channel tuning |
| Cursor grid | Hits, misses, and simulated throughput |
| Click decode | Left, right, and middle click cues |
| Go / no-go | A response on go, a hold on no-go |
| Fatigue check | Channel yield at the start and the end |

The guided demo opens a fixed sample session for each step. Simulated throughput is a demo figure. It is not a participant score.

## Evaluation ask

A 20-minute working session. Nothing is charged on the page. Scope comes before any payment.
