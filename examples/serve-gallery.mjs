import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const safePrefixes=['dist/','node_modules/three/build/','node_modules/three/examples/jsm/'];
const allowed=new Set(['examples/material-gallery.html','examples/material-gallery.js','examples/building-playground.html','examples/building-playground.js','examples/material-palette.js','examples/opening-batch.js','examples/window-counts.js','examples/playground.css','examples/third-party-notices.txt']);
const types={'.txt':'text/plain; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8'};
const port=Number(process.env.YTRA_GALLERY_PORT??4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw new RangeError('Invalid gallery port');
createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'){res.writeHead(405).end();return}
  const raw=decodeURIComponent(new URL(req.url??'/', 'http://localhost').pathname).replace(/^\/+/, '');
  if(raw==='healthz'){res.writeHead(200,{'Content-Type':'text/plain'}).end('ok');return}
  const path=!raw||raw==='playground'||raw==='playground/'?'examples/building-playground.html':raw==='materials'||raw==='materials/'?'examples/material-gallery.html':raw==='third-party-notices.txt'?'examples/third-party-notices.txt':raw;
  const filename=resolve(root,path);
  if(!filename.startsWith(resolve(root)+sep)||(!allowed.has(path)&&!safePrefixes.some(prefix=>path.startsWith(prefix)))||!types[extname(filename)]||path.split('/').includes('..')){res.writeHead(404).end();return}
  const bytes=await readFile(filename);res.writeHead(200,{'Content-Type':types[extname(filename)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(bytes);
 }catch{res.writeHead(404).end()}
}).listen(port,process.env.YTRA_BIND_HOST??'127.0.0.1',()=>console.log(`Ytra gallery: http://localhost:${port}`));
