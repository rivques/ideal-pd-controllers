'use strict';

// Page wiring: one simulator per .sim placeholder.
// Add prose + <div class="sim" id="sim-1"></div> blocks in index.html,
// then configure each instance here.

const sims = [];

function initSim(id, config) {
  const el = document.getElementById(id);
  if (!el) return null;
  const sim = createSimulator(el, config);
  sims.push(sim);
  return sim;
}

// Example 1: fully interactive.
initSim('sim-1', {});

// Example 2: k_p / k_d locked (secret in Desmos, shown in HTML readouts).
// initSim('sim-2', {
//   params: {
//     k_p: { default: 2, locked: true },
//     k_d: { default: 1, locked: true },
//   },
// });
