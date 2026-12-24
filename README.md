# Cone Ten

Throw a pot, glaze it, fire it. A small ceramics studio in the browser.

You get a lump of clay on a turning wheel at the end of the day. Drag to shape it, draw the wire under it, dip it in ash glaze, then watch it fire through the peephole. Pots you finish stay on a shelf in your own browser.

Cone 10 is the heat most stoneware is fired to, just under 1,300 °C.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5001. Needs Node 20.9 or newer.

`npm run build`, `npm run typecheck` and `npm run lint` do what they say.

## How it works

**The clay** (`src/experience/clay/Clay.ts`) is a stack of 64 rings, each on its own spring. The amount of clay never changes, so the wall thins as you pull it up, and once it can't get any thinner the pot narrows instead. The lathe mesh is rewritten in place each frame, only when the shape has changed.

**The surface** (`src/experience/clay/potMaterial.ts`) is one shader for the whole life of a pot: wet clay, dry clay, raw glaze, melted glaze. Glaze thickness comes from how the wall bends, so it thins to rust over edges and pools blue in the throwing marks. The crackle opens as the pot cools.

**The room** is modelled and lit in Blender by a script, `assets/blender/studio.py`. Light is baked twice: once at dusk, and once with only the open kiln, in white, so the fire can light the room in whatever colour it has reached. Moving things are lit by one shadow casting light and two small panoramas rendered inside the same room.

**The camera, the pot's path and the fire** are one Theatre.js sequence, `src/theatre/cone-ten.json`. The parts where you work are held moments between stretches of it, listed in `src/experience/camera/timeline.ts`.

## Changing the camera

1. `npm run dev`, then open `/?studio`.
2. Pick Camera, Pot or Fire under Cone Ten, Making, and move the keyframes.
3. Select the project in the outline, export it, and save the file over `src/theatre/cone-ten.json`.

If a held moment moves, change its time in `MARK` too. Studio is only loaded in development.

## Rebuilding the room

Needs Python 3.13 with `pip install bpy pillow`.

```
npm run assets
```

That models and bakes the studio, compresses the model and writes everything to `public/studio`. It takes around 20 minutes on four cores. For a quick look, `python3 assets/blender/studio.py --stage preview` renders five stills to `assets/baked`.

Positions in `src/experience/layout.ts` repeat the ones in the Blender script, so change both.

## Quality levels

Picked when the page opens, from the device's memory, cores and pointer.

- Full: 1.5 pixel ratio, 2048 shadow map, 4x antialiasing.
- Lite: 1.25 pixel ratio, 1024 shadow map, 2x antialiasing, smaller textures.
- Still: a picture, for reduced motion or no WebGL 2, with a button to open the studio anyway where that is possible.

If a device stays under 50 frames a second for two seconds, it drops a step.

## Still to come

- Two more glazes
- Sound, off until asked for
- A link that carries a pot, so you can send one to someone
