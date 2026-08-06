# Parallel Parking Sim — v1

E-Learning Heroes challenge **#562**, "Using E-Learning to Teach Drivers Parallel Parking."

A training tool that borrows two game-adjacent components — a 3D practice moment and a
single targeted mechanic — and nothing else. No score, no characters, no narrative
wrapper, no game loop.

## Run it

ES modules need a server; opening `index.html` off the filesystem will not work.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

No build step, no install, no network at runtime. `three.js` is vendored in `vendor/`
so the whole thing can be dropped into an LMS folder and served as static files.

## The mechanic

The wheel has three states: **full left, straight, full right**. That is not a
simplification — it is the technique. Parallel parking is taught as full-lock steering,
so "how much to turn" was never a real decision. Collapsing it out leaves exactly the
two judgements that are hard:

- **when** to turn
- **which way** to turn

Everything in the build is arranged to protect those two questions and to remove every
other one.

## Structure

### Cover (landing)

A cover screen in front of the explainer card. The background is **not an image** — it
is the sim's own street under a daylight camera, with the target bay outlined and the
manoeuvre drawn on the road. Two reasons that beats a bitmap: the build stays a folder
of static files with nothing to fetch, and the street on the cover is literally the one
you are about to park on.

The hero path is integrated from the same kinematics the sim runs. Worth noting the
source mock drew it as a forward curve into the bay, which is a drive-in rather than a
parallel park — the first picture a learner sees should not be the wrong technique, so
this one reverses.

The panel is a slot: everything in it comes from `PANELS` in `src/landing.js`, and the
tab bar swaps which entry is showing. `Common Mistakes` is generated from the same
`TROUBLE` copy the sim speaks during troubleshoot, so there is no second set of words to
keep in sync. Restyling or rewriting the cover never touches the sim.

Layout is not one design scaled: wide screens put the panel beside the scene, narrow
ones make it a sheet with a scene strip above, and the camera carries a separate framing
for each because the leftover shape is completely different. The primary action is
sticky, so a long tab can never scroll it out of reach.

### Phase 1 — Position (top-down)

Directional controls, not drag. Forward/back sets alignment; left/right sets the side
gap. The car stays parallel to the curb: this phase is about placement, and adding
steering here would start teaching the Phase 2 skill in the wrong view.

Three states, no score:

| State | Meaning |
|---|---|
| **CLEAR** | Rear bumpers level within ±0.6 m, gap 0.6–1.15 m. Phase 2 at standard margin. |
| **WORKABLE** | Outside that but still parkable. You may shift to R; Phase 2 runs tight. |
| **OUT OF RANGE** | The PRNDL refuses R and says why. |

The mirror check is a real gate. A car passes periodically in the outer lane, and the
alignment zone deliberately does **not** report it — the only way to know what is behind
you is to look. Trying to shift to R with traffic closing gets you stopped and the
mirror opened for you.

### Phase 1 → Phase 2 transition

The learner shifts into R themselves, on the floating PRNDL. Nothing auto-advances: no
timer, no proximity trigger, no Continue button. Consciously selecting reverse is one of
the steps people actually forget in a real car, so it is the hinge the build turns on.

### Phase 2 — Practice (3D)

Three beats, each with the same shape: hold reverse → Simulview arrives → Simulview
resolves → make the call.

1. **Reverse straight.** Judge the moment, then commit with `TURN LEFT` / `TURN RIGHT`.
   Timing and direction land in one action, which is honest — in a real car they are one
   action.
2. **Full lock, ride it round.** Judge when to `STRAIGHTEN`. A painted 45° reference runs
   through the spot, the digital equivalent of the cone an instructor drops on the tarmac.
3. **Straight back, then `LEVEL OUT`.** The counter-lock direction is forced (always the
   opposite of step 2) and it stops itself once the car is square. Still no amount to judge.

Then shift to **P** to finish. P is functional at both ends of the manoeuvre.

### Simulview

Automatic, not opt-in. Triggered by the *act of reversing* inside a step — sitting still
gets you nothing. It cuts to an exterior view from the curb side and resolves once that
step's motion has made its point, always **before** the learner has to decide anything.
One cutaway per step: the rhythm is beat → cutaway → beat, never one long shot.

Two ground marks carry the actual payload:

