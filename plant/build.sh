#!/bin/sh
# Build plant/index.html: the factory skill page for spec.js, with overlay.js inlined before </body>.
# Needs the factory skill (github.com/AirsupHQ/factory-skill, MIT) at $FACTORY_SKILL or ~/.claude/skills/factory.
set -e
cd "$(dirname "$0")"
FS="${FACTORY_SKILL:-$HOME/.claude/skills/factory}"
node "$FS/scripts/build.mjs" spec.js index.html
node -e '
const fs=require("fs");let h=fs.readFileSync("index.html","utf8");
const o=fs.readFileSync("overlay.js","utf8");
const i=h.lastIndexOf("</body>");h=h.slice(0,i)+"<script>\n"+o+"\n</script>\n"+h.slice(i);
fs.writeFileSync("index.html",h);console.log("overlay inlined,",Math.round(h.length/1024),"KB")'
