# Architecture

One Go program serves a browser game. The server knows nothing about flying: it
delivers files, a few starting values and the top 10. Everything else happens in
the browser.

```
browser                                    warthog (one static file)
┌──────────────────────────────┐           ┌───────────────────────────┐
│ ui/     menus, HUD overlays  │  files    │ embedded client           │
│ game/   flight, battle, films│◄──────────│ /api/config  start values │
│ gfx/    models, world, light │           │ /api/sortie  score token  │
│ core/   input, sound, texts  │◄─────────►│ /api/scores  top 10       │
└──────────────────────────────┘   JSON    │ /healthz                  │
                                           └───────────────────────────┘
```

## Server

| Package | Task |
|---|---|
| `cmd/warthog` | start-up order: configuration, sockets, certificates, sandbox, serve, shut down |
| `internal/config` | options from file, environment and flags, with validation |
| `internal/server` | routes, headers, rate limits, tokens, certificate reload |
| `internal/scores` | the list in memory, written to a temporary file and renamed |
| `internal/sandbox` | Landlock, seccomp, capabilities; only on Linux |
| `web` | the client, embedded in the program |

The one dependency is `golang.org/x/sys`.

`POST /api/scores` takes `{name, score, difficulty, country, campaign, level,
token}` and answers `{rank, entries}`. `GET /api/scores?difficulty=normal` (or
`all`) returns `{entries}`. The arcade launcher uses the same two.

## Client

Plain ES modules with no build step: what is in `web/` is what the browser runs.
`make dev` serves it from disk. The only library is three.js.

| Folder | Content |
|---|---|
| `core/` | `settings` (stored choices, server defaults, progress), `i18n`, `input` (keys, mouse, gamepad, touch), `audio` (sound effects and music) |
| `gfx/` | `human`, `vehicles`, `a10`, `cockpit`, `buildings`, `trees`, `flags`, `fx` (fire, smoke, tracers), `world` (terrain, sky, roads, towns), `common` (textures, materials) |
| `game/` | `game` (one mission), `flight`, `battle`, `units`, `missions`, `hud`, `film`, `stage` (renderer and picture grading) |
| `ui/` | `screens`, `hudui`, `help`, `backdrop` (the apron behind the menu and the hangar), `dom` |

`main.js` holds the `app` object: which screen is shown, the change between
menu, briefing, flight and debriefing, the demo, and the frame loop.

### One frame

1. `Input` turns whatever device is in use into the same few axes and actions.
2. `Plane.step` flies: lift, drag, thrust, stall, damage. With the mouse,
   `steer` works out the stick that takes the nose to the circle.
3. `Battle.step` moves units, shells, bombs and missiles, decides who shoots at
   whom, and checks the objectives. It reports what happens as events.
4. `Game.event` turns events into radio calls, sounds, camera shake and text.
5. `Stage.render` draws the world, then the cockpit with a camera of its own,
   so that near and far never compete for depth precision. A bloom pass and one
   grading pass follow: tone mapping, night vision, vignette, grain, damage.

`battle.js` and `flight.js` never touch the screen's size or frame rate, which
is why the demo pilot can fly whole missions faster than real time in the tests.

### Quality

`QUALITY` in `stage.js` lists the levels: resolution, shadows, terrain density,
number of trees, clouds and particles. `auto` starts from what the device
reports and lowers the resolution if frames take too long. Low skips the
post-processing altogether.

### People

The characters are MakeHuman bodies reduced to a game skeleton by
`tools/build_humans.py`, with face shapes for talking, blinking and expression.
`human.js` dresses them (flight suit, helmet, vest, boots) and moves them:
actions such as `run`, `radio`, `salute` and `wave` are written as poses over
time and blended.

### Sound

`audio.js` builds everything with the Web Audio API. Each campaign has its own
style, and tempo, key and arrangement follow from the level, so all 42 have
their own piece. The music gets busier when the fight does. Radio calls use the
browser's speech synthesis where it has a local voice for the language.

### Axes

x is east, z is south, y is up, in metres. The map is 16 km square with its
centre at 0, 0. Heading 0 is north and 90 is east. Models look along +z.

## Mission format

Missions are data in `web/js/game/missions.js`:

```js
M('h1', 'hostomel', 'winter', [-6200, 1500, 520, 78],
  ['First wave', 'Första vågen'],               // name, English and Swedish
  ['Russian paratroopers …', 'Ryska …'],        // briefing
  [K('apc'), K('troops', 0.7), GU('defenders', 4)],
  [f('soldier', 12, [100, -420], { r: 60 }), e('bmd', 5, [-150, 200], 'apc', { r: 200 })])
```

That is: id, campaign, sky, start `[x, z, altitude, heading]`, texts,
objectives, units, and optional extras.

| Objective | Meaning |
|---|---|
| `K(tag, part)` | destroy the units with this tag, or a share of them |
| `GU(tag, min)` | at least `min` of them must survive |
| `ST(tag, max)` | the mission is lost when `max` of them get through |
| `HO(seconds)` | hold out this long |

| Units | |
|---|---|
| `e(type, count, place, tag, options)` | enemies |
| `f(type, count, place, options)` | your own side, tagged `defenders` |
| `road(type, count, x, tag, options)` | a column on the road |

A type is a name from `units.js`, or a list to take turns from. A place is
`[x, z]`, or one of these with an offset: `['cross', dx, dz]` the road crossing,
`['road', x, dz]` the road at that x, `['bridge', dx, dz]`, `['town0', dx, dz]`.
Common options: `r` scatter within this radius, `goto` where they are heading,
`v` speed, `gap` distance in the column, `crewed: 4` only every fourth
vehicle mans its machine gun, `t` arrive after this many seconds,
`alt` altitude.

A new tag needs a name in `TAGS`. To try a mission without earning it, run with
`-unlock-all`. Level numbers follow from the order in the list.

## Languages

`web/i18n/en.json` and `sv.json` hold the interface. Mission texts and help are
pairs next to the content they belong to. A Go test checks that both files have
the same keys and that every key in the code exists.

## Tests

```bash
make test
```

runs the Go tests: configuration, scores, server, sandbox, languages and
references between client files.

```bash
make browser-test
```

starts the real program and drives a browser through the menus in both
languages, two phone sizes, one mission per campaign with the demo pilot, and
the high score list. It needs Node with Playwright.
