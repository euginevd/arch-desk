# How this app is put together

A small web app on Node, with no packages to install. Agents write only `src/` and `test/`. The rest is the same in every app the factory builds.

`src/app.js` exports one function:

```js
export async function handle(request, { store, now }) {}
```

- `request` is `{ method, path, query, body, user }`. `user` is `{ id, name }`, already signed in through single sign-on. `body` holds a form's fields or parsed JSON. Check every value in `query` and `body`.
- `now` is the time, as a Date. Use it and not the clock, so tests can set it.
- It returns what `page`, `goTo` or `json` in `lib/page.js` gives: `page({ title, body, status })`, `goTo("/path")` or `json(value, status)`. Put every value through `escape` before it goes in a page.
- Pages have no scripts. Use links and forms, with a label on every field. `/style.css` and `/health` are taken.

`store` keeps records by kind and id. All of it is async:

- `get(kind, id)`: the value, or undefined
- `list(kind)`: `[{ id, value }]`, in the order they were added
- `insert(kind, id, value)`: false when the id is taken, in one step, so two people can't both get it
- `put(kind, id, value)`: adds it or replaces it
- `remove(kind, id)`: true when it was there

Tests use `node:test`, `node:assert/strict` and `memoryStore()` from `lib/memory-store.js`, and call `handle` directly.

To run it on your own computer: `LOCAL_USER=Sam node server.js`, then open http://localhost:8080.
