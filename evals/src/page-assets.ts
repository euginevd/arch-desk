// The checking page's style and script. Both go into the page as they are, so it's one file.
// The colours are the mock-up's (docs/mock-up/index.html).

export const PAGE_STYLE = `
:root{color-scheme:light;--bg:#fff;--work:#f7f9f8;--ink:#1b2322;--ink-2:#56615e;--line:#e3e8e6;--line-3:#ccd5d2;--soft:#eff3f1;--acc:#0b6b74;--acc-tint:#e3f0f0;--warm:#a32b22;--warm-tint:#fbe9e6;--amber:#8a5206;--amber-tint:#fff3e0;--good:#3d6b47;--good-tint:#e7f0e5;--violet:#5b3fb0;--violet-tint:#efeafb;--bar:62px;--head:"Newsreader",Georgia,serif;--body:"Plus Jakarta Sans",system-ui,sans-serif}
*{box-sizing:border-box}
html{scroll-padding-top:calc(var(--bar) + 20px)}
body{margin:0;background:var(--work);color:var(--ink);font:400 17px/1.6 var(--body)}
a{color:var(--acc)}
p,ul,ol,dl,blockquote{margin:0 0 14px}
ul,ol{padding-left:22px}
b,th,h4,h5,h6{font-weight:600}
small{font-size:14px}
h1,h2{margin:0 0 10px;font:400 34px/1.2 var(--head);letter-spacing:-.01em}
h1{font-size:40px}
h3{margin:0 0 14px;font:400 25px/1.25 var(--head)}
:focus-visible{outline:3px solid var(--acc);outline-offset:2px}
.hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:12px;min-height:var(--bar);padding:10px 28px;border-bottom:1px solid var(--line);background:var(--bg)}
.bar svg{flex:none}
#progress{color:var(--ink-2);font-size:15px}
button{min-height:42px;padding:0 18px;border:0;border-radius:11px;background:var(--ink);color:#fff;font:600 15px var(--body);cursor:pointer}
.bar button{margin-left:auto}
.page{display:grid;grid-template-columns:250px minmax(0,1fr);gap:32px;max-width:1720px;margin:0 auto;padding:28px}
nav details{position:sticky;top:calc(var(--bar) + 20px);max-height:calc(100vh - var(--bar) - 40px);overflow:auto}
nav summary{margin:0 0 6px 10px;font-weight:600;font-size:15px}
nav ol{margin:0;padding:0;list-style:none}
nav a{display:flex;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;color:var(--ink-2);font-size:15px;line-height:1.35;text-decoration:none}
nav a:hover,nav a[aria-current]{background:var(--soft);color:var(--ink)}
nav a small{flex:none;color:var(--ink-2);font-size:13px}
nav a small.done{color:var(--good);font-weight:600}
.intro{max-width:820px;margin:0 0 34px}
.key{display:flex;flex-wrap:wrap;gap:8px 14px;font-size:15px}
.design{margin:0 0 44px;padding:26px;border:1px solid var(--line);border-radius:18px;background:var(--bg)}
.design>header{max-width:820px;margin:0 0 20px}
.design>header p{margin:0}
.chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 0 10px}
.chips span{padding:3px 11px;border-radius:99px;background:var(--soft);color:var(--ink-2);font-size:14px}
.sides{display:grid;grid-template-columns:minmax(0,1fr) minmax(380px,500px);gap:36px;align-items:start}
article{grid-column:1;grid-row:1;max-width:820px;min-width:0}
.answers{grid-column:2;grid-row:1;position:sticky;top:calc(var(--bar) + 16px);max-height:calc(100vh - var(--bar) - 32px);overflow:auto;padding:4px 8px 4px 4px}
article h4{margin:30px 0 10px;font:400 25px/1.25 var(--head)}
article>h4:first-child{margin-top:0}
article h5{margin:22px 0 8px;font-size:17px}
.table{margin:0 0 16px;overflow-x:auto;border:1px solid var(--line);border-radius:12px}
table{width:100%;border-collapse:collapse;font-size:15.5px;line-height:1.5}
th,td{padding:9px 13px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{background:var(--work);color:var(--ink-2);font-size:14px}
tr:last-child td{border-bottom:0}
.nodes{margin:0;padding:0;list-style:none}
.note{color:var(--ink-2);font-size:15px}
.comment{padding:12px 16px;border:1px dashed var(--line-3);border-radius:12px;font-size:15.5px}
.comment small{display:block;color:var(--ink-2)}
pre{margin:8px 0 0;padding:14px;overflow:auto;border-radius:12px;background:var(--soft);font-size:14px;line-height:1.5}
details{margin:0 0 12px;font-size:15.5px}
summary{color:var(--acc);cursor:pointer}
details ul{margin:8px 0 0}
.rule{margin:8px 0 0;padding:12px 14px;border-radius:12px;background:var(--work)}
.rule p:last-child{margin:0}
mark{padding:2px 1px;border-radius:3px;color:inherit;-webkit-box-decoration-break:clone;box-decoration-break:clone}
mark.quote{background:#ffd9d2;box-shadow:inset 0 -2px var(--warm)}
mark.clue{background:var(--amber-tint);box-shadow:inset 0 -2px #d99a3f}
mark.instruction{background:#e1d8fa;box-shadow:inset 0 -2px var(--violet)}
mark.fine{background:var(--good-tint)}
mark.here{outline:3px solid var(--acc);outline-offset:2px}
.spot{scroll-margin-top:35vh}
.card{margin:0 0 16px;padding:18px;border:1px solid var(--line-3);border-radius:16px;background:var(--bg)}
.card.trap{border-color:#cfc2f2;background:#faf8ff}
.card.quiet{border-color:var(--line);background:var(--work);font-size:15.5px}
.card.quiet ul{margin:0}
.card.quiet li+li{margin-top:9px}
.card.whole{border-color:var(--acc)}
.card h4{margin:0 0 12px;font-size:18px;line-height:1.4}
.card h4 small{color:var(--ink-2);font-weight:400;white-space:nowrap}
.level{display:inline-block;margin-right:4px;padding:1px 10px;border-radius:99px;font-size:14px;vertical-align:1px}
.level.high{background:var(--warm-tint);color:var(--warm)}
.level.medium{background:var(--amber-tint);color:var(--amber)}
.level.low{background:var(--good-tint);color:var(--good)}
blockquote{padding:0 0 0 14px;border-left:3px solid var(--line-3)}
blockquote a,.quiet a,details li a{color:var(--ink);text-decoration-color:var(--line-3);text-underline-offset:4px}
blockquote a:hover,.quiet a:hover,details li a:hover{color:var(--acc)}
dl{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px 12px;font-size:16px;line-height:1.5}
dt{color:var(--ink-2);font-size:15px}
dd{margin:0}
dd small{color:var(--ink-2)}
fieldset{display:flex;flex-wrap:wrap;gap:4px 22px;min-width:0;margin:4px 0 0;padding:14px 0 0;border:0;border-top:1px solid var(--line)}
label{display:flex;align-items:center;gap:9px;min-height:34px;font-weight:600;cursor:pointer}
input{flex:none;width:21px;height:21px;margin:0;accent-color:var(--acc)}
input[value=no]{accent-color:var(--warm)}
textarea{width:100%;padding:9px 12px;border:1px solid var(--line-3);border-radius:10px;background:var(--bg);color:var(--ink);font:400 16px/1.5 var(--body);resize:vertical}
dialog{width:min(720px,calc(100vw - 32px));padding:26px;border:0;border-radius:18px;color:var(--ink)}
dialog::backdrop{background:rgb(31 30 28/35%)}
dialog textarea{height:min(50vh,420px);margin:0 0 14px}
@media(max-width:1500px){.page{grid-template-columns:210px minmax(0,1fr);gap:22px;padding:22px}.sides{grid-template-columns:minmax(0,1fr) minmax(360px,430px);gap:26px}}
@media(max-width:1150px){.page{grid-template-columns:minmax(0,1fr)}nav details{position:static;max-height:none}.sides{grid-template-columns:minmax(0,1fr)}article,.answers{grid-column:1;grid-row:auto}.answers{position:static;max-height:none;overflow:visible;padding:0}}
@media(max-width:600px){body{font-size:16.5px}.bar{flex-wrap:wrap;gap:6px 10px;padding:8px 16px}.bar b{flex:1}#progress{font-size:14px}.bar button{width:100%;margin:0}.page{padding:16px 10px}.intro{padding:0 6px}h1{font-size:32px}h2{font-size:29px}.design{padding:18px 14px}.card{padding:14px}dl{grid-template-columns:minmax(0,1fr);gap:0}dd{margin:0 0 10px}:root{--bar:104px}}
@media print{.bar,nav{display:none}.page,.sides{display:block}.answers{max-height:none;position:static}}
`;

