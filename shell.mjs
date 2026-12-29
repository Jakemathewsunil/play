import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2] || "dist";
const files = readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter(
		(f) => f.isFile() && !["sw.js", "_headers", "_redirects"].includes(f.name),
	)
	.map((f) =>
		join(f.parentPath, f.name).slice(dir.length).replaceAll("\\", "/"),
	);
const hash = createHash("sha256").update("root-navigation-v2");
for (const file of files) hash.update(file).update(readFileSync(dir + file));
writeFileSync(
	dir + "/sw.js",
	`const cache='play-${hash.digest("hex")}'
const paths=${JSON.stringify(files.map((path) => (path === "/index.html" ? "/" : path)))}
self.addEventListener('install',event=>event.waitUntil(caches.open(cache).then(c=>c.addAll(paths))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
for(const k of await caches.keys())if(k.startsWith('play-')&&k!==cache)await caches.delete(k)
await clients.claim()
})()))
self.addEventListener('fetch',event=>{
const req=event.request,url=new URL(req.url)
if(req.method!=='GET'||url.origin!==location.origin)return
const path=url.pathname==='/index.html'?'/':url.pathname
if(paths.includes(path))event.respondWith(caches.open(cache).then(async c=>await c.match(path)||fetch(req)))
})`,
);
