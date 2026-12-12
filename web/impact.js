/* Build every path from the recorded incident. Counts refer to distinct records,
   since one shipment can carry several lots and a site can receive several grades. */
const distinct = (rows, key) => new Set(rows.map(r => r[key])).size;
const group = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row[key])) map.set(row[key], []);
    map.get(row[key]).push(row);
  }
  return map;
};
const gradeLabel = g => g.toUpperCase().replaceAll("_", " ");

function siteBrowser(deliveries,failed=new Set(),orders=false) {
  const get = id => document.getElementById(id);
  const grades=[...group(deliveries,"grade").keys()].sort();
  const countries=group(deliveries,"country");
  const names=new Intl.DisplayNames(["en"], {type:"region"});
  const country = get("country"), grade = get("grade"), search = get("search");
  grade.replaceChildren(new Option(orders?"All statuses":"All grades",""));
  grade.setAttribute("aria-label",orders?"Filter by delivery status":"Filter by product grade");
  search.placeholder=orders?"Find a site, shipment or order":"Find a site, shipment or lot";
  search.setAttribute("aria-label",search.placeholder);
  for (const g of grades) grade.add(new Option(gradeLabel(g),g));

  let labOnly=false;
  function listSites() {
    const term = search.value.trim().toLowerCase();
    const rows = deliveries.filter(r =>
      (!labOnly || failed.has(r.lot)) && (!country.value || r.country === country.value) && (!grade.value || r.grade === grade.value) &&
      [r.site,r.ship,r.lot,names.of(r.country)].some(v => v.toLowerCase().includes(term)));
    const bySite = group(rows,"site");
    get("siteStats").textContent = bySite.size + " sites · " + distinct(rows,"ship") + " shipments · " + distinct(rows,"lot") + (orders?" orders":" lots");
    const list = get("siteList");
    list.replaceChildren();
    for (const [site, records] of [...bySite].sort(([a],[b]) => a.localeCompare(b))) {
      const item = document.createElement("article");
      const h = document.createElement("h3");
      h.textContent = site + " · " + names.of(records[0].country);
      item.append(h);
      for (const [ship, items] of group(records,"ship")) {
        const line = document.createElement("p");
        line.textContent = ship + "  →  " + [...new Set(items.map(row=>row.lot))].join(", ");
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
  return openSites;
}

function setupMap(data) {
  const get = id => document.getElementById(id);
  const failed = new Set(data.naive_lots);
  const products = new Map(data.finished.map(lot => [lot.code, lot.grade]));
  const lots = [...data.eo, ...data.finished];
  const matched = lots.filter(l => failed.has(l.code));
  const deliveries = data.shipments.map(s => ({...s, grade:products.get(s.lot)}));
  const countries = group(deliveries, "country");
  const names = new Intl.DisplayNames(["en"], {type:"region"});
  const ordered = [...countries.keys()].sort((a,b) =>
    distinct(countries.get(b),"site") - distinct(countries.get(a),"site") || a.localeCompare(b));
  const grades = [...new Set(products.values())].sort((a,b) => a.localeCompare(b));
  get("tLots").textContent = lots.length;
  get("tMissed").textContent = lots.length - matched.length;
  get("tShips").textContent = distinct(deliveries,"ship");
  get("tSites").textContent = distinct(deliveries,"site");
  const openSites=siteBrowser(deliveries,failed);
  get("viewSites").onclick = () => openSites();
  get("expand").onclick = () => {
    get("largeMap").onclose = () => get("stage").querySelector(".map").append(get("mapBody"));
    get("largeMap").append(get("mapBody"));
    get("largeMap").showModal();
  };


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
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (full && ripple) {
        // Knock-on ripple: the paths only tracing finds draw in from left to right.
        for (const path of wireGroup.querySelectorAll('path[stroke="'+hot+'"]')) {
          path.setAttribute("pathLength","1");
          const delay = (Number(path.getAttribute("d").split(" ")[0].slice(1)) - xs[2]) * 1.6;
          path.animate([{strokeDasharray:"1 1",strokeDashoffset:1},{strokeDasharray:"1 1",strokeDashoffset:0}],
            {duration:650,delay,easing:"ease-out",fill:"backwards"});
        }
      } else wireGroup.animate([{opacity:.1},{opacity:1}],{duration:360});
    }
  }
  let ripple=false;
  get("bFull").onclick=()=>{ ripple=get("bFull").getAttribute("aria-pressed")!=="true"; draw(true); ripple=false; };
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
  const panel=document.getElementById("incidentImpact");
  panel.replaceChildren();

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
  const preview=mk("section","card");
  preview.append(head,plot,mk("small","graphHint",tour.description));
  panel.append(preview);
}

// Draw one edge per distinct pair of adjacent values, weighted by the
// number of shipments. Never infer links between two unrelated records.
function pathDiagram(rows, columns, describe, visit, findings=false) {
  const countOf=items=>findings?items.length:distinct(items,"ship");
  const unit=findings?"finding":"shipment";
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  function add(tag,attrs,parent=svg,label) {
    const el=document.createElementNS(svg.namespaceURI,tag);
    for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    if(label!==undefined) el.textContent=label;
    parent.append(el);
    return el;
  }
  svg.setAttribute("viewBox","0 0 870 350");
  svg.setAttribute("class","impactPlot");
  svg.setAttribute("role","group");
  svg.setAttribute("aria-label",describe);
  const edges=add("g",{}), points=add("g",{});
  const links=[];
  let last=null;
  columns.forEach(([field,label,style],index)=>{
    const groups=group(rows,field);
    const priority=["high","medium","low","unrated"];
    const entries=[...groups].sort(([a],[b])=>field==="priority"
      ? priority.indexOf(a)-priority.indexOf(b)
      : field==="finding" ? Number(a)-Number(b) : String(a).localeCompare(String(b)));
    const x=76+index*716/(columns.length-1);
    add("text",{x,y:19,"text-anchor":"middle"},svg,label);
    add("text",{x,y:44,class:"total","text-anchor":"middle"},svg,groups.size);
    const positions=new Map();
    entries.forEach(([value,items],i)=>{
      const y=entries.length===1?202:202+Math.min(275,(entries.length-1)*62)*(i/(entries.length-1)-.5);
      const text=String(value).replaceAll("_"," ");
      const n=countOf(items);
      const desc=text+" · "+n+" "+unit+(n===1?"":"s");
      const node=add("g",{class:"point",role:"button",tabindex:0,"aria-label":desc},points);
      add("title",{},node,desc);
      const color=items.some(r=>!r.selected)?"#ec541e":"#485a70";
      const width=style==="dot"?0:style==="country"?42:70;
      const height=style==="country"?16:27;
      if(width) {
        add("rect",{x:x-width,y:y-height/2,width:width*2,height,rx:6,fill:"#fff",stroke:"#d6dae0"},node);
        add("circle",{cx:x-width+9,cy:y,r:3.2,fill:color},node);
        add("text",{x:x-width+17,y:y+4},node,style==="grade"?gradeLabel(value):text);
        add("text",{x:x+width-7,y:y+4,"text-anchor":"end"},node,style==="country"?distinct(items,"site"):n);
      } else {
        add("circle",{cx:x,cy:y,r:entries.length>32?2.7:entries.length>14?4:7,fill:color,stroke:"white"},node);
      }
      positions.set(value,{x:x+width,y});
      if(last) for(const [prev,matching] of group(items,last.field)) {
        const origin=last.positions.get(prev), end=x-width, bend=(origin.x+end)/2;
        const count=countOf(matching);
        const path=add("path",{d:`M${origin.x} ${origin.y} C${bend} ${origin.y} ${bend} ${y} ${end} ${y}`,
          stroke:matching.some(r=>!r.selected)?"#ec541e":"#485a70",fill:"none",
          "stroke-width":Math.min(7,1+Math.sqrt(count)*.55),opacity:.38},edges);
        links.push([path,matching]);
      }
      node.onclick=()=>visit(field,value,items);
      node.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();node.onclick();}};
      function highlight(active) {
        const subset=new Set(items);
        for(const [path,matching] of links)
          path.style.opacity=active?(matching.some(r=>subset.has(r))?".95":".06"):"";
      }
      node.onfocus=node.onmouseenter=()=>highlight(true);
      node.onblur=node.onmouseleave=()=>highlight(false);
    });
    last={positions,field};
  });
  return svg;
}

