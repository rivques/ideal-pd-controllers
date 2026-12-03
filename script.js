const calcEl = document.getElementById('calculator')
const calc = Desmos.GraphingCalculator(calcEl, {
    zoomButtons: false,
    keypad: false,
    expressionsTopbar: false,
    lockViewport: true,
})
// parameters
sim_params = {
    "m": {default: 1, min: 0.1, max: 10, step: 0.1},
    "c": {default: 1, min: 0, max: 10, step: 0.1},
    "k": {default: 1, min: 0.1, max: 10, step: 0.1},
    "k_p": {default: 1, min: 0.1, max: 10, step: 0.1},
    "k_d": {default: 1, min: 0.1, max: 10, step: 0.1},
    "k_f": {default: 1, min: 0.1, max: 10, step: 0.1},
    "x_{set}": {default: 5, min: 0, max: 10, step: 0.1},
}
for (param in sim_params) {
    calc.setExpression({
        id: `param_${param}`,
        latex: `${param}=${sim_params[param].default}`,
        sliderBounds: {
            min: sim_params[param].min,
            max: sim_params[param].max,
            step: sim_params[param].step,
        },
    })
}
// rendering
calc.setExpression({
    id: 'x_draw',
    latex: 'x_{draw}=x_{set}', // updated later
    secret: true,
})
calc.setExpression({
    id: 'y_draw',
    latex: 'y_{draw}=0', // updated later
    secret: true,
})
calc.setExpression({
    id: 'mass_draw',
    latex: 'x_{draw}-\\frac{1}{2}<x<x_{draw}+\\frac{1}{2}\\ \\left\\{0<y<y_{draw}+m\\right\\}',
    secret: true
})