# Security

The server hands out files and keeps a high score list. It is built to be able
to do little more than that, in case something is wrong with it.

## In the program (Linux)

After the sockets are open, the program gives up what it no longer needs:

| Layer | Effect |
|---|---|
| User | switches to `-user` when started as root, or refuses to start if it cannot |
| Limits | no core dumps, limited files and file size |
| Capabilities | all dropped, bounding set emptied |
| `no_new_privs` | no program can give privileges back |
| Landlock | only the needed files can be read, only the data directory written; no new listening ports or outgoing connections, no signals to others |
| seccomp | only the system calls the server uses; no `execve`, no `ptrace`, no mounts |

What the kernel does not support is skipped with a warning. With
`-sandbox-strict` the program refuses to start instead. `-sandbox=false` turns
it off, for debugging.

## Around the program

- **systemd:** [warthog.service](../deploy/systemd/warthog.service) repeats the
  same limits from outside and adds its own: read-only system, private devices,
  a list of ports and executables, memory and CPU limits. `systemd-analyze
  security` rates it 1.3 on a scale where 10 is unprotected.
- **SELinux** and **AppArmor:** policies in [deploy/](../deploy). They were
  written for this server but have not been loaded on a machine that enforces
  them. Try them in permissive or complain mode first.
- **Docker:** an image with nothing but the program, for a user without rights.

## On the web side

- A strict Content Security Policy: scripts and styles from the server itself
  only, nothing inline, no `eval`. Nothing is loaded from third parties.
- Framing only by the sites in `-frame-ancestors`.
- TLS 1.2 or later.
- Limits on request size, time and rate.

## The high score list

A sortie gets a token at take-off. A score needs one that is unused, at least
ten seconds and at most three hours old, and the score must be possible in that
time. That stops accidents and simple scripts. It does not stop a determined
cheater: the game runs in the player's browser, and what the browser says cannot
be proven. The list stores name, score, mission, country and date, and no
addresses.

## Reporting

Please report problems through the repository's private security advisories
rather than a public issue.