const impactScope={
  vacuum:["C-425","Complaint lot","All lots","The complaint concerned one glycol lot. The alarm affected three."],
  exports:["TEA-99","Turkey","All destinations","All five shipments had pending certificates. The Turkey filter covers two."],
  eudr:["Dumai","Receipt date","Shipment date","30 Dec 2025 cutoff. The recording uses shipment dates. Applying it to receipts excludes 121 lots."],
  outage:["K-210","Late only","All shipments","All 51 orders were delayed. Of their 65 shipments, 54 were marked late."]
};

function shipmentMap(key,all) {
  const root=$("incidentImpact");
  const [source,limited,full,note]=impactScope[key];
  const outage=key==="outage", sourcing=key==="eudr";
  const headers=[["source",outage||key==="vacuum"?"Equipment":sourcing?"Supplier":"Grade"],
    sourcing?["raw","Raw lots","dot"]:["item",outage?"Delayed orders":"Lots","dot"],
    ["grade",outage?"Delivery status":"Product grades","grade"],
    sourcing?["month","Shipping months"]:["ship","Shipments","dot"],
    ["country","Countries","country"]];
  const rows=all.map(r=>({...r,source,lot:r.item}));
  const stats=mk("div","card stats");
  const map=mk("section","card map");
  const head=mk("div","mapHead"), toggle=mk("div","toggle");
  const narrow=mk("button",null,limited), wide=mk("button",null,full);
  toggle.append(narrow,wide);
  const expand=mk("button","iconBtn");
  expand.setAttribute("aria-label","Expand impact map");
  expand.append(icon("expand"));
  head.append(mk("h2",null,"Impact map"),toggle,expand);
  const body=mk("div"), plot=mk("div","plot"), legend=mk("div","legend");
  const first=mk("span"), other=mk("span");
  first.append(mk("b"),limited);
  other.append(mk("b"),"Additional paths");
  legend.append(first,other,mk("small",null,"Shipments per node · Sites by country"));
  body.append(plot,legend,mk("div","pathNote",note+" Select any point to inspect deliveries."));
  map.append(head,body);
  root.replaceChildren(stats,map);
  expand.onclick=()=>{
    $("largeMap").onclose=()=>map.append(body);
    $("largeMap").append(body);
    $("largeMap").showModal();
  };
  function draw(filtered) {
    narrow.setAttribute("aria-pressed",filtered);
    wide.setAttribute("aria-pressed",!filtered);
    const shown=filtered?rows.filter(r=>r.selected):rows;
    const penalties=outage?[...new Map(shown.map(r=>[r.item,r.penalty])).values()]:[];
    const metrics=[[outage?"Delayed orders":"Affected lots",distinct(shown,"item"),"box"],
      outage?["Order penalties","€"+penalties.reduce((a,b)=>a+b,0).toLocaleString("en-GB"),"alert"]:
        ["Countries",distinct(shown,"country"),"globe"],
      ["Shipments",distinct(shown,"ship"),"truck"],["Customer sites",distinct(shown,"site"),"pin"]];
    stats.replaceChildren(...metrics.map(([name,n,symbol],i)=>{
      const item=mk("div",i===1?"highlight":null), title=mk("span");
      title.append(icon(symbol),name);
      item.append(title,mk("strong",null,n));
      return item;
    }));
    function visit(field,value,items) {
      const open=siteBrowser(items,new Set(),outage);
      open(field==="country"?value:"",field==="grade"?value:"");
      if(field!=="source") $("sitesTitle").textContent="Sites · "+String(value).replaceAll("_"," ");
    }
    $("viewSites").onclick=()=>visit("source",source,shown);
    plot.replaceChildren(pathDiagram(shown,headers,"Shipment paths from "+source+" to customer countries",visit));
  }
  narrow.onclick=()=>draw(true);
  wide.onclick=()=>draw(false);
  draw(false);
}

