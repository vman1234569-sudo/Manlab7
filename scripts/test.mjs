import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,pbkdf2Sync} from 'node:crypto';

// No production credentials needed for routine tests. The owner can also pass
// the source directory and a one-time key on stdin to check the real release.
let source=process.argv[2],buildRoot=process.cwd(),params;
if(source){
 params=JSON.parse(fs.readFileSync(0,'utf8'));
}else{
 buildRoot=fs.mkdtempSync(path.join(os.tmpdir(),'manlab-test-'));
 source=path.join(buildRoot,'lessons');
 fs.mkdirSync(path.join(source,'hoc/demo'),{recursive:true});
 fs.writeFileSync(path.join(source,'login.html'),'Public test page');
 fs.writeFileSync(path.join(source,'index.html'),'<html data-account="{{account}}">');
 fs.writeFileSync(path.join(source,'app.js'),'// test');
 fs.writeFileSync(path.join(source,'catalog.js'),'// test');
 for(let i=1;i<=60;i++)fs.writeFileSync(path.join(source,'hoc/demo',i+'.html'),'<title>Page</title>\n'+i+'\n'+'content'.repeat(7));
 params={key:randomBytes(32).toString('hex'),keyName:'MANLAB_LIBRARY_V0'};
 for(const name of ['.openai','drizzle','worker'])fs.cpSync(name,path.join(buildRoot,name),{recursive:true});
 execFileSync(process.execPath,[path.resolve('scripts/seal.mjs'),source],{cwd:buildRoot,input:JSON.stringify(params)});
 execFileSync(process.execPath,[path.resolve('scripts/build.mjs')],{cwd:buildRoot});
}
const {default:worker}=await import(path.join(buildRoot,'dist/server/index.js'));
const db=new DatabaseSync(':memory:');
for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+file,'utf8'));
const DB={
 prepare(sql){
  return {bind(...params){
   return {all:async()=>({results:db.prepare(sql).all(...params)}),first:async()=>db.prepare(sql).get(...params),run:async()=>db.prepare(sql).run(...params)}
  }}
 },
 async batch(stmts){for(const s of stmts)await s.run()}
};
const auth={},credentials={};
for(const id of ['example01','example02','example03']){
 const salt=randomBytes(16).toString('hex'),password=randomBytes(15).toString('hex');
 auth[id]={salt,digest:pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex')};credentials[id]=password;
}
const env={DB,MANLAB_VERIFIERS:JSON.stringify(auth),[params.keyName]:params.key};
let cookie='',stamp=Date.now();
Date.now=()=>stamp;
const check=async(p,status,body,extra={},context=env,method=body?'POST':'GET')=>{
 const req=new Request('https://test.invalid'+p,{method,headers:{'X-ManLab7':'1','Content-Type':'application/json',Cookie:cookie,Origin:'https://test.invalid','Sec-Fetch-Site':'same-origin',...extra},body:body?JSON.stringify(body):undefined});
 const res=await worker.fetch(req,context);
 assert.equal(res.status,status,p+' '+res.status);
 return res;
};
const contents=f=>fs.readFileSync(path.join(source,f));
const names=fs.readdirSync(source,{recursive:true}).filter(n=>fs.statSync(path.join(source,n)).isFile());
const pages=names.filter(f=>/^hoc\/[^/]+\/[^/]+\.html$/.test(f)).map(f=>'/'+f);
assert(pages.length>=51);
const example=pages[0];
const landing=await check('/',200);
assert.equal(await landing.text(),contents('login.html').toString());
assert.match(landing.headers.get('X-Robots-Tag'),/noarchive/);
assert.match(landing.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
assert.equal(await (await check('/robots.txt',200,null,{'User-Agent':'GPTBot/1.0'})).text(),'User-agent: *\nDisallow: /\n');
for(const ua of ['GPTBot/1.0','ChatGPT-User/1.0','OAI-SearchBot','ClaudeBot','Claude-User','PerplexityBot','Google-Extended','Bytespider','CCBot/2.0','Meta-ExternalAgent/1.1']){
 await check('/',403,null,{'User-Agent':'Mozilla/5.0 (compatible; '+ua+';)'});
}
await check('/',503,null,{},{}); // A copy with no platform secret cannot read the library.
const log=console.error;
const failures=[];
try{
 console.error=(...fields)=>failures.push(fields);
 await check('/',503,null,{},{...env,[params.keyName]:randomBytes(32).toString('hex')});
}finally{console.error=log}
assert.deepEqual(failures,[['ManLab7 request failed','OperationError']]);
await check('/',200);
await check(example,303);await check('/app.js',401);await check('/catalog.js',401);
await check('/ManLab7.zip',404);
await check('/api/videos',401);
await check('/videos.js',401);
await check('/api/login',403,{},{Origin:'https://other.invalid'});
await check('/api/login',403,{}, {'Sec-Fetch-Site':'cross-site'});
await check('/api/login',403,{}, {'User-Agent':'GPTBot'});
await check('/api/login',401,{username:'example04',password:'test'});
await check('/api/login',401,{username:'constructor',password:'test'});
await check('/api/login',401,{username:'__proto__',password:'test'});
await check('/api/login',401,{username:'example01',password:'wrong'});
async function login(username){
 const result=await check('/api/login',200,{username,password:credentials[username]});
 const value=result.headers.get('Set-Cookie');
 assert.match(value,/Secure; HttpOnly; SameSite=Lax/);
 return value.split(';')[0];
}
for(const username of Object.keys(credentials)){
 cookie=await login(username);
 assert.equal((await(await check('/api/session',200)).json()).username,username);
 const shell=await(await check('/',200)).text();
 assert.equal(shell,contents('index.html').toString().replace('{{account}}',username));
 assert(!shell.includes('data-archive'));
 assert.doesNotMatch(await(await check('/app.js',200)).text(),/ManLab7\.zip|sourceDownload/);
 await check('/private/accounts.json',404);
 await check('/library/content.bin',404);
 await check('/ManLab7.zip',404);
 await check('/api/edit',404,{});
 await check('/api/logout',403,{}, {Origin:'https://other.invalid'});
 await check(example,403,null,{'User-Agent':'ChatGPT-User/1.0'});
 assert.equal((await check(example,200)).headers.get('Cross-Origin-Resource-Policy'),'same-origin');
 if(username==='example01'){
  await verifyChannel(check,()=>{});
  for(const p of pages.slice(1,15))await check(p,200);
  const denied=await check(pages[15],429);
  assert.equal(denied.headers.get('Retry-After'),'60');
  assert.match(await denied.text(),/mở nhiều bài/);
  await check(example+'?refresh=1',200);
  await check('/catalog.js',200);
  const other=await login('example02');
  await check(pages[15],200,null,{Cookie:other});
  cookie=await login(username);
  await check(pages[15],429);
  stamp+=60_000;
  for(let i=15;i<50;i++){
   if(i%15===0&&i>15)stamp+=60_000;
   await check(pages[i],200);
  }
  const longWait=await check(pages[50],429);
  assert.equal(longWait.headers.get('Retry-After'),'720');
  await check(pages[1],200);
  stamp+=720_000;
  await check(pages[50],200);
  console.log('Two rolling limits, refresh, separate accounts, repeated login and expiry verified.');
  for(const src of names){
   if(['index.html','login.html'].includes(src))continue;
   if(src.endsWith('.html'))stamp+=20_000;
   const response=await check('/'+src,200);
   if(!Buffer.from(await response.arrayBuffer()).equals(contents(src)))throw Error('content mismatch '+src);
   if(src.endsWith('.mp4')){
    const clip=await check('/'+src,206,null,{Range:'bytes=3-48'});
    assert.deepEqual(Buffer.from(await clip.arrayBuffer()),contents(src).subarray(3,49));
   }
  }
  console.log('Verified',names.length,'files including',pages.length,'lesson and overview pages.');
 }
 await check('/api/logout',200,{});await check('/api/session',401);await check(example,303);cookie='';
}
console.log('3 accounts, archive denial, bot rules, cross-origin checks and missing or wrong keys passed.');

async function verifyChannel(check){
 const original=globalThis.fetch;
 const channel='UC'+'x'.repeat(22),id='A1234567890';
 const items=[
  {richItemRenderer:{content:{videoRenderer:{videoId:id,title:{runs:[{text:'Test title'}]},lengthText:{simpleText:'1:11:02'}}}}},
  {richItemRenderer:{content:{lockupViewModel:{contentId:'B1234567890',contentType:'LOCKUP_CONTENT_TYPE_VIDEO',metadata:{lockupMetadataViewModel:{title:{content:'Second title'}}}}}}}
 ];
 const page={metadata:{channelMetadataRenderer:{vanityChannelUrl:'https://www.youtube.com/@BMMechanicalDesign8820',externalId:channel,title:'BM Mechanical Design'}},contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,content:{richGridRenderer:{contents:items}}}}]}}};
 const description='00:00 Mở đầu\n01:21 Chọn động cơ\n1:02:35 Kiểm nghiệm ổ lăn\n2:00:00 Ngoài thời lượng\n01:21 Lặp lại\n88:89 Không hợp lệ';
 const xml='<feed><entry><yt:videoId>'+id+'</yt:videoId><yt:channelId>'+channel+'</yt:channelId><media:description>'+description+'\n18:20 Tính trục</media:description></entry><entry><yt:videoId>B1234567890</yt:videoId><yt:channelId>other</yt:channelId><media:description>00:34 Wrong channel</media:description></entry></feed>';
 let calls=0,blocked=true;
 const html=(v)=>new Response(v,{headers:{'content-type':'text/html; charset=utf-8'}});
 globalThis.fetch=async url=>{
  calls++;
  if(blocked)return new Response('',{status:403});
  if(url.endsWith('/playlists')||url.endsWith('/streams')||url.endsWith('8820'))return html('<script>var ytInitialData = '+JSON.stringify(page)+';</script>');
  if(url.includes('/feeds/'))return new Response(xml,{headers:{'content-type':'application/atom+xml'}});
  if(url.endsWith('/videos'))return html('<script>var ytInitialData = '+JSON.stringify(page)+';</script>');
  throw Error('Unexpected request');
 };
 try{
  assert.equal((await (await check('/api/videos',200)).json()).state,'unavailable');
  db.exec('DELETE FROM ml_channel_cache');blocked=false;
  const index=await(await check('/api/videos',200)).json();
  assert.equal(index.items.length,2);
  await check('/api/videos/C1234567890',404);
  const a=await(await check('/api/videos/'+id,200)).json();
  assert.deepEqual(a.chapters.map(x=>x.start),[0,81,1100,3755]);
  assert.equal(a.chapters[1].label,'Chọn động cơ');
  assert.equal((await(await check('/api/videos/B1234567890',200)).json()).chapters.length,0);
  assert.equal((await(await check('/api/videos',200)).json()).items[0].chapters.length,4);
  assert.equal(calls,6);
  console.log('Channel ID, chapter times, invalid entries, sorting, cache and offline state verified.');
 }finally{globalThis.fetch=original}
}
