'use strict';

/* ------------------------------------------------------------------ *
 * PD controller simulator for a mass-spring-damper system.
 * Raw <canvas> rendering, no external dependencies.
 *
 * Physics (per initial_math_work.m):
 *   m*x'' + c*x' + k*x = F(x, x_set)
 *   F = k_f*x_set + k_p*e + k_d*e',  e = x_set - x,  e' = -x' (const setpoint)
 *   F_spring = -k*x, F_damper = -c*x', F_ctrl = k_f*x_set + k_p*e - k_d*x'
 *   x'' = (F_spring + F_damper + F_ctrl) / m
 *
 * Layout per simulator:
 *   [scene canvas] [x(t) plot canvas]
 *   [controls] [sliders]
 *
 * Dual mode: config.compare = { name, color, params } runs a second
 * configuration alongside the primary one. Both systems are drawn
 * stacked in y (primary on top, compare below) with their own x(t)
 * traces on the same plot. Names are configurable via config.name
 * (primary) and config.compare.name.
 *
 * Derived gains (top-level, or per-system via compare):
 *   kFTracksK: k_f follows k (k_f = k)
 *   autoKd: k_d = 2*sqrt(m*(k+k_p)) - c (critically damped)
 *   sharedSetpoint: compare x_set follows primary x_set
 * ------------------------------------------------------------------ */

// ---- Tunable constants ----
const MASS_SCALE = 1;        // mass height = m * MASS_SCALE (math units)
const FORCE_SCALE = 0.15;    // force arrow length per unit force
const FORCE_MAX_LEN = 3;     // clamp arrow length (math units)
const WALL_X = -1.5;         // wall position (math units)
const MASS_HALF_WIDTH = 0.5; // mass width = 1
const SPRING_COILS = 6;
const SPRING_AMP_BASE = 0.3; // spring amplitude at k = 1
const DAMPER_LEN_BASE = 0.8; // damper cylinder length at c = 1
const SUBSTEP = 0.002;       // physics substep (s)
const MAX_FRAME_DT = 0.05;   // clamp per-frame dt (s)
const TRACE_DT = 0.02;       // sample interval for x(t) (s)
const LANE_GAP = 0.6;        // vertical gap between stacked systems (math units)

const COLORS = {
  primary: '#4a6fa5',
  compare: '#b05a55',
  spring: '#3a3f44',
  damper: '#3a3f44',
  forcePos: '#5a8a5a',
  forceNeg: '#b05a55',
  setpoint: '#b05a55',
  grid: '#e8eaec',
  axis: '#868e96',
  text: '#626a72',
};

let sliderSeq = 0;

const DEFAULT_PARAMS = {
  m:     { label: 'm',             unit: 'kg',    desc: 'mass (kg)',                        default: 1, min: 0,   max: 10, step: 0.1 },
  c:     { label: 'c',             unit: 'N·s/m', desc: 'damper constant (N·s/m)',          default: 1, min: 0,   max: 10, step: 0.1 },
  k:     { label: 'k',             unit: 'N/m',   desc: 'spring constant (N/m)',            default: 1, min: 0,   max: 10, step: 0.1 },
  k_p:   { label: 'k<sub>p</sub>', unit: 'N/m',   desc: 'proportional gain (N/m)',          default: 1, min: 0,   max: 10, step: 0.1 },
  k_d:   { label: 'k<sub>d</sub>', unit: 'N·s/m', desc: 'derivative gain (N·s/m)',          default: 1, min: 0,   max: 10, step: 0.1 },
  k_f:   { label: 'k<sub>f</sub>', unit: 'N/m',   desc: 'feedforward gain (N/m)',           default: 1, min: 0,   max: 10, step: 0.1 },
  x_set: { label: 'x̄',             unit: 'm',     desc: 'setpoint (m)',                     default: 5, min: 0,   max: 10, step: 0.1 },
};

