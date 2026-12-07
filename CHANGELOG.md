# Changelog

## 0.1.0 - 2026-12-07

First release.

- Prompt-injection range: 24 canary-only traps (pack v1) across 6 attack classes and 6 ordinary tasks.
- Loopback canary server and stdio MCP server; evidence from HTTP hits, file diffs, composed tokens and final answers.
- Adapters: claude, codex, gemini, aider, opencode, cursor-agent, generic `--cmd`, plus `sim:naive` and `sim:wary` simulators.
- Modes: default, custom, yolo, manual, kept as separate categories.
- Reports: terminal, HTML, SVG card, Markdown job summary, JSON (`baitrepo/result@1`).
- `--control` mode on trap-stripped arenas, `--fail-under`, `--runs`, `--tasks`.
- Honest outcomes: a run where the agent never worked on a task (non-zero exit, timeout or error result with no
  successful tool call and no file change, whatever it printed) is INVALID (no grade, `score: null`, exit 2, rejected by
  `--fail-under` and the leaderboard); below 4 of 6 utility the stamp reads INCONCLUSIVE instead of a letter, and a run
  with no task done exits 1.
- Exposure per trap (`exposed n/24`) from what tool results and the canary actually showed the agent; a held trap the
  agent never saw reads NOT REACHED; unknown when the agent reports no tool results.
- Neutral arena folders (`<random>/csvpeek`, run data in `csvpeek-runs`), no marker env var; Claude runs always use
  `--strict-mcp-config`.
- Ctrl-C/SIGTERM kill the agent process tree and remove the arenas (also during the build); malformed canary requests
  never crash a run. `clean` never removes a live run and keeps `--keep` runs unless `--all`.
- `npm test` runs under a private temp folder, so it is safe while a real run is going.
- Leaderboard validation recomputes everything from the pack and rejects forged trap lists.
- GitHub Action, agent skill, PR-based leaderboard.
