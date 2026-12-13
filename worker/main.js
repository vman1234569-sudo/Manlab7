// Private learning materials are served by this module only, never as static assets.
// Keep account identities and password verifiers in the same server-only secret.
function learnerAccounts(env){
 const accounts=JSON.parse(env.MANLAB_VERIFIERS);
 const names=Object.keys(accounts);
 if(Array.isArray(accounts)||names.length!==3||!names.every(name=>
   /^[a-z0-9_][a-z0-9_.-]{0,59}$/.test(name)&&
   typeof accounts[name]?.salt==='string'&&accounts[name].salt.length>=16&&
   /^[a-f0-9]{64}$/.test(accounts[name].digest)
 ))throw Error('Invalid learner configuration');
 return accounts;
}
const publicFiles=new Set(['/login.js','/login.css','/assets/mark.svg','/assets/gear.webp','/assets/blueprint.svg','/assets/fonts.css']);
const cookieName='manlab7_session',lifetime=43200;
const encoder=new TextEncoder(), decoder=new TextDecoder();
// Design access is governed by the original Sites project. A web request can
// never grant edit privileges, even when it claims to come from ChatGPT.
const crawler=/(?:^|[^a-z0-9])(?:GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-Web|Claude-User|Claude-SearchBot|anthropic-ai|CCBot|Bytespider|PerplexityBot|Perplexity-User|Google-Extended|GoogleOther|Applebot-Extended|Amazonbot|cohere-ai|cohere-training-data-crawler|meta-externalagent|meta-externalfetcher|FacebookBot|YouBot|Diffbot|ImagesiftBot|omgili(?:bot)?|AI2Bot|Ai2Bot-Dolma|MistralAI-User|DuckAssistBot|PetalBot|Kangaroo Bot|Timpibot|Webzio-Extended|Google-CloudVertexBot)(?:[^a-z0-9]|$)/i;
const robots='User-agent: *\nDisallow: /\n';
let cachedLibrary;
function binary(b64){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(b64);
  const bin=atob(b64),data=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)data[i]=bin.charCodeAt(i);
  return data;
}
async function inflate(bytes){
 const stream=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
 return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unseal(key,id,index){
 const data=binary(sealed[index]);
 const clear=await crypto.subtle.decrypt({
  name:'AES-GCM',iv:data.subarray(0,12),additionalData:encoder.encode(id)
 },key,data.subarray(12));
 return new Uint8Array(clear);
}
async function openLibrary(secret){
 const keyBytes=Uint8Array.from(secret.match(/../g),x=>parseInt(x,16));
 const key=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['decrypt']);
 const unpack=async(id,index)=>decoder.decode(await inflate(await unseal(key,id,index)));
 const files=JSON.parse(await unpack('manifest',0));
 let common;
 async function read(name){
  const [mode,,index]=files[name];
  const content=await unseal(key,name,index);
  if(mode===0)return content;
  const bytes=await inflate(content);
  if(mode===1)return bytes;
  if(!common)common=(await unpack('dictionary',1)).split('\n');
  return encoder.encode(decoder.decode(bytes).replace(/^\x00([0-9a-z]+)$/gm,(_,i)=>common[parseInt(i,36)]));
 }
 return {files,read};
}
async function library(env){
 const secret=env[keyName];
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))return null;
 if(cachedLibrary?.secret!==secret){
  const book=await openLibrary(secret);
  cachedLibrary={secret,book};
 }
 return cachedLibrary.book;
}
function response(status,body='',type='text/plain;charset=utf-8',headers={}){
 return new Response(body,{status,headers:{
  'Content-Type':type,'Cache-Control':'private, no-store, max-age=0',
  'Vary':'Cookie, User-Agent','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive, nosnippet, noimageindex',
  'Referrer-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; connect-src 'self' data: blob:",
  ...headers
 }});
}
const json=(status,data,headers)=>response(status,JSON.stringify(data),'application/json;charset=utf-8',headers);
const hex=buffer=>Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async text=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)));
const now=()=>Math.floor(Date.now()/1000);
function token(req){
 const part=(req.headers.get('cookie')||'').match(/(?:^|;\s*)manlab7_session=([a-f0-9]{64})(?:;|$)/);
 return part?.[1]||'';
}
function cookie(value){
 return {'Set-Cookie':cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(value?lifetime:0)};
}
async function learner(req,env){
 const key=token(req);
 if(!key)return null;
 const r=await env.DB.prepare('SELECT username FROM ml_sessions WHERE token=? AND expires>?').bind(await hash(key),now()).first();
 return r&&Object.hasOwn(learnerAccounts(env),r.username)?r.username:null;
}
async function post(path,req,env){
 if(req.headers.get('X-ManLab7')!=='1'||!req.headers.get('content-type')?.startsWith('application/json'))return json(403,{error:'forbidden'});
 const site=req.headers.get('Sec-Fetch-Site'),origin=req.headers.get('Origin');
 if((site&&site!=='same-origin'&&site!=='none')||(origin&&origin!==new URL(req.url).origin))return json(403,{error:'forbidden'});
 const db=env.DB;
 const remove=db.prepare('DELETE FROM ml_sessions WHERE token=? OR expires<=?').bind(await hash(token(req)),now());
 if(path==='/api/logout'){
  await remove.run();
  return json(200,{ok:true},cookie(''));
 }
 if(path!=='/api/login')return response(404);
 if(Number(req.headers.get('content-length'))>2048)return json(400,{error:'invalid'});
 const data=await req.json().catch(()=>null);
 if(typeof data?.username!=='string'||typeof data.password!=='string'||data.username.length>60||data.password.length>256)return json(400,{error:'invalid'});
 const secrets=learnerAccounts(env);
 const name=data.username.trim().toLowerCase(),known=Object.hasOwn(secrets,name);
 const key=await hash((req.headers.get('CF-Connecting-IP')||'shared')+':'+(known?name:'unknown'));
 const stamp=now();
 const attempts=await db.prepare('INSERT INTO ml_attempts(key,attempts,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END,expires=CASE WHEN expires<=? THEN ? ELSE expires END RETURNING attempts').bind(key,stamp+60,stamp,stamp,stamp+60).first();
 if(attempts.attempts>8)return json(429,{error:'slowdown'},{'Retry-After':'60'});
 const item=secrets[known?name:Object.keys(secrets)[0]];
 const pw=await crypto.subtle.importKey('raw',encoder.encode(data.password),'PBKDF2',false,['deriveBits']);
 const digest=hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(item.salt),iterations:100000,hash:'SHA-256'},pw,256));
 let delta=digest.length^item.digest.length;
 for(let i=0;i<digest.length;i++)delta|=digest.charCodeAt(i)^item.digest.charCodeAt(i);
 if(delta||!known)return json(401,{error:'invalid'});
 const fresh=hex(crypto.getRandomValues(new Uint8Array(32)));
 await db.batch([remove,db.prepare('DELETE FROM ml_attempts WHERE key=? OR expires<=?').bind(key,stamp),db.prepare('INSERT INTO ml_sessions(token,username,expires) VALUES(?,?,?)').bind(await hash(fresh),name,stamp+lifetime)]);
 return json(200,{ok:true},cookie(fresh));
}
// Atomically admit a new lesson within both rolling windows. This also
// works across different sessions or network addresses for the same learner.
// A refresh of a recent page never uses another slot. The key space is
// bounded by the number of accounts and real HTML paths in the manifest.
const admitLesson=`INSERT INTO ml_recent_lessons(username,lesson,opened)
 SELECT ?1,?2,?3
 WHERE EXISTS(SELECT 1 FROM ml_recent_lessons WHERE username=?1 AND lesson=?2 AND opened>?3-900)
 OR ((SELECT COUNT(*) FROM ml_recent_lessons WHERE username=?1 AND opened>?3-60)<15
 AND (SELECT COUNT(*) FROM ml_recent_lessons WHERE username=?1 AND opened>?3-900)<50)
 ON CONFLICT(username,lesson) DO UPDATE SET opened=excluded.opened WHERE opened<=?3-900
 RETURNING opened`;
