// Only the public catalogue of the course's fixed partner channel is used.
// The handler accepts neither an external URL nor an arbitrary video ID.
const bmHandle='bmmechanicaldesign8820';
const bmBase='https://www.youtube.com';
const bmChannel='/@'+bmHandle;
const bmIssue=reason=>{console.error('BM catalogue: '+reason);return null};
const validVideo=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(id);
const asText=v=>String(v?.simpleText||v?.content||v?.runs?.map(x=>x.text).join('')||'').trim();
function bmSeconds(value){
 const m=/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(value);
 if(!m||m[1]&&+m[2]>59)return -1;
 return Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3]);
}
function bmChapters(description,duration){
 const times=new Map();
 function add(start,label){
  label=String(label||'').replace(/^[\s\[\]•|.)–—:➤-]+|[\s(\[|–—:-]+$/gu,'').trim();
  if(!Number.isSafeInteger(start)||start<0||start>=duration||label.length<2||/https?:\/\//i.test(label)||!(/\p{L}/u.test(label)))return;
  if(!times.has(start))times.set(start,{start,label:label.slice(0,180)});
 }
 for(const line of String(description||'').split(/\r?\n/)){
  const found=/^\s*(?:[•>*⏱▶🔹📌\[(-]\s*)*((?:\d{1,2}:)?\d{1,3}:[0-5]\d)(?!\d)\s*[\])|–—:\s.-]*(.+)$/u.exec(line);
  if(found)add(bmSeconds(found[1]),found[2]);
  else{
   const end=/^(.+?)\s+[([–—-]*((?:\d{1,2}:)?\d{1,3}:[0-5]\d)\s*[)\]]?\s*$/.exec(line);
   if(end)add(bmSeconds(end[2]),end[1]);
   else{
    const within=/^(.{1,120}?)\s*[([]?((?:\d{1,2}:)?\d{1,3}:[0-5]\d)(?!\d)[)\]]?\s*[-–—:]?\s*(.*)$/.exec(line);
    if(within&&!/https?:|\d{4}[-\/]/i.test(line))add(bmSeconds(within[2]),within[1]+' '+within[3]);
   }
  }
 }
 return [...times.values()].sort((a,b)=>a.start-b.start).slice(0,100);
}
function bmJson(html,field){
 const mark=new RegExp('(?:var\\s+)?'+field+'\\s*=\\s*(?=\\{)').exec(html);
 if(!mark)return null;
 const start=mark.index+mark[0].length;
 let depth=0,str=false;
 for(let i=start;i<html.length;i++){
  const c=html[i];
  if(str){if(c==='\\')i++;else if(c==='"')str=false}
  else if(c==='"')str=true;
  else if(c==='{')depth++;
  else if(c==='}'&&--depth===0){
   try{return JSON.parse(html.slice(start,i+1))}catch{return null}
  }
 }
 return null;
}
function bmTab(initial){
 const tab=initial?.contents?.twoColumnBrowseResultsRenderer?.tabs?.find(t=>t.tabRenderer?.selected)?.tabRenderer;
 return tab?.content;
}
function bmChannelPage(html){
 if(!html)return null;
 const initial=bmJson(html,'ytInitialData');
 if(!initial)return bmIssue('no channel data');
 const meta=initial.metadata?.channelMetadataRenderer;
 const format=initial.microformat?.microformatDataRenderer;
 const channel=meta?.externalId||format?.urlCanonical?.match(/\/channel\/(UC[\w-]{22})/)?.[1]||
  html.match(/(?:feeds\/videos\.xml\?channel_id=|itemprop="channelId" content="|rel="canonical" href="https:\/\/www.youtube.com\/channel\/)(UC[\w-]{22})/)?.[1];
 if(!/^UC[\w-]{22}$/.test(channel||''))return bmIssue('no recognised channel identifier');
 // No redirects are followed. Only use the selected tab at the fixed handle.
 const urls=[meta?.vanityChannelUrl,...(meta?.ownerUrls||[]),...(format?.linkAlternates||[]).map(x=>x.hrefUrl)];
 const handles=urls.map(u=>{try{return new URL(u,bmBase).pathname.toLowerCase().replace(/\/$/,'')}catch{return ''}}).filter(p=>p.startsWith('/@'));
 if(handles.length&&!handles.includes(bmChannel))return bmIssue('channel attribution mismatch');
 const tab=bmTab(initial);
 if(!tab)return bmIssue('no selected videos tab');
 const videos=new Map();
 function parseRow(row){
  const vm=row?.lockupViewModel;
  const v=row?.videoRenderer||row?.gridVideoRenderer;
  if(!v&&(!vm||vm.contentType&&!vm.contentType.endsWith('_VIDEO')))return;
  const id=v?.videoId||vm?.contentId;
  const title=asText(v?.title||vm?.metadata?.lockupMetadataViewModel?.title);
  const badge=vm?.contentImage?.thumbnailViewModel?.overlays?.find(o=>o.thumbnailBottomOverlayViewModel)?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text;
  const duration=bmSeconds(asText(v?.lengthText)||badge||'');
  if(validVideo(id)&&title&&!v?.upcomingEventData)videos.set(id,{id,title:title.slice(0,180),duration:Math.max(0,duration),chapters:[]});
 }
 for(const block of tab.richGridRenderer?.contents||[])parseRow(block.richItemRenderer?.content);
 for(const block of tab.sectionListRenderer?.contents||[]){
  for(const section of block.itemSectionRenderer?.contents||[]){
   for(const row of section.gridRenderer?.items||[])parseRow(row);
  }
 }
 if(!videos.size)return null;
 return {name:String(meta?.title||format?.title||'BM Mechanical Design').slice(0,100),channel,items:[...videos.values()]};
}
async function bmPublicPage(path){
 const timer=new AbortController(),stop=setTimeout(()=>timer.abort(),6000);
 try{
  const r=await fetch(bmBase+path,{redirect:'manual',signal:timer.signal,headers:{'Accept-Language':'vi,en;q=0.6'}});
  if(!r.ok||!r.headers.get('Content-Type')?.includes(path.startsWith('/feeds/')?'xml':'text/html')){bmIssue('source HTTP '+r.status);return ''}
  if(Number(r.headers.get('Content-Length'))>6000000){bmIssue('page size exceeded');return ''}
  const s=await r.text();
  return s.length<=6000000?s:'';
 }catch(err){bmIssue('connection '+err.name);return ''}finally{clearTimeout(stop)}
}
// Public playlists and the channel's featured shelves can also include
// other creators. Only keep items with a matching owner on those surfaces.
function bmShelves(html,channel,includeVideos=true){
 const doc=bmJson(html,'ytInitialData');
 const tab=bmTab(doc);
 const groups=new Set(),videos=new Map();
 let candidates=0;
 function visit(node){
  if(!node||typeof node!=='object')return;
  const model=node.lockupViewModel;
  const id=node.gridPlaylistRenderer?.playlistId||node.playlistRenderer?.playlistId||
   node.shelfRenderer?.endpoint?.browseEndpoint?.browseId||model?.contentId;
  if(/^(?:VL)?PL[\w-]{12,54}$/.test(id))groups.add(id.replace(/^VL/,''));
  const v=node.playlistVideoRenderer||node.videoRenderer||node.gridVideoRenderer;
  if(includeVideos&&v){
   candidates++;
   const by=v.shortBylineText||v.longBylineText||v.ownerText;
   if(by?.runs?.some(r=>r.navigationEndpoint?.browseEndpoint?.browseId===channel)){
    const title=asText(v.title);
    const duration=Number(v.lengthSeconds)||bmSeconds(asText(v.lengthText));
    if(validVideo(v.videoId)&&title&&duration>0&&v.isPlayable!==false)videos.set(v.videoId,{id:v.videoId,title:title.slice(0,180),duration,chapters:[]});
   }
  }
  if(includeVideos&&validVideo(model?.contentId)){
   candidates++;
   const metadata=model.metadata?.lockupMetadataViewModel;
   const text=JSON.stringify(metadata||{});
   const title=asText(metadata?.title);
   const badge=model.contentImage?.thumbnailViewModel?.overlays?.find(o=>o.thumbnailBottomOverlayViewModel)?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text;
   const duration=bmSeconds(badge||'');
   if(title&&text.includes('"browseId":"'+channel+'"'))videos.set(model.contentId,{id:model.contentId,title:title.slice(0,180),duration:Math.max(duration,0),chapters:[]});
  }
  for(const v of Object.values(node))visit(v);
 }
 visit(tab);
 return {groups:[...groups],videos:[...videos.values()],candidates};
}
function bmFeed(xml,map,channel){
 let entries=0,chapters=0;
 for(const [,block] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
  const get=key=>block.split('<'+key+'>')[1]?.split('</'+key+'>')[0]||'';
  if(get('yt:channelId')!==channel)continue;
  const v=map.get(get('yt:videoId'));
  if(!v||!v.duration)continue;
  const description=get('media:description').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#10;/g,'\n');
  entries++;
  const marks=bmChapters(description,v.duration);
  chapters+=marks.length;
  if(marks.length){v.chapters=marks;v.checked=true}
 }
 return {entries,chapters};
}
async function bmExtra(latest,byId){
 const [rss,streams,lists,featured]=await Promise.all([
  bmPublicPage('/feeds/videos.xml?channel_id='+latest.channel),
  bmPublicPage(bmChannel+'/streams').then(html=>html?bmChannelPage(html):null),
  bmPublicPage(bmChannel+'/playlists').then(html=>bmShelves(html,latest.channel,false)),
  bmPublicPage(bmChannel).then(html=>bmShelves(html,latest.channel))
 ]);
 const add=v=>{if(!byId.has(v.id))byId.set(v.id,v)};
 if(streams?.channel===latest.channel)streams.items.forEach(add);
 const src=bmFeed(rss,byId,latest.channel);
 featured.videos.forEach(add);
 const groups=[...new Set([...lists.groups,...featured.groups])].slice(0,18);
 let playlistItems=0,owned=0;
 for(let i=0;i<groups.length&&byId.size<520;i+=3){
  const batch=groups.slice(i,i+3);
  const pages=await Promise.all(batch.map(async id=>{
   const [shelf,feed]=await Promise.all([
    bmPublicPage('/playlist?list='+id).then(page=>bmShelves(page,latest.channel)),
    bmPublicPage('/feeds/videos.xml?playlist_id='+id)
   ]);
   return {shelf,feed};
  }));
  for(const {shelf,feed} of pages){
   playlistItems+=shelf.candidates;owned+=shelf.videos.length;shelf.videos.forEach(add);
   const counts=bmFeed(feed,byId,latest.channel);
   src.entries+=counts.entries;src.chapters+=counts.chapters;
  }
 }
 console.log('BM catalogue coverage '+JSON.stringify({feed:src,playlists:groups.length,playlistItems,owned,featured:featured.videos.length,all:byId.size}));
}
async function bmChannelIndex(db){
 const key='bm-index-v5',at=now();
 const previous=await db.prepare('SELECT data,refresh_after FROM ml_channel_cache WHERE name=?').bind(key).first();
 if(previous&&previous.refresh_after>at)return JSON.parse(previous.data);
 const lock=await db.prepare("INSERT INTO ml_channel_cache(name,refresh_after,data) VALUES(?,?,'null') ON CONFLICT(name) DO UPDATE SET refresh_after=excluded.refresh_after WHERE refresh_after<=? RETURNING name").bind(key,at+30,at).first();
 if(!lock)return previous?JSON.parse(previous.data):null;
 const latest=bmChannelPage(await bmPublicPage(bmChannel+'/videos'));
 if(!latest?.items?.length){
  await db.prepare('UPDATE ml_channel_cache SET refresh_after=? WHERE name=?').bind(at+900,key).run();
  return previous?JSON.parse(previous.data):null;
 }
 const old=previous?JSON.parse(previous.data):null;
 const byId=new Map(latest.items.map(item=>[item.id,item]));
 try{await bmExtra(latest,byId)}catch{bmIssue('series read failed')}
 if(old?.channel===latest.channel){
  for(const v of old.items)if(!byId.has(v.id))byId.set(v.id,v);
 }
 latest.items=[...byId.values()].slice(0,600);
 await db.prepare('UPDATE ml_channel_cache SET refresh_after=?,data=? WHERE name=?').bind(at+21600,JSON.stringify(latest),key).run();
 return latest;
}
async function bmLibrary(db,path){
 const index=await bmChannelIndex(db);
 if(!index)return json(200,{state:'unavailable',items:[]});
 if(path==='/api/videos')return json(200,{state:'ready',name:index.name,items:index.items.map(item=>({...item,checked:true}))});
 const id=path.slice('/api/videos/'.length);
 const item=index.items.find(v=>v.id===id);
 return item?json(200,{...item,checked:true}):json(404,{error:'unlisted'});
}