// For live questions the tracer returns findings without shipment-level edges.
// Show the reported impact by category and priority. Keep the source graph separate.
function liveImpact(rows,cards,openFinding) {
  const root=$("incidentImpact");
  const area=kind=>{
    if(/shipment|customer|delivery|order|exposure/.test(kind)) return "Delivery";
    if(/test|deviation|quality|release|control/.test(kind)) return "Quality";
    if(/maintenance|outage|alarm|cause/.test(kind)) return "Operations";
    if(/lot|material|product|supply|genealogy/.test(kind)) return "Products";
    if(/audit|duty|compliance|regulat|export/.test(kind)) return "Compliance";
    if(/cost|financial|penalty/.test(kind)) return "Cost";
    return "Other";
  };
  const items=rows.map((row,i)=>({
    source:"Your question",area:area((row.props.kind||"").toLowerCase()),
    finding:String(i+1),priority:["high","medium","low"].includes(row.props.severity)?row.props.severity:"unrated",
    selected:row.props.severity!=="high",row,card:cards[i]
  }));
  const map=mk("section","card map"),head=mk("div","mapHead"),plot=mk("div","plot");
  head.append(mk("h2",null,"Impact map"),mk("small",null,"Grouped by finding type and reported severity"));
  const detail=mk("div","graphDetail");
  function inspect(subset) {
    detail.replaceChildren();
    for(const item of subset) {
      const link=mk("button","textBtn",(item.row.props.kind||"Finding").replaceAll("_"," ")+" ↓");
      link.onclick=()=>openFinding(item.card);
      detail.append(link,mk("p",null,item.row.props.summary));
    }
  }
  const columns=[["source","Question"],["area","Impact areas"],["finding","Findings","dot"],["priority","Severity levels"]];
  plot.append(pathDiagram(items,columns,"Impact areas and severity of returned findings",(_field,_value,subset)=>inspect(subset),true));
  map.append(head,plot,mk("div","pathNote","Orange marks high severity. Select a point to inspect the corresponding findings."),detail);
  inspect(items.slice(0,1));
  root.replaceChildren(map);
}

function pendingEvidence(prompt,message) {
  const root=$("investigationGraph");
  const head=mk("div","mapHead");
  head.append(mk("h2",null,"Evidence graph"),mk("small",null,"No findings yet"));
  const plot=mk("div","stationPlot"),refs=mk("div","stationList");
  const ids=new Set(prompt.match(/\b(?:[A-Z]{1,8}-[A-Z0-9-]*\d[A-Z0-9-]*|[a-z]+:[\w:-]+)\b/g)||[]);
  for(const id of ids) refs.append(mk("span",null,id));
  if(!ids.size) refs.append(mk("span",null,"Awaiting records"));
  plot.append(mk("b",null,"Your question"),refs);
  root.replaceChildren(head,plot,mk("small","graphHint",
    (ids.size?"These references appear in your question and have not been verified. ":"")+message));
}
