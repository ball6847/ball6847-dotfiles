# Stack-specific checks

These are reasoned extensions of the general patterns, not research findings measured per stack. Say so when reporting them.

## Go / gRPC

- `context.Background()` or `context.TODO()` where a caller's `ctx` exists: cancels and deadlines stop propagating.
- `_ = someCall()` and discarded `err`: the same swallowed-error pattern in Go form.
- `defer` inside a loop accumulates until the function returns; check resource lifetime.
- Error shadowing with `:=` inside an `if`, losing the outer `err`.
- Goroutines started without a cancellation path or wait group; check for leaks.
- Mapping every error to `codes.Internal`: status codes carry meaning clients depend on. Check `status.FromError` and preserve `codes.NotFound`, `InvalidArgument`, `Unauthenticated`, `DeadlineExceeded`.
- Authorization metadata accepted without verification; gRPC metadata is not authenticated by default.
- Retry loops without a deadline; gRPC retries need a budget and backoff.
- Proto field renames or number reuse without backward compatibility; check wire compatibility, not just compilation.

## MongoDB

- `Find(ctx, bson.M{})` with no filter or limit: unbounded read.
- N+1 queries where an aggregation or `$in` would do.
- Swallowing `mongo.ErrNoDocuments` and returning `nil`, so "missing" is indistinguishable from "found".
- Read-modify-write on a document instead of `$inc` / atomic update; two requests lose one update.
- Missing index on the fields used by the new query; check `explain()`.
- Unbounded projection returning PII that the handler does not need.
- `primitive.ObjectIDFromHex` error ignored and an empty ID passed through.

## NextJS + TypeScript

- `'use client'` spread across the repo instead of at the boundary; check which components actually need it.
- `fetch` with no explicit cache or `revalidate` policy, so caching behavior is accidental.
- `as User` on an API response; validate at the boundary instead.
- API route or server action without its own authorization check, relying on middleware the request did not verify.
- `useEffect` double-fetch in development treated as a production bug and "fixed" with a ref flag instead of addressing the effect's dependencies.
- `NEXT_PUBLIC_` prefix on a secret; secrets must stay server-side.
- Unnecessary dynamic import or `ssr: false` added "for safety" without evidence.

## Svelte / SvelteKit

- `store.subscribe(...)` without unsubscribing on destroy; prefer the `$store` auto-subscription in components.
- `$store` syntax used outside a component where it is not compiled.
- `{@html}` with untrusted content and no sanitizer.
- Reactive `$:` statements with unclear or stale dependencies, causing missed or duplicated updates.
- Legacy `on:` event syntax mixed into a codebase that has moved to Svelte 5 runes; check for pattern drift.
- Server load functions returning more data than the page renders.
