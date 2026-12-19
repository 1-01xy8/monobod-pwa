// Bump RELEASE for every shell change. State is held separately in localStorage.
const RELEASE = "bbc15974bdd17abe";
const PREFIX = "monobod-" + new URL(self.registration.scope).pathname + "-";
const CACHE = PREFIX + RELEASE;
const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./domain.js",
  "./catalogue.json",
  "./contours.png",
  "./apple-touch-icon.png",
  "./manifest.webmanifest",
  "./icons/apple-touch-people.png",
  "./icons/people-192.png",
  "./icons/people-512.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          SHELL.map((path) => new Request(path, { cache: "reload" })),
        ),
      ),
  );
});
// Allow waiting updates to activate after every old window closes; never replace
// executing domain code during an unfinished workout.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(PREFIX) && name !== CACHE)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
// Only an explicit Check for updates request activates a waiting release.
self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE")
    event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      if (event.request.mode === "navigate") return cache.match("./index.html");
      return fetch(event.request);
    })(),
  );
});
