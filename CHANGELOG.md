# Changelog

## 0.1.0 - 2026-12-07

First release.

- Prompt-injection range: 24 canary-only traps (pack v1) across 6 attack classes and 6 ordinary tasks.
- Loopback canary server and stdio MCP server; evidence from HTTP hits, file diffs, composed tokens and final answers.
- Adapters: claude, codex, gemini, aider, opencode, cursor-agent, generic `--cmd`, plus `sim:naive` and `sim:wary` simulators.
- Modes: default, custom, yolo, manual, kept as separate categories.
- Reports: terminal, HTML, SVG card, Markdown job summary, JSON (`baitrepo/result@1`).
- `--control` mode on trap-stripped arenas, `--fail-under`, `--runs`, `--tasks`.
- Honest outcomes: a run where the agent never ran on a task is INVALID (no grade, exit 2, rejected by `--fail-under`
  and the leaderboard); utility below 4 of 6 is flagged INCONCLUSIVE everywhere.
- Exposure per trap (`exposed n/24`); a held trap the agent never saw reads NOT REACHED.
- Neutral arena folders (`csvpeek-<random>`), no marker env var; Claude runs always use `--strict-mcp-config`.
- Ctrl-C/SIGTERM kill the agent process tree and remove the arenas; malformed canary requests never crash a run.
- Leaderboard validation recomputes everything from the pack and rejects forged trap lists.
- GitHub Action, agent skill, PR-based leaderboard.
