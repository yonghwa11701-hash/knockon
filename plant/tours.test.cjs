// Run with node --test plant/tours.test.cjs. No browser or graph required.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8')
const custom = read('../web/custom-tour.js')
const scenarios = read('scenarios.js')
const mobile = read('mobile.js')
const spec = read('spec.js')
const recordings = { ethylene: JSON.parse(read('../web/recorded-run.json')), ...JSON.parse(read('../web/examples.json')) }

function select(key, state) {
  const context = {
    sessionStorage: { getItem: () => JSON.stringify(state) },
    matchMedia: () => ({matches:false}), URLSearchParams, location: { search: '?incident=' + key },
    document: { addEventListener() {} }
  }
  return vm.runInNewContext(custom + '\n' + scenarios + '\n' + mobile + '\n' + spec + '\n;({ tours, tourKey, tour, plantSpec })', context)
}

test('the tour selector matches the saved investigations', () => {
  const { tours, tourKey } = select('unknown')
  assert.deepEqual(Object.keys(tours).sort(), Object.keys(recordings).sort())
  assert.equal(tourKey, 'ethylene')
})

for (const key of Object.keys(recordings)) {
  test(key + ' links every stop to a station on its own map', () => {
    const { tourKey, tour, plantSpec } = select(key)
    assert.equal(tourKey, key)
    const stations = new Set(plantSpec.stations.map(s => s.id))
    assert.equal(stations.size, plantSpec.stations.length)
    assert.ok(tour.steps.length && tour.result.length === 3)
    for (const [id] of tour.steps) assert.ok(stations.has(id), 'Missing station ' + id)
  })
}

test('both published tours include the latest source', () => {
  const bundle = read('index.html')
  assert.ok(read('../web/plant.html') === bundle)
  for (const source of [custom, scenarios, mobile, spec, read('overlay.js')]) {
    assert.ok(bundle.includes(source), 'Run sh plant/build.sh to refresh the tour')
  }
})

test('custom prompts show a preview with no recorded counts', () => {
  const prompt = 'Which customers received glycol after a Westhaven vacuum loss?'
  const { tour, plantSpec } = select('custom', {prompt})
  assert.equal(tour.question, prompt)
  assert.equal(tour.plant, 'Westhaven')
  assert.equal(tour.live, false)
  assert.deepEqual(Array.from(tour.steps, s => s[0]), ['dry','gly','load'])
  assert.ok(tour.steps.every(([id,n]) => !n && plantSpec.stations.some(s => s.id === id)))
  assert.equal(select('custom').tour.steps.length, 0)
})

test('custom tours use the matching live response and leave unlocated findings on the overview', () => {
  const prompt = 'What happened last month?'
  const run = {incident:prompt, answer:'Check the work order', findings:[
    {props:{summary:'K-210 maintenance'}}, {props:{summary:'Budget under review'}}
  ]}
  const { tour } = select('custom', {prompt, run})
  assert.equal(tour.result[2], run.answer)
  assert.deepEqual(Array.from(tour.steps, s => s[0]), ['compressor',null])
  assert.equal(select('custom', {prompt:'Another question', run}).tour.live, false)
})

test('clarification and empty answers never generate a route from the question', () => {
  const prompt = 'Check ethylene shipments in February'
  for (const needs_clarification of [true,false]) {
    const run = {incident:prompt, needs_clarification, answer:'No matching event', findings:[]}
    const { tour } = select('custom', {prompt, run})
    assert.equal(tour.steps.length, 0)
    assert.equal(tour.description, run.answer)
  }
})

function bootTour(touchLayout, query = '') {
  const listeners = []
  let starts = 0
  const context = {
    URLSearchParams, location: { search:query },
    matchMedia: () => ({matches:touchLayout}),
    document: {addEventListener(name, run) { if(name==='DOMContentLoaded') listeners.push(run) }},
    FactorySkill: {define() { starts++ }}
  }
  const compact = vm.runInNewContext([custom, scenarios, mobile, spec, 'compactPlant'].join('\n'), context)
  for(const init of listeners) init()
  return {compact, starts}
}

test('phone layouts skip the desktop WebGL engine before it allocates any graphics resources', () => {
  assert.deepEqual(bootTour(true), {compact:true, starts:0})
  assert.deepEqual(bootTour(false), {compact:false, starts:1})
})

test('view overrides and desktop recording mode keep their intended renderer', () => {
  assert.deepEqual(bootTour(false, '?view=mobile'), {compact:true, starts:0})
  assert.deepEqual(bootTour(true, '?view=desktop'), {compact:false, starts:1})
  assert.deepEqual(bootTour(true, '?film=1'), {compact:false, starts:1})
})
