'use strict';

/* ------------------------------------------------------------------ *
 * PD controller simulator for a mass-spring-damper system.
 *
 * Physics (per initial_math_work.m):
 *   m*x'' + c*x' + k*x = F(x, x_set)
 *   F = k_f*x_set + k_p*e + k_d*e',  e = x_set - x,  e' = -x' (const setpoint)
 *   F_spring = -k*x, F_damper = -c*x', F_ctrl = k_f*x_set + k_p*e - k_d*x'
 *   x'' = (F_spring + F_damper + F_ctrl) / m
 *
 * Desmos is used only for rendering + sliders; integration runs here.
 * ------------------------------------------------------------------ */

// ---- Tunable constants ----
const MASS_SCALE = 1;        // mass height = m * MASS_SCALE
const FORCE_SCALE = 0.15;    // force arrow length per unit force
const FORCE_MAX_LEN = 3;     // clamp arrow length (math units)
const WALL_X = -1.5;         // wall position
const MASS_HALF_WIDTH = 0.5; // mass width = 1
const SPRING_COILS = 6;
const SPRING_AMP = 0.3;
const DAMPER_LEN = 0.8;      // damper cylinder length
const SUBSTEP = 0.002;       // physics substep (s)
const MAX_FRAME_DT = 0.05;   // clamp per-frame dt (s)

const DEFAULT_PARAMS = {
  m:     { latex: 'm',       label: 'm',             default: 1, min: 0.1, max: 10, step: 0.1 },
  c:     { latex: 'c',       label: 'c',             default: 1, min: 0,   max: 10, step: 0.1 },
  k:     { latex: 'k',       label: 'k',             default: 1, min: 0.1, max: 10, step: 0.1 },
  k_p:   { latex: 'k_p',     label: 'k<sub>p</sub>', default: 1, min: 0.1, max: 10, step: 0.1 },
  k_d:   { latex: 'k_d',     label: 'k<sub>d</sub>', default: 1, min: 0.1, max: 10, step: 0.1 },
  k_f:   { latex: 'k_f',     label: 'k<sub>f</sub>', default: 1, min: 0.1, max: 10, step: 0.1 },
  x_set: { latex: 'x_{set}', label: 'x̄',             default: 5, min: 0,   max: 10, step: 0.1 },
};

