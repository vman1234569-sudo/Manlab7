import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
const keyName=fs.readFileSync('library/key-name.txt','utf8').trim();
if(!/^MANLAB_LIBRARY_V[0-9]+$/.test(keyName))throw Error('Invalid key name');
const bundle=fs.readFileSync('library/content.bin');
const sealed=[];
for(let pos=0;pos<bundle.length;){
 const length=bundle.readUInt32BE(pos);
 pos+=4;
 if(length<28||pos+length>bundle.length)throw Error('Truncated content');
 sealed.push(bundle.subarray(pos,pos+length).toString('base64'));
 pos+=length;
}
const module='const keyName='+JSON.stringify(keyName)+';\nconst sealed='+JSON.stringify(sealed)+';\n'+fs.readFileSync('worker/channel.js','utf8')+'\n'+fs.readFileSync('worker/main.js','utf8');
fs.mkdirSync('dist/server',{recursive:true});
fs.mkdirSync('dist/.openai',{recursive:true});
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
fs.cpSync('drizzle','dist/drizzle',{recursive:true});
fs.writeFileSync('dist/server/index.js',module);
console.log(sealed.length-2,'sealed files,',Buffer.byteLength(module),'bytes, gzip',gzipSync(module).length);
