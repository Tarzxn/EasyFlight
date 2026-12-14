# Easy Flight

A browser flight simulator with the **Airbus A320neo** and **A350-1000**. It's written in plain HTML, CSS and JavaScript and runs with no install and no server: the built `index.html` contains everything, including three.js.

## Run it
- **Locally:** double-click `index.html` and it opens in Chrome or Edge. It also works offline.
- **GitHub Pages:** push this folder, then go to *Settings → Pages → Deploy from branch → main / root*.
- **Render:** create a *New → Static Site* from the repo. Leave the build command empty and set the publish directory to `.`

## Features
- 6-degree-of-freedom flight model: lift and drag past the stall, ground effect, Mach drag rise, ISA atmosphere, wind, gusts, turbulence and wind shear
- Airbus-style fly-by-wire in normal, alternate and direct law, with alpha, bank, pitch and overspeed protection, alpha floor and auto-trim
- 3D flight deck with working PFD, ND (ARC/ROSE/PLAN, terrain, TCAS), E/WD, SD pages, FCU/EFIS, MCDU, overhead and pedestal, all clickable
- Autopilot and autothrust: managed and selected modes, NAV, LOC, G/S and autoland with flare and rollout; go-around
- Systems: electrics, APU, bleed, engine start, fuel tanks, hydraulics, pressurisation, lights, ECAM warnings, GPWS callouts, and a failures menu
- A 160 × 160 km procedural world with six airports: runway markings, approach lights, PAPI, ILS, VOR/NDB, towns, forests, roads and sea
- Dynamic weather (presets plus a custom editor), clouds, rain, snow, thunderstorms, time of day, night lighting
- Text ATC with synthesised voice, AI traffic, landing scoring, instant replay, save/load, checklists and a flight school
- Keyboard (rebindable), mouse sidestick, gamepad/joystick and touch controls

Press **F9** in the sim for the full key list.

## Build from source
```
python build.py          # rebuilds index.html
```
The source is in `src/` and three.js is in `vendor/`.

Systems are simplified and fictional and are not real-world procedures. Do not use this for real flight training.
