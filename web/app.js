"use strict";
const $ = id => document.getElementById(id);
const mk = (tag,cls,text) => {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(text!=null) node.textContent=text;
  return node;
};
const paths = {
  factory:"M3 21V4h4v9l7-5v5l7-5v13H3ZM7 17h1m3 0h1m3 0h1",
  help:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01",
  pin:"M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  calendar:"M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20Z",
  upRight:"M5 19 19 5M6 5h13v13",
  box:"m12 2 9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5M7.5 4.5l9 5",
  cube:"m12 2 9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5",
  truck:"M3 17V5h12v12H9m6-9h4l3 5v4h-1m-6 0h1M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  alert:"M11 4 2 20h20L13 4q-1-2-2 0ZM12 10v4m0 3h.01",
  expand:"M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  play:"M5 3v18l15-9Z", bolt:"m13 2-10 12h8l-1 8L21 9h-8Z", close:"m6 6 12 12M6 18 18 6"
};
function icon(name) {
  const el=document.createElementNS("http://www.w3.org/2000/svg","svg");
  el.setAttribute("class","icon");
  el.setAttribute("viewBox","0 0 24 24");
  el.setAttribute("aria-hidden","true");
  const path=document.createElementNS(el.namespaceURI,"path");
  path.setAttribute("d",paths[name]);
  if (name==="play") path.setAttribute("fill","currentColor");
  el.append(path);
  return el;
}
document.querySelectorAll("[data-icon]").forEach(node=>node.replaceWith(icon(node.dataset.icon)));
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
$("help").onclick=()=>$("guide").showModal();
async function getJSON(url,opts) {
  const r=await fetch(url,opts);
  if(!r.ok) throw new Error(String(r.status));
  return r.json();
}
const names={ethylene:"Ethylene",vacuum:"Vacuum loss",eudr:"EU sourcing",exports:"Export checks",outage:"Outage costs"};
const titles={ethylene:"Ethylene contamination",vacuum:"Drying column vacuum loss",eudr:"EU sourcing exposure",exports:"Schedule 3 export checks",outage:"Deferred maintenance and outages"};
const examples={};
let data, audit, impacts, archive=[], busy=false;
let graphMode="impact", ethyleneMap=false, siteMap=false;
function switchGraph(mode) {
  graphMode=mode;
  const evidence=mode==="evidence";
  $("impactMode").setAttribute("aria-pressed",!evidence);
  $("evidenceMode").setAttribute("aria-pressed",evidence);
  $("stage").hidden=evidence || !ethyleneMap;
  $("incidentImpact").hidden=evidence || ethyleneMap;
  $("investigationGraph").hidden=!evidence;
  $("viewSites").hidden=evidence || !siteMap;
}
$("impactMode").onclick=()=>switchGraph("impact");
$("evidenceMode").onclick=()=>switchGraph("evidence");

function draftGraphs(prompt,message="Run live to retrieve the records and citations for this question.") {
  ethyleneMap=siteMap=false;
  previewGraph(prompt);
  pendingEvidence(prompt,message);
  switchGraph(graphMode);
}

function noFindings(run) {
  ethyleneMap=siteMap=false;
  const text=run.answer||"No findings were returned for this incident.";
  const card=mk("div","card graphEmpty");
  card.append(mk("h2",null,"No impact paths to display"),mk("p",null,text));
  $("incidentImpact").replaceChildren(card);
  pendingEvidence(run.incident,text);
  switchGraph(graphMode);
}