const nextSlot=`SELECT
 EXISTS(SELECT 1 FROM ml_recent_lessons WHERE username=?1 AND lesson=?2 AND opened>?3-900) AS recent,
 MAX(0,
 COALESCE((SELECT opened+60-?3 FROM ml_recent_lessons WHERE username=?1 ORDER BY opened DESC LIMIT 1 OFFSET 14),0),
 COALESCE((SELECT opened+900-?3 FROM ml_recent_lessons WHERE username=?1 ORDER BY opened DESC LIMIT 1 OFFSET 49),0)) AS wait`;
async function limitLessons(db,user,path){
 const stamp=now(),lesson=await hash(path);
 const row=await db.prepare(admitLesson).bind(user,lesson,stamp).first();
 if(row)return null;
 const result=await db.prepare(nextSlot).bind(user,lesson,stamp).first();
 if(result.recent)return null;
 const seconds=Math.max(1,result.wait);
 const time=seconds>=120?Math.ceil(seconds/60)+' phút':seconds+' giây';
 const html=`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Tạm dừng mở bài mới · ManLab7</title>
 <style>body{font:16px/1.65 system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:1.5rem;color:#142442}h1{font-size:1.45rem}a{color:#144ec4;font-weight:650}@media(prefers-color-scheme:dark){body{background:#101827;color:#edf4ff}a{color:#93baff}}</style>
 <h1>Bạn đang mở nhiều bài liên tiếp</h1><p>Hãy thử lại sau ${time}. Trong lúc chờ, bạn vẫn có thể xem lại những bài vừa mở.</p><a href="">Thử lại</a></html>`;
 return response(429,html,'text/html;charset=utf-8',{'Retry-After':String(seconds)});
}
async function handle(req,env){
 let path;
 try{path=decodeURIComponent(new URL(req.url).pathname)}catch{return response(400)}
 if(path==='/robots.txt'&&(req.method==='GET'||req.method==='HEAD'))return response(200,robots);
 if(crawler.test(req.headers.get('User-Agent')||''))return response(403,'Không cho phép thu thập dữ liệu tự động.');
 if(path==='/ManLab7.zip')return response(404);
 if(req.method==='POST')return post(path,req,env);
 if(req.method!=='GET'&&req.method!=='HEAD')return response(405);
 if(path==='/favicon.ico')path='/assets/mark.svg';
 const open=publicFiles.has(path)||/^\/assets\/[\w-]+\.woff2$/.test(path);
 const name=open?null:await learner(req,env);
 if(path==='/api/session')return json(name?200:401,{username:name});
 const book=await library(env);
 if(!book)return response(503,'Thư viện tạm thời chưa sẵn sàng.');
 const {files,read}=book;
 if(path==='/'||path==='/index.html'||path==='/login.html'){
  const html=decoder.decode(await read(name?'/index.html':'/login.html')).replace('{{account}}',name||'');
  return response(200,html,'text/html;charset=utf-8');
 }
 if(!name&&!open){
  const direct=path.match(/^\/hoc\/([a-z0-9-]+)\/(?:([a-z0-9-]+)\.html)?$/);
  if(direct){
   const dest=direct[2]&&direct[2]!=='index'?'hoc/'+direct[1]+'/'+direct[2]:'mon/'+direct[1];
   return response(303,'','text/plain',{Location:'/#'+dest});
  }
  return response(401,'Bạn cần đăng nhập.');
 }
 if(path==='/api/videos'||/^\/api\/videos\/[\w-]{11}$/.test(path))return bmLibrary(env.DB,path);
 if(path.endsWith('/'))path+='index.html';
 if(!Object.hasOwn(files,path)||!path.startsWith('/'))return response(404);
 const type=files[path][1];
 if(type==='text/html'&&path.startsWith('/hoc/')){
  const limit=await limitLessons(env.DB,name,path);
  if(limit)return limit;
 }
 const data=await read(path);
 if(type==='video/mp4'){
  const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.get('Range')||'');
  if(match){
   const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),data.length-1):data.length-1;
   if(start>end)return response(416);
   return response(206,data.slice(start,end+1),type,{'Content-Range':'bytes '+start+'-'+end+'/'+data.length,'Accept-Ranges':'bytes'})
  }
 }
 return response(200,data,type+(type.startsWith('text/')?';charset=utf-8':''));
}
export default {async fetch(req,env){
 let res;
 try{res=await handle(req,env)}
 catch(error){
  console.error('ManLab7 request failed',error?.name);
  res=response(503,'Thư viện tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',undefined,{'Retry-After':'30'});
 }
 return req.method==='HEAD'?new Response(null,{status:res.status,headers:res.headers}):res;
}};
