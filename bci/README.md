# Axon Review

A session review bench for implanted brain-computer interface research. Run a simulated exam, review channel yield and the sample decode, and export a session report.

This software is independent. It is not affiliated with Neuralink or any other device maker. The sessions are simulations. It is not a medical device and it does not connect to an implant.

## Open it

```bash
python3 -m http.server 8080
```

- Overview: <http://localhost:8080/bci/>
- Pitch brief: <http://localhost:8080/bci/pitch.html>
- Session bench: <http://localhost:8080/bci/bench.html>

The talk track is in [PITCH.md](PITCH.md).

## Evaluation demo

| Exam | What the reviewer checks |
|---|---|
| Array check | Noise floor and quiet channels |
| Resting baseline | Spontaneous firing with no cue |
| Attempted reach | Direction cue versus sample decode |
| Decoder calibration | Repeated directions |
| Cursor grid | Hits, misses, and simulated throughput |
| Click decode | Left, right, and middle click cues |

Simulated throughput is a demo figure. It is not a participant score.

## Evaluation ask

A 20-minute working session. Nothing is charged on the page. Scope comes before any payment.
