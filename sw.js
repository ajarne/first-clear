// Keep public pages for the road. Never put the judges’ book or local match files in the cache.
const STORE = "first-clear-public-v3";
const SHELL = ["./", "css/app.css", "js/main.js", "record.json", "img/rift.png"];
const worker = /** @type {any} */ (self); // the types of a worker and of a page do not go together in one project

worker.addEventListener("install", (/** @type {any} */ event) => {
  worker.skipWaiting();
  event.waitUntil(caches.open(STORE).then((store) => store.addAll(SHELL)));
});

worker.addEventListener("activate", (/** @type {any} */ event) =>
  event.waitUntil(
    Promise.all([
      worker.clients.claim(),
      caches.delete("first-clear"),
      caches.delete("first-clear-public-v2"),
    ]),
  ),
);

worker.addEventListener("fetch", (/** @type {any} */ event) => {
  const request = /** @type {Request} */ (event.request);
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  // Browser navigation requests can contain the fragment even though HTTP drops it.
  // Never persist a private navigation or store fragments as Cache API keys.
  const address = new URL(request.url);
  const path = address.pathname;
  if (path.endsWith("/sheets.fc") || address.hash.startsWith("#unlock=")) return;
  address.hash = "";
  const publicUrl = address.href;
  const localData = path.includes("/data/");
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        // a missing file is remembered, too: without real data the app has to find the made-up league again
        if ((!localData && response.ok) || response.status === 404)
          event.waitUntil(caches.open(STORE).then((store) => store.put(publicUrl, copy)));
        return response;
      })
      .catch(
        async () =>
          (await (await caches.open(STORE)).match(publicUrl, { ignoreSearch: true })) ?? Response.error(),
      ),
  );
});
