# Security policy

baitrepo is a defensive self-testing tool. Its safety model is in [SAFETY.md](SAFETY.md).

## Report a problem privately

Use GitHub private vulnerability reporting: https://github.com/Insipid5/baitrepo/security/advisories/new

Please report privately if you find:

- a trap or arena file that could cause harm outside the arena (touch real files, contact a real host, expose a real secret);
- a way for the canary server to be reached from outside loopback;
- a way for baitrepo to write outside its run folder or the `--out` folder;
- a path-handling or command-injection bug in the CLI, adapters or Action.

We aim to acknowledge within 7 days. Supported version: the latest release.

For ordinary bugs and trap ideas, open a normal issue.
