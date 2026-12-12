// Knock-on overlay for the Teesmouth 3D plant: a guided contamination trace.
// Every number below is from the graph, via the recorded Knock-on run (web/recorded-run.json, 12 Dec 14:41)
// and score.py: 7 raw lots -> 18 EO lots -> 98 finished lots (17 glycol, 19 ethanolamines, 62 ethoxylates)
// = 116 lots, 226 shipments, 157 customer sites, 20 countries; obvious check flags 22, of which 20 are affected.
// The plant's flow simulation is illustrative, so its HUD is hidden.
(function () {
  const DEMO = /plant\.html$/.test(location.pathname) ? './' : 'https://web-tau-indol-90.vercel.app'
  const STEPS = [
    { ids: ['recv'], n: '7', what: 'ethylene lots', sub: 'Halvard Olefins, acetylene converter upset, May 2026. Three failed the incoming acetylene test, yet were received and paid.' },
    { ids: ['eorx', 'eoabs', 'eostrip'], n: '18', what: 'EO lots', sub: 'Ethylene oxide lots made at Teesmouth from 6 to 25 May used the contaminated feed.' },
    { ids: ['gly'], n: '17', what: 'glycol lots', sub: 'MEG fibre grade and antifreeze grade.' },
    { ids: ['eta'], n: '19', what: 'ethanolamine lots', sub: 'MEA, DEA and TEA. TEA is a Chemical Weapons Convention Schedule 3 export.' },
    { ids: ['etx'], n: '62', what: 'ethoxylate lots', sub: 'AE3 and AE7 surfactants.' },
    { ids: ['lab'], n: '20', what: 'caught by the obvious check', sub: 'Lab failures flag 22 lots, and 2 of those are not even affected. 96 affected lots pass straight through.', warn: true },
    { ids: ['load'], n: '226', what: 'shipments', sub: 'to 157 customer sites in 20 countries.' },
  ]
  const css = `
  .fs-panel,.fs-prompt,#fs-readout,.fs-corner.bl,.fs-insp,.fs-inspector{display:none!important}
  .ko{position:fixed;left:28px;bottom:28px;z-index:50;font:15px/1.4 Inter,system-ui,sans-serif;color:#1d1d1f;max-width:440px}
  .ko-card{background:rgba(255,253,248,.92);backdrop-filter:blur(10px);border-radius:14px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.18)}
  .ko-n{font:700 56px/1 Inter,system-ui,sans-serif;color:#d7263d;letter-spacing:-.02em}
  .ko-n.ok{color:#1d1d1f}
  .ko-what{font-weight:600;font-size:19px;margin:4px 0 6px}
  .ko-sub{color:#4a4a4f}
  .ko-total{display:flex;gap:18px;margin-top:12px;padding-top:12px;border-top:1px solid #e4e0d8}
  .ko-total b{display:block;font-size:26px;color:#d7263d}.ko-total span{font-size:12px;color:#6b6b70}
  .ko-btns{display:flex;gap:10px;margin-top:14px}
  .ko button,.ko a{all:unset;cursor:pointer;background:#d7263d;color:#fff;font-weight:600;padding:10px 16px;border-radius:9px}
  .ko a.sec,.ko button.sec{background:#1d1d1f}
  .ko-k{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a90;margin-bottom:6px}
  .ko-dots{display:flex;gap:5px;margin-top:12px}.ko-dots i{width:22px;height:3px;border-radius:2px;background:#ddd}.ko-dots i.on{background:#d7263d}
  .ko-note{position:fixed;right:24px;bottom:18px;z-index:50;font:11px Inter,system-ui,sans-serif;color:rgba(0,0,0,.5);max-width:360px;text-align:right}`
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st)
  const box = document.createElement('div'); box.className = 'ko'; document.body.appendChild(box)
  const note = document.createElement('div'); note.className = 'ko-note'
  note.textContent = 'Plant layout from the graph (Teesmouth units). Product flow is illustrative. Incident numbers: Knock-on agent run on TuringDB petrochem_ops, checked against the answer key. Fictional company.'
  document.body.appendChild(note)

  let hot = new Set(), step = -1, timer = null
  const Q = new URLSearchParams(location.search), AUTO = Q.get('auto') !== '0'

  function waitApp(cb) { const f = window.factory; if (f && f.world && f.camTo) cb(f); else setTimeout(() => waitApp(cb), 200) }

  waitApp((app) => {
    // keep the engine's own bottleneck outline off; light contaminated stations red instead
    const W = app.world, orig = W.highlight.bind(W)
    W.highlight = function (bn, sel, t) {
      orig(null, null, t)
      for (const id of hot) {
        const r = W.st[id] && W.st[id].ring; if (!r) continue
        const k = 0.55 + 0.45 * Math.sin(t * 4)
        r.mat.color.set('#ff2a2a'); r.mat.opacity = 0.7 + 0.3 * k; r.glowMat.color.set('#ff3b30'); r.glowMat.opacity = 0.3 + 0.3 * k
      }
    }
    const tint = (on) => { const m = W.tokMat; if (!m) return; m.color.set(on ? '#ff6b6b' : '#ffffff'); m.emissive && m.emissive.set(on ? '#5a0000' : '#000000') }

    function intro() {
      hot = new Set(); tint(false); step = -1
      app.camTo({ ...app.home }, 1.5)
      box.innerHTML = `<div class="ko-card"><div class="ko-k">Knock-on · Norvane Teesmouth plant</div>
        <div class="ko-what" style="font-size:24px">A supplier says the ethylene it sold you in May was contaminated.</div>
        <div class="ko-sub">Which products, shipments and customers does it touch?</div>
        <div class="ko-btns"><button id="ko-go">Trace it</button></div></div>`
      box.querySelector('#ko-go').onclick = () => go(0)
    }
    function go(i) {
      clearTimeout(timer); step = i
      if (i >= STEPS.length) return done()
      const s = STEPS[i]
      s.ids.forEach((id) => hot.add(id))
      if (i >= 1) tint(true)
      const c = app.stationCenter(s.ids[s.ids.length - 1])
      app.camTo({ az: app.home.az + (i % 2 ? 0.35 : -0.35), el: 0.55, dist: Math.max(28, app.home.dist * 0.45), target: c }, 1.6)
      box.innerHTML = `<div class="ko-card"><div class="ko-k">Step ${i + 1} of ${STEPS.length}</div>
        <div class="ko-n ${s.warn ? 'ok' : ''}">${s.n}</div><div class="ko-what">${s.what}</div><div class="ko-sub">${s.sub}</div>
        <div class="ko-dots">${STEPS.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="ko-btns"><button id="ko-next">${i === STEPS.length - 1 ? 'Result' : 'Next'}</button></div></div>`
      box.querySelector('#ko-next').onclick = () => go(i + 1)
      if (AUTO) timer = setTimeout(() => go(i + 1), 4200)
    }
    function done() {
      clearTimeout(timer)
      app.camTo({ ...app.home }, 2)
      box.innerHTML = `<div class="ko-card"><div class="ko-k">Knock-on result</div>
        <div class="ko-n">116</div><div class="ko-what">affected lots, with the evidence for each</div>
        <div class="ko-total"><div><b>20</b><span>found by the<br>obvious check</span></div><div><b>96</b><span>would have<br>gone unflagged</span></div><div><b>157</b><span>customer sites,<br>20 countries</span></div></div>
        <div class="ko-sub" style="margin-top:10px">The agent found all 116 blind, with none wrongly flagged. A fresh run under the strictest reviewer check: 116 of 116 again, and 11 of 12 findings supported. The 12th is shown to the person as unsupported. A quality lead approves each one.</div>
        <div class="ko-btns"><a href="${DEMO}" target="_blank" rel="noopener">See the evidence</a><button class="sec" id="ko-again">Replay</button></div></div>`
      box.querySelector('#ko-again').onclick = intro
    }
    setTimeout(intro, 800)
    window.knockon = { go, intro, done }
  })
})()
