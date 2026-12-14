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

// Fold sections: each .fold shows its Problem prompt, hides the body,
// and reveals it when the Continue button is clicked.
document.querySelectorAll('.fold').forEach((fold) => {
  const btn = fold.querySelector('.fold-continue');
  if (!btn) return;
  btn.addEventListener('click', () => {
    fold.classList.add('open');
    btn.remove();
    renderMath();
  });
});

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

// Sim 1: free response. m, c, k shown; all gains zero and hidden; setpoint line hidden.
// Starts displaced from equilibrium (x=5) so the free response is visible;
// starting at x=0 with zero gains would sit at equilibrium forever.
initSim('sim-1', {
  name: 'Free response',
  show: { setpoint: false },
  initial: { x: 5, v: 0 },
  params: {
    k_p: { default: 0, visible: false },
    k_d: { default: 0, visible: false },
    k_f: { default: 0, visible: false },
    x_set: { default: 0, visible: false },
  },
});

// Sim 2: constant-force controller. m, c, k, x_set shown; k_f = k; k_p = k_d = 0; all gains hidden.
initSim('sim-2', {
  name: 'Constant force',
  kFTracksK: true,
  params: {
    k_p: { default: 0, visible: false },
    k_d: { default: 0, visible: false },
    k_f: { visible: false },
  },
});

// Sim 3: hand-tuned PD. All exposed except k_f (tracking k).
initSim('sim-3', {
  name: 'Hand-tuned PD',
  kFTracksK: true,
  params: {
    k_f: { visible: false },
  },
});

// Sim 4: auto vs manual. Red (compare) auto k_d (visible, locked); blue (primary) manual. Shared setpoint. k_f tracking k on both.
initSim('sim-4', {
  name: 'Manual',
  color: '#2f72dc',
  kFTracksK: true,
  sharedSetpoint: true,
  params: {
    k_f: { visible: false },
  },
  compare: {
    name: 'Auto (critically damped)',
    color: '#c74440',
    kFTracksK: true,
    autoKd: true,
    params: {
      k_f: { visible: false },
      k_d: { locked: true },
    },
  },
});

// Sim 5: hidden system. m=2, c=0.5, k=2 hidden; all gains and setpoint shown.
initSim('sim-5', {
  name: 'Unknown system',
  params: {
    m: { default: 2, visible: false },
    c: { default: 0.5, visible: false },
    k: { default: 2, visible: false },
  },
});
