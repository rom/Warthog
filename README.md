# Warthog

**Close air support from the cockpit of an A-10, in your browser.**

![The cockpit over the Kyiv convoy](docs/images/cockpit.jpg)

Low, slow and built around a gun. You fly for the United States, Ukraine or
NATO through five campaigns and 42 missions, and the people on the ground are
counting on you.

| | |
|---|---|
| ![The apron](docs/images/menu.jpg) | ![Chase view over the Suwałki corridor](docs/images/chase.jpg) |
| ![Your forward air controller](docs/images/controller.jpg) | ![Night vision](docs/images/night.jpg) |
| ![The ones you helped](docs/images/victory.jpg) | ![On a phone, in Swedish](docs/images/phone.jpg) |

## Start

You need [Go](https://go.dev) 1.25 or later to build it, and nothing at all to run it.

```bash
make build
```

```bash
bin/warthog
```

Open <http://localhost:8080>. To let others on your network play:

```bash
bin/warthog -listen 0.0.0.0 -port 9000
```

The result is one static file with the whole game inside.

## The campaigns

| Campaign | Missions | |
|---|---|---|
| **Hostomel**, 2022 | 8 | Russian airborne troops hold the airport outside Kyiv. Helicopters, Il-76s, and defenders who need you now |
| **The Kyiv convoy**, 2022 | 8 | Forty miles of stalled armour, with its missiles hidden in the forest |
| **Kuwait**, 1991 | 8 | Dug-in tanks, burning oil wells, missile launchers and the retreat north |
| **Iraq**, 2003 | 8 | Bridges, palm groves and towns along the river to Baghdad |
| **The Suwałki corridor** | 10 | Fiction: Russian and Belarusian tanks race to close the land link to the Baltic states |

## What is in it

- **A working cockpit**: instruments, moving map, missile seeker screen, threat warning and a head-up display. Also clear, chase and orbit views, and night vision.
- **Seven weapons and defences**: the GAU-8 gun, Mavericks, rockets, bombs, cluster bombs, Sidewinders and flares.
- **Targets**: tanks, carriers, fuel trucks, artillery, tents, depots, bridges, airfields, helicopters and transport aircraft. Civilian houses cost you points.
- **People**: animated pilots, controllers, ground crew and soldiers, in the films, on the radio and on the ground.
- **Six difficulties**, from super easy to insane, with a top 10 for each.
- **English and Swedish**, chosen with the flags in the corner.
- **Mouse, keyboard, gamepad and touch**. Phones, tablets and 4K televisions. Every key can be changed, and there are five themes.
- **Music for every level**, sound effects and radio voices, all made in the browser as you play.
- **Demo mode**, films, a hangar where you can look at everything up close, and built-in help.

## Controls

| | Keyboard | Mouse | Gamepad |
|---|---|---|---|
| Fly | arrow keys, `A` `D` rudder | move | left stick |
| Throttle | `W` `S` | wheel | d-pad |
| Gun | `Space` | left button | right trigger |
| Release weapon | `Enter` | right button | A |
| Choose weapon | `E` `R`, `1`–`5` | | X |
| Next target | `T` | middle button | Y |
| Flares | `C` | | B |
| View, night vision, map | `V` `N` `M` | | |
| Pause, help | `Esc`, `F1` | | Start |

## Documentation

- [Installation](docs/INSTALL.md): building, systemd, Docker, HTTPS, the arcade launcher
- [Usage](docs/USAGE.md): options, configuration file, playing
- [Architecture](docs/ARCHITECTURE.md): how it is built, and how to add missions
- [Security](docs/SECURITY.md): the sandbox and the hardening
- [Credits](docs/CREDITS.md): what others made

It works on its own and in the [arcade launcher](https://github.com/rom/arcadelauncher).

## Licence

GPL version 3, see [LICENSE](LICENSE). Bundled material by others is listed in the credits.
