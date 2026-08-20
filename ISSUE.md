### Astro Info

```
Astro                    v7.2.4
Vite                     v8.2.2
Node                     v24.19.0
System                   Linux (x64)
Package Manager          pnpm
Output                   server
Adapter                  @astrojs/node (v11.1.4)
Integrations             none
```

### If this issue only occurs in one browser, which browser is a problem?

### Describe the Bug

I turned on `memoryCache()` on a Node site that also uses sessions. A page that
calls `Astro.cache.set({ maxAge: 300 })` and `Astro.session.set(...)` on the same
request gets cached and served to the next client.

`memoryCache()` already skips responses that have `Set-Cookie` on the `Response`.
That skip never fires for `Astro.session.set()` or `Astro.cookies.set()`. Those
write into `Astro.cookies`, and the headers are only appended in
`prepareResponse()`, after `handleCache` has stored the body.

The first client still gets `set-cookie` (Node passes `addCookieHeader: true`).
The stored copy does not, so a later `HIT` is the first user's HTML with no
cookie. Sending the first session cookie back does not increment the counter
either: that request is also a `HIT` and never re-renders.

This is production only. Cache is a no-op in `astro dev`.

One project, Node standalone, `cache: { provider: memoryCache() }`. Four routes,
`cache.set({ maxAge: 300 })` on all of them, cookie behaviour the only variable:

| | extra | 1st request | 2nd request, no cookie |
|---|---|---|---|
| `/plain` | none | `X-Astro-Cache: MISS`, unique nonce | `HIT`, same nonce |
| `/session` | `Astro.session.set('count', n)` | `MISS`, `set-cookie: astro-session=...`, `count: 1` | `HIT`, no `set-cookie`, same nonce, still `count: 1` |
| `/cookies` | `Astro.cookies.set('repro', '1')` | `MISS`, `set-cookie: repro=1` | `HIT`, no `set-cookie`, same nonce |
| `/header-cookie` | `Set-Cookie` on the `Response` | no `X-Astro-Cache`, `set-cookie: manual=1` | miss, different nonce |

`/plain` shows the cache is on. `/header-cookie` shows the skip works when it can
see the header. `/session` and `/cookies` are the bug.

The unit test for this skip sets `Set-Cookie` on the `Response` itself, so it
passes and does not cover this.

`session.set()` writes the cookie during the request, not in `finalizeAll()`:

```ts
if (!this.#cookieSet) {
  this.#setCookie();
  this.#cookieSet = true;
}
```

That goes to `Astro.cookies`, not `response.headers`. Middleware attaches the
`AstroCookies` instance to the `Response` as a symbol. `memoryCache.onRequest()`
runs `next()`, gets that response, and checks `response.headers.has('set-cookie')`.
Then `handleRequest` copies the cookies onto the headers:

```ts
response = await handleCache(state, runPipeline);
// ...
prepareResponse(response, { addCookieHeader });
```

### What's the expected result?

A response that sets cookies through `Astro.session` or `Astro.cookies` should not
be stored, same as a response that already has `Set-Cookie`. The second anonymous
`/session` hit should be a miss with a new session cookie. The same-session
second hit should return `count: 2`.

### Link to Minimal Reproducible Example

https://github.com/iseraph-dev/repro-astro-memorycache-session

```
pnpm install
pnpm build
pnpm check
```

`pnpm check` starts `astro preview` and hits the four routes. `/session` and
`/cookies` fail as in the table.

Or after `pnpm preview`:

```
curl -sD - http://localhost:4321/session | head
curl -sD - http://localhost:4321/session | head
```

Second response is `x-astro-cache: HIT` with no `set-cookie` and the same body.

### Participation

- [x] I am willing to submit a pull request for this issue.
