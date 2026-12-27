# Usage

## Options

Every option works in three places. Later ones win: configuration file,
environment, command line.

```bash
bin/warthog -config my.json -port 9000
```

```bash
WARTHOG_PORT=9000 bin/warthog
```

| Option | In the file | Default | |
|---|---|---|---|
| `-config` | | | JSON configuration file |
| `-listen` | `listen` | `127.0.0.1` | address; `0.0.0.0` or `::` for the network |
| `-port` | `port` | `8080` | |
| `-data-dir` | `dataDir` | `data` | where the high scores are kept |
| `-tls-cert`, `-tls-key` | `tlsCert`, `tlsKey` | | both together turn on HTTPS |
| `-redirect-port` | `redirectPort` | `0` | plain HTTP port that sends visitors to HTTPS |
| `-acme-webroot` | `acmeWebroot` | | Let's Encrypt challenges on that port |
| `-language` | `language` | the browser's | `en` or `sv` |
| `-theme` | `theme` | `hud` | `hud` `desert` `arctic` `midnight` `contrast` |
| `-difficulty` | `difficulty` | `normal` | `supereasy` `easy` `normal` `hard` `superhard` `insane` |
| `-quality` | `quality` | `auto` | `low` `medium` `high` `ultra` |
| `-unlock-all` | `unlockAll` | off | all missions open from the start |
| `-demo` | `demo` | off | start with the demo and repeat it, for exhibitions |
| `-demo-after` | `demoAfter` | `1m30s` | idle time in the menu before the demo; `0s` = never |
| `-frame-ancestors` | `frameAncestors` | `'self'` | sites that may show the game in a frame |
| `-allowed-hosts` | `allowedHosts` | all | accepted host names |
| `-trust-proxy-headers` | `trustProxyHeaders` | off | believe `X-Forwarded-For` … |
| `-trusted-proxies` | `trustedProxies` | this machine | … from these networks |
| `-score-rate` | `scoreRate` | `20` | scores per client and minute |
| `-read-timeout` `-idle-timeout` `-shutdown-timeout` | `readTimeout` … | `15s` `2m` `10s` | |
| `-log-level` `-log-json` `-access-log` | `logLevel` `logJSON` `accessLog` | `info` | |
| `-sandbox`, `-sandbox-strict` | `sandbox`, `sandboxStrict` | on, off | see [SECURITY.md](SECURITY.md) |
| `-user`, `-group` | `user`, `group` | | switch to these when started as root |
| `-static-dir` | `staticDir` | | serve the client from a directory, for development |

`-print-config` shows what applies, `-check-config` validates it, `-healthcheck`
asks a running server whether it is well, and `-version` tells the version.
[configs/warthog.json](../configs/warthog.json) lists every setting. Unknown
names in the file are errors, so typing mistakes do not pass unnoticed.

Language, theme, difficulty and quality are starting values. Each player's own
choices are kept in their browser and win.

## Playing

The game explains itself under **Help**, in both languages, with the keys you
have chosen. The short version:

1. **Fly** → country, difficulty, campaign, mission. The briefing shows the plan.
2. Move the mouse; the aircraft flies towards the circle. The purple marker on
   the heading scale points to the nearest target that counts.
3. Open fire at about 1.2 km, short bursts, then turn away low.
4. `C` drops flares when the warning sounds. Across the missile's path, not away from it.
5. Half the ammunition gone? Fly to the edge of the map for six seconds to
   rearm, for 200 points. Twice per mission.

The first two missions of each campaign are open. Each one you finish opens the
next.

## Settings

- **Game:** language, difficulty, country, flight assistance, units, films, subtitles
- **Appearance:** text size, theme, colour and size of the head-up display, graphics quality, field of view, camera shake
- **Sound:** volumes for music, effects and radio
- **Controls:** mouse as aim or as stick, sensitivity, inverted pitch, touch controls, left-handed, vibration
- **Keys:** everything can be moved

If the picture stutters, lower the quality; `auto` also lowers the resolution
by itself. A new quality level applies from the next mission.
