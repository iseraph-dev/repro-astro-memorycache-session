# Repro: `memoryCache` stores session and `Astro.cookies` responses

`memoryCache()` skips a response that already has `Set-Cookie` on the `Response`.
It does not skip `Astro.session.set()` or `Astro.cookies.set()`. Those cookies are
copied onto the response after the body has already been stored.

Cache is a no-op in `astro dev`. Use a production preview.

    pnpm install
    pnpm build
    pnpm check

Or by hand:

    pnpm build
    pnpm preview

    curl -sD - http://localhost:4321/plain | head
    curl -sD - http://localhost:4321/plain | head          # HIT, same nonce

    curl -sD - http://localhost:4321/session | head
    curl -sD - http://localhost:4321/session | head        # HIT, same nonce, no set-cookie

    curl -sD - http://localhost:4321/header-cookie | head
    curl -sD - http://localhost:4321/header-cookie | head  # not cached
