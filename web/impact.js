/* Build every path from the recorded incident. Counts refer to distinct records,
   since one shipment can carry several lots and a site can receive several grades. */
function setupMap(data) {
  const get = id => document.getElementById(id);
  const distinct = (rows, key) => new Set(rows.map(r => r[key])).size;
  const group = (rows, key) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row[key])) map.set(row[key], []);
      map.get(row[key]).push(row);
    }
    return map;
  };
  const failed = new Set(data.naive_lots);
  const products = new Map(data.finished.map(lot => [lot.code, lot.grade]));
  const lots = [...data.eo, ...data.finished];
  const matched = lots.filter(l => failed.has(l.code));
  const deliveries = data.shipments.map(s => ({...s, grade:products.get(s.lot)}));
  const gradeLabel = g => g.toUpperCase().replaceAll("_", " ");
  const countries = group(deliveries, "country");
  const names = new Intl.DisplayNames(["en"], {type:"region"});
  const ordered = [...countries.keys()].sort((a,b) =>
    distinct(countries.get(b),"site") - distinct(countries.get(a),"site") || a.localeCompare(b));
  const grades = [...new Set(products.values())].sort((a,b) => a.localeCompare(b));
  get("tLots").textContent = lots.length;
  get("tMissed").textContent = lots.length - matched.length;
  get("tShips").textContent = distinct(deliveries,"ship");
  get("tSites").textContent = distinct(deliveries,"site");
  const country = get("country"), grade = get("grade"), search = get("search");
  grade.add(new Option("All grades",""));
  for (const g of grades) grade.add(new Option(gradeLabel(g),g));

  let labOnly=false;
  function listSites() {
    const term = search.value.trim().toLowerCase();
    const rows = deliveries.filter(r =>
      (!labOnly || failed.has(r.lot)) && (!country.value || r.country === country.value) && (!grade.value || r.grade === grade.value) &&
      [r.site,r.ship,r.lot,names.of(r.country)].some(v => v.toLowerCase().includes(term)));
    const bySite = group(rows,"site");
    get("siteStats").textContent = bySite.size + " sites · " + distinct(rows,"ship") + " shipments · " + distinct(rows,"lot") + " lots";
    const list = get("siteList");
    list.replaceChildren();
    for (const [site, records] of [...bySite].sort(([a],[b]) => a.localeCompare(b))) {
      const item = document.createElement("article");
      const h = document.createElement("h3");
      h.textContent = site + " · " + names.of(records[0].country);
      item.append(h);
      for (const [ship, items] of group(records,"ship")) {
        const line = document.createElement("p");
        line.textContent = ship + "  →  " + items.map(row=>row.lot).join(", ");
        item.append(line);
      }
      list.append(item);
    }
    if (!bySite.size) list.textContent = "No matches. Try another site or clear a filter.";
    list.scrollTop = 0;
  }
  function openSites(c="",g="",onlyFailed=false) {
    labOnly=onlyFailed;
    get("sitesTitle").textContent=labOnly ? "Sites reached by failed lots" : "Customer sites";
    get("country").replaceChildren(new Option("All countries",""));
    for (const code of [...countries.keys()].sort((a,b)=>names.of(a).localeCompare(names.of(b)))) {
      const rows=countries.get(code).filter(r=>!labOnly || failed.has(r.lot));
      if(rows.length) country.add(new Option(names.of(code)+" ("+distinct(rows,"site")+")",code));
    }
    country.value = c;
    grade.value = g;
    search.value = "";
    listSites();
    get("sites").showModal();
  }
  for (const input of [search,grade,country]) input.oninput = listSites;
  get("viewSites").onclick = () => openSites();
  get("expand").onclick = () => {
    get("largeMap").append(get("mapBody"));
    get("largeMap").showModal();
  };
  get("largeMap").onclose = () => document.querySelector(".map").append(get("mapBody"));

  function draw(full) {
    get("bFull").setAttribute("aria-pressed",full);
    get("bNaive").setAttribute("aria-pressed",!full);
    const svg = get("flow");
    svg.replaceChildren();
    function add(type,attributes, parent=svg, text=null) {
      const element=document.createElementNS(svg.namespaceURI,type);
      for (const [k,v] of Object.entries(attributes)) element.setAttribute(k,v);
      if (text !== null) element.textContent=text;
      parent.append(element);
      return element;
    }
    const ink="#465972", hot="#ef571f", faint="#d6dce3";
    const xs=[54,203,377,565,776];
    const shown = full ? deliveries : deliveries.filter(s => failed.has(s.lot));
    const headers=[["Supplier",data.source.length],["Raw lots",data.raw.length],["EO lots",data.eo.length],
      ["Finished lots",full?data.finished.length:matched.length],["Customer sites",distinct(shown,"site")]];
    headers.forEach(([title,n],i)=>{
      add("text",{x:xs[i],y:19,"text-anchor":"middle",class:"heading"},svg,title);
      add("text",{x:xs[i],y:44,"text-anchor":"middle",class:"number"},svg,n);
    });
    const wireGroup=add("g",{}), nodes=add("g",{});
    const pos = (items,key,spread=274) => new Map(items.map((v,i) => [key?v[key]:v,204+spread*(i/(items.length-1)-.5)]));
    const raw = pos(data.raw,"code",184), eo = pos(data.eo,"code",258);
    const gradeY = pos(grades,null,248), countryY = pos(ordered);
    function wire(x,y,x2,y2,color,width,opacity,filter={}) {
      const bend = (x2-x)*.48;
      const path=add("path",{d:"M"+x+" "+y+" C"+(x+bend)+" "+y+" "+(x2-bend)+" "+y2+" "+x2+" "+y2,
        fill:"none",stroke:color,"stroke-width":width,opacity,class:"wire"},wireGroup);
      Object.assign(path.dataset,filter);
    }
    function dot(x,y,r,color,name) {
      const n=add("circle",{cx:x,cy:y,r,fill:color,stroke:"white","stroke-width":1.6},nodes);
      add("title",{},n,name);
    }
    for (const [code,y] of raw) {
      wire(xs[0],204,xs[1],y,ink,2.2,.4);
      dot(xs[1],y,5.8,ink,code);
    }
    add("circle",{cx:xs[0],cy:204,r:17,fill:"#e8edf3",stroke:"#bcc6d3"},nodes);
    dot(xs[0],204,9,ink,data.source[0].name);
    for (const link of data.eo_raw) wire(xs[1],raw.get(link.b),xs[2],eo.get(link.a),ink,1.5,.36);
    for (const [code,y] of eo) dot(xs[2],y,4.6,ink,code);
    const finished = group(data.finished,"grade");
    for (const link of data.fin_eo) {
      const g=products.get(link.a), lab=failed.has(link.a);
      if (full || lab) wire(xs[2],eo.get(link.b),xs[3]-46,gradeY.get(g),lab?ink:hot,1.3,lab ? .38 : .21,{grade:g});
    }
    for (const [g,records] of group(shown,"grade")) {
      for (const [c,items] of group(records,"country")) {
        const lab=items.filter(i=>failed.has(i.lot)).length;
        for (const [n,color] of [[lab,ink],[items.length-lab,hot]]) {
          if (n) wire(xs[3]+46,gradeY.get(g),xs[4]-22,countryY.get(c),color,1+Math.sqrt(n)*.68,.39,{grade:g,country:c});
        }
      }
    }
    function entry(type,key,title,action,enabled) {
      const g=add("g",{class:"entry",role:"button","aria-label":title},nodes);
      if(!enabled) {
        g.setAttribute("aria-disabled","true");
        g.style.pointerEvents="none";
        return g;
      }
      g.setAttribute("tabindex",0);
      add("title",{},g,title);
      g.onclick=action;
      g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();action();}};
      function focus(on) {
        for(const p of wireGroup.children) {
          const selected=p.dataset[type]===key;
          if (!on) p.style.removeProperty("opacity");
          else p.style.opacity=selected?".95":".07";
        }
      }
      g.onmouseenter=g.onfocus=()=>focus(true);
      g.onmouseleave=g.onblur=()=>focus(false);
      return g;
    }
    for (const [g,y] of gradeY) {
      const batch = finished.get(g), lab=batch.filter(l=>failed.has(l.code)).length;
      const n=full?batch.length:lab, x=xs[3];
      const parent=entry("grade",g,gradeLabel(g)+" · "+n+" lots · View shipments",()=>openSites("",g,!full),n>0);
      add("rect",{x:x-46,y:y-13,width:92,height:26,rx:6,stroke:n?"#d6dae0":faint,fill:"#fff"},parent);
      add("text",{x:x-37,y:y+4},parent,gradeLabel(g));
      add("text",{x:x+36,y:y+4,"text-anchor":"end"},parent,n);
      if(!n) parent.setAttribute("opacity",.45);
    }
    const destinations = group(shown,"country");
    for(const [c,y] of countryY) {
      const x=xs[4], rows=destinations.get(c)||[], n=distinct(rows,"site");
      const parent=entry("country",c,names.of(c)+" · "+n+" sites · View shipments",()=>openSites(c,"",!full),n>0);
      add("rect",{x:x-29,y:y-7,width:75,height:14,rx:3,fill:"transparent"},parent);
      add("circle",{cx:x-22,cy:y,r:4,fill:!n?faint:rows.some(r=>!failed.has(r.lot))?hot:ink},parent);
      add("text",{x:x-10,y:y+4},parent,c);
      add("text",{x:x+35,y:y+4,"text-anchor":"end"},parent,n);
      if(!n) parent.setAttribute("opacity",.45);
    }
    get("caption").textContent = full
      ? "Select a grade or country to explore its shipments, sites and lot codes."
      : "The lab flagged "+failed.size+" lots. Only "+matched.length+" belong to this incident. The map shows those lots and their destinations.";
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      wireGroup.animate([{opacity:.1},{opacity:1}],{duration:360});
  }
  get("bFull").onclick=()=>draw(true);
  get("bNaive").onclick=()=>draw(false);
  draw(true);
}

