// Teesmouth derivatives plant (Norvane Chemicals, TuringDB petrochem_ops graph), as a 3D miniature.
// Unit and operation names come from the graph (ProcessUnit, UnitOperation for plant:TM).
// The flow simulation underneath is ILLUSTRATIVE (typical continuous-plant rates): the page hides its numbers.
// Every incident number on screen comes from the graph via the recorded Knock-on run (see plant/overlay.js).
// The engine is a tree into one sink, so EO reaches the ethanolamines and ethoxylation units as "EO from header" feeds.
FactorySkill.define({
  id: 'teesmouth',
  prompt: 'Norvane Teesmouth derivatives plant: ethylene to EO to glycols, ethanolamines and ethoxylates',
  title: 'Norvane Teesmouth derivatives plant',
  fig: 'Knock-on',
  kicker: 'Teesmouth plant · May 2026 ethylene upset',
  product: { name: 'lot', unit: 'tonnes', perToken: 20 },
  demand: { perDay: 900 },
  calendar: { shifts: 3, hoursPerShift: 8, startHour: 6 },
  sizing: { targetUtil: 0.85 },
  release: 'capacity',
  seed: 7,
  stations: [
    { id: 'recv', name: 'Ethylene receipt (Halvard)', machine: 'tank', ct: 1500, cv: 0.03, buffer: 10, input: 'ethylene', stage: 'gas', radius: 1.3, height: 3.8, accent: '#7a8a99', note: 'pipeline ethylene from the supplier; typical' },
    { id: 'eorx', name: 'EO reaction', machine: 'cell', glow: '#ffb347', ct: 1500, cv: 0.03, buffer: 10, stage: 'eo', note: 'Teesmouth EO unit: EO reaction; typical' },
    { id: 'eoabs', name: 'EO absorption + CO2 removal', machine: 'tank', ct: 1500, cv: 0.03, buffer: 10, stage: 'eo', radius: 1.1, height: 3.4, note: 'Teesmouth EO unit; typical' },
    { id: 'eostrip', name: 'EO stripping', machine: 'tank', ct: 1500, cv: 0.03, buffer: 10, stage: 'eo', radius: 0.9, height: 4.2, note: 'Teesmouth EO unit; typical' },
    { id: 'gly', name: 'Glycol unit (hydrolysis, MEG purification)', machine: 'tank', ct: 1500, cv: 0.03, buffer: 10, stage: 'meg', radius: 1.2, height: 3.6, accent: '#4f8fd6', note: 'Teesmouth glycol unit; typical' },
    { id: 'eta', name: 'Ethanolamines unit (amination)', machine: 'tank', ct: 1500, cv: 0.03, buffer: 10, input: 'eofeed', stage: 'amine', radius: 1.1, height: 3.4, accent: '#7fb069', note: 'Teesmouth ethanolamines unit; EO from header; typical' },
    { id: 'etx', name: 'Ethoxylation unit', machine: 'chamber', ct: 3000, batch: 2, cv: 0.03, buffer: 10, input: 'eofeed', stage: 'ae', accent: '#c77dff', note: 'Teesmouth ethoxylation unit (batch); EO from header; typical' },
    { id: 'lab', name: 'QC lab release', machine: 'tester', ct: 600, cv: 0.08, buffer: 12, after: ['gly', 'eta', 'etx'], stage: 'drum', note: 'release testing; typical' },
    { id: 'load', name: 'Tank farm: road, rail and drum loading', machine: 'robot', ct: 600, cv: 0.06, buffer: 14, stage: 'drum', note: 'Teesmouth tank farm; typical' },
  ],
  stages: {
    ethylene: { shape: 'puck', color: '#9aa6b2' },
    gas: { shape: 'puck', color: '#9aa6b2' },
    eo: { shape: 'bottle', color: '#e8b04a' },
    eofeed: { shape: 'bottle', color: '#e8b04a' },
    meg: { shape: 'bottle', color: '#4f8fd6' },
    amine: { shape: 'bottle', color: '#7fb069' },
    ae: { shape: 'bottle', color: '#c77dff' },
    drum: { shape: 'crate', color: '#3d6b8c' },
  },
})
