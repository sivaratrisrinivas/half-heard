# Nexus log

One row per work session. This is a submission requirement: the demo video must cite real examples of Nexus use.

| Date | Slice | What Nexus did | Model | One useful or surprising thing |
|---|---|---|---|---|
| 2026-12-16 | 00 Voice test | The coding agent ran the whole two-stage voice test against the ElevenLabs API from scripts (clone, 30+25 shuffled clips, scoring), then two local spikes (faster-whisper word timings; low-pass muffling built with scipy), and decided the voice method from the scored listening tests. | ElevenLabs voices only; no Nexus model served this slice (agent model not shown) | Louder input made voice clones worse (7/10 → 2/10), and muffling the real recording at 350 Hz kept the voice while hiding the words — the simplest approach won. |