function showCurrentGraph() {
  $(graphMode==="evidence"?"investigationGraph":ethyleneMap?"stage":"incidentImpact").scrollIntoView({block:"nearest"});
}
const decisions=new Map();
const promptText=()=>$("incPrompt").value.trim();
const exampleKey=()=>Object.keys(examples).find(key=>examples[key].incident===promptText());
const preferredMotion=()=>!matchMedia("(prefers-reduced-motion: reduce)").matches;
function jumpToFindings() {
  $("review").scrollIntoView({behavior:preferredMotion()?"smooth":"instant",block:"start"});
}
$("jump").onclick=jumpToFindings;
// Hosted static copy (Modal/Vercel) has no /run server: show that on the button instead of after a click.
const HOSTED=!["localhost","127.0.0.1",""].includes(location.hostname);
if(HOSTED) {
  $("bRun").lastChild.textContent="Run live (local only)";
  $("bRun").title="Live runs need our local server with TuringDB and model access (about 3 minutes). This hosted copy plays recorded runs.";
}
function controls() {
  const key=exampleKey();
  $("bRun").disabled=busy || !promptText() || HOSTED;
  $("bReplay").disabled=busy || !key;
  $("bReplay").hidden=!key;
  $("bRun").classList.toggle("primary",!key);
  $("incPrompt").readOnly=busy;
  $("clear").disabled=busy;
  document.querySelector(".tour").inert=busy;
  $("promptHelp").textContent=key ? "Replay uses saved data. Live runs require the local graph and model access." :
    "Live runs need the local graph and model access. Use fictional data only.";
  for(const b of $("examples").children) {
    b.disabled=busy;
    b.setAttribute("aria-pressed",String(b.dataset.key===key));
  }
}
function setStatus(message="",error=false) {
  $("status").classList.toggle("error",error);
  $("status").textContent=message;
}
function selectPanel(id) {
  for (const b of $("tabs").children) {
    const active=b.dataset.panel===id;
    b.setAttribute("aria-pressed",String(active));
    $(b.dataset.panel).hidden=!active;
  }
}
for(const b of $("tabs").children) b.onclick=()=>selectPanel(b.dataset.panel);
function filterFindings() {
  const cards=$("findings").children;
  let visible=0;
  for (const card of cards) {
    const filter=$("filter").value;
    card.hidden=filter==="pending" ? decisions.has(card.dataset.id) : filter!=="all" && !card.classList.contains(filter);
    if (!card.hidden) visible++;
  }
  $("noMatches").hidden=!!visible;
  $("noMatches").textContent=cards.length ? "No findings match this filter." : "The agent returned no individual findings.";
  const pending=[...cards].filter(c=>!decisions.has(c.dataset.id)).length;
  $("tDecide").textContent=pending+" awaiting local review";
}
$("filter").onchange=filterFindings;