// Link findings only to records and citations that occur in this response.
// The columns describe evidence, not the physical order of plant operations.
function showEvidenceGraph(rows, cards, openFinding) {
  const panel=document.getElementById("investigationGraph");
  panel.replaceChildren();
  panel.hidden=!rows.length;
  if(panel.hidden) return;
  const label=value=>value.replaceAll("_"," ").replace(/^./, c=>c.toUpperCase());
  const typeNames=new Map(Object.entries({
    wo:"Work order",wi:"Work item",ssite:"Supplier site",csite:"Customer site",ship:"Shipment",
    rawlot:"Raw lot",dev:"Deviation",ctl:"Control",nc:"Nonconformance",equip:"Equipment",rem:"Remediation",
    ereport:"Emissions report",pcond:"Permit condition",sub:"Substance",capa:"Corrective action"
  }));
  function groups(getIds) {
    const types=new Map();
    rows.forEach((finding,i)=>{
      for(const id of getIds(finding)) {
        if(typeof id!=="string" || !id) continue;
        const prefix=id.split(":")[0];
        if(!types.has(prefix)) types.set(prefix,{label:typeNames.get(prefix)||label(prefix),ids:new Set(),links:new Set()});
        const group=types.get(prefix);
        group.ids.add(id);
        group.links.add(i);
      }
    });
    return [...types.values()];
  }
  const records=groups(f=>[f.record]);
  const citations=groups(f=>f.cites||[]);
  const columns=[records,rows.map((f,i)=>({label:label(f.props.kind||"finding"),links:new Set([i])})),citations];
  const header=mk("div","mapHead");
  header.append(mk("h2",null,"Evidence graph"),mk("small",null,"Select a finding to trace its links"));
  const scroll=mk("div","graphScroll");
  const diagram=mk("div","graphDiagram");
  const height=Math.max(160,38*Math.max(...columns.map(col=>col.length)));
  diagram.style.height=height+34+"px";
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 1000 "+(height+34));
  svg.setAttribute("preserveAspectRatio","none");
  svg.setAttribute("aria-hidden","true");
  diagram.append(svg);
  const detail=mk("div","graphDetail");
  const wires=[];
  const y=(i,n)=>34+height*(i+.5)/n;
  const positions=[[0,24],[34,32],[76,24]];
  function position(el,col) {
    el.style.left=positions[col][0]+"%";
    el.style.width=positions[col][1]+"%";
  }
  function select(index) {
    for(const list of columns) for(const node of list) {
      const active=node.links.has(index);
      node.el.classList.toggle("active",active);
      if(node.el.tagName==="BUTTON") node.el.setAttribute("aria-pressed",active);
    }
    for(const [path,i] of wires) path.classList.toggle("active",i===index);
    const row=rows[index];
    const more=mk("button","textBtn","Review finding ↓");
    more.onclick=()=>openFinding(cards[index]);
    const caption=mk("div","row");
    caption.append(mk("b",null,label(row.props.kind||"finding")),more);
    detail.replaceChildren(caption,mk("p",null,row.props.summary));
  }
  columns.forEach((list,col)=>{
    const title=mk("b","graphHeading",["Source records","Findings","Cited records"][col]);
    position(title,col);
    diagram.append(title);
    if(!list.length) {
      const empty=mk("small","graphNode","None supplied");
      position(empty,col);
      empty.style.top=y(0,1)+"px";
      diagram.append(empty);
    }
    list.forEach((node,i)=>{
      const mid=col===1;
      const el=node.el=mk(mid?"button":"div","graphNode");
      position(el,col);
      el.style.top=y(i,list.length)+"px";
      el.append(mk("span",null,node.label));
      if(mid) {
        el.title=node.label;
        el.onclick=()=>select(i);
      } else {
        el.append(mk("b",null,node.ids.size));
        el.title=[...node.ids].join(", ");
        const x=col===0?240:760, offset=col===0?50:-50;
        for(const j of node.links) {
          const path=document.createElementNS(svg.namespaceURI,"path");
          const a=y(i,list.length), b=y(j,rows.length);
          path.setAttribute("d",`M${x} ${a} C${x+offset} ${a} ${x+offset} ${b} ${x+2*offset} ${b}`);
          svg.append(path);
          wires.push([path,j]);
        }
      }
      diagram.append(el);
    });
  });
  scroll.append(diagram);
  panel.append(header,scroll,mk("small","graphHint","Counts show unique record IDs by type. Links show the references supplied with each finding."),detail);
  select(0);
}

function previewGraph(prompt) {
  const panel=document.getElementById("investigationGraph");
  panel.replaceChildren();
  panel.hidden=!prompt;
  if(!prompt) return;
  const tour=customTour.build({prompt,run:null});
  const head=mk("div","mapHead");
  const link=mk("a","textBtn","Explore in 3D ↗");
  const tourLink=document.querySelector(".tour").getAttribute("href");
  if(tourLink && !document.querySelector(".tour").inert) link.href=tourLink;
  else link.hidden=true;
  head.append(mk("h2",null,"Station preview"),link);
  const plot=mk("div","stationPlot");
  const stations=mk("div","stationList");
  for(const [, , name] of tour.steps) stations.append(mk("span",null,name));
  if(!stations.children.length) stations.append(mk("span",null,"Plant overview"));
  plot.append(mk("b",null,"Your question"),stations);
  panel.append(head,plot,mk("small","graphHint",tour.description));
}
