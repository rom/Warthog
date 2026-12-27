# Installation

## Build

Go 1.25 or later.

```bash
make build
```

This gives `bin/warthog`, a static executable that contains the client. Build
with `CGO_ENABLED=0`, as the Makefile does: the sandbox has to set up every
thread, and the Go runtime only allows that without cgo.

`make release` builds for Linux (amd64, arm64), macOS and Windows into `dist/`.
The server sandbox exists only on Linux; elsewhere the server runs without it.

## As a service

```bash
sudo scripts/install.sh
```

This creates the user `warthog`, installs the program, the configuration
`/etc/warthog/warthog.json` and the hardened unit
[warthog.service](../deploy/systemd/warthog.service), and starts it on port
8080. High scores are kept in `/var/lib/warthog`. An existing configuration is
left alone. Remove with `sudo scripts/install.sh --uninstall`; configuration
and scores stay.

**Another port:** change `port` in the configuration *and* add
`SocketBindAllow=tcp:PORT` to the unit (`sudo systemctl edit warthog`). The unit
lets the server bind 8080 and 8443 only. For ports below 1024 see the comment in
the unit.

## HTTPS

Phones and other machines only allow gamepads and some full-screen features on
secure pages, so HTTPS is worth having outside localhost.

**Your own certificate**, for a home network:

```bash
scripts/gen-selfsigned.sh -n game.lan -i 192.168.1.20
```

```bash
bin/warthog -listen 0.0.0.0 -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem
```

Import `certs/ca.pem` on the devices that play, and the warning goes away.

**Let's Encrypt**, for a public host name. It needs certbot:

```bash
sudo scripts/letsencrypt.sh -d game.example.com -m you@example.com
```

The certificate goes to `/etc/warthog/tls`, and the script prints the two lines
for the configuration. For renewals without stopping anything, let Warthog
answer the challenges itself: run it with `-redirect-port 80 -acme-webroot
/var/lib/warthog/acme` (as a service, port 80 needs the change described in the unit) and pass `-w /var/lib/warthog/acme` to the script.
Renewed files are picked up without a restart.

## Docker

```bash
make image
```

```bash
docker run --read-only --cap-drop ALL --security-opt no-new-privileges -v warthog:/data -p 8080:8080 warthog
```

## Behind a proxy

Start with `-trust-proxy-headers` and list the proxy in `-trusted-proxies`
(default: this machine). To show the game in a frame on another site, name that
site in `-frame-ancestors`.

## The arcade launcher

[deploy/arcadelauncher/warthog.json](../deploy/arcadelauncher/warthog.json) is a
ready catalogue entry for [arcadelauncher](https://github.com/rom/arcadelauncher),
with Swedish texts.

1. Add the object to `games` in the launcher's `configs/arcade.json`.
2. Copy `deploy/arcadelauncher/warthog.jpg` to the launcher's `web/img/covers/`.
3. Run the launcher's `make games`, which clones and builds Warthog, or put
   `bin/warthog` in `games/warthog/` yourself.

The launcher starts, watches and stops the server, hands over the language and
collects the high scores. Hold `Esc` (or Select + Start on a gamepad) to go back
to it. The game pauses by itself when the launcher covers it.

## SELinux and AppArmor

```bash
sudo dnf install selinux-policy-devel policycoreutils-python-utils
```

```bash
sudo deploy/selinux/build.sh 8080
```

For AppArmor:

```bash
sudo cp deploy/apparmor/usr.local.bin.warthog /etc/apparmor.d/
```

```bash
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.warthog
```