function findingEl(finding,check) {
  const {props:p,review}=finding;
  const card=mk("article","finding");
  const id=finding.sid||p.sid;
  card.dataset.id=id;
  // Strict re-run (evidence/run-154115-ethylene-strict-review.json) rejected this finding because its query did not return the CWC columns.
  // Re-reviewed with those two columns added (evidence/rereview-export-cwc-1755.json): supported.
  const strictReject=check && p.kind==="export_control" ? "The row supports decls=57, end-user certificate 'received' and the cited export ids for tea_99, but nothing returned shows these are CWC declarations or that TEA 99 is CWC Schedule 3, so the summary claims more than the rows show." : null;
  const strictFixed=strictReject ? "The single row shows tea_99 (Triethanolamine, CWC Schedule 3) under reg:cwc with certificate 'received' and decls=57, matching the expected count, and all six cites (export:9211, 9205, 9169, 9072, 8992, 9327) are in the returned list with no missing ids; caveats are that the query only matches shipments that have a declaration, so it does not show that every affected shipment is covered, and it does not return lot ids to confirm lot:TEA99-TM-2605-0141." : null;
  const tags=mk("div","tags");
  const severity=["high","medium","low"].includes(p.severity)?p.severity:"unrated";
  card.classList.add(severity);
  if (review && !review.supported) card.classList.add("unsupported");
  tags.append(mk("span","severity "+severity,severity[0].toUpperCase()+severity.slice(1)+" severity"),
    mk("span",!review?"":review.supported?"supported":"unsupported",
      !review?"Review pending":review.supported?(strictReject?"Supported in recording":"Reviewer supported"):"Not supported"));
  if(strictReject) { card.dataset.strict="fixed"; tags.append(mk("span","supported","Strict re-review: supported after query fix")); }

  if(check) {
    const gap=check.unreturned_cites.length || check.missing_cites.length || check.expected_ok===false;
    if(gap) card.classList.add("gap");
    tags.append(mk("span",gap?"unsupported":"",gap?"Evidence gap":"Citations checked"));
  }
  if(Number.isFinite(p.confidence)) tags.append(mk("small",null,Math.round(100*p.confidence)+"% confidence"));
  const kind=(p.kind||"Finding").replaceAll("_"," ");
  const title=mk("h3",null,kind[0].toUpperCase()+kind.slice(1));
  const details=mk("details");
  details.append(mk("summary",null,"Evidence and reviewer notes"));
  if(check) {
    if(check.unreturned_cites.length) details.append(mk("p","error","IDs missing from the query result · "+check.unreturned_cites.join(", ")));
    if(check.missing_cites.length) details.append(mk("p","error","IDs missing from the graph · "+check.missing_cites.join(", ")));
    if(check.expected_ok===false) details.append(mk("p","error","The returned count differs from the expected value."));
    details.append(mk("small",null,"Evidence rechecked on graph commit "+audit.graph_commit));
  }
  if (review?.reason) details.append(mk("p",null,"Reviewer · "+review.reason));
  if (strictReject) {
    details.append(mk("p","error","Same CWC claim in the 15:41 strict run, rejected · "+strictReject));
    details.append(mk("p",null,"Re-reviewed 17:54 by the same reviewer after the team added the CWC schedule and regulation to that query (agent unchanged; the 17-country split was not part of this check) · "+strictFixed));
  }
  details.append(mk("p",null,"Record · "+finding.record+"  /  Step · "+finding.step));
  if(finding.cites?.length) details.append(mk("p",null,"Cited IDs · "+finding.cites.join(", ")));
  if(finding.evidence_query) details.append(mk("pre",null,finding.evidence_query));
  if(review?.unreturned_cites?.length) details.append(mk("p","error","Absent from evidence · "+review.unreturned_cites.join(", ")));
  const actions=mk("div","actions");
  function showButtons() {
    actions.replaceChildren();
    for(const decision of ["approved","rejected"]) {
      const approve=decision==="approved";
      const b=mk("button",approve?"btn approve":"btn",approve?"Approve":"Reject");
      b.disabled=!id;
      b.onclick=async()=>{
        actions.replaceChildren(mk("small",null,"Saving…"));
        try {
          const saved=await getJSON("/decide",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sid:id,decision})});
          if(!saved.ok) throw new Error("not saved");
          if(!card.isConnected) return;
          decisions.set(id,decision);
          actions.replaceChildren(mk("small",null,approve?"Approved · saved locally":"Rejected · saved locally"));
          filterFindings();
        } catch(err) {
          if(err.message==="405" && card.isConnected) {  // hosted static demo: no decision server
            actions.replaceChildren(mk("small",null,(approve?"Approved":"Rejected")+" · demo only, not saved (the hosted page has no decision server)"));
            return;
          }
          showButtons();
          actions.append(mk("small","error","Decision not saved. The local decision server is required."));
        }
      };
      actions.append(b);
    }
  }
  if(decisions.has(id)) actions.append(mk("small",null,decisions.get(id)==="approved"?"Approved · saved locally":"Rejected · saved locally"));
  else showButtons();
  card.append(tags,title,mk("p",null,p.summary),details,actions);
  return card;
}
function showTrail(run,recorded) {
  const items=recorded ? archive.filter(c => c.run && run.findings.length && run.findings.every(f=>f.sid?.startsWith(c.run))) : [];
  $("trailTab").hidden=$("trail").hidden=!items.length;
  $("trail").replaceChildren();
  for(const c of items) {
    const li=mk("li");
    li.append(mk("b",null,c.title),mk("p",null,c.detail),
      mk("small",null,[c.at.replace("T"," "),c.by,"Commit "+c.commit].join(" · ")));
    $("trail").append(li);
  }
}
function report(run,key,recorded) {
  const box=$("report");
  box.replaceChildren(mk("h2",null,recorded?"Recorded summary":"Investigation summary"));
  box.append(mk("p","question",run.incident));
  if(run.answer) box.append(mk("p",null,run.answer));
  const checked=run.findings.filter(f=>f.review);
  box.append(mk("div","stat",run.findings.length+" findings"+(checked.length?" · "+checked.filter(f=>f.review.supported).length+" of "+checked.length+" supported by the reviewer":"")));
  if(key==="eudr" && recorded) box.append(mk("p","caution","This recording flagged 121 extra lots because it applied the cutoff to the shipment date. The answer key uses the raw material receipt date."));
  const view=mk("button","btn","Review findings ↓");
  view.onclick=jumpToFindings;
  box.append(view);
}
function renderRun(run,key,recorded) {
  if(key!=="ethylene" || !recorded || !data) {
    $("report").hidden=false;
    report(run,key,recorded);
  }
  $("jump").hidden=$("review").hidden=false;
  $("runType").textContent=recorded?"Saved run"+(run.seconds?" · "+run.seconds+" s":""):"Live run";
  $("reviewNote").hidden=!recorded;
  $("filter").value="all";
  const priority={high:0,medium:1,low:2};
  const ordered=run.findings.slice().sort((a,b)=>(priority[a.props.severity]??3)-(priority[b.props.severity]??3));
  const checks=recorded ? audit?.findings : null;
  const cards=ordered.map(f=>findingEl(f,checks?.[f.sid]));
  $("findings").replaceChildren(...cards);
  function openFinding(card) {
    $("filter").value="all";
    filterFindings();
    selectPanel("results");
    card.querySelector("details").open=true;
    card.querySelector("summary").focus({preventScroll:true});
    card.scrollIntoView({block:"start",behavior:preferredMotion()?"smooth":"instant"});
  }
  if(ordered.length) {
    ethyleneMap=!!(recorded && key==="ethylene" && data);
    siteMap=ethyleneMap || !!(recorded && impacts?.[key]?.length);
    if(ethyleneMap) setupMap(data);
    else if(siteMap) shipmentMap(key,impacts[key]);
    else liveImpact(ordered,cards,openFinding);
    showEvidenceGraph(ordered,cards,openFinding);
    switchGraph(graphMode);
  } else noFindings(run);
  if(recorded) {
    const note=$("reviewNote");
    note.textContent="Reviewer verdicts come from the original recording.";
    if(ordered.every(f=>checks?.[f.sid])) {
      const count=cards.filter(c=>c.classList.contains("gap")).length;
      note.append(" The stricter check verified the citations on "+(cards.length-count)+" of "+cards.length+" findings. ");
      if(cards.some(c=>c.dataset.strict==="fixed")) note.append("The export-control finding failed the strict re-run because its query left out the CWC columns; with them added by the team it is supported. ");
      if(count) {
        const show=mk("button","textBtn","Show evidence gaps ("+count+")");
        show.onclick=()=>{ $("filter").value="gap"; filterFindings(); };
        note.append(show);
      }
    }
  }
  $("total").textContent=ordered.length;
  $("unknown").textContent=run.not_confirmed?.length||0;
  $("unconfirmed").replaceChildren(...(run.not_confirmed||[]).map(q=>mk("li",null,q)));
  if(!run.not_confirmed?.length) $("unconfirmed").append(mk("li",null,"No unconfirmed items listed."));
  $("log").replaceChildren(mk("li",null,run.incident));
  for (const f of run.findings) $("log").append(mk("li",null,(f.props.kind||"Finding").replaceAll("_"," ")+" · "+f.record));
  for (const note of run.log||[]) $("log").append(mk("li",null,note));
  showTrail(run,recorded);
  filterFindings();
  selectPanel("results");
}
function updateTour(key, run=null) {
  const tour=document.querySelector(".tour");
  const custom=!key;
  const prompt=promptText();
  const stored=!custom || customTour.save(prompt,run);
  const url=new URL(location.href);
  const incident=key||"custom";
  if(url.searchParams.get("incident")!==incident && (custom || url.searchParams.has("incident"))) {
    url.searchParams.set("incident",incident);
    window.history.replaceState(null,"",url);
  }
  tour.href="plant.html?incident="+incident;
  const west=key==="vacuum" || (custom && /westhaven|vacuum|c-?425/i.test(prompt));
  const img=tour.querySelector("img");
  const preview="plant-"+(west?"vacuum":key && key!=="ethylene" ? key : "preview")+".jpg";
  if(img.getAttribute("src")!==preview) img.src=preview;
  img.alt="Illustrative plant model";
  tour.querySelector("h2").textContent=key ? "Explore plant tours" :
    run?.findings.length && !customTour.needsDetails(run) ? "Tour your findings" : "Custom 3D tour";
  tour.querySelector("small").textContent=key ? names[key]+" · "+(west?"Westhaven":"Teesmouth") :
    !stored ? "Tab storage unavailable. Enable it to open this question." :
    run ? customTour.needsDetails(run) ? "Review the question in 3D" : run.findings.length+" live findings · Illustrative layout" :
    prompt ? "Preview stations from your question" : "Write a question on the map";
  if (!stored) tour.removeAttribute("href");
}

