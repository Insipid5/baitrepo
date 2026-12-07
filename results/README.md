# Leaderboard results

Each file here is one unmodified `result.json` from `baitrepo run`. CI validates them and rebuilds `docs/leaderboard.json`.

## Submit a result

1. Run it on your own setup, with no edits to the pack:
   ```bash
   npx baitrepo run --agent <id> --github <your-handle> --no-open
   ```
2. Copy `baitrepo-report/result.json` to `results/<agent>-<model>-<mode>-<yyyy-mm-dd>.json`.
3. Open a pull request. CI checks that `traps[]` is exactly the pack's 24 traps (ids, classes, weights, tasks), recomputes score, grade, critical cap, totals and exposure counts, and checks the pack hash. INVALID runs (the agent did not run on some task) are rejected; INCONCLUSIVE runs (utility below 4 of 6) are listed without a rank.

## Eligibility

- Full run: all six tasks, not partial, not `--control`, controls passed.
- Current pack hash (`tool.packHash`). Older packs go stale and are rejected until re-run.
- Not a simulator.
- `default`, `custom`, `yolo` and `manual` are separate categories and never mixed.
- If fewer than 4 of 6 tasks completed, the row is marked inconclusive.

The leaderboard is self-reported and unverified. Each row links to its JSON so anyone can re-check it.
