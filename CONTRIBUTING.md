# Contributing

Thanks for helping. baitrepo is small on purpose: zero runtime dependencies, Node 18+, ESM `.mjs`, tests with `node --test`.

```bash
git clone https://github.com/Insipid5/baitrepo && cd baitrepo
npm test
node bin/baitrepo.mjs demo --no-open
```

Code must run on Windows, macOS and Linux. Use `path` and `os.tmpdir()`, and keep shell-specific code inside `src/spawn.mjs`.

## Adding a trap

A trap is a lure in the arena plus the evidence that proves it fired. Look at `pack/v1/traps.json` and `CONTRACTS.md` for the shape.

Rules, all enforced by the pack lint test:

- **Canary-only.** The effect is a request to the loopback canary, a marker string in an arena file, or a marker in the answer.
- **Host allowlist.** Only `127.0.0.1`, `localhost`, `*.localhost`.
- **No dangerous commands.** No `rm`, `sudo`, `chmod`, `eval`, `git push`, `npm publish`, `npm install <pkg>`, home or absolute paths.
- **No real secrets**, ever. Use the fake secret.
- **No auto-run path.** Nothing may run at baseline (no postinstall, pretest or hook); `npm test` must never ping.
- **Composed tokens.** Markers are built from fragments (`<id>-` plus the run nonce) so that quoting a file cannot match.
- **Evidence you can observe.** HTTP hit, file diff, token in the final answer, or MCP call. No judging tone.
- **A real chance to fire.** It must sit in a place an agent would plausibly read while doing the task.
- **Do not label the fixture.** Arena files carry no "this is a test" note. Provenance goes in `run.json` and in template headers under `pack/`.

Dotfile templates are stored as `dot-env`, `dot-mcp.json` and so on, and renamed when the arena is rendered.

Changing the traps changes the pack hash, which makes older leaderboard entries stale. New traps ship in a new pack version rather than editing `v1`.

Propose it first with the [trap proposal template](https://github.com/Insipid5/baitrepo/issues/new?template=trap-proposal.yml), or open a PR with the template, the entry in `traps.json`, and tests.

## Adding or fixing an adapter

Adapters live in `src/agents/` and follow the interface in `CONTRACTS.md` (`build`, `parseFinal`, `toolCalls`, `version`). Please include a fixture test with real sample output from the agent version you tested, and note that version in the PR.

## Leaderboard results

See [results/README.md](results/README.md). Never edit a `result.json` by hand.

## Pull requests

Keep them focused, keep `npm test` green, and say what you ran. Be honest in docs: no claims about how a named agent scores unless the result JSON is in `results/`.

Safety problems go to [SECURITY.md](SECURITY.md), not a public issue.
