/* Studio (Filippo): service worker.
   Pagina: prima la rete (così gli aggiornamenti arrivano subito), ma se è lenta (3 s) o manca la connessione parte la copia salvata.
   Icone, font e manifest: prima la copia salvata. Cambiando V si rifà tutta la cache. */
const V='sf-v178';
const FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','maskable-512.png','apple-touch-icon.png','fonts/plusjakartasans-latin.woff2','fonts/figtree-400-7bfd10.woff2','fonts/figtree-500-94e34f.woff2','fonts/figtree-600-4376f5.woff2','fonts/figtree-700-70aaa6.woff2','fonts/figtree-800-6d348a.woff2','fonts/stixtwotext-400-b032cc.woff2','fonts/stixtwotext-400-d31977.woff2','fonts/stixtwotext-400-69b24b.woff2','fonts/stixtwotext-400i-cdfeaa.woff2','fonts/stixtwotext-400i-581897.woff2','fonts/stixtwotext-400i-7c2b7a.woff2'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(u=>c.add(new Request(u,{cache:'reload'}))))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  if(r.mode==='navigate'&&!/avvisi/.test(new URL(r.url).pathname)){
    const net=fetch(r.url,{cache:'no-cache'}).then(x=>{if(x.ok){const k=x.clone();caches.open(V).then(c=>c.put('index.html',k))}return x});
    const slow=new Promise(res=>setTimeout(()=>res(caches.match('index.html')),3000));
    e.respondWith(Promise.race([net.catch(()=>caches.match('index.html')),slow]).then(x=>x||net));
    return;
  }
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(x=>{if(x.ok){const k=x.clone();caches.open(V).then(c=>c.put(r,k))}return x})));
});

self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch(_){}
  e.waitUntil(self.registration.showNotification(d.t||'Filippo è online',{body:d.b||"Ha aperto l'app",icon:'icon-192.png',badge:'icon-192.png',tag:d.g||('sf'+Date.now()),renotify:true}));
});
self.addEventListener('notificationclick',e=>{e.notification.close()});

/* Sessioni di studio salvate offline: appena torna la rete (anche ad app chiusa) si uniscono a quelle online. Le altre parti dei progressi non si toccano. */
const kv=(m,v)=>new Promise((res,rej)=>{const q=indexedDB.open('sf-bg',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onerror=()=>rej(q.error);q.onsuccess=()=>{const d=q.result,t=d.transaction('kv',m==='get'?'readonly':'readwrite'),o=t.objectStore('kv'),r=m==='get'?o.get('pend'):o.delete('pend');t.oncomplete=()=>{d.close();res(r.result||null)};t.onerror=()=>rej(t.error)}});
async function flushSess(){
  const p=await kv('get');if(!p)return;
  /* ingressi fatti offline: una notifica per ingresso (il server scarta i doppioni) */
  for(const x of (Array.isArray(p.pings)?p.pings:[])){
    const body=typeof x==='number'?{a:'ping',t:x}:{a:'end',o:x.o,e:x.e,d:x.d,q:x.q,p:x.p,tt:x.tt,tot:x.tot};
    const r=await fetch('https://fxzdmjixwiekdiivpmgj.supabase.co/functions/v1/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true});
    if(!r.ok)throw new Error('ping '+r.status);
  }
  if(!p.key||!Array.isArray(p.sess)||!p.sess.length){await kv('del');return}
  const H={apikey:p.anon,Authorization:'Bearer '+p.anon,'Content-Type':'application/json'};
  const call=(fn,b)=>fetch(p.url+'/rest/v1/rpc/'+fn,{method:'POST',headers:H,body:JSON.stringify(Object.assign({p_key:p.key},b)),keepalive:fn==='filippo_put'});
  const bad=s=>s===400||s===401||s===403;
  const g=await call('filippo_get',{});
  if(!g.ok){if(bad(g.status)){await kv('del');return}throw new Error('get '+g.status)}
  const row=((await g.json())||[]).find(x=>x.id===p.doc);
  if(!row||!row.data){await kv('del');return}
  const m={};p.sess.concat(Array.isArray(row.data.sess)?row.data.sess:[]).forEach(x=>{if(x&&x.o)m[x.o]=x});
  const data=Object.assign({},row.data,{sess:Object.values(m).sort((a,b)=>b.o-a.o).slice(0,200)});
  const u=await call('filippo_put',{p_id:p.doc,p_data:data});
  if(u.ok||bad(u.status)){await kv('del');return}
  throw new Error('put '+u.status);
}
self.addEventListener('sync',e=>{if(e.tag==='sf-sess')e.waitUntil(flushSess())});
