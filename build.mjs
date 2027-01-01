import fs from 'node:fs';
const get=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
const script=["'use strict';",get('match.mjs').replace(/^export /gm,''),get('browser.js'),get('squads.js'),get('poll.js')].join('\n');
fs.mkdirSync(new URL('./docs/',import.meta.url),{recursive:true});
fs.writeFileSync(new URL('docs/index.html',import.meta.url),get('view.template').replace('/* SCRIPT */',()=>script));
