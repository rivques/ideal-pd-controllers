'use strict';

// Page wiring: one simulator per .sim placeholder.
// Add prose + <div class="sim" id="sim-N"></div> blocks in index.html,
// then configure each instance here.

const sims = [];

function initSim(id, config) {
  const el = document.getElementById(id);
  if (!el) return null;
  const sim = createSimulator(el, config);
  sims.push(sim);
  return sim;
}

// Example 1: fully interactive single config.
initSim('sim-1', { name: 'Ideal' });

// Example 2: locked gains + compare configuration.
initSim('sim-2', {
  name: 'Ideal',
  params: {
    k_p: { default: 2, locked: true },
    k_d: { default: 1, locked: true },
  },
  compare: {
    name: 'Underdamped',
    params: {
      k_p: { default: 0.5 },
      k_d: { default: 0.5 },
    },
  },
});
