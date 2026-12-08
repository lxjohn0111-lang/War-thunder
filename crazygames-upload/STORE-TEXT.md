# Iron Rumble – CrazyGames store text

## Short description

Iron Rumble is a cartoon tank battle game with real armour, crews and modules. Angle your armour, aim for weak spots and blow up ammo racks to send turrets flying. Capture zones in 8v8 battles, call in artillery, and take the controls of a strike plane. Then research and unlock 27 tanks and 6 aircraft across three factions.

## Longer description (optional)

Jump straight into the fight. Every tank has real armour plates, a crew and modules: shells ricochet off sloped armour, an X-ray hit camera shows exactly what you knocked out, and a well-placed shot into the ammo rack throws the turret into the sky. The crosshair turns green, yellow or red to tell you whether you can penetrate, so it's easy to learn and hard to put down.

- 8v8 Domination and Conquest battles with capture zones and tickets
- Fly your own strike plane, call artillery barrages and pop smoke screens
- 10 story operations, including a boss fight against a super-heavy tank
- Endless Assault mode: hold the zone against bigger and bigger waves
- Research tree with 3 factions, plus upgrades, camos, medals, daily tasks and supply crates
- Interactive tutorial, and progress saves automatically

## Controls

**Keyboard & mouse**
- W A S D: drive
- Mouse: aim the turret
- Left click: fire (hold to keep firing)
- Right click / Shift: gunner sight, mouse wheel to zoom
- 1 / 2 / 3: switch shell type
- F: repair & put out fires
- G: smoke screen
- Q: artillery strike
- E: air strike (fly a plane: mouse to steer, left click guns, right click rockets, Space bombs, J to return)
- Tab: scoreboard
- Esc: pause

**Touch**
- Left stick: drive
- Drag on the right side: aim
- On-screen buttons: fire, gunner sight, ammo, repair, artillery and air strike

## Ad scenarios (for the CrazyGames submission form)

**Midgame ads.** These are shown only at natural breaks, never during active play:
- Game over (victory or defeat), before the results screen
- When the player's tank is destroyed, while the "choose your next vehicle" screen is open
- Between waves in Endless Assault
- Before a battle starts (after pressing "To Battle!" or "Play" on a mission)
- When returning from the results screen to the hangar
- After opening a supply crate, claiming a daily task, or buying a vehicle

Midgame ads are at least 3 minutes apart, and there are none in the first 3 minutes of a session. The game calls gameplayStop() before the ad and gameplayStart() after it. The game is paused and all audio is muted while an ad plays.

**Rewarded ads.** They are always opt-in, with a "▶ AD" badge and a clearly stated reward. A reward is only granted when the ad finishes. If no ad is available the button shows "Ad unavailable" and the game carries on.
1. Double the battle rewards (results screen)
2. Backup vehicle when the lineup is used up (respawn screen)
3. Respawn with a free air strike (respawn screen)
4. Free artillery strike (pause menu, once per battle)
5. Free supply crate (crate menu / Supply Depot)
6. Double a supply crate's reward
7. Double the daily login reward
8. Free credits (Supply Depot)
9. Free research points (Supply Depot)
10. x2 research booster for 3 battles (Supply Depot)
11. Unlock a camouflage for free (Camo tab)
12. Install an upgrade for free (Upgrades tab)
13. Research points toward a vehicle the player can't afford yet (Research tab)
14. Credits toward a vehicle the player can't afford yet (Research tab)
15. Double a daily task reward (Missions tab)

Most rewarded ads have a cooldown (2 to 15 minutes) so they can't be spammed.

**Banners** (standard sizes 728x90, 468x60 or 320x50, chosen to fit the screen):
- The top of the hangar, between the side panels
- The bottom of the results, respawn and pause screens

Banners are never shown during active gameplay and are cleared as soon as a battle resumes. They never overlap game UI, since space is reserved for them. They refresh at most once every 60 seconds.
