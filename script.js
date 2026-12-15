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
// and reveals it when the Continue button is clicked. Folds are sequential:
// everything below the first unopened fold is hidden until it is opened.
const folds = [...document.querySelectorAll('.fold')];
const trailing = [];
if (folds.length) {
  let el = folds[folds.length - 1].nextElementSibling;
  while (el) {
    trailing.push(el);
    el = el.nextElementSibling;
  }
}
// Extra scroll room below the last visible fold so it can be scrolled up
// toward the middle of the viewport instead of being stuck at the bottom.
const foldSpacer = document.createElement('div');
foldSpacer.className = 'fold-spacer';
foldSpacer.setAttribute('aria-hidden', 'true');
if (folds.length) document.querySelector('main').append(foldSpacer);
folds.forEach((fold, i) => {
  if (i > 0) fold.style.display = 'none';
  const btn = fold.querySelector('.fold-continue');
  const body = fold.querySelector('.fold-body');
  if (!btn) return;
  if (body) {
    if (!body.id) body.id = `fold-body-${i + 1}`;
    body.tabIndex = -1;
    btn.setAttribute('aria-controls', body.id);
  }
  // Wrap the button in a divider so the dashed line can sit on either side.
  const divider = document.createElement('div');
  divider.className = 'fold-divider';
  btn.replaceWith(divider);
  divider.append(btn);
  btn.addEventListener('click', () => {
    fold.classList.add('open');
    divider.remove();
    renderMath();
    const next = folds[i + 1];
    if (next) {
      next.style.display = '';
      renderMath();
    } else {
      trailing.forEach((el) => { el.style.display = ''; });
      foldSpacer.remove();
      renderMath();
    }
    if (body) body.focus({ preventScroll: true });
  });
});
trailing.forEach((el) => { el.style.display = 'none'; });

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
  show: { setpoint: false, legend: false },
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
  color: '#4a6fa5',
  kFTracksK: true,
  sharedSetpoint: true,
  params: {
    k_f: { visible: false },
  },
  compare: {
    name: 'Critically damped',
    color: '#b05a55',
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
    k_f: { default: 0},
  },
});
