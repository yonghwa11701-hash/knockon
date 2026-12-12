// The same tour controls work on the WebGL scene and the text fallback.
;(function () {
  const dashboard = /plant\.html$/.test(location.pathname) ? './' : '../web/'
  const back = dashboard + '?incident=' + tourKey
  const style = document.createElement('style')
  style.textContent = `
    .fs-panel,.fs-prompt,.fs-frame,.fs-insp,.fs-inspector,.fs-speed {display:none!important}
    .ko,.ko-nav,.ko-note,#route {position:fixed;z-index:50;font:15px/1.45 Inter,system-ui,sans-serif;color:#1c2638}
    .ko-nav,.ko-card {background:rgba(255,255,255,.95);backdrop-filter:blur(14px);border:1px solid #fff;border-radius:16px;box-shadow:0 6px 28px #17223921}
    .ko-nav {left:20px;top:18px;right:20px;padding:11px 16px;display:flex;align-items:center;gap:18px}
    .ko-nav a {color:inherit;text-decoration:none;font-weight:650;font-size:16px}
    .ko-nav span {padding-left:18px;border-left:1px solid #ccd0d7;color:#586473}
    .ko-nav label {margin-left:auto;color:#586473;font-size:13px}
    .ko-nav select {cursor:pointer;font:600 14px system-ui;color:#1c2638;padding:9px 12px;border-radius:9px;background:#f8f9fa;border:1px solid #ccd1da}
    .ko {left:24px;bottom:25px;width:min(410px,calc(100vw - 48px))}
    .ko-card {padding:19px 21px;max-height:calc(100dvh - 130px);overflow:auto}
    .ko-n {font:700 43px/1.08 system-ui;letter-spacing:-2px;color:#d44811}
    .ko h1 {font-size:22px;letter-spacing:-.04em;line-height:1.22;margin:6px 0 10px}
    .ko-sub {font-size:14px;color:#49596c}
    .ko-btns {display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px}
    .ko button,.ko a {border:none;cursor:pointer;background:#df4810;color:white;font:600 14px system-ui;text-decoration:none;padding:10px 15px;border-radius:9px}
    .ko .sec {background:#eef0f3;color:#223046}
    .ko .auto {margin-left:auto;background:transparent;color:#45556a;padding:8px}
    .ko-k {font-size:12px;letter-spacing:.06em;font-weight:650;text-transform:uppercase;color:#59677c;margin-bottom:8px}
    .ko-dots {display:flex;gap:4px;margin-top:14px}
    .ko-dots i {flex:1;height:4px;border-radius:4px;background:#dce1e8}
    .ko-dots .on {background:#ed541c}
    .ko-note {right:20px;bottom:18px;font-size:12px;background:#ffffffea;border-radius:10px;padding:7px 12px}
    #route {right:22px;top:98px;max-width:38vw;padding:12px;border-radius:12px;background:#fff}
    #route b {display:block;padding:5px;font-size:13px}
    #route .current {color:#b73909;background:#fff1e7}
    @media(max-width:760px) {
      .ko-nav {left:10px;right:10px;top:10px;gap:7px;padding:10px}
      .ko-nav a {font-size:14px}
      .ko-nav select {margin-left:auto;max-width:61%;font-size:13px}
      .ko-nav label,.ko-nav span,.ko-note {display:none}
      .ko {left:10px;bottom:10px;width:calc(100vw - 20px)}
      .ko-card {padding:14px;max-height:46dvh}
      .ko h1 {font-size:18px}.ko-n {font-size:31px}
      #route {left:10px;right:10px;top:84px;max-width:none;max-height:36dvh;overflow:auto}
    }
  `
  document.head.appendChild(style)
  const nav = document.createElement('nav')
  nav.className = 'ko-nav'
  nav.innerHTML = `<a href="${back}">← Knock-on</a><span>${tour.plant} · ${tour.date}</span><label for="ko-select">Choose an incident</label><select id="ko-select" aria-label="Choose an incident"></select>`
  const select = nav.querySelector('select')
  for (const [key, item] of Object.entries(tours)) select.add(new Option(item.title,key,false,key===tourKey))
  select.onchange = () => {
    const url = new URL(location.href)
    url.searchParams.set('incident',select.value)
    location.assign(url)
  }
  const box = document.createElement('section')
  box.className = 'ko'
  box.setAttribute('aria-live','polite')
  const note = document.createElement('div')
  note.className = 'ko-note'
  note.textContent = 'Drag to orbit · Scroll to zoom · Illustrative layout and flow'
  const route = document.createElement('div')
  route.id = 'route'
  route.hidden = true
  document.body.append(nav,box,note,route)

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let auto = !reduced && tourParams.get('auto') !== '0'
  let app, timer, step = -1
  const hot = new Set()
  const steps = tour.steps
  function fallback() {
    app = null
    route.hidden = false
    route.innerHTML = '<small>3D unavailable · Follow the recorded route</small>' + steps.map(([id])=>`<b>${units[id].name}</b>`).join('')
    note.textContent = 'WebGL 2 is required for the interactive plant.'
    focusStation(step)
  }
  function focusStation(i) {
    hot.clear()
    const current = steps[i]
    if (!app) {
      route.querySelectorAll('b').forEach((b,n)=>b.classList.toggle('current',n===i))
      return
    }
    const duration = reduced ? 0.001 : 0.65
    if (!current) {
      app.camTo({...app.home},duration)
      return
    }
    const station = current[0]
    hot.add(station)
    const target = app.stationCenter(station)
    if (innerWidth<=760) target.y -= 3
    app.camTo({az:app.home.az + (i%2 ? 0.28 : -0.28),el:0.58,dist:Math.max(26,app.home.dist*0.42),target},duration)
  }
  function schedule() {
    clearTimeout(timer)
    if (auto && step>=0 && step<steps.length) timer=setTimeout(()=>go(step+1),6500)
  }
  function go(i) {
    clearTimeout(timer)
    step=i
    focusStation(i)
    const start=i<0, end=i>=steps.length
    const [n,title,description]=start ? ['',tour.question,tour.description] : end ? tour.result : steps[i].slice(1)
    const position=start ? tour.date : end ? 'Result' : `Step ${i+1} of ${steps.length}`
    const buttons=start ? '<button id="ko-go">Trace it →</button><a class="sec" href="'+back+'">View evidence</a>'
      : end ? '<a href="'+back+'">See the evidence</a><button class="sec" id="ko-again">Replay</button>'
      : `<button class="sec" id="ko-back">Back</button><button id="ko-next">${i===steps.length-1?'Result':'Next'} →</button><button class="auto" id="ko-auto">${auto?'Pause':'Auto-play'}</button>`
    box.innerHTML=`<div class="ko-card"><div class="ko-k">${tour.plant} · ${position}</div>
      <div class="ko-n">${n}</div><h1>${title}</h1><div class="ko-sub">${description}</div>
      <div class="ko-dots">${steps.map((_,j)=>'<i class="'+(j<=i?'on':'')+'"></i>').join('')}</div>
      <div class="ko-btns">${buttons}</div></div>`
    schedule()
  }
  box.onclick=event=>{
    switch(event.target.id) {
      case 'ko-go': go(0); break
      case 'ko-back': go(step-1); break
      case 'ko-next': go(step+1); break
      case 'ko-again': go(-1); break
      case 'ko-auto':
        auto=!auto
        event.target.textContent=auto?'Pause':'Auto-play'
        schedule()
        break
    }
  }
  document.addEventListener('visibilitychange',()=>document.hidden?clearTimeout(timer):schedule())
  document.addEventListener('DOMContentLoaded',()=>{
    app=window.factory
    if (!app?.world || !app?.camTo) return fallback()
    document.getElementById('fs-canvas').addEventListener('webglcontextlost',fallback)
    const world=app.world
    const highlight=world.highlight.bind(world)
    world.highlight=(_,__,time)=>{
      highlight(null,null,time)
      for(const id of hot) {
        const ring=world.st[id].ring
        if(!ring) continue
        ring.mat.color.set('#ff471c')
        ring.mat.opacity=0.9
        ring.glowMat.color.set('#ff531e')
        ring.glowMat.opacity=reduced ? 0.45 : 0.42+0.18*Math.sin(time*4)
      }
    }
    if (!tourParams.has('intro') && !tourParams.has('assemble') && !tourParams.has('film')) {
      app.t=app.assembleLen+2
      world.assemble(1)
      for (const station of Object.values(world.st)) for (const m of station.machines) m.pop=1
    }
    if (!tourParams.has('film') && !tourParams.has('original')) {
      const look=app.look
      look.pixelRatio=Math.min(look.pixelRatio,1.25)
      look.renderer.setPixelRatio(look.pixelRatio)
      look.setSize(innerWidth,innerHeight)
      look.render=()=>look.renderer.render(look.scene,look.camera)
    }
    focusStation(step)
  })
  go(-1)
  window.knockon={go,intro:()=>go(-1),done:()=>go(steps.length)}
})()