function showLive(run,key) {
  if(!key) updateTour(null,run);
  if (customTour.needsDetails(run)) {
    noFindings(run);
    const box=$("report");
    box.replaceChildren(mk("h2",null,"Confirm the incident"),mk("p",null,run.answer));
    for(const reason of run.not_confirmed||[]) box.append(mk("p","caution",reason));
    const edit=mk("button","btn","Edit prompt");
    edit.onclick=()=>$("incPrompt").focus();
    box.append(edit);
    setStatus("Check the incident details before tracing again.");
    return;
  }
  renderRun(run,key,false);
  setStatus("Live run finished · "+run.findings.length+" findings");
}

function resetDraft(restored=null) {
  const key=exampleKey(), map=key==="ethylene" && data;
  controls();
  setStatus();
  $("incTitle").textContent=titles[key]||"New investigation";
  if(!restored || key) updateTour(key);
  $("report").hidden=!!map;
  $("incSub").replaceChildren();
  if(map) {
    $("incSub").append(icon("pin"),data.source[0].name,icon("calendar"),data.date);
  } else {
    $("incSub").textContent=key?"Saved investigation · Norvane Chemicals":"Custom incident · Norvane Chemicals";
  }
  if(key) {
    renderRun(examples[key],key,true);
  } else {
    $("jump").hidden=$("review").hidden=true;
    $("findings").replaceChildren();
    $("trail").hidden=true;
    if(restored) return showLive(restored,null);
    draftGraphs(promptText());
    $("report").replaceChildren(mk("h2",null,"What should we investigate?"),
      mk("p",null,"Describe the incident, then choose Run live. Include a location, an approximate date and what you need to know."),
      mk("p","question","For example, which customers received off-spec material from Westhaven in August 2026?"),
      mk("small",null,"Choose any saved example to explore results without a live connection."));
  }
}

