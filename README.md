# VolleyStars

A 3D beach volleyball game for the browser. No build step: it is plain files, so any static host works.

**Play locally:** double-click `play.cmd`. (Opening `index.html` directly will not work; browsers block modules from files.)

## Controls
WASD move, mouse left/right turns your view and aims, left click hit (hold S to drop it short) (hold and release to serve), right click tip or send over, Space jump and block, Shift dive, P pause.

## Where to change things
- `src/config.js`: court, speed, ball, timing and AI difficulty.
- `src/looks.js`: every person, as plain data. Copy an entry to add someone.
- `src/render/character.js`: how a look becomes a 3D person, and how they move.
- `src/render/body.js`: the one-piece body and its clothes. `src/render/head.js`: faces and hair.
- `src/sim/`: rules, ball and AI. Nothing in here draws.

## Checks (with the game running locally)
- `tests/index.html?n=6`: plays 270 matches across all sizes and difficulties.
- `tests/lineup.html` (add `?face=1` for close-ups) and `tests/poses.html`: everyone, and every move.
- `tests/scene.html?view=play` (or `beach`, `far`, `close`): the surroundings from several places at once.
- `tests/feelings.html`: the small reactions (sad after a drop, angry after a stolen ball, three spike celebrations), frame by frame.
- `tests/daze.html`: somebody hit by a spike they dropped, frame by frame (`?front=1`).
- `tests/drops.html`: how often a spike is kept up when it comes right at a defender, close to one, or far from everybody.
- `tests/rally.html`: how often serves and spikes are kept up, how high passes and sets go, and what perception does for dives.
- `tests/stats.html`: how much each stat matters, and how the characters compare (`?part=people`, `?part=you`).
- `tests/lineup.html?who=Kai,Rachel&n=4`: chosen people side by side (`&face=1` close up, `&back=1` from behind).
- `tests/flow.html`: how varied rallies are after hard spikes, spikes, serves and free balls (clean set and spike, scramble, straight over, lost).
- `tests/chase.html`: whether teammates run for bad passes, and rivals for balls that drift over (`?you=1`: with a person who stands still).
- `tests/control.html`: how often passes and sets go wrong by control, and that perception does not change it.
- `tests/cover.html`: how often a blocked ball is kept up, by where it goes (`?you=1`: with a person on the team).
- `tests/lean.html`: who gets passes (by control) and sets (by strength).
- `tests/cast.html`: takes the picture of the friends for the loading screen (`assets/cast.webp`). Run it again after changing how they look or adding some.
- `tests/soak.html`: plays the real game at normal speed in every team size, through pause, restart and quit, and lists slow frames, errors and memory (`?secs=`, `?sizes=2,6`, `?q=low`).
- `tests/draft.html`: checks that friends fill both teams before anybody made up gets a place.
- `tests/cost.html`: what each picture effect costs on the graphics card. `tests/look.html`: a still for comparing sharpness (`?level=3`: a step for slower computers).
- `tests/block.html`: you block and keep clicking; nobody may hit the ball twice in a row (`?soft=1` for the other button).
- `tests/sets.html`: where sets land by control, and how spikes do by distance from the net.
- `tests/close.html`: one head and neck from eight sides, to spot things poking through (`?who=Noah`).
- `tests/calls.html`: how often a ball is called yours with a teammate nearer.
- `tests/touch.html`: close-ups of real touches and high fives, with the gap between hand and ball.
- `tests/spike.html` and `tests/faces.html`: the spike frame by frame, and everyone's expressions.
- `tests/speed.html`: time to draw a 6v6 frame.
- `tests/levels.html`: what each step for slower computers saves (`LEVELS` in `src/render/post.js`; `?show=3` to look at one).
- `tests/edges.html`: awkward things done to the real game: odd window sizes, fast clicking, pausing at bad moments, broken saved settings, a slow computer, a lost graphics card. Takes a minute.
- `tests/fuzz.html`: hundreds of matches with random button mashing and extreme cards, looking for broken numbers, stuck points and wrong scores.

three.js (MIT) and the Fredoka font (OFL) are in `vendor/` with their licences.
