// Tower of Champions service worker: lets the game run offline once its files are saved ("Play offline" on the title screen).
// Pages: network first (so updates arrive), saved copy when there is no connection.
// Art, sound, fonts: saved copy first, refreshed from the network whenever a newer version is requested.
const CACHE='toc-assets',SCOPE=self.registration.scope,seen=new Set();
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const ranged=async(r,res)=>{const m=/bytes=(\d+)-(\d*)/.exec(r.headers.get('range')||'');if(!m||res.status!==200)return res;
  const buf=await res.arrayBuffer(),s=+m[1],e=m[2]?Math.min(+m[2],buf.byteLength-1):buf.byteLength-1;
  return new Response(buf.slice(s,e+1),{status:206,headers:{'Content-Type':res.headers.get('Content-Type')||'application/octet-stream','Content-Range':`bytes ${s}-${e}/${buf.byteLength}`,'Content-Length':String(e-s+1),'Accept-Ranges':'bytes'}})};
const stamp=async(res,v)=>{const h=new Headers(res.headers);h.set('x-toc-v',v||'');return new Response(await res.blob(),{status:200,statusText:'OK',headers:h})};
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url),same=u.origin===location.origin,font=/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(!same&&!font)return;if(same&&u.pathname.endsWith('/sw.js'))return;
  const page=same&&(r.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('/index.html'));
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    if(page){
      try{const res=await Promise.race([fetch(r),new Promise((_,no)=>setTimeout(no,4500))]);
        if(res&&res.ok&&res.status===200)c.put(SCOPE+'index.html',res.clone());return res}
      catch(err){const hit=await c.match(SCOPE+'index.html')||await c.match(r,{ignoreSearch:true});if(hit)return hit;throw err}
    }
    const hit=await c.match(r,{ignoreSearch:true}),v=u.searchParams.get('v');
    const fresh=hit&&(font||!v||hit.headers.get('x-toc-v')===v);
    if(fresh){
      if(!font&&!v&&navigator.onLine&&!seen.has(u.pathname)){seen.add(u.pathname);   // plain URLs (no version tag): refresh quietly once per session
        fetch(u.href,{cache:'no-cache'}).then(async res=>{if(res.ok&&res.status===200)c.put(u.origin+u.pathname,await stamp(res,''))}).catch(()=>{})}
      return ranged(r,hit)}
    try{const res=await fetch(r);
      if(res.ok&&res.status===200&&!r.headers.get('range')){c.put(font?r.url:u.origin+u.pathname,font?res.clone():await stamp(res.clone(),v))}
      return res}
    catch(err){if(hit)return ranged(r,hit);throw err}
  })())});