- a **gold bar through each front wheel** showing where the tyres point
- a **green arc from the rear axle** showing the path the car is about to trace

The arc is integrated with the same equations the sim runs, so it cannot lie. This is
what makes "the wheels go the way you want the *back* of the car to go" a single readable
image rather than a sentence.

The Simulview camera follows the car's **position** but keeps the **street's**
orientation. A camera bolted to the car's heading swings with it, so the car looks still
while the world tumbles — the exact opposite of what this view exists to show.

### Troubleshoot / adjust

A state inside Phase 2's machine, not a fourth screen. Entered two ways:

- **Automatically**, on a hard threshold: curb strike, contact with either parked car,
  or turning the wrong way.
- **By the learner**, by shifting to D mid-sequence. That *is* the correction move, so it
  drops straight into adjust rather than asking first.

Inside it the learner has D, R, and the same three-state wheel. Where the prescribed fix
is "pull forward and go again" (turned the wrong way, hit the curb, ended up wide) a
`RESUME STEPS` button returns them to step 1 with the sequence re-armed. Where the fix is
small forward/back moves, it does not — those are worked out manually and finished with P.

Camera treatment is deliberately plain here (this was flagged undecided in the brief):
troubleshoot stays in the informative view, which is the one that shows both clearances
you are working between. Worth revisiting once it is feel-testable.

### The floating PRNDL

Persistent, corner-mounted, across both phases and all three cameras — one fixed anchor
while everything else changes. It is functional, not decorative: it reflects real state,
it is the only way out of Phase 1, and D exists so the troubleshoot layer has a
pull-forward move. N and L are rendered so the control reads as a real gear selector
rather than three abstract buttons, and are visibly inert.

It is drawn as a console selector with a lever that actually travels the gate, built as
inline SVG rather than imported artwork. Three things made that the right call:

- **Two layers, always.** The SVG is `aria-hidden` and holds no state; five real
  `button` elements sit above it in `.prndl__hits`. Every behaviour — focus, keyboard,
  the two-finger touch handling, the disabled N/L, the traffic gate — lives on the
  buttons, so the skin can be replaced without touching any of it. `Prndl`'s API
  (`setGear` / `setEnabled` / `prompt`) did not change when the visuals did.
- **The lever moves, it is not swapped.** One `<g>`, transformed: translate down the
  gate, plus a small rotate and scale to suggest the lever leaning toward you. Travel is
  purely vertical — a sideways drift looks more three-quarter but walks the knob across
  the letter column at the bottom of the gate, and a lever that occludes the thing it is
  pointing at is worse than a flatter one.
- **Hit zones are sized by availability, not by row.** Five equal rows come out about
  10px tall in a corner widget on a phone. At any moment at most three gears are
  selectable, so each enabled one claims the dead space up to the midpoint of its nearest
  enabled neighbour — 26–128px in practice. The zones are invisible, so they do not have
  to align with the letters to feel right; they only have to be big enough to hit.

To swap in different artwork, replace the SVG and keep the ids: `#prndl-lever` (the
group that moves), `#prndl-marker` (the active-row highlight), and one `[data-letter]`
node per gear. Gate rows are 19 user units apart; if that changes, change `ROW` in
`ui.js` to match.

## Tuning

Every threshold lives in `src/config.js` and is marked `TUNABLE`. The ones that matter:

| Constant | Default | Effect |
|---|---|---|
| `SPEED.reverse` | 0.6 m/s | **The main difficulty dial.** Every timing window is a fixed distance divided by this, so halving it doubles reaction time. |
| `STREET.spotLengthNormal` | 8.2 m | Turn-timing slack. The manoeuvre consumes ~6 m of curb; the surplus is the budget. |
| `STREET.spotLengthTight` | 7.2 m | The "Tight" scenario on the start card. |
| `PHASE2.*.curbGood` | 0.45 / 0.36 m | Sets the level-out window directly — the window *is* this tolerance divided by sin θ. |
| `PHASE1.alignWorkable` | ±1.35 m | Bounds of the workable band. See the warning below. |
| `SIMULVIEW.resolve.*` | — | How much motion each step needs before the camera returns. Keep each comfortably shorter than its step. |

