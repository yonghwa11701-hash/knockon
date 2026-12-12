// Use an orthographic projection on a small canvas. This path never boots the
// desktop simulation, shadow maps or post-processing, even for the first frame.
function useCompactPlant() {
  if (tourParams.has('film') || tourParams.get('view') === 'desktop') return false
  return tourParams.get('view') === 'mobile' ||
    matchMedia('(max-width: 760px), (any-pointer: coarse) and (max-width: 1366px)').matches
}

function mountCompactPlant(nav, box, jump) {
  const area = document.createElement('div')
  area.id = 'ko-model'
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label','Illustrative 3D plant. Drag to rotate and pinch to zoom.')
  const ctx = canvas.getContext('2d', {alpha:false})
  if (!ctx) return null
  const caption = document.createElement('div')
  const reset = document.createElement('button')
  reset.textContent = 'Reset view'
  area.append(canvas, caption, reset)
  document.body.append(area)
  const stations = plantSpec.stations
  const count = stations.length
  const cols = count<=4 ? 2 : count<=9 ? 3 : 4
  const rows = Math.ceil(count/cols)
  const pitch = 4.8
  const halfW = cols*pitch/2+0.55, halfD = rows*pitch/2+0.55
  const byId = new Map()
  const positions = stations.map((s,i)=>{
    const row = Math.floor(i/cols)
    const col = row%2 ? cols-1-i%cols : i%cols
    const pos = {s,i,x:(col-(cols-1)/2)*pitch,z:(row-(rows-1)/2)*pitch}
    byId.set(s.id,pos)
    return pos
  })
  const stops = new Map()
  tour.steps.forEach(([id],i)=>{ if (id && !stops.has(id)) stops.set(id,i) })
  const pointers = new Map()
  const markers = []
  let w,h,angle,tilt,zoom,scale,focus=null,frame=0,step=-1
  let sin,cos,up,flat,cx,cy
  const clamp = (v,lo,hi)=>Math.min(hi,Math.max(lo,v))
  function project(x,y,z) {
    return [cx+scale*(x*cos-z*sin),cy+scale*((x*sin+z*cos)*up-y*flat)]
  }
  function polygon(vertices,fill) {
    ctx.beginPath()
    for (const p of vertices) ctx.lineTo(...project(...p))
    ctx.closePath()
    ctx.fillStyle=fill
    ctx.fill()
  }
  function tile(x,z,y,a,b,color) {
    polygon([[x-a,y,z-b],[x+a,y,z-b],[x+a,y,z+b],[x-a,y,z+b]],color)
  }
  function block(x,z,y,a,b,height,roof,side='#81929e',end='#627789') {
    const top=y+height, front=z+Math.sign(cos)*b, edge=x+Math.sign(sin)*a
    polygon([[x-a,y,front],[x+a,y,front],[x+a,top,front],[x-a,top,front]],side)
    polygon([[edge,y,z-b],[edge,y,z+b],[edge,top,z+b],[edge,top,z-b]],end)
    tile(x,z,top,a,b,roof)
  }
  function disk(x,z,y,r,color) {
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.ellipse(...project(x,y,z),r*scale,r*scale*up,0,0,Math.PI*2)
    ctx.fill()
  }
  function cylinder(x,z,y,r,height,cap,side) {
    const [px,py]=project(x,y+height,z), radius=r*scale
    disk(x,z,y,r,side)
    const paint=ctx.createLinearGradient(px-radius,0,px+radius,0)
    paint.addColorStop(0,side)
    paint.addColorStop(.32,cap)
    paint.addColorStop(1,side)
    ctx.fillStyle=paint
    ctx.fillRect(px-radius,py,radius*2,height*scale*flat)
    disk(x,z,y+height,r,cap)
  }
  function pipe(a,b,color,r) {
    ctx.strokeStyle=color
    ctx.lineWidth=Math.max(1,r*scale)
    ctx.beginPath()
    ctx.moveTo(...project(...a))
    ctx.lineTo(...project(...b))
    ctx.stroke()
  }
  function machine({s,x,z}) {
    const active=focus?.s===s || (isCustom && step<0 && stops.has(s.id))
    const accent=active?'#e64b12':s.accent||'#397c9c'
    block(x,z,0,1.9,1.9,.16,active?'#ff8443':'#b0bfc4')
    tile(x,z,.17,1.73,1.73,active?'#ffe1b9':'#e6e6de')
    disk(x+.32,z+.25,.18,1.23,'#354b6038')
    if(s.id==='load') {
      block(x,z,.18,1.54,.8,.4,'#43536a')
      block(x-.4,z,.58,1.04,.7,1.05,'#fff','#becad2')
      block(x+1.07,z,.58,.43,.66,.9,'#ff8f50','#e36923','#b84611')
      tile(x+1.28,z,1.49,.12,.58,'#405b71')
      for(const sign of [-1,1]) tile(x,z+sign*1.23,.18,1.5,.06,'#e4ad33')
    } else if(s.machine==='tester'||s.machine==='chamber'||s.id==='compressor') {
      block(x,z,.18,1.43,1.16,1.45,'#f7faf9','#b8cbd3')
      block(x,z,1.05,1.45,1.18,.38,'#c4dee5','#41667a','#345066')
      block(x,z,1.52,1.52,1.25,.2,'#eef3f1',accent,accent)
      for(const offset of [-.65,.65]) {
        block(x+offset,z,1.72,.47,.5,.17,'#92a9b6')
        disk(x+offset,z,1.9,.34,'#425969')
        disk(x+offset,z,1.91,.16,'#bacad0')
      }
    } else {
      const height=s.id==='dry'?4.3:s.id==='eorx'?3.5:2.35
      const r=height>3?.82:1.1
      cylinder(x,z,.2,r+.06,.26,'#7f96a0','#4a6170')
      cylinder(x,z,.46,r,height,'#f5f9fa','#8198a8')
      // Wrap the coloured bands around just the visible side of each vessel.
      for(const f of [.22,.76]) {
        const [px,py]=project(x,.46+height*f,z)
        ctx.beginPath()
        ctx.ellipse(px,py,r*scale,r*scale*up,0,0,Math.PI)
        ctx.strokeStyle=accent
        ctx.lineWidth=Math.max(1.2,.18*scale)
        ctx.stroke()
      }
      cylinder(x,z,.46+height,r+.03,.1,'#f9fbfb','#899da8')
      cylinder(x,z,.56+height,.34,.27,'#e6f1f5','#7a909b')
      cylinder(x,z,.83+height,.24,.08,accent,accent)
      const port=[x+r*.53,.57+height,z+r*.38]
      const bend=[x+r*.53,.57+height,z+1.42]
      for(const [color,width] of [['#647581',.18],['#cfdae0',.1]]) {
        pipe(port,bend,color,width)
        pipe(bend,[bend[0],.22,bend[2]],color,width)
      }
      block(x+r*.53,z+1.42,.2,.24,.19,.36,accent)
      if(s.id==='eorx'||s.id==='dry') {
        const base=[x-1.21,.2,z+.52]
        const top=[base[0],height+.65,base[2]]
        pipe(base,top,'#66798b',.21)
        pipe(top,[x-.55,top[1],z+.52],'#eca83c',.16)
      }
    }
  }
  function draw() {
    frame=0
    sin=Math.sin(angle);cos=Math.cos(angle);up=Math.sin(tilt);flat=Math.cos(tilt)
    // Leave room above the towers and below the model for the touch hint.
    scale=Math.min((w-22)/(Math.hypot(halfW,halfD)*2.06),(h-68)/(Math.hypot(halfW,halfD)*1.65+3))*zoom
    scale=Math.max(1,scale)
    cx=w/2;cy=h/2+scale*.95-20
    if(focus) {
      const offset=project(focus.x,1.6,focus.z)
      cx+=w/2-offset[0];cy+=h/2-20-offset[1]
    }
    ctx.fillStyle='#eeeae1'
    ctx.fillRect(0,0,w,h)
    tile(.16,.22,-.32,halfW+.16,halfD+.16,'#444f5528')
    block(0,0,-.3,halfW,halfD,.3,'#d1d7d4','#99aaa8','#829698')
    for(let i=1;i<cols;i++) tile(i*pitch-cols*pitch/2,0,0,.38,halfD,'#78878a')
    for(let i=1;i<rows;i++) tile(0,i*pitch-rows*pitch/2,0,halfW,.38,'#78878a')
    for(const sign of [-1,1]) {
      const edge=sign*(halfD-.45)
      tile(0,edge,.02,halfW-.3,.27,'#839a77')
      for(let x=.6-halfW;x<halfW-.3;x+=1.5) {
        disk(x+.13,edge,.02,.33,'#516a59')
        disk(x,edge,.23,.3,'#789566')
        disk(x-.05,edge,.34,.21,'#a0b57e')
      }
      tile(sign*(halfW-.45),0,.02,.25,halfD-.85,'#899495')
      for(let z=1-halfD;z<halfD-.6;z+=.83)
        tile(sign*(halfW-.45),z,.03,.035,.22,'#fdf9dc')
    }
    for(const {s,i,x,z} of positions) {
      const inputs=s.after || (i>0 && !s.input ? [stations[i-1].id] : [])
      for(const id of inputs) {
        const start=byId.get(id)
        if(!start) continue
        pipe([start.x,0,start.z],[x,0,z],'#4e656d',.45)
        pipe([start.x,.05,start.z],[x,.05,z],'#edaa3a',.19)
      }
    }
    const order=[...positions].sort((a,b)=>(a.x-b.x)*sin+(a.z-b.z)*cos)
    for(const pos of order) machine(pos)
    markers.length=0
    for(const [id,i] of stops) {
      const pos=byId.get(id)
      if(!pos || (focus && pos!==focus)) continue
      const [x,y]=project(pos.x,0,pos.z)
      const active=pos===focus
      ctx.beginPath()
      ctx.arc(x,y,active?14:11,0,2*Math.PI)
      ctx.fillStyle=active?'#d4440a':'#24384b'
      ctx.fill()
      ctx.lineWidth=2;ctx.strokeStyle='white';ctx.stroke()
      ctx.fillStyle='white';ctx.font='bold 12px system-ui'
      ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.fillText(String((active?step:i)+1),x,y)
      markers.push({x,y,i})
    }
  }
  function repaint() {
    if(!frame) frame=requestAnimationFrame(draw)
  }
  function size() {
    const top=nav.getBoundingClientRect().bottom
    const card=box.getBoundingClientRect()
    const split=card.left>innerWidth*.4
    const bottom=split?innerHeight:card.top
    const width=split?card.left:innerWidth
    w=Math.max(1,Math.floor(width));h=Math.max(1,Math.floor(bottom-top))
    area.style.cssText='top:'+top+'px;width:'+w+'px;height:'+h+'px'
    const ratio=Math.min(devicePixelRatio||1,1.6,Math.sqrt(900000/(w*h)))
    canvas.width=Math.round(w*ratio)
    canvas.height=Math.round(h*ratio)
    ctx.setTransform(ratio,0,0,ratio,0,0)
    repaint()
  }
  function home() {
    angle=.58;tilt=.81;zoom=focus?1.75:1
    repaint()
  }
  function show(i) {
    step=i
    focus=byId.get(tour.steps[i]?.[0])
    caption.textContent=focus ? focus.s.name : 'Drag to rotate · Pinch to zoom'
    home()
  }
  reset.onclick=()=>{focus=null;caption.textContent='Drag to rotate · Pinch to zoom';home()}
  function distance() {
    const [a,b]=pointers.values()
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,travel:0})
    if(pointers.size>1) for(const p of pointers.values()) p.travel=100
  }
  canvas.onpointermove=e=>{
    const p=pointers.get(e.pointerId)
    if(!p) return
    const before=pointers.size===2?distance():0
    const dx=e.clientX-p.x,dy=e.clientY-p.y
    p.x=e.clientX;p.y=e.clientY;p.travel+=Math.hypot(dx,dy)
    if(before>0) zoom=clamp(zoom*distance()/before,.65,3)
    else if(pointers.size===1) {
      angle+=dx*.012
      tilt=clamp(tilt+dy*.006,.44,1.26)
    }
    repaint()
  }
  canvas.onpointerup=e=>{
    const p=pointers.get(e.pointerId)
    pointers.delete(e.pointerId)
    if(!p || p.travel>8) return
    const rect=canvas.getBoundingClientRect()
    let hit,nearest=22
    for(const m of markers) {
      const d=Math.hypot(e.clientX-rect.left-m.x,e.clientY-rect.top-m.y)
      if(d<nearest) { hit=m;nearest=d }
    }
    if(hit) jump(hit.i)
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId)
  if (typeof ResizeObserver !== 'undefined') {
    const observer=new ResizeObserver(size)
    observer.observe(nav)
    observer.observe(box)
  }
  window.addEventListener('resize',size)
  size()
  show(-1)
  return {show,size}
}
