const CACHE='gatao-cloud-v15-0-study-calendar';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{await Promise.all((await caches.keys()).filter(k=>k.startsWith('gatao-')&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim()})()));
self.addEventListener('push',e=>e.waitUntil((async()=>{
 let p={};try{p=e.data?.json()||{}}catch{p={body:e.data?.text()||''}}
 const id=p.reminder||p.reminder_id||p.id;
 const body=String(p.body||'').split('\n').filter(line=>!/^toque para abrir seu lembrete\.?$/i.test(line.trim())).join('\n');
 await self.registration.showNotification(p.title||'📚 Hora de estudar!',{body,vibrate:[300,150,300,150,400],silent:false,icon:new URL('notification-round.png',self.registration.scope).href,badge:new URL('notification-bell.png',self.registration.scope).href,tag:id?String(id):undefined,data:{id},actions:id?[{action:'open-reminder',title:'Ver lembrete'}]:[]});
})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{
 const id=e.notification.data?.id;const url=new URL(self.registration.scope);if(id)url.searchParams.set('reminder',String(id));
 const wins=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const w=wins.find(c=>c.url.startsWith(self.registration.scope));
 if(w){try{const focused=await w.focus();if(focused){try{const navigated=await focused.navigate(url.href);if(navigated)await navigated.focus();else if(id)focused.postMessage({reminder:String(id)});}catch(err){console.warn('Navigation:',err);if(id)focused.postMessage({reminder:String(id)});}return;}}catch(err){console.warn('Focus:',err);}}
 await self.clients.openWindow(url.href);
})())});
