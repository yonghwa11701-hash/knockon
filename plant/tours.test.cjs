// Run with node --test plant/tours.test.cjs. No browser or graph required.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8')
const scenarios = read('scenarios.js')
const spec = read('spec.js')
const recordings = { ethylene: JSON.parse(read('../web/recorded-run.json')), ...JSON.parse(read('../web/examples.json')) }

function select(key) {
  const context = {
    URLSearchParams, location: { search: '?incident=' + key },
    document: { addEventListener() {} }
  }
  return vm.runInNewContext(scenarios + '\n' + spec + '\n;({ tours, tourKey, tour, plantSpec })', context)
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
  for (const source of [scenarios, spec, read('overlay.js')]) {
    assert.ok(bundle.includes(source), 'Run sh plant/build.sh to refresh the tour')
  }
})
