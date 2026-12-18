# IRON RUMBLE 🛡️💥

A cartoon tank-combat game for the browser, built for **CrazyGames** with the **CrazyGames SDK v3** integrated.

It plays like a combined-arms vehicle sim: you angle your armour, aim for weak spots, knock out crews and modules, call in air strikes and artillery, and work up a research tree. On top of that it's built to be easy to pick up: simple controls, an interactive tutorial, a penetration-colour crosshair and an auto-ranging gun. Everything (vehicles, factions, maps, art and audio) is original and procedurally generated in code. There are no image or sound files.

> **No menus at start:** the game loads straight into a battle. First-time players land in the interactive Boot Camp; returning players drop into a random battle with their lineup. The hangar and menus only appear after a battle ends or you leave it.

---

## Play locally

It's a static site with no build step, so any static file server works:

```bash
npm start            # serves on http://localhost:8080  (or: python3 -m http.server 8080)
```

ES modules need a server; opening `index.html` from disk won't work.

## Build for CrazyGames

```bash
npm install
npm run build        # -> dist/ (bundled + minified) and iron-rumble-crazygames.zip
```

Upload `iron-rumble-crazygames.zip` in the CrazyGames developer portal. It's about 300 KB.

---

## Controls

| Key | Action |
| --- | --- |
| **W A S D** | Drive |
| **Mouse** | Aim the turret / camera |
| **Left click** | Fire (hold to auto-fire when reloaded) |
| **Right click / Shift** | Gunner sight (scroll to zoom) |
| **1 2 3** | Choose shell (AP / APHE / HE / HEAT / APDS / APFSDS…) |
| **F** | Repair & extinguish fires |
| **G** | Smoke screen |
| **Q** | Artillery barrage (costs Strike Points) |
| **E** | Air strike: fly a plane yourself (costs Strike Points) |
| **C** (hold) | Free look |
| **Space** | Brake · drop bombs (in a plane) |
| **Tab** | Scoreboard |
| **H** | Horn 📯 |
| **J** | Leave the plane |
| **P** | Pause (Esc only frees the mouse: the battle freezes until you click) |

On mobile you get a virtual joystick, a drag-to-aim area and on-screen buttons.

---

## Features

### Combat model
- **Armour & penetration:** every hull and turret face has its own thickness and slope. Effective armour depends on impact angle, shells **ricochet** at shallow angles, big guns **overmatch** thin plates, and penetration drops with distance.
- **Shell types:** AP, APHE (explodes inside), HE (blast and track-breaking), HEAT, APDS and APFSDS, each with its own post-penetration behaviour and spall cone.
- **Crew & modules:** driver, gunner, commander, loader and radio operator; engine, transmission, fuel tanks, ammo racks, breech, barrel, turret drive and tracks. Crew members swap seats when someone is knocked out. Fires spread damage. **Ammo racks detonate and throw the turret into the air.**
- **X-ray hit camera:** a picture-in-picture view of the shell's path through the target, with damaged modules and crew highlighted. When you're destroyed, a **kill cam** shows the shot that got you.
- **Ease of use:** the crosshair turns 🟢 green / 🟡 yellow / 🔴 red to show whether you can penetrate where you're aiming. There's a lead marker for moving targets, a gun-position marker, a reload ring and an auto-ranging gun.
- **Physics:** tank suspension, recoil kick, slopes, fording water, and ramming that damages tracks. You can flatten trees, fences, crates and whole houses.

### Modes
- **Random battles:** 8v8 *Domination* (3 zones) or *Conquest* (1 zone), with tickets, kill bleed and bots that respawn.
- **Strike Points:** earned by fighting and capturing. Spend them on an **artillery barrage** or an **air strike** where you fly the plane yourself with mouse-aim, guns, rockets and bombs, plus a bomb-impact predictor.
- **Enemy support:** if you camp, the enemy shells your position, and enemy bombers raid your team (AA tanks shoot them down).
- **Endless Assault:** hold zone B against ever-bigger waves (your best wave is saved).
- **10 campaign operations, each with 3 stars:** Boot Camp, Farm Defense, Convoy Crash, Duel at Dawn, Breakthrough, Flak Alley, Hammer From the Sky (a plane-only mission), Bunker Busters, Last Stand, and **The Colossus** boss fight, which unlocks the super-heavy Colossus for you to drive.

