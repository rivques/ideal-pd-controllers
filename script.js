'use strict';

// Render LaTeX: $...$ inline, $$...$$ block, \(...\) / \[...\] also supported.
function renderMath() {
  if (typeof renderMathInElement === 'undefined' || typeof katex === 'undefined') return;
  renderMathInElement(document.body, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
    ],
    throwOnError: false,
  });
}
window.addEventListener('DOMContentLoaded', renderMath);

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
    k_f: { default: 1, visible: false },
  },
  compare: {
    name: 'Underdamped',
    params: {
      k_p: { default: 0.5 },
      k_d: { default: 0.5 },
      k_f: { default: 1, visible: false},
    },
  },
});
