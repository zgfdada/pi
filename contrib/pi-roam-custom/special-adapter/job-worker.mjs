import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createAdapter} from './adapter.mjs';
import {workerMain} from './jobs.mjs';
const project=path.dirname(fileURLToPath(import.meta.url)),[root,id,base]=process.argv.slice(2);
if(path.resolve(root??'')!==path.join(project,'jobs')||path.resolve(base??'')!==project)process.exit(2);
try{await workerMain(root,id,createAdapter({base:project}))}catch{process.exitCode=1}
