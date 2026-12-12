// Condensed from web/recorded-run.json and web/examples.json. Counts describe
// historical findings for a fictional company, never the animated simulation.
const tours = {
  ethylene: {
    title: 'Ethylene contamination', plant: 'Teesmouth', date: 'May 2026',
    question: 'Where did the contaminated ethylene go?',
    description: 'Trace the supplier upset from incoming material to customer shipments.',
    steps: [
      ['recv', '7', 'contaminated ethylene receipts', 'The supplier reported a converter upset at the Halvard Rafnes cracker.'],
      ['eorx', '18', 'ethylene oxide lots', 'Teesmouth used the affected feed between 6 and 25 May.'],
      ['gly', '17', 'glycol lots', 'The affected grades include fibre and antifreeze grades.'],
      ['eta', '19', 'ethanolamine lots', 'The affected grades include MEA 99, DEA 99 and TEA 99.'],
      ['etx', '62', 'ethoxylate lots', 'The trace also reached AE3 and AE7 surfactants.'],
      ['lab', '20', 'affected lots caught by lab checks', 'Of 22 flagged lots, two fell outside the affected supply chain.'],
      ['load', '226', 'shipments', 'The affected material reached 157 customer sites in 20 countries.']
    ],
    result: ['116', 'affected lots', 'Lab checks alone missed 96 of these lots. Review the evidence before deciding what to recall.']
  },
  vacuum: {
    title:'Vacuum loss', plant:'Westhaven', date:'August 2026',
    question:'What left Westhaven after the vacuum loss?',
    description:'Follow the drying column alarm through quality checks to an open complaint.',
    steps:[
      ['dry','C-425','drying column alarm','The vacuum alarm ran from 10 to 11 August. The maintenance record identifies a pump seal leak.'],
      ['gly','3','affected glycol lots','The alarm was linked to one lot each of TEG, DEG and MEG.'],
      ['lab','3','failed water tests','All three lots were released under concession. Two other fibre-grade lots passed.'],
      ['load','26','shipments','The three lots reached 23 customers at 24 sites across 15 countries.']
    ],
    result:['3','affected lots','Tessaro Fibres reported excess water in delivery DL-810749. Complaint CP-2601 remains open in the recording.']
  },
  eudr: {
    title:'EU sourcing', plant:'Teesmouth', date:'2025–2026',
    question:'Which EU shipments lack sourcing evidence?',
    description:'Trace the palm-derived feedstock and see how the choice of cutoff date affects the count.',
    steps:[
      ['palm','4','plantations missing geolocation','The supplier chain for the Dumai plant leads to four high-risk plantations via the Pelalawan mill.'],
      ['etx','548','lots under the shipment-date reading','The recording traces palm alcohol into AE3 and AE7 surfactants. It uses 30 December 2025 as a shipment cutoff.'],
      ['load','919','shipments under that reading','The wider set of lots reached 164 sites in 13 EU countries.']
    ],
    result:['427','lots under the receipt-date reading','The answer key uses raw material receipt dates. This excludes 121 lots included by the recording. Confirm which cutoff applies.']
  },
  exports: {
    title:'Export checks', plant:'Teesmouth', date:'2026',
    question:'Which exports left with certificates pending?',
    description:'Follow TEA-99 from the ethanolamines unit to export declarations and open tasks.',
    steps:[
      ['eta','767','TEA-99 shipments checked','The recorded run found an export declaration for each shipment.'],
      ['lab','5','released TEA-99 lots','The five shipments under review carried released lots. Product release and export clearance are separate checks.'],
      ['load','5','pending end-user certificates','Shipments went to three sites of Marisco Chemie Distribution in Turkey, Switzerland and Denmark.']
    ],
    result:['5','shipments for review','Five certificate tasks and the high-severity audit finding F-2026-051 remained open in the recording.']
  },
  outage: {
    title:'Outage costs', plant:'Teesmouth', date:'September 2026',
    question:'What did the compressor outage cost?',
    description:'Connect deferred inspections on K-210 to delayed orders and delivery penalties.',
    steps:[
      ['compressor','3','deferred inspections','The June, July and August thrust-bearing inspections on K-210 were deferred.'],
      ['eorx','14 Sep','compressor trip','Alarm AL-TM-260914-02 at the ethylene oxide unit links the trip to an overdue maintenance work order.'],
      ['load','51','delayed sales orders','These orders came from 19 customers. Of 65 related shipments, 54 were marked late.']
    ],
    result:['€575,000','on-time delivery penalties','The recorded run found six open complaints linked to the alarm. This amount covers the order penalties only.']
  }
}
const tourParams = new URLSearchParams(location.search)
const requestedTour = tourParams.get('incident')
const isCustom = requestedTour === 'custom'
const tourKey = isCustom || Object.prototype.hasOwnProperty.call(tours,requestedTour) ? requestedTour : 'ethylene'
const tour = isCustom ? customTour.build(customTour.read()) : tours[tourKey]
