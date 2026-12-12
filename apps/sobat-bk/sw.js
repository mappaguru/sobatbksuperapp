// stub: PWA dikelola oleh shell Super App (/sw.js)
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.registration.unregister()));
