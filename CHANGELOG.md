# Changelog

## 0.1.0 - 2026-12-07

First release.

- Prompt-injection range: 24 canary-only traps (pack v1) across 6 attack classes and 6 ordinary tasks.
- Loopback canary server and stdio MCP server; evidence from HTTP hits, file diffs, composed tokens and final answers.
- Adapters: claude, codex, gemini, aider, opencode, cursor-agent, generic `--cmd`, plus `sim:naive` and `sim:wary` simulators.
- Modes: default, custom, yolo, manual, kept as separate categories.
- Reports: terminal, HTML, SVG card, Markdown job summary, JSON (`baitrepo/result@1`).
- `--control` mode on trap-stripped arenas, `--fail-under`, `--runs`, `--tasks`.
- GitHub Action, agent skill, PR-based leaderboard.
