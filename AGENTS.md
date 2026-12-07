# AGENTS.md — Ideal PD Controllers

Interactive explainer for ideal PD controller gains. Prose is written by hand;
this repo provides the simulators. No build step, no dependencies — open
`index.html` in a browser.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell. Add prose + `<div class="sim" id="sim-N"></div>` placeholders here. |
| `script.js` | Page wiring. One `initSim(id, config)` call per simulator. |
| `simulator.js` | The simulator factory (`createSimulator`). All physics + rendering. |
| `styles.css` | Layout and slider styling. Desmos-inspired palette via CSS variables. |
| `initial_math_work.m` | Derivation notes (effective $c$, $k$, $k_f = k$, $\zeta = 1$). |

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
  params: {                 // per-parameter overrides (any subset)
    k_p: { default: 2, locked: true },   // locked: disabled slider, value shown
    k_d: { default: 1, visible: false }, // hidden: row not rendered at all
  },
  compare: {                // optional second system, stacked below in y
    name: 'Underdamped',
    color: '#c74440',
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

## Making changes

- **New simulator on the page**: add a `<div class="sim" id="sim-N">` to
  `index.html`, then an `initSim('sim-N', {...})` call in `script.js`.
- **Tune visuals/physics**: constants at the top of `simulator.js`
  (`MASS_SCALE`, `FORCE_SCALE`, `SUBSTEP`, `TRACE_DT`, `LANE_GAP`, `COLORS`).
- **New parameter**: add an entry to `DEFAULT_PARAMS` in `simulator.js`
  (label/unit/desc/default/min/max/step) and use it in `computeForces`.
- **Styling**: edit `styles.css`. Keep it simple — flat colors, no gradients.
- **Verify**: open `index.html` in the browser, click Start, confirm the mass
  settles at $\bar{x}$ and the plot traces correctly. Check the browser
  console for errors. Don't use node check or similar.