function createSimulator(container, config = {}) {
  const massScale = config.massScale ?? MASS_SCALE;
  const show = Object.assign(
    { spring: true, damper: true, force: true, setpoint: true },
    config.show || {}
  );
  const viewport = Object.assign(
    { left: -2, right: 12, bottom: -1, top: 6 },
    config.viewport || {}
  );
  const initial = Object.assign({ x: 0, v: 0 }, config.initial || {});

  const paramDefs = {};
  for (const [key, def] of Object.entries(DEFAULT_PARAMS)) {
    paramDefs[key] = Object.assign({}, def, (config.params || {})[key] || {});
  }

  // ---- DOM ----
  container.classList.add('sim');
  const calcEl = document.createElement('div');
  calcEl.className = 'sim-calc';
  const controlsEl = document.createElement('div');
  controlsEl.className = 'sim-controls';
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.textContent = 'Start';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset';
  controlsEl.append(startBtn, resetBtn);
  const readoutEl = document.createElement('div');
  readoutEl.className = 'sim-readouts';
  container.append(calcEl, controlsEl, readoutEl);

  const readoutValues = {};
  function addReadout(label, id, locked) {
    const row = document.createElement('div');
    row.className = 'sim-readout' + (locked ? ' sim-readout-locked' : '');
    const l = document.createElement('span');
    l.className = 'sim-readout-label';
    l.innerHTML = label;
    const v = document.createElement('span');
    v.className = 'sim-readout-value';
    row.append(l, v);
    readoutEl.append(row);
    readoutValues[id] = v;
  }
  for (const [key, def] of Object.entries(paramDefs)) {
    addReadout(def.label, `param_${key}`, def.locked === true || def.visible === false);
  }
  addReadout('x', 'x');
  addReadout('v', 'v');
  addReadout('e', 'e');
  addReadout('F<sub>spring</sub>', 'f_spring');
  addReadout('F<sub>damper</sub>', 'f_damper');
  addReadout('F<sub>ctrl</sub>', 'f_ctrl');
  addReadout('F<sub>total</sub>', 'f_total');

  // ---- Calculator ----
  // Note: authorFeatures is intentionally not enabled. Readonly expressions
  // can only be marked via the Edit List UI (there is no setExpression
  // property for it), and authorFeatures would expose secret folders.
  // Locked params therefore use secret expressions + HTML readouts.
  const calc = Desmos.GraphingCalculator(calcEl, {
    zoomButtons: false,
    keypad: false,
    expressionsTopbar: false,
    lockViewport: true,
  });
  calc.setMathBounds(viewport);

  const values = {};
  for (const [key, def] of Object.entries(paramDefs)) {
    values[key] = def.default;
    const locked = def.locked === true || def.visible === false;
    if (locked) {
      calc.setExpression({
        id: `param_${key}`,
        latex: `${def.latex}=${def.default}`,
        secret: true,
      });
    } else {
      calc.setExpression({
        id: `param_${key}`,
        latex: `${def.latex}=${def.default}`,
        sliderBounds: { min: def.min, max: def.max, step: def.step },
      });
      const helper = calc.HelperExpression({ latex: def.latex });
      helper.observe('numericValue', () => {
        const n = helper.numericValue;
        if (typeof n === 'number' && Number.isFinite(n)) values[key] = n;
      });
    }
  }

  // ---- Static draw expressions (secret: rendered, not listed) ----
  calc.setExpressions([
    { id: 'x_draw', latex: `x_{draw}=${initial.x}`, secret: true },
    { id: 'h', latex: `h=${massScale}*m`, secret: true },
    { id: 'y_spring', latex: 'y_{spring}=0.6*h', secret: true },
    { id: 'y_damper', latex: 'y_{damper}=0.4*h', secret: true },
    {
      id: 'mass',
      latex: 'x_{draw}-0.5<x<x_{draw}+0.5\\ \\left\\{0<y<h\\right\\}',
      secret: true, color: '#2f72dc', fillOpacity: 0.3,
    },
    {
      id: 'wall',
      latex: `${WALL_X - 0.2}<x<${WALL_X}\\ \\left\\{0<y<${viewport.top}\\right\\}`,
      secret: true, color: '#888888', fillOpacity: 0.5,
    },
    {
      id: 'damper_cyl',
      latex: `${WALL_X}<x<${WALL_X + DAMPER_LEN}\\ \\left\\{y_{damper}-0.15<y<y_{damper}+0.15\\right\\}`,
      secret: true, color: '#888888', fillOpacity: 0.4,
    },
  ]);
  if (show.setpoint) {
    calc.setExpression({
      id: 'setpoint', latex: 'x=x_{set}',
      secret: true, color: '#c74440', lineStyle: 'DASHED',
    });
  }
  if (show.spring) {
    calc.setExpression({
      id: 'spring', latex: '[(0,0),(0,0)]',
      secret: true, lines: true, points: false, color: '#333333',
    });
  }
  if (show.damper) {
    calc.setExpression({
      id: 'damper_rod', latex: '[(0,0),(0,0)]',
      secret: true, lines: true, points: false, color: '#333333',
    });
  }
  if (show.force) {
    calc.setExpression({
      id: 'force_arrow', latex: '[(0,0),(0,0)]',
      secret: true, lines: true, points: false, color: '#2ca02c', lineWidth: 3,
    });
    calc.setExpression({
      id: 'force_tip', latex: '(0,0)',
      secret: true, points: true, color: '#2ca02c',
    });
  }

  // ---- Physics ----
  let x = initial.x;
  let v = initial.v;
  let running = false;
  let rafId = null;
  let lastT = 0;

  function computeForces() {
    const e = values.x_set - x;
    const fSpring = -values.k * x;
    const fDamper = -values.c * v;
    const fCtrl = values.k_f * values.x_set + values.k_p * e - values.k_d * v;
    return { e, fSpring, fDamper, fCtrl, fTotal: fSpring + fDamper + fCtrl };
  }

  function step(dt) {
    const f = computeForces();
    const a = f.fTotal / Math.max(values.m, 1e-6);
    v += a * dt;
    x += v * dt;
    return f;
  }

  function fmt(n) {
    return String(Number(n.toFixed(4)));
  }

  function updateDraw(forces) {
    const exprs = [{ id: 'x_draw', latex: `x_{draw}=${fmt(x)}` }];
    const h = values.m * massScale;
    const massLeft = x - MASS_HALF_WIDTH;
    if (show.spring) {
      const yS = 0.6 * h;
      const pts = [];
      for (let i = 0; i <= SPRING_COILS * 2; i++) {
        const t = i / (SPRING_COILS * 2);
        const px = WALL_X + t * (massLeft - WALL_X);
        const py = yS + (i === 0 || i === SPRING_COILS * 2 ? 0 : i % 2 === 1 ? SPRING_AMP : -SPRING_AMP);
        pts.push(`(${fmt(px)},${fmt(py)})`);
      }
      exprs.push({ id: 'spring', latex: `[${pts.join(',')}]` });
    }
    if (show.damper) {
      const yD = 0.4 * h;
      exprs.push({
        id: 'damper_rod',
        latex: `[(${fmt(WALL_X + DAMPER_LEN)},${fmt(yD)}),(${fmt(massLeft)},${fmt(yD)})]`,
      });
    }
    if (show.force) {
      const yF = 0.5 * h;
      const len = Math.max(-FORCE_MAX_LEN, Math.min(FORCE_MAX_LEN, forces.fTotal * FORCE_SCALE));
      const tipX = x + len;
      const color = forces.fTotal >= 0 ? '#2ca02c' : '#d62728';
      exprs.push({
        id: 'force_arrow',
        latex: `[(${fmt(x)},${fmt(yF)}),(${fmt(tipX)},${fmt(yF)})]`,
        color,
      });
      exprs.push({ id: 'force_tip', latex: `(${fmt(tipX)},${fmt(yF)})`, color });
    }
    calc.setExpressions(exprs);
  }

  function updateReadouts(forces) {
    for (const [key] of Object.entries(paramDefs)) {
      readoutValues[`param_${key}`].textContent = values[key].toFixed(2);
    }
    readoutValues.x.textContent = x.toFixed(3);
    readoutValues.v.textContent = v.toFixed(3);
    readoutValues.e.textContent = forces.e.toFixed(3);
    readoutValues.f_spring.textContent = forces.fSpring.toFixed(3);
    readoutValues.f_damper.textContent = forces.fDamper.toFixed(3);
    readoutValues.f_ctrl.textContent = forces.fCtrl.toFixed(3);
    readoutValues.f_total.textContent = forces.fTotal.toFixed(3);
  }

  function frame(t) {
    if (!running) return;
    const dt = Math.min((t - lastT) / 1000, MAX_FRAME_DT);
    lastT = t;
    let remaining = dt;
    let forces = computeForces();
    while (remaining > 0) {
      const h = Math.min(SUBSTEP, remaining);
      forces = step(h);
      remaining -= h;
    }
    updateDraw(forces);
    updateReadouts(forces);
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    startBtn.textContent = 'Pause';
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function pause() {
    running = false;
    startBtn.textContent = 'Start';
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function reset() {
    x = initial.x;
    v = initial.v;
    const forces = computeForces();
    updateDraw(forces);
    updateReadouts(forces);
  }

  startBtn.addEventListener('click', () => (running ? pause() : start()));
  resetBtn.addEventListener('click', reset);

  reset(); // initial paint

  return {
    start, pause, reset,
    getState: () => ({ x, v, running }),
    destroy() {
      pause();
      calc.destroy();
      container.innerHTML = '';
    },
  };
}