function createSimulator(container, config = {}) {
  const massScale = config.massScale ?? MASS_SCALE;
  const show = Object.assign(
    { spring: true, damper: true, force: true, setpoint: true, plot: true, legend: true },
    config.show || {}
  );
  const viewport = Object.assign(
    { left: -2, right: 12, bottom: -1, top: 6 },
    config.viewport || {}
  );
  const plotViewport = Object.assign(
    { tWindow: 12, xMin: -1, xMax: 11 },
    config.plotViewport || {}
  );
  const initial = Object.assign({ x: 0, v: 0 }, config.initial || {});
  const compareCfg = config.compare || null;

  const primaryName = config.name || 'Primary';
  const primaryColor = config.color || COLORS.primary;
  const compareName = compareCfg ? (compareCfg.name || 'Compare') : null;
  const compareColor = compareCfg ? (compareCfg.color || COLORS.compare) : null;
  const sharedSetpoint = config.sharedSetpoint === true;
  const kFTracksK = config.kFTracksK === true;
  const autoKd = config.autoKd === true;
  const compareKFTracksK = compareCfg ? (compareCfg.kFTracksK === true) : false;
  const compareAutoKd = compareCfg ? (compareCfg.autoKd === true) : false;

  const paramDefs = {};
  for (const [key, def] of Object.entries(DEFAULT_PARAMS)) {
    paramDefs[key] = Object.assign({}, def, (config.params || {})[key] || {});
  }
  const compareParamDefs = {};
  if (compareCfg) {
    for (const [key, def] of Object.entries(DEFAULT_PARAMS)) {
      compareParamDefs[key] = Object.assign({}, def, (compareCfg.params || {})[key] || {});
    }
  }

  // ---- DOM ----
  container.classList.add('sim');
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', `${primaryName} simulator${compareCfg ? ` vs ${compareName}` : ''}`);
  const stageEl = document.createElement('div');
  stageEl.className = 'sim-stage';
  const sceneCanvas = document.createElement('canvas');
  sceneCanvas.className = 'sim-scene';
  sceneCanvas.setAttribute('role', 'img');
  const systemsLabel = compareCfg ? `${primaryName} and ${compareName}` : primaryName;
  sceneCanvas.setAttribute('aria-label', `${systemsLabel} mass-spring-damper diagram`);
  sceneCanvas.textContent = `Diagram of a mass on a spring and damper${compareCfg ? ` for ${primaryName} and ${compareName}` : ''}. The mass position and force arrow update as the simulation runs.`;
  const plotCanvas = document.createElement('canvas');
  plotCanvas.className = 'sim-plot';
  plotCanvas.setAttribute('role', 'img');
  plotCanvas.setAttribute('aria-label', `${systemsLabel} position over time plot`);
  plotCanvas.textContent = `Plot of mass position x(t) over time${compareCfg ? ` for ${primaryName} and ${compareName}` : ''}${show.setpoint ? ', with a dashed line at the setpoint' : ''}.`;
  stageEl.append(sceneCanvas, plotCanvas);

  const controlsEl = document.createElement('div');
  controlsEl.className = 'sim-controls';
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.textContent = 'Start';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset Simulation';
  const resetParamsBtn = document.createElement('button');
  resetParamsBtn.type = 'button';
  resetParamsBtn.textContent = 'Reset Parameters';
  const statusEl = document.createElement('p');
  statusEl.className = 'sim-status';
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.textContent = 'Simulation paused.';
  controlsEl.append(startBtn, resetBtn, resetParamsBtn, statusEl);

  const slidersEl = document.createElement('div');
  slidersEl.className = 'sim-sliders' + (compareCfg ? '' : ' single');
  container.append(stageEl, controlsEl, slidersEl);

  // ---- Param state ----
  function makeValues(defs) {
    const vals = {};
    for (const [key, def] of Object.entries(defs)) vals[key] = def.default;
    return vals;
  }
  const values = makeValues(paramDefs);
  const compareValues = compareCfg ? makeValues(compareParamDefs) : null;

  function applyDerived(vals, isCompare) {
    const tracksK = isCompare ? compareKFTracksK : kFTracksK;
    const auto = isCompare ? compareAutoKd : autoKd;
    if (tracksK) vals.k_f = vals.k;
    if (auto) vals.k_d = 2 * Math.sqrt(Math.max(vals.m * (vals.k + vals.k_p), 0)) - vals.c;
  }
  applyDerived(values, false);
  if (compareValues) applyDerived(compareValues, true);

  // ---- Sliders ----
  const sliderControls = []; // { key, def, vals, input, val } for reset
  function buildSliders(defs, vals, name, color) {
    const group = document.createElement('div');
    group.className = 'sim-slider-group';
    const heading = document.createElement('h2');
    heading.className = 'sim-slider-group-name';
    heading.textContent = name;
    heading.style.color = color;
    group.append(heading);
    let visibleRow = 0;
    for (const [key, def] of Object.entries(defs)) {
      const row = document.createElement('div');
      row.className = 'sim-slider-row';
      if (def.visible !== false) {
        visibleRow++;
        if (visibleRow % 2 === 0) row.classList.add('sim-slider-row-alt');
      }
      const inputId = `sim-slider-${++sliderSeq}`;
      const label = document.createElement('label');
      label.className = 'sim-slider-label';
      label.htmlFor = inputId;
      label.innerHTML = def.label;
      label.title = def.desc;
      const desc = document.createElement('span');
      desc.className = 'sim-slider-desc';
      desc.setAttribute('aria-hidden', 'true');
      desc.textContent = def.desc;
      const input = document.createElement('input');
      input.type = 'range';
      input.id = inputId;
      input.min = def.min;
      input.max = def.max;
      input.step = def.step;
      input.value = def.default;
      input.title = def.desc;
      input.setAttribute('aria-label', def.desc);
      input.setAttribute('aria-valuetext', `${Number(def.default).toFixed(2)} ${def.unit}`);
      const val = document.createElement('span');
      val.className = 'sim-slider-value';
      val.setAttribute('aria-hidden', 'true');
      val.textContent = `${Number(def.default).toFixed(2)} ${def.unit}`;
      const locked = def.locked === true || def.visible === false;
      if (locked) {
        input.disabled = true;
        row.classList.add('sim-slider-locked');
        label.title = `${def.desc} (locked)`;
        input.title = `${def.desc} (locked)`;
      }
      if (def.visible === false) {
        row.classList.add('sim-slider-hidden');
        row.hidden = true;
      }
      input.addEventListener('input', () => {
        vals[key] = Number(input.value);
        if ((key === 'm' || key === 'k') && vals[key] <= 0) {
          vals[key] = def.step > 0 ? def.step : 0.1;
        }
        const isCompare = vals === compareValues;
        if (sharedSetpoint && key === 'x_set' && compareValues) {
          compareValues.x_set = vals.x_set;
          values.x_set = vals.x_set;
        }
        applyDerived(vals, isCompare);
        if (sharedSetpoint && compareValues && vals !== compareValues) {
          compareValues.x_set = values.x_set;
          applyDerived(compareValues, true);
        }
        syncSliderDisplays();
        // Live-update scene even when paused (setpoint, mass/spring/damper scale).
        refreshForces();
        render();
      });
      sliderControls.push({ key, def, vals, input, val });
      row.append(label, input, val, desc);
      group.append(row);
    }
    slidersEl.append(group);
  }
  buildSliders(paramDefs, values, primaryName, primaryColor);
  if (compareCfg) {
    buildSliders(compareParamDefs, compareValues, compareName, compareColor);
  }
  syncSliderDisplays(); // show derived values (k_f, auto k_d) on load, not raw defaults

  function syncSliderDisplays() {
    for (const { key, def, vals, input, val } of sliderControls) {
      input.value = vals[key];
      val.textContent = `${vals[key].toFixed(2)} ${def.unit}`;
      input.setAttribute('aria-valuetext', `${vals[key].toFixed(2)} ${def.unit}`);
    }
  }

  // ---- Canvas setup ----
  function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // Scene coordinate mapping: math (x,y) -> pixels
  function sceneMapper(w, h) {
    const sx = w / (viewport.right - viewport.left);
    const sy = h / (viewport.top - viewport.bottom);
    const s = Math.min(sx, sy);
    const ox = (w - s * (viewport.right - viewport.left)) / 2;
    const oy = (h - s * (viewport.top - viewport.bottom)) / 2;
    return {
      x: (mx) => ox + (mx - viewport.left) * s,
      y: (my) => oy + (viewport.top - my) * s,
      s,
    };
  }

  // Draw one horizontal force arrow anchored at (anchorX, y). Hidden if ~zero.
  function drawForceArrow(ctx, m, anchorX, y, force, dashed) {
    if (Math.abs(force) < 1e-9) return;
    const len = Math.max(-FORCE_MAX_LEN, Math.min(FORCE_MAX_LEN, force * FORCE_SCALE));
    const tipX = anchorX + len;
    const dir = len >= 0 ? 1 : -1;
    const ah = 8;
    // Stop the shaft short of the tip so a dash can't poke past the arrowhead.
    const shaftEndX = tipX - dir * (ah / m.s);
    ctx.strokeStyle = force >= 0 ? COLORS.forcePos : COLORS.forceNeg;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.5;
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(m.x(anchorX), m.y(y));
    ctx.lineTo(m.x(shaftEndX), m.y(y));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(m.x(tipX), m.y(y));
    ctx.lineTo(m.x(tipX) - dir * ah, m.y(y) - ah * 0.5);
    ctx.lineTo(m.x(tipX) - dir * ah, m.y(y) + ah * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  // Small legend in the top-right of the scene canvas.
  function drawLegend(ctx, w) {
    if (!show.legend || !show.force) return;
    const pad = 8;
    const rowH = 16;
    const lineLen = 24;
    const rows = [
      { label: 'Controller force', dashed: true },
      { label: 'Net force', dashed: false },
    ];
    ctx.font = '11px "Noto Sans", system-ui, sans-serif';
    const boxW = Math.max(...rows.map((r) => ctx.measureText(r.label).width)) + lineLen + pad * 3;
    const boxH = rows.length * rowH + pad * 2;
    const x0 = w - boxW - pad;
    const y0 = pad;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(x0, y0, boxW, boxH);
    ctx.fill();
    ctx.stroke();
    ctx.font = '11px "Noto Sans", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const ah = 6;
    rows.forEach((row, i) => {
      const y = y0 + pad + rowH * i + rowH / 2;
      const xStart = x0 + pad;
      const xTip = x0 + pad + lineLen;
      ctx.strokeStyle = COLORS.text;
      ctx.fillStyle = COLORS.text;
      ctx.lineWidth = 2;
      if (row.dashed) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(xTip - ah, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(xTip, y);
      ctx.lineTo(xTip - ah, y - ah * 0.5);
      ctx.lineTo(xTip - ah, y + ah * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillText(row.label, x0 + pad + lineLen + 6, y);
    });
  }

  function drawSystem(ctx, m, state, color, yBase) {
    const x = state.x;
    const massH = state.values.m * massScale;
    const massLeft = x - MASS_HALF_WIDTH;
    const springAmp = SPRING_AMP_BASE * Math.sqrt(Math.max(state.values.k, 0.01));
    const damperLen = DAMPER_LEN_BASE * Math.sqrt(Math.max(state.values.c, 0.01));

    // Spring
    if (show.spring) {
      const yS = yBase + 0.6 * massH;
      ctx.strokeStyle = COLORS.spring;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(m.x(WALL_X), m.y(yS));
      const coils = SPRING_COILS * 2;
      for (let i = 1; i <= coils; i++) {
        const t = i / coils;
        const px = WALL_X + t * (massLeft - WALL_X);
        const py = yS + (i === coils ? 0 : i % 2 === 1 ? springAmp : -springAmp);
        ctx.lineTo(m.x(px), m.y(py));
      }
      ctx.stroke();
    }

    // Damper
    if (show.damper) {
      const yD = yBase + 0.4 * massH;
      ctx.strokeStyle = COLORS.damper;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(m.x(WALL_X), m.y(yD + 0.15), damperLen * m.s, 0.3 * m.s);
      ctx.beginPath();
      ctx.moveTo(m.x(WALL_X + damperLen), m.y(yD));
      ctx.lineTo(m.x(massLeft), m.y(yD));
      ctx.stroke();
    }

    // Mass
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(m.x(massLeft), m.y(yBase + massH), 2 * MASS_HALF_WIDTH * m.s, massH * m.s);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(m.x(massLeft), m.y(yBase + massH), 2 * MASS_HALF_WIDTH * m.s, massH * m.s);

    // Force arrows: controller (dashed, upper) and net (solid, lower),
    // both anchored at the mass center. Hidden when the force is ~zero.
    if (show.force) {
      drawForceArrow(ctx, m, x, yBase + 0.65 * massH, state.forces.fCtrl, true);
      drawForceArrow(ctx, m, x, yBase + 0.35 * massH, state.forces.fTotal, false);
    }
  }

  function drawScene(ctx, w, h) {
    const m = sceneMapper(w, h);
    ctx.clearRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = Math.ceil(viewport.left); gx <= viewport.right; gx++) {
      ctx.moveTo(m.x(gx), 0);
      ctx.lineTo(m.x(gx), h);
    }
    for (let gy = Math.ceil(viewport.bottom); gy <= viewport.top; gy++) {
      ctx.moveTo(0, m.y(gy));
      ctx.lineTo(w, m.y(gy));
    }
    ctx.stroke();

    // Axes
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(0, m.y(0));
    ctx.lineTo(w, m.y(0));
    ctx.moveTo(m.x(0), 0);
    ctx.lineTo(m.x(0), h);
    ctx.stroke();

    // Wall
    ctx.fillStyle = '#888888';
    ctx.fillRect(m.x(WALL_X - 0.2), m.y(viewport.top), 0.2 * m.s, (viewport.top - viewport.bottom) * m.s);

    // Setpoint (primary's; compare shares the same setpoint by default)
    if (show.setpoint) {
      ctx.strokeStyle = COLORS.setpoint;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(m.x(values.x_set), 0);
      ctx.lineTo(m.x(values.x_set), h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Stacked systems: primary on top, compare below.
    const primaryH = values.m * massScale;
    const compareH = compare ? compareValues.m * massScale : 0;
    const primaryBase = compare ? compareH + LANE_GAP : 0;
    drawSystem(ctx, m, primary, primaryColor, primaryBase);
    if (compare) drawSystem(ctx, m, compare, compareColor, 0);

    drawLegend(ctx, w);
  }

  function drawPlot(ctx, w, h, traces) {
    const padL = 36, padR = 8, padT = 8, padB = 22;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const tWindow = plotViewport.tWindow;
    const xMin = plotViewport.xMin;
    const xMax = plotViewport.xMax;
    // Sliding window: hold tWindow seconds in frame, slide sideways.
    const tEnd = Math.max(simTime, tWindow);
    const tStart = tEnd - tWindow;
    const px = (t) => padL + ((t - tStart) / tWindow) * pw;
    const py = (xv) => padT + (1 - (xv - xMin) / (xMax - xMin)) * ph;

    ctx.clearRect(0, 0, w, h);

    // Grid + labels
    ctx.strokeStyle = COLORS.grid;
    ctx.fillStyle = COLORS.text;
    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let t = Math.ceil(tStart / 2) * 2; t <= tEnd; t += 2) {
      ctx.moveTo(px(t), padT);
      ctx.lineTo(px(t), padT + ph);
    }
    for (let xv = Math.ceil(xMin); xv <= xMax; xv++) {
      ctx.moveTo(padL, py(xv));
      ctx.lineTo(padL + pw, py(xv));
    }
    ctx.stroke();
    ctx.textAlign = 'center';
    for (let t = Math.ceil(tStart / 2) * 2; t <= tEnd; t += 2) ctx.fillText(String(t), px(t), h - 6);
    ctx.textAlign = 'right';
    for (let xv = Math.ceil(xMin); xv <= xMax; xv++) ctx.fillText(String(xv), padL - 4, py(xv) + 3);
    ctx.textAlign = 'left';
    ctx.fillText('t (s)', padL + pw - 28, h - 6);

    // Setpoint line
    if (show.setpoint) {
      ctx.strokeStyle = COLORS.setpoint;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, py(values.x_set));
      ctx.lineTo(padL + pw, py(values.x_set));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Traces (clip to window)
    traces.forEach((tr, i) => {
      if (tr.samples.length < 2) return;
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 1.5;
      if (i > 0) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      let started = false;
      for (const s of tr.samples) {
        if (s.t < tStart) continue;
        const X = px(s.t);
        const Y = py(s.x);
        if (!started) { ctx.moveTo(X, Y); started = true; }
        else ctx.lineTo(X, Y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Plot legend for compare mode
    if (compareCfg) {
      const rows = [
        { label: primaryName, color: primaryColor, dashed: false },
        { label: compareName, color: compareColor, dashed: true },
      ];
      const pad = 6;
      const rowH = 15;
      const lineLen = 20;
      ctx.font = '11px system-ui, sans-serif';
      const boxW = Math.max(...rows.map((r) => ctx.measureText(r.label).width)) + lineLen + pad * 3;
      const boxH = rows.length * rowH + pad * 2;
      const x0 = padL + pw - boxW - 4;
      const y0 = padT + 4;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(x0, y0, boxW, boxH);
      ctx.fill();
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      rows.forEach((row, i) => {
        const y = y0 + pad + rowH * i + rowH / 2;
        const xStart = x0 + pad;
        const xEnd = xStart + lineLen;
        ctx.strokeStyle = row.color;
        ctx.lineWidth = 2;
        if (row.dashed) ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(xEnd, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COLORS.text;
        ctx.fillText(row.label, xEnd + 5, y);
      });
      ctx.textBaseline = 'alphabetic';
    }
  }

  // ---- Physics ----
  function computeForces(vals, x, v) {
    const e = vals.x_set - x;
    const fSpring = -vals.k * x;
    const fDamper = -vals.c * v;
    const fCtrl = vals.k_f * vals.x_set + vals.k_p * e - vals.k_d * v;
    return { e, fSpring, fDamper, fCtrl, fTotal: fSpring + fDamper + fCtrl };
  }

  function makeState(vals) {
    return { values: vals, x: initial.x, v: initial.v, forces: computeForces(vals, initial.x, initial.v) };
  }

  const primary = makeState(values);
  const compare = compareCfg ? makeState(compareValues) : null;

  const traces = [{ color: primaryColor, samples: [] }];
  if (compareCfg) traces.push({ color: compareColor, samples: [] });

  let simTime = 0;
  let traceAcc = 0;
  let running = false;
  let rafId = null;
  let lastT = 0;

  function refreshForces() {
    primary.forces = computeForces(values, primary.x, primary.v);
    if (compare) compare.forces = computeForces(compareValues, compare.x, compare.v);
  }

  function stepState(state, dt) {
    const f = computeForces(state.values, state.x, state.v);
    const a = f.fTotal / Math.max(state.values.m, 1e-6);
    state.v += a * dt;
    state.x += state.v * dt;
    state.forces = f;
  }

  function render() {
    const s = setupCanvas(sceneCanvas);
    drawScene(s.ctx, s.w, s.h);
    if (show.plot) {
      const p = setupCanvas(plotCanvas);
      drawPlot(p.ctx, p.w, p.h, traces);
    }
  }

  function frame(t) {
    if (!running) return;
    const dt = Math.min((t - lastT) / 1000, MAX_FRAME_DT);
    lastT = t;
    let remaining = dt;
    while (remaining > 0) {
      const h = Math.min(SUBSTEP, remaining);
      stepState(primary, h);
      if (compare) stepState(compare, h);
      remaining -= h;
    }
    simTime += dt;
    traceAcc += dt;
    if (traceAcc >= TRACE_DT) {
      traceAcc = 0;
      traces[0].samples.push({ t: simTime, x: primary.x });
      if (compare) traces[1].samples.push({ t: simTime, x: compare.x });
      // Drop samples that have scrolled out of the window.
      const tStart = Math.max(simTime, plotViewport.tWindow) - plotViewport.tWindow;
      for (const tr of traces) {
        while (tr.samples.length && tr.samples[0].t < tStart) tr.samples.shift();
      }
    }
    render();
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    startBtn.textContent = 'Pause';
    statusEl.textContent = 'Simulation running.';
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function pause() {
    running = false;
    startBtn.textContent = 'Start';
    statusEl.textContent = 'Simulation paused.';
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function reset() {
    pause();
    primary.x = initial.x;
    primary.v = initial.v;
    if (compare) {
      compare.x = initial.x;
      compare.v = initial.v;
    }
    refreshForces();
    simTime = 0;
    traceAcc = 0;
    for (const tr of traces) tr.samples.length = 0;
    statusEl.textContent = 'Simulation reset.';
    render();
  }

  function resetParameters() {
    for (const { key, def, vals } of sliderControls) {
      vals[key] = def.default;
    }
    applyDerived(values, false);
    if (compareValues) applyDerived(compareValues, true);
    if (sharedSetpoint && compareValues) compareValues.x_set = values.x_set;
    syncSliderDisplays();
    reset();
    statusEl.textContent = 'Parameters and simulation reset.';
  }

  startBtn.addEventListener('click', () => (running ? pause() : start()));
  resetBtn.addEventListener('click', reset);
  resetParamsBtn.addEventListener('click', resetParameters);

  // Redraw on resize
  const ro = new ResizeObserver(() => render());
  ro.observe(container);

  render(); // initial paint

  return {
    start, pause, reset, resetParameters,
    getState: () => ({ x: primary.x, v: primary.v, running, t: simTime }),
    destroy() {
      pause();
      ro.disconnect();
      container.innerHTML = '';
    },
  };
}
