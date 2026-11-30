import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {readStudio} from './garment.js';
for(const f of process.argv.slice(2)){
 const m=await readStudio(Uint8Array.from(fs.readFileSync('public/studio/'+f+'.glb')).buffer);
 const base=path.join(os.tmpdir(),'wf-view-'+f);
 for(const k of ['position','index','uv'])fs.writeFileSync(base+k,Buffer.from(m[k].buffer));
 fs.writeFileSync(base+'.jpg',Buffer.from(await m.image.arrayBuffer()));
}
