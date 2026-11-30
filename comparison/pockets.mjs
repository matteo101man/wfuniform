import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fitMesh,readStudio} from '../garment.js';import {profiles} from '../uniform.js';
for(const id of ['MA','MB','FA']){
 const spec=profiles[id],m=fitMesh(await readStudio(Uint8Array.from(fs.readFileSync('public/studio/'+spec.top+'.glb')).buffer),spec.fit);
 const file=path.join(os.tmpdir(),'wf-pocket-'+id);
 for(const attr of ['position','normal','uv','index'])fs.writeFileSync(file+attr,Buffer.from(m[attr].buffer));
 fs.writeFileSync(file+'.jpg',Buffer.from(await m.image.arrayBuffer()));
}
