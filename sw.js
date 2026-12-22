// Keep every page that was opened for the road: a venue without a network still has the sheet from the hotel.
const STORE = "first-clear-4";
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
      ...["first-clear", "first-clear-public-v2", "first-clear-public-v3"].map((old) => caches.delete(old)),
    ]),
  ),
);

worker.addEventListener("fetch", (/** @type {any} */ event) => {
  const request = /** @type {Request} */ (event.request);
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  // a navigation may come with the part after the #, which is no part of the file's name
  const address = new URL(request.url);
  address.hash = "";
  const publicUrl = address.href;
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        // a missing file is remembered, too: without real data the app has to find the made-up league again
        if (response.ok || response.status === 404)
          event.waitUntil(caches.open(STORE).then((store) => store.put(publicUrl, copy)));
        return response;
      })
      .catch(
        async () =>
          (await (await caches.open(STORE)).match(publicUrl, { ignoreSearch: true })) ?? Response.error(),
      ),
  );
});
