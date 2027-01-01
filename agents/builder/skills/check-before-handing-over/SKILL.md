---
name: check-before-handing-over
description: Use it last, on every file you hand over. A scanner stops a change for any of these.
---

Read each file from top to bottom once more, and check:

1. **Nothing is left unused.** Every name you import, every function, every variable and every parameter you take apart is used in that file. Take out the ones that aren't. `handle` only takes what it needs: leave out `now` when nothing uses the time.
2. **Every import leads somewhere.** A path starts from the file it's in. From `src/app.js` the page kit is `../lib/page.js`, and from `src/rooms/list.js` it's `../../lib/page.js`. Your own files have to be in this change or there already, and export the name you import.
3. **Every name you use is there.** It's imported, made in the file or handed to it.