export const PAGE_SCRIPT = `
(() => {
  const all = [...document.querySelectorAll("fieldset")];
  const boxes = (f) => [...f.querySelectorAll("input")];
  const note = (f) => f.querySelector("textarea");
  const key = (f) => "arch-desk-evals:" + f.dataset.key;
  const answer = (f) => boxes(f).find((b) => b.checked)?.value ?? "";
  let saves = true;
  const store = (f) => {
    try {
      localStorage.setItem(key(f), JSON.stringify({ print: f.dataset.print, answer: answer(f), note: note(f).value }));
    } catch { saves = false; }
  };
  for (const f of all) {
    try {
      const was = JSON.parse(localStorage.getItem(key(f)) ?? "null");
      if (was) {
        note(f).value = was.note ?? "";
        // A tick only counts for the words it was given for.
        if (was.print === f.dataset.print) for (const b of boxes(f)) b.checked = b.value === was.answer;
      }
    } catch { saves = false; }
    f.addEventListener("change", (event) => {
      if (event.target.type === "checkbox") for (const b of boxes(f)) if (b !== event.target) b.checked = false;
      store(f);
      show();
    });
    note(f).addEventListener("input", () => store(f));
  }
  const show = () => {
    const done = all.filter(answer).length;
    document.getElementById("progress").textContent = done + " of " + all.length + " checked" + (saves ? "" : ". This browser isn't saving them");
    for (const el of document.querySelectorAll("[data-count]")) {
      const own = all.filter((f) => f.dataset.key.startsWith(el.dataset.count + "/"));
      const ticked = own.filter(answer).length;
      el.textContent = ticked === own.length ? "Done" : ticked + "/" + own.length;
      el.classList.toggle("done", ticked === own.length);
    }
  };
  show();

  const report = () => {
    const lines = ["Test designs, checked by hand", ""];
    for (const f of all) {
      const said = answer(f);
      const text = note(f).value.trim();
      if (said !== "no" && !text) continue;
      const word = said === "no" ? "Don't agree" : said === "yes" ? "Agree, with a note" : "Note, not ticked yet";
      lines.push(word + ": " + f.dataset.key + " (" + f.dataset.about + ")");
      if (text) lines.push("  " + text.replaceAll("\\n", "\\n  "));
    }
    if (lines.length === 2) lines.push("No disagreements and no notes.");
    const open = all.filter((f) => !answer(f));
    lines.push("", all.length - open.length + " of " + all.length + " checked.");
    if (open.length && open.length < all.length) {
      const parts = new Map();
      for (const f of all) {
        const [page, id] = f.dataset.key.split("/");
        const part = parts.get(page) ?? { left: [], total: 0 };
        part.total++;
        if (!answer(f)) part.left.push(id);
        parts.set(page, part);
      }
      lines.push("Not checked yet:");
      for (const [page, { left, total }] of parts)
        if (left.length) lines.push("  " + page + (left.length < total ? ": " + left.join(", ") : ""));
    }
    return lines.join("\\n");
  };
  document.getElementById("copy").addEventListener("click", async () => {
    const out = document.getElementById("out-text");
    out.value = report();
    document.getElementById("out").showModal();
    out.scrollTop = 0;
    let copied = true;
    try { await navigator.clipboard.writeText(out.value); }
    catch { out.select(); copied = document.execCommand("copy"); }
    document.getElementById("out-say").textContent = copied ? "It's copied. This is what it says." : "Select the text and copy it.";
  });

  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#q-"]');
    if (!link) return;
    const spot = document.getElementById(link.getAttribute("href").slice(1));
    if (!spot) return;
    event.preventDefault();
    // So the Back button returns to the problem.
    history.pushState(null, "", link.getAttribute("href"));
    for (const m of document.querySelectorAll("mark.here")) m.classList.remove("here");
    let mark = spot.nextElementSibling;
    while (mark && mark.tagName !== "MARK") mark = mark.nextElementSibling;
    mark?.classList.add("here");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    (mark ?? spot).scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  });

  const nav = document.getElementById("contents");
  if (matchMedia("(max-width:1150px)").matches) nav.open = false;
  const links = new Map([...nav.querySelectorAll("a")].map((a) => [a.getAttribute("href").slice(1), a]));
  const watch = new IntersectionObserver((seen) => {
    for (const entry of seen) if (entry.isIntersecting) {
      for (const a of links.values()) a.removeAttribute("aria-current");
      links.get(entry.target.id)?.setAttribute("aria-current", "true");
    }
  }, { rootMargin: "-30% 0px -65% 0px" });
  for (const s of document.querySelectorAll(".design")) watch.observe(s);
})();
`;
