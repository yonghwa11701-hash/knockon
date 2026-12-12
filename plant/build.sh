#!/bin/sh
# Keep the bundled engine intact. Set FACTORY_SKILL to rebuild it from source.
set -eu
cd "$(dirname "$0")"
if [ -n "${FACTORY_SKILL:-}" ]; then
  node "$FACTORY_SKILL/scripts/build.mjs" spec.js index.html
fi
node <<'JS'
const fs = require('node:fs')
const page=fs.readFileSync('index.html','utf8')
const marker='<!-- Knock-on tours -->'
const old=page.lastIndexOf('<script>\n// Teesmouth derivatives plant')
const index=page.includes(marker)?page.lastIndexOf(marker):old
if(index<0) throw new Error('Could not locate the plant specification in the engine bundle')
const scripts=['../web/custom-tour.js','scenarios.js','mobile.js','spec.js','overlay.js'].map(name=>'<script>\n'+fs.readFileSync(name,'utf8')+'\n</script>')
const result=page.slice(0,index)
  .replace(/<meta name="description" content="[^"]*">/,'<meta name="description" content="Follow five recorded incidents through illustrative 3D layouts of Teesmouth and Westhaven.">')
  .replace(/<title>.*?<\/title>/,'<title>Knock-on · Plant tours</title>')+
  marker+'\n'+scripts.join('\n')+'\n</body>\n</html>\n'
for (const path of ['index.html','../web/plant.html']) fs.writeFileSync(path,result)
JS
