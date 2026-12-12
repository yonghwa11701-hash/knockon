// Shared by the dashboard and the standalone plant bundle. Keep the latest
// question and its exact response in this tab, out of URLs and server logs.
const customTour = (() => {
  const key = 'knockon.custom.v1'
  function save(prompt, run = null) {
    try {
      if (prompt) sessionStorage.setItem(key, JSON.stringify({prompt, run}))
      else sessionStorage.removeItem(key)
      return true
    } catch {
      try { sessionStorage.removeItem(key) } catch {}
      return false
    }
  }
  function matches(run, prompt) {
    return run?.incident === prompt && Array.isArray(run.findings) && !run.raw_error &&
      run.findings.every(f => typeof f?.props?.summary === 'string') &&
      (run.findings.length > 0 || Boolean(run.answer))
  }
  function read() {
    try {
      const {prompt, run} = JSON.parse(sessionStorage.getItem(key) || '{}')
      if (typeof prompt === 'string' && prompt.trim()) {
        return {prompt, run: matches(run, prompt) ? run : null}
      }
    } catch {}
    return {prompt:'', run:null}
  }
  function needsDetails(run) {
    return run.needs_clarification || (!run.findings.length && run.not_confirmed?.length)
  }

  // These labels position the camera. They never determine impact or counts.
  const stops = [
    ['recv', 'Ethylene receipt', /\b(?:ethylene(?! oxide)|halvard|rafnes|acetylene)\b/i],
    ['palm', 'Palm alcohol receipt', /\b(?:palm|dumai|plantations?|deforestation|eudr)\b/i],
    ['compressor', 'Compressor K-210', /\b(?:compressors?|k-?210)\b/i],
    ['eorx', 'Ethylene oxide unit', /\b(?:ethylene oxide|eo)\b/i],
    ['dry', 'Drying column', /\b(?:vacuum|drying column|c-?425)\b/i],
    ['gly', 'Glycol unit', /\b(?:glycols?|[mdt]eg(?:ag|fg|tg)?)\b/i],
    ['eta', 'Ethanolamines unit', /\b(?:(?:tri|di|mono)?ethanolamines?|[mdt]ea|schedule 3)\b/i],
    ['etx', 'Ethoxylation unit', /\b(?:ethoxylat\w*|ae[37]|surfactants?)\b/i],
    ['lab', 'Quality lab', /\b(?:qc|lab|tests?|quality|off.spec|concession|release)\b/i],
    ['load', 'Shipping', /\b(?:customers?|shipments?|shipped|deliver\w*|exports?|orders?|dl-\d+)\b/i]
  ]
  const match = text => stops.filter(([, , pattern]) => pattern.test(text))
  function build({prompt, run}) {
    const clarify = run && needsDetails(run)
    const findings = run && !clarify ? run.findings : []
    const context = run ? findings.map(f => f.props.summary + ' ' + f.record).join(' ') : prompt
    const west = /\bwesthaven\b|\bwh-|plant:wh\b/i.test(context)
    const east = /\bteesmouth\b|\btm-|plant:tm\b/i.test(context)
    const plant = west === east ? 'Plant overview' : west ? 'Westhaven' : 'Teesmouth'
    const steps = run ? findings.map(f => {
      const kind = (f.props.kind || 'finding').replaceAll('_',' ')
      const station = match(kind)[0] || match(f.props.summary)[0] || match(f.record)[0]
      return [station?.[0] || null, '', station?.[1] || 'Plant overview', kind + ' · ' + f.props.summary]
    }) : match(prompt).map(([id, name]) =>
      [id, '', name, 'Preview based on words in your question. Run live on the dashboard to investigate.'])
    const description = clarify ? run.answer : run ? (steps.length ?
      'Walk through your live findings. Camera positions are illustrative. Review the evidence on the dashboard.' :
      run.answer || 'No findings returned.') : !prompt ?
      'Enter a question to preview matching stations, or run it from the dashboard.' :
      steps.length ? 'Preview based on your question. Run live on the dashboard to check the actual impact.' :
      'No station matched the question. Explore the overview or run live on the dashboard.'
    return {
      title:'Custom prompt', plant, question:prompt, steps, description,
      date: clarify ? 'Needs clarification' : run ? 'Live result' : 'Prompt preview',
      result:['', run ? 'Investigation summary' : 'End of preview', run?.answer || description],
      live: Boolean(run), clarify: Boolean(clarify)
    }
  }
  return {save, read, build, needsDetails, matches}
})()