### Progression (the addictive part)
- **3 factions with 27 tanks and 6 aircraft:** Verdan Union (balanced), Sandoria (fast with high penetration) and Frostmark (heavy armour). Each has light, medium, heavy, tank destroyer, anti-air and MBT lines across ranks I–V, plus aircraft.
- **Research (RP) → Buy (credits).** Battle-rating matchmaking keeps fights fair.
- **Upgrades:** repair kit, fire suppression, engine, turret drive, loader drills, optics, add-on armour and special ammo.
- **10 camouflages**, including Polka Party, Hot Rod flames and Golden Legend.
- **Commander levels, 17 medals, 3 daily tasks, a login streak, supply crates and RP boosters.**
- **Kill streaks** unlock a free artillery barrage (3 kills) and a free air strike (5 kills). Slow-motion plays on big kills.

### World & presentation
- **Four procedurally generated maps:** Clover Valley (sunny farmland, river, windmill), Dune Hollow (sunset desert, mesas, oasis), Frostbite Ridge (snow, frozen lake) and Amber Woods (golden autumn).
- **Cel shading with ink outlines**, flat-shaded terrain, swaying grass, falling trees, drifting clouds, weather particles (snow, leaves, dust), dust trails, track marks, scorch decals, debris, shock rings and muzzle flashes with dynamic light.
- **Fully procedural WebAudio:** cannon booms with distance delay, ricochet pings, metal clangs, engine rumble, plane engines, adaptive march music and UI sounds.

---

## CrazyGames SDK integration (`js/sdk.js`)

| SDK feature | Where it's used |
| --- | --- |
| `SDK.init()` / `environment` | Boot. The game works without the SDK (offline or self-hosted). |
| `game.loadingStart()` / `loadingStop()` | Around the initial load |
| `game.gameplayStart()` / `gameplayStop()` | Battle start, pause, results, hangar |
| `game.happytime()` | Victories and vehicle purchases |
| `ad.requestAd('midgame')` | Two spots: entering a battle from the menu, and automatically when a battle finishes (before the results). There is no client-side timer: frequency is controlled by the CrazyGames SDK. The game is paused around each ad (`gameplayStop` / `gameplayStart`). |
| `ad.requestAd('rewarded')` | 15 opt-in rewards (`js/ads.js`): double battle rewards, backup vehicle, respawn with a free air strike, free artillery strike (pause menu), free supply crate, double a crate, double the login reward, and Supply Depot credits / RP / x2 RP booster. Also free camo unlocks, free upgrades, RP toward a vehicle, credits toward a vehicle and double daily-task rewards. Each has its own cooldown. |
| `banner.requestBanner` | Standard sizes (728×90, 468×60, 320×50, picked to fit). One banner in the middle of the menu's top bar, in the same spot on every menu tab so it stays up while browsing, and one at the bottom of the results screen. None on short-lived screens (pause, respawn) and none during gameplay. Refreshed at most once a minute, and space is reserved so they never cover a menu. |
| `adStarted` / `adFinished` | Game paused and audio muted during ads |
| `game.settings.muteAudio` + listener | Respected live |
| `data.getItem` / `setItem` | Cloud save of the profile, mirrored to localStorage |
| `user.systemInfo` | Picks the device type (touch controls and quality preset) |

Arrow keys, Space and Tab are `preventDefault`-ed so the page never scrolls inside the CrazyGames iframe.

---

## Project structure

```
index.html          shell (canvas, HUD containers, loading screen, SDK script, importmap)
css/style.css       all UI styling
lib/                three.js r170 (vendored)
fonts/              Lilita One + Nunito (SIL OFL)
js/
  main.js           app bootstrap, main loop, screen flow, thumbnails
  sdk.js            CrazyGames SDK wrapper
  save.js           player profile, research, dailies
  data.js           nations, vehicles, shells, mods, maps, medals, operations
  world.js          terrain, sky, water, vegetation, buildings, raycasts, A* nav grid
  models.js         procedural cartoon tanks, planes and buildings
  toon.js           cel materials, ink outlines, geometry merging, canvas textures
  vehicle.js        tank physics, gun handling, crew & modules
  ballistics.js     shells in flight, armour/penetration, damage model
  plane.js          mouse-aim flight model, AI bombers
  ai.js             bot perception, aiming with lead, navigation
  battle.js         match orchestration, scoring, medals, abilities
  modes.js          domination/conquest, tutorial, assault and all operations
  camera.js         third-person, gunner sight, plane chase and kill-cam cameras
  hitcam.js         X-ray hit camera
  hud.js            in-battle HUD, minimap, damage diagram
  hangar.js         3D garage and all menus
  screens.js        respawn, pause, results, settings, crates, login rewards
  effects.js        GPU particles, debris, tracers, decals
  audio.js          procedural sound effects and music
  input.js          keyboard, mouse, pointer lock, touch
tools/build.mjs     esbuild bundle + zip for upload
```