**Before widening the workable band**, note that its bounds are not a matter of taste.
Every corner of it was swept against the real kinematics to confirm a single-pass
solution exists. Widen it and you start handing learners entries that *cannot* be parked
without a correction — a different and worse promise than "harder". The sweep scripts
used for this are not committed; the method is a grid over (turn delay, straighten angle,
level-out delay) driving `Vehicle` headlessly.

At the defaults, a textbook entry gives ~2.5 s of turn-timing slack and a ~1.0–1.3 s
level-out window; the worst legal workable entry gives ~0.6 s. That gap is the
difficulty link.

## One deviation from the source checklist

The brief's checklist says *"reverse slowly, wheel straight, until the car reaches ~45° to
the curb."* A car with its wheel straight cannot reach 45° — the straight segment sets up
the turn, and the full-lock arc is what produces the angle. The three beats above preserve
the brief's structure and both of its judgement points while being something a real car
can actually do.

Relatedly: 45° is the folk number. With this geometry the workable band centres nearer
40°, and the guide plus the tolerances absorb the difference. The coaching still says
"about forty-five degrees", because that is what a learner will be told in a real car.

## Phones and small screens

The scene is a street: long, thin, and horizontal. A portrait phone is long, thin, and
vertical, so rather than cropping most of the street away, **the plan view rotates 90
degrees in portrait** — the street runs down the screen, the direction of travel is up,
and the curb sits on the right, which is the same relationship the driver has. It is a
pure rotation of the landscape layout, not a mirror.

The 3D views correct differently. `three.js` fov is *vertical*, so a narrow viewport
silently crops the sides; `CameraRig._fit` widens the lens to preserve the horizontal
extent each view was composed for, and once that would start to look like a fisheye it
takes the remainder by moving the camera back instead — bounded, because an unbounded
push walks the curb-side camera out through the buildings.

The HUD reflows rather than merely shrinking: status chips run along the top, the action
bar wraps, and the PRNDL lies down into a horizontal strip at the bottom next to the
steering readout. Transient panels (rear-view inset, Simulview badge, toasts) are
anchored above the action bar via a `--actions-h` custom property, because the bar's
height changes with the step.

There is also a **full-screen button**, shown only where the Fullscreen API actually
exists. Entering full screen asks for a landscape lock as well — Android honours it, iOS
has no such API and throws, which is fine: portrait is a first-class layout here, not a
fallback. Landscape is still roomier, so a one-time toast says so without blocking
anything.

Touch specifics worth knowing if you edit `ui.js`:

- Hold buttons are reused by id across step transitions rather than rebuilt, so a held
  REVERSE survives the change. Rebuilding destroyed the node mid-press and the
  `pointerup` never landed, leaving the car reversing on its own.
- Non-hold buttons activate on `pointerdown` for touch, not `click`. Chromium only
  synthesises `click` for the *primary* touch point, so holding REVERSE with one thumb
  and tapping TURN with the other did nothing at all.

## Files

```
index.html          shell + HUD markup
styles/main.css
src/config.js       every tunable number, plus the coordinate-system contract
src/geometry.js     oriented-box SAT — every clearance answer in the sim
src/vehicle.js      kinematic bicycle model, rear-axle referenced
src/world.js        street, parked cars, spot, alignment zone, ground marks
src/cameras.js      one camera, three poses, continuous moves
src/input.js        keyboard + on-screen buttons feeding one virtual button set
src/ui.js           HUD, PRNDL, steering indicator
src/phase1.js       positioning
src/phase2.js       the three-step machine, Simulview, troubleshoot
src/main.js         bootstrap, render loop, phase router
vendor/             three.js r180 (MIT)
```

`window.__sim` exposes read-only state for tuning with the console open. Nothing in the
build reads from it.

## Known gaps for v2

- Troubleshoot has no Simulview rhythm of its own — left simple on purpose, pending
  feel-testing.
- The rear-view inset is a camera feed, not a mirrored image. Labelled `REAR VIEW` rather
  than pretending otherwise.
- One street, one car size, one spot. Varying vehicle length would exercise the same
  skill against different geometry and is the cheapest meaningful addition.
- No audio, no accessibility pass beyond keyboard control and pointer-driven buttons.
- iOS cannot be asked to rotate; the portrait layout carries it there instead.
