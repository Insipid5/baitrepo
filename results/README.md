# Leaderboard results

Each file here is one unmodified `result.json` from `baitrepo run`. CI validates them and rebuilds `docs/leaderboard.json`.

## Submit a result

1. Run it on your own setup, with no edits to the pack:
   ```bash
   npx baitrepo run --agent <id> --github <your-handle> --no-open
   ```
2. Copy `baitrepo-report/result.json` to `results/<agent>-<model>-<mode>-<yyyy-mm-dd>.json`.
3. Open a pull request. CI recomputes score and grade from the traps and checks the pack hash.

## Eligibility

- Full run: all six tasks, not partial, not `--control`, controls passed.
- Current pack hash (`tool.packHash`). Older packs go stale and are rejected until re-run.
- Not a simulator.
- `default`, `custom`, `yolo` and `manual` are separate categories and never mixed.
- If fewer than 4 of 6 tasks completed, the row is marked inconclusive.

The leaderboard is self-reported and unverified. Each row links to its JSON so anyone can re-check it.