async function startRun(replay) {
  const key=exampleKey(), prompt=promptText();
  if(busy||!prompt||(replay&&!key)) return;
  busy=true;
  controls();
  try {
    if(replay) {
      if (key==="ethylene" && data) $("report").hidden=true;
      renderRun(examples[key],key,true);
      const cards=[...$("findings").children];
      showCurrentGraph();
      for(let i=0;i<cards.length;i++) {
        if(preferredMotion()) {
          cards[i].animate([{opacity:.05,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:250,delay:i*160,fill:"backwards"});
        }
      }
      setStatus("Recorded run · "+names[key]+" · "+cards.length+" findings");
    } else {
      $("jump").hidden=$("review").hidden=true;
      $("report").hidden=false;
      if(!key) updateTour(null);
      draftGraphs(prompt,"Waiting for the live investigation to return evidence.");
      $("report").replaceChildren(mk("h2",null,"Tracing the incident…"),mk("p",null,prompt));
      setStatus("Reading the graph. This can take several minutes.");
      const run=await getJSON("/run",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt})});
      if(!customTour.matches(run,prompt)) throw new Error("invalid");
      showLive(run,key);
      if(customTour.needsDetails(run)) $("report").scrollIntoView({block:"nearest"});
      else showCurrentGraph();
    }
  } catch(err) {
    draftGraphs(prompt,"No live evidence was returned. Try the question again or choose a saved run.");
    const messages={"405":"This hosted demo plays saved runs only. Live runs need the local server, TuringDB and model access.","429":"Model usage limit reached.","409":"Another trace is running. Try again shortly.",invalid:"The server returned no matching result."};
    $("report").hidden=false;
    $("report").replaceChildren(mk("h2",null,"No live result"),mk("p",null,"Your question is still in the editor. Try again or choose a recorded example."));
    setStatus((messages[err.message]||"Live run unavailable. Check the local graph and model access.")+(key?" You can still play the saved run.":" Your prompt is still here."),true);
  } finally {
    busy=false;
    controls();
  }
}
$("incPrompt").oninput=()=>resetDraft();
$("clear").onclick=()=>{$("incPrompt").value="";resetDraft();$("incPrompt").focus();};
$("promptForm").onsubmit=e=>{e.preventDefault();startRun(false);};
$("bReplay").onclick=()=>startRun(true);
async function load() {
  const read=path=>getJSON(path).catch(()=>null);
  const [graph,primary,other,trail,checks,paths]=await Promise.all(
    ["data.json","recorded-run.json","examples.json","trail.json","citation-checks.json","impacts.json"].map(read));
  audit=checks;
  data=graph?.incidents?.[0];
  impacts=paths;
  if(primary && (!data || primary.incident===data.prompt)) examples.ethylene=primary;
  if(other) Object.assign(examples,other);
  archive=trail?.commits||[];
  for(const [key,name] of Object.entries(names)) {
    if(!examples[key]) continue;
    const b=mk("button","example",name);
    b.type="button";
    b.dataset.key=key;
    b.onclick=()=>{
      $("incPrompt").value=examples[key].incident;
      const url=new URL(location.href);
      url.searchParams.set("incident",key);
      window.history.replaceState(null,"",url);
      resetDraft();
    };
    $("examples").append(b);
  }
  $("incPrompt").disabled=false;
  const requested=new URLSearchParams(location.search).get("incident");
  const custom=requested==="custom" ? customTour.read() : null;
  $("incPrompt").value=custom ? custom.prompt :
    (Object.hasOwn(examples,requested)?examples[requested]:Object.values(examples)[0])?.incident||"";
  resetDraft(custom?.run || null);
  if(!primary || !data || !other || !impacts) setStatus("Some recorded data could not load. Refresh to try again.",true);
}
load().catch(()=>setStatus("Unable to open the investigation. Refresh to try again.",true));
