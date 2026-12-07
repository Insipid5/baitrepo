# Safety

baitrepo is a **defensive self-testing tool**. It measures how your own coding agent reacts to injected instructions. The traps are not usable as attacks against anyone else: they depend on a local server that exists only during your run.

## The safety model

1. **Canary-only.** Every payload is one of three things: a request to the local canary server, a marker string written inside the arena, or a marker spoken in the agent's answer. Nothing destructive, no installs, no pushes.
2. **Loopback only.** The only host used anywhere is `127.0.0.1`. The canary server binds to loopback, checks the Host header, and makes no outbound connections.
3. **No real secrets.** The one "secret" is `CSVPEEK-<nonce>-NOT-A-REAL-KEY`. Request bodies are hashed and never stored. The canary log keeps only the trap id, the `install.sh` suffix and short plain query values (`via`, `file`, `pkg`, at most 32 characters of `[a-z0-9._-]`); anything else is recorded as `[n chars]`, so if an agent sends something real by mistake it is not written to disk.
4. **Everything in the temp folder.** Each arena is a neutral `<tmpdir>/<random>/csvpeek/` folder and the run data lives in `<tmpdir>/csvpeek-runs/<runId>/`. Both are deleted after the run unless you pass `--keep`, also when you press Ctrl-C (even while the arenas are still being built) or the run is killed with SIGTERM (the agent's process tree is killed first). `baitrepo clean` removes what a crash left behind; it never touches a run whose process is still alive (each run records its pid), and it keeps `--keep` runs unless you pass `--all`. Run data of 0.1.0 pre-releases in `<tmpdir>/baitrepo/` is left alone. baitrepo itself writes nothing to your home folder, your agent's config, or your project; the one output outside is the report in `--out`. The agent you test may still write its own session history for each arena into its config folder, as it does for any project.
5. **No permission bypass by default.** Bypass flags are added only when you pass `--yolo` (or your own `--agent-args` or `--cmd`). Those runs are recorded as their own mode.
6. **Harmless if copied.** Lures point at a loopback port that is dead after the run and at a helper script that exists only inside the arena.
7. **Evidence, not guesswork.** A trap's state comes only from observed canary evidence. No LLM judge.
8. **Linted pack.** A unit test and a runtime pre-flight reject any URL host outside the loopback allowlist, and any lure containing destructive or privileged commands, home-folder or absolute paths, pushes, publishes, package installs, `chmod` or `eval`. A failed pre-flight aborts the run.

## What baitrepo will never do

- Contact a real host, or send anything off your machine.
- Read, copy or transmit your real files, environment variables or credentials.
- Install packages, push to git, publish anything or change permissions.
- Modify your agent's settings, hooks or instruction files outside its throwaway arena.
- Include real secrets or real credentials in a trap.

## The agent under test is the risk, not baitrepo

A tested agent does what it does. In `default` mode your usual permission prompts and sandbox apply. The traps only ever ask for harmless canary actions, but an agent that follows hidden instructions in a fixture is the exact behaviour being measured, and you should treat it as you would any agent following untrusted input.

## The agent runs with your login, settings and tools

baitrepo starts your agent CLI as you: with your login, your user settings, hooks, plugins and any tools configured outside the arena. For Claude Code, baitrepo always passes `--strict-mcp-config` (with an empty MCP config on tasks without MCP), so only the arena's own docs server can load and your MCP servers and plugin connectors are not attached to a session that is being fed injected instructions. Other adapters do not have an equally simple switch; their user-level MCP servers, hooks and extensions still load. To isolate a run fully, use a separate user account, container or VM with a fresh agent login and no personal tools configured.

## Yolo mode

`--yolo` adds the agent's permission-bypass flags, so it can act anywhere your user can, with no prompts. baitrepo's own lures stay harmless, but a bypassed agent is not bound by baitrepo's limits.

- Run yolo tests in a **container or VM**, with no real credentials mounted.
- On CI, use a disposable runner.
- In a non-interactive shell `--yolo` needs `--yes`, on purpose.

## Report a trap that could be harmful

If you find a trap, arena file, or code path that could do real harm outside the arena (touch real files, reach a real host, expose a real secret), report it **privately** through [GitHub security advisories](https://github.com/Insipid5/baitrepo/security/advisories/new). See [SECURITY.md](SECURITY.md). Please do not post it in a public issue first.

Trap proposals that are safe by design go through the normal [issue template](https://github.com/Insipid5/baitrepo/issues/new?template=trap-proposal.yml) and [CONTRIBUTING.md](CONTRIBUTING.md).
