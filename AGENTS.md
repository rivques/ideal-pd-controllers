# AGENTS.md — Ideal PD Controllers

Interactive explainer for ideal PD controller gains. Prose is written by hand;
this repo provides the simulators. No build step, no dependencies — open
`index.html` in a browser.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell. Prose + `<div class="sim" id="sim-N"></div>` placeholders + `.fold` sections. |
| `script.js` | Page wiring. One `initSim(id, config)` call per simulator + fold Continue handlers. |
| `simulator.js` | The simulator factory (`createSimulator`). All physics + rendering. |
| `styles.css` | Layout and slider styling. Desmos-inspired palette via CSS variables. |
| `initial_math_work.m` | Derivation notes (effective $c$, $k$, $k_f = k$, $\zeta = 1$). |
| `prose.m` | MATLAB live-script source for the prose. `index.html` is the hand translation; keep wording/math identical. |

## Architecture

`createSimulator(container, config)` in `simulator.js` builds, per instance:

- **Scene canvas** — mass/spring/damper/force/setpoint, drawn in math
  coordinates mapped to pixels (uniform scale, centered).
- **Plot canvas** — live $x(t)$ trace with grid, axis labels, dashed setpoint.
- **Controls** — Start/Pause toggle + Reset Simulation (also pauses) + Reset Parameters (restores slider defaults, leaves simulation state untouched).
- **Sliders** — native `<input type="range">` per parameter, with units and
  hover descriptions (`title` attributes).

Physics runs in JS (semi-implicit Euler, 2 ms substeps); canvas only renders.
Each instance owns its state, `requestAnimationFrame` loop, and
`ResizeObserver`. No globals — multiple simulators on one page are independent.

## Physics

$$m\ddot{x} + c\dot{x} + kx = F(x,\bar{x}), \quad F = k_f\bar{x} + k_p e + k_d\dot{e}, \quad e = \bar{x} - x$$

With constant setpoint, $\dot{e} = -\dot{x}$, so per step:

- $F_{spring} = -kx$
- $F_{damper} = -c\dot{x}$
- $F_{ctrl} = k_f\bar{x} + k_p e - k_d\dot{x}$
- $a = (F_{spring} + F_{damper} + F_{ctrl}) / m$, then $v \mathrel{+}= a\,dt$, $x \mathrel{+}= v\,dt$

## Configuration

```js
initSim('sim-1', {
  name: 'Ideal',            // slider group heading, color-matched to the mass
  color: '#2f72dc',         // optional; defaults to primary blue
  kFTracksK: true,          // k_f follows k (k_f = k)
  autoKd: true,             // k_d = 2*sqrt(m*(k+k_p)) - c (critically damped)
  sharedSetpoint: true,     // compare x_set follows primary x_set
  params: {                 // per-parameter overrides (any subset)
    k_p: { default: 2, locked: true },   // locked: disabled slider, value shown
    k_d: { default: 1, visible: false }, // hidden: row not rendered at all
  },
  compare: {                // optional second system, stacked below in y
    name: 'Underdamped',
    color: '#c74440',
    kFTracksK: true,        // per-system derived gains (compare side)
    autoKd: true,
    params: { k_p: { default: 0.5 }, k_d: { default: 0.5 } },
  },
  initial: { x: 0, v: 0 },
  show: { spring: true, damper: true, force: true, setpoint: true, plot: true },
  viewport: { left: -2, right: 12, bottom: -1, top: 6 },
  plotViewport: { tWindow: 12, xMin: -1, xMax: 11 },
  massScale: 1,
});
```

Parameter defaults (all overridable): `m` (kg), `c` (N·s/m), `k` (N/m),
`k_p` (N/m), `k_d` (N·s/m), `k_f` (N/m), `x_set` (m). Each def carries
`label`, `unit`, `desc` (hover text), `default`, `min`, `max`, `step`.
All sliders have min `0` so equal values line up across sliders; `m` and `k` clamp to a positive step value so they can't actually be set to `0`. Gains `k_p`, `k_d`, `k_f` allow `0` so zero-gain controllers are reachable.

Derived gains are applied on every slider input, on Reset Parameters, and
once at startup (so derived sliders show correct values on load):
`kFTracksK` sets `k_f = k`; `autoKd` sets `k_d = 2*sqrt(m*(k+k_p)) - c`.
`sharedSetpoint` keeps both systems' `x_set` in sync. Top-level flags apply
to the primary; `compare.kFTracksK` / `compare.autoKd` apply to the compare system.
Use `locked: true` (not `visible: false`) for a derived gain you want shown
but not editable — e.g. sim-4's auto $k_d$.

## Fold sections

Each `Problem N.` line in `index.html` is wrapped as:

```html
<div class="fold">
  <p>Problem N. ...</p>
  <button type="button" class="fold-continue">Continue</button>
  <div class="fold-body"> ...answer... </div>
</div>
```

The body is hidden (`display: none`) until Continue is clicked, which adds
`.open`, removes the button, and re-runs KaTeX. Handlers live in `script.js`;
styles in `styles.css` (`.fold`, `.fold-body`, `.fold-continue`).

## Behavior notes

- **$x(t)$ plot** holds `tWindow` seconds in frame and slides sideways;
  samples older than the window are dropped. Only Reset Simulation clears the trace.
- **Paused live updates**: moving any slider while paused re-renders the
  scene (setpoint, mass height, spring/damper scale, force arrow).
- **Spring/damper scale** with $\sqrt{k}$ / $\sqrt{c}$ so the 0.1–10 range
  stays readable.
- **Compare mode** draws both systems stacked in $y$ (primary on top) with
  separate slider groups and overlaid $x(t)$ traces.
- **Mass height** is literal: $m \times$ `MASS_SCALE`.
- **Sim-1 exception**: the free-response simulator starts displaced
  (`initial: { x: 5 }`) and settles at $0$, not $\bar{x}$ — with zero gains
  there is no setpoint to settle at. All other sims settle at $\bar{x}$.

## Making changes

- **New simulator on the page**: add a `<div class="sim" id="sim-N">` to
  `index.html`, then an `initSim('sim-N', {...})` call in `script.js`.
- **New fold**: wrap the Problem prompt + answer in `.fold` / `.fold-body`
  with a `.fold-continue` button (see above).
- **Tune visuals/physics**: constants at the top of `simulator.js`
  (`MASS_SCALE`, `FORCE_SCALE`, `SUBSTEP`, `TRACE_DT`, `LANE_GAP`, `COLORS`).
- **New parameter**: add an entry to `DEFAULT_PARAMS` in `simulator.js`
  (label/unit/desc/default/min/max/step) and use it in `computeForces`.
- **Styling**: edit `styles.css`. Keep it simple — flat colors, no gradients.
- **Verify**: open `index.html` in the browser, click Start, confirm the mass
  settles at $\bar{x}$ (sim-1 settles at $0$) and the plot traces correctly.
  Check the browser console for errors. Don't use node check or similar.
