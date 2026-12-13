// Run only in the owner's workspace. Secret input is never written to the project.
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {createCipheriv,randomBytes} from 'node:crypto';
const source=process.argv[2];
if(!source || !fs.existsSync(path.join(source,'index.html')))throw Error('Provide the private lessons directory');
const {key,keyName}=JSON.parse(fs.readFileSync(0,'utf8'));
if(!/^[0-9a-f]{64}$/.test(key)||!/^MANLAB_LIBRARY_V[0-9]+$/.test(keyName))throw Error('Invalid sealing parameters');
const keyBytes=Buffer.from(key,'hex');
const files=fs.readdirSync(source,{recursive:true}).sort().filter(n=>fs.statSync(path.join(source,n)).isFile());
const html=new Set(files.filter(f=>f.startsWith('hoc/')&&f.endsWith('.html')));
const counts=new Map();
for(const f of html){
 const lines=fs.readFileSync(path.join(source,f),'utf8').split('\n');
 for(const line of lines)if(line.length>=40)counts.set(line,(counts.get(line)||0)+1);
}
const dict=[...counts.keys()].filter(l=>counts.get(l)>1);
const lookup=new Map(dict.map((l,i)=>[l,'\0'+i.toString(36)]));
function seal(id,bytes){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',keyBytes,iv);
 cipher.setAAD(Buffer.from(id));
 const data=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
 const size=Buffer.alloc(4);
 size.writeUInt32BE(data.length);
 return Buffer.concat([size,data]);
}
const pack=bytes=>gzipSync(bytes,{level:9});
const types={'.txt':'text/plain','.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.mp4':'video/mp4','.jpg':'image/jpeg','.woff2':'font/woff2'};
const manifest={},records=[];
for(const f of files){
 const ext=path.extname(f),id='/'+f;
 if(!types[ext]||f.split('/').some(part=>part.startsWith('.')))throw Error('Unexpected material: '+f);
 let bytes=fs.readFileSync(path.join(source,f));
 let mode=0;
 if(html.has(f)){
  const text=bytes.toString('utf8');
  if(text.includes('\0'))throw Error('Unsupported null character');
  bytes=Buffer.from(text.split('\n').map(l=>lookup.get(l)??l).join('\n'));
  mode=2;
 }else if(['.css','.js','.html','.txt','.svg'].includes(ext))mode=1;
 manifest[id]=[mode,types[ext],records.length+2];
 records.push(seal(id,mode?pack(bytes):bytes));
}
const bundle=Buffer.concat([seal('manifest',pack(Buffer.from(JSON.stringify(manifest)))),
 seal('dictionary',pack(Buffer.from(dict.join('\n')))),...records]);
fs.mkdirSync('library',{recursive:true});
fs.writeFileSync('library/content.bin',bundle);
fs.writeFileSync('library/key-name.txt',keyName+'\n');
console.log(html.size,'reader pages,',files.length,'files sealed');
