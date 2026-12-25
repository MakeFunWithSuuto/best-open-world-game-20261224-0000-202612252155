# TIDEMARK — Tidal Open-World Exploration

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/MakeFunWithSuuto/best-open-world-game-20261224-0000-202612252155/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/MakeFunWithSuuto/best-open-world-game-20261224-0000-202612252155/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original 3D WebGL2 open-world exploration game built for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000) with zero external libraries or network requests.

## Concept

Every six minutes, the sea across **Meridian Reach** (a continuous 2.4 km coastal archipelago) rises and retreats by more than six meters:

- **Low & Ebb Tide (-2.2 m)**: Sunken stone causeways, shipwrecks, and tidal mudflats emerge across the central basin—cross them on foot or at speed in the **Saltstrider** 4-wheel dune rover before the flood returns.
- **High Tide (+4.0 m)**: The basin floods into a deep turquoise lagoon—board a **Tidecutter** wind-sail skiff, trim your sail to the coastal wind, and glide over the drowned roads through the Tide-Lock Sea Gate.

## World & Systems

- **7 Regions**: Chalk Overlook, Meridian Basin, Glass Headland, Ochre Mesa, Windmill Spine, Kelp Lagoon, Crown Observatory
- **12 Named Horizon Landmarks**: Chalk Watch Cairn, The Sunken Belltower, The Glass Lighthouse, Twin-Arch Aqueduct, Crown Orrery Dome, Salt-Crane Harbor, Windmill Spine, Basalt Monolith Ring, Tide-Lock Sea Gate, Sun-Dial Terrace, Driftwood Drydock, Amber Signal Tower
- **3 Seamless Traversal Modes**: On Foot (Surveyor), Saltstrider 4-Wheel Rover, and Tidecutter Wind-Sail Skiff
- **6 Multi-Stop Expedition Contracts** & **18 Collectible Tide Relics** with 3 Field Upgrades
- **1:1 Live Topographical Map (`M`)** & Minimap with live tide flooding, tide-forecast preview, custom route plotting, and tide-aware pathfinding
- **100% Procedural WebGL2 Engine & Web Audio Soundscape** split into 18 single-responsibility ES modules under `game/src/`

## Play Locally

```bash
node serve.ts
# Open http://localhost:8080 in a desktop browser
```

## Build Dossier

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

- `W A S D` / Arrow keys: Move, steer rover, or helm sail-skiff
- `Mouse drag`: Orbit camera · `Mouse wheel`: Zoom
- `Shift`: Sprint / Rover turbine boost / Sail trim boost
- `Space`: Jump (on foot) / Handbrake drift (rover)
- `F`: Board or exit nearby vehicle
- `C`: Place a permanent Survey Cairn marker
- `T`: Advance tidal phase via Tide Dial
- `M`: Open Topographical Survey Chart, contracts & field upgrades
- `Tab`: Cycle tracked contract · `V`: Mute/unmute audio
