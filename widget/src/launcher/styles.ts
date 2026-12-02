// Widget styles, scoped inside the Shadow DOM so they can't clash with the host page.
// Colours follow the ArcVault site tokens; a host page can override any --ad-* variable
// on the <arch-desk> element.

export const styles = /* css */ `
:host {
  --ad-paper: #F6F0E4;
  --ad-paper-raised: #FBF7EE;
  --ad-ink: #14110D;
  --ad-ink-soft: #4A443B;
  --ad-muted: #6F675B;
  --ad-rule: #E0D8C8;
  --ad-rule-dashed: #BFB5A2;
  --ad-teal: #0B6B74;
  --ad-teal-hover: #084F56;
  --ad-night: #07090A;
  --ad-on-dark: #F6F0E4;
  --ad-chev-1: #7DE0BC;
  --ad-chev-2: #2BC6C6;
  --ad-chev-3: #1FA6B4;
  --ad-font: "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
  --ad-mono: "Geist Mono", ui-monospace, monospace;
  --ad-gap: 24px;
  --ad-ease: cubic-bezier(.16, .7, .25, 1);
  --ad-morph: 200ms;
  all: initial;
  font-family: var(--ad-font);
}
*, *::before, *::after { box-sizing: border-box; }
button { font: inherit; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* desk mark: arc + three lines; the lines cascade while thinking */
.mark { display: block; }
.mark .mark-arc { stroke: var(--ad-chev-2); }
.mark .mark-l1 { stroke: var(--ad-chev-1); }
.mark .mark-l2 { stroke: var(--ad-chev-2); }
.mark .mark-l3 { stroke: var(--ad-chev-3); }
.mark-think .mark-l1, .mark-think .mark-l2, .mark-think .mark-l3 { animation: ad-rise 1.1s var(--ad-ease) infinite; }
.mark-think .mark-l2 { animation-delay: .12s; }
.mark-think .mark-l1 { animation-delay: .24s; }
@keyframes ad-rise { 0%, 55%, 100% { opacity: .35; transform: translateY(6px); } 25% { opacity: 1; transform: none; } }

/* launcher pill */
.launch {
  position: fixed; right: var(--ad-gap); bottom: var(--ad-gap); z-index: 2147483000;
  display: inline-flex; align-items: center; gap: 10px;
  height: 52px; padding: 0 20px 0 16px; border: 1px solid rgba(246,240,228,.14); border-radius: 999px;
  background: var(--ad-night); color: var(--ad-on-dark); cursor: pointer;
  font: 500 15px/1 var(--ad-font); letter-spacing: -.01em;
  box-shadow: 0 1px 0 rgba(255,255,255,.06) inset, 0 10px 30px -8px rgba(20,17,13,.45), 0 2px 6px rgba(20,17,13,.18);
  transition: transform .3s var(--ad-ease), box-shadow .3s var(--ad-ease), opacity var(--ad-morph) var(--ad-ease);
}
.launch:hover { transform: translateY(-2px); box-shadow: 0 1px 0 rgba(255,255,255,.06) inset, 0 16px 36px -10px rgba(11,107,116,.55), 0 2px 6px rgba(20,17,13,.18); }
.launch:focus-visible { outline: 2px solid var(--ad-teal); outline-offset: 3px; }
.launch .mark { width: 22px; height: 18px; flex-shrink: 0; }
/* subtle, occasional pulse: one soft ring every 9 seconds, never constant motion */
.launch::before { content: ""; position: absolute; inset: -5px; border-radius: inherit; border: 1px solid rgba(43,198,198,.5); opacity: 0; pointer-events: none; animation: ad-pulse 9s var(--ad-ease) 3s infinite; }
@keyframes ad-pulse { 0% { opacity: 0; transform: scale(.96); } 4% { opacity: .9; } 16%, 100% { opacity: 0; transform: scale(1.12, 1.3); } }
:host([data-open]) .launch { opacity: 0; pointer-events: none; transform: scale(.9); }

/* panel: grows out of the pill's spot (clip-path morph from --pill-w x 52px) */
.panel {
  position: fixed; right: var(--ad-gap); bottom: var(--ad-gap); z-index: 2147483001;
  display: flex; flex-direction: column;
  width: min(400px, calc(100vw - 2 * var(--ad-gap)));
  height: min(600px, calc(100dvh - 2 * var(--ad-gap)));
  background: var(--ad-paper-raised); color: var(--ad-ink);
  border: 1px solid var(--ad-rule); border-radius: 18px; overflow: hidden;
  box-shadow: 0 2px 6px rgba(20,17,13,.05), 0 28px 70px -20px rgba(20,17,13,.32);
  font: 400 15px/1.6 var(--ad-font);
}
.panel[hidden] { display: none; }
.panel.morph-in { animation: ad-morph var(--ad-morph) var(--ad-ease); }
.panel.morph-out { animation: ad-morph-out var(--ad-morph) var(--ad-ease) forwards; }
/* two named keyframes: reusing one name with "reverse" wouldn't restart the animation */
@keyframes ad-morph {
  from { clip-path: inset(calc(100% - 52px) 0 0 calc(100% - var(--pill-w, 160px)) round 26px); background: var(--ad-night); }
  to { clip-path: inset(0 0 0 0 round 18px); }
}
@keyframes ad-morph-out {
  from { clip-path: inset(0 0 0 0 round 18px); }
  to { clip-path: inset(calc(100% - 52px) 0 0 calc(100% - var(--pill-w, 160px)) round 26px); background: var(--ad-night); }
}

.bar { display: flex; align-items: center; gap: 12px; padding: 12px 10px 12px 14px; border-bottom: 1px solid var(--ad-rule); background: var(--ad-paper); }
.avatar { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0; background: var(--ad-night); }
.avatar .mark { width: 20px; height: 16px; }
.head { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin-inline-end: auto; }
.name { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; letter-spacing: -.01em; line-height: 1; }
.badge { font: 500 10px/1 var(--ad-mono); letter-spacing: .1em; text-transform: uppercase; color: var(--ad-teal); border: 1px solid color-mix(in oklab, var(--ad-teal) 35%, transparent); border-radius: 999px; padding: 3px 7px; }
.status { font: 400 12px/1.2 var(--ad-mono); color: var(--ad-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ibtn { display: grid; place-items: center; width: 34px; height: 34px; border: 0; border-radius: 8px; background: transparent; color: var(--ad-muted); cursor: pointer; text-decoration: none; transition: color .18s, background-color .18s; }
.ibtn:hover { color: var(--ad-ink); background: color-mix(in oklab, var(--ad-ink) 6%, transparent); }
.ibtn:focus-visible, .chip:focus-visible, .send:focus-visible, .retry:focus-visible { outline: 2px solid var(--ad-teal); outline-offset: 2px; }

/* conversation */
.log { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 18px 14px 8px; display: flex; flex-direction: column; gap: 14px; scrollbar-width: thin; scrollbar-color: var(--ad-rule) transparent; }
.row { display: flex; gap: 10px; animation: ad-msg .28s var(--ad-ease); }
.row.user { justify-content: flex-end; }
.pic { display: grid; place-items: center; width: 26px; height: 26px; margin-top: 2px; border-radius: 8px; flex-shrink: 0; background: var(--ad-night); }
.pic .mark { width: 15px; height: 12px; }
.msg { max-width: 86%; padding: 10px 14px; font-size: 14.5px; line-height: 1.6; overflow-wrap: anywhere; border-radius: 4px 14px 14px 14px; background: var(--ad-paper); border: 1px solid var(--ad-rule); }
.row.user .msg { border-radius: 14px 14px 4px 14px; background: var(--ad-night); border-color: var(--ad-night); color: var(--ad-on-dark); }
.msg p { margin: 0 0 .55em; } .msg p:last-child { margin-bottom: 0; }
.msg ul, .msg ol { margin: .3em 0 .6em; padding-inline-start: 1.2em; }
.msg li + li { margin-top: .25em; }
.msg h3 { font-size: 14.5px; font-weight: 600; margin: .5em 0 .3em; }
.msg strong { font-weight: 600; }
.msg code { font: .86em var(--ad-mono); background: color-mix(in oklab, var(--ad-ink) 7%, transparent); border-radius: 4px; padding: .1em .35em; }
.msg pre { margin: .5em 0; padding: 10px 12px; overflow-x: auto; border-radius: 8px; background: var(--ad-night); color: #C9C1B3; }
.msg pre code { background: none; padding: 0; color: inherit; }
.msg a { color: var(--ad-teal); text-decoration: underline; text-underline-offset: 3px; }

/* answer states */
.thinking { display: inline-flex; align-items: center; gap: 8px; color: var(--ad-muted); font: 400 13px/1 var(--ad-mono); }
.thinking .mark { width: 18px; height: 15px; }
.msg.streaming > :last-child::after { content: ""; display: inline-block; width: 7px; height: 1em; margin-left: 2px; vertical-align: -.15em; background: var(--ad-teal); animation: ad-caret 1s steps(2) infinite; }
@keyframes ad-caret { 50% { opacity: 0; } }
.note { display: flex; align-items: center; gap: 10px; margin-top: 8px; font: 400 12px/1.3 var(--ad-mono); color: var(--ad-muted); }
.msg.failed { border-color: color-mix(in oklab, #B4432F 35%, var(--ad-rule)); background: color-mix(in oklab, #B4432F 5%, var(--ad-paper)); }
.retry { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: 1px solid var(--ad-rule-dashed); border-radius: 999px; background: transparent; color: var(--ad-ink); font: 500 12px/1 var(--ad-font); cursor: pointer; }
.retry:hover { border-color: var(--ad-teal); color: var(--ad-teal); }

.chips { display: flex; flex-wrap: wrap; gap: 8px; padding-left: 36px; }
.chip { font: 500 13px/1.3 var(--ad-font); text-align: left; color: var(--ad-ink); background: transparent; border: 1px solid var(--ad-rule-dashed); border-radius: 999px; padding: 8px 13px; cursor: pointer; transition: border-color .18s, color .18s, background-color .18s, transform .18s; }
.chip:hover { border-color: var(--ad-teal); color: var(--ad-teal); background: color-mix(in oklab, var(--ad-teal) 6%, transparent); transform: translateY(-1px); }

/* composer */
.dock { padding: 10px 12px; border-top: 1px solid var(--ad-rule); background: var(--ad-paper); }
.field { display: flex; align-items: flex-end; gap: 8px; padding: 6px 6px 6px 14px; border: 1px solid var(--ad-rule); border-radius: 14px; background: var(--ad-paper-raised); transition: border-color .18s, box-shadow .18s; }
.field:focus-within { border-color: var(--ad-teal); box-shadow: 0 0 0 3px color-mix(in oklab, var(--ad-teal) 14%, transparent); }
.input { flex: 1; min-width: 0; max-height: 120px; padding: 7px 0; border: 0; outline: 0; resize: none; background: transparent; color: var(--ad-ink); font: 400 15px/1.45 var(--ad-font); }
.input::placeholder { color: var(--ad-muted); }
.send { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; border: 0; border-radius: 10px; background: var(--ad-teal); color: var(--ad-paper); cursor: pointer; transition: background-color .18s, opacity .18s; }
.send:hover { background: var(--ad-teal-hover); }
.send:disabled { opacity: .4; cursor: default; }
.send.stop { background: var(--ad-night); }
.fine { margin: 8px 2px 0; font: 400 11px/1.3 var(--ad-mono); letter-spacing: .02em; color: var(--ad-muted); text-align: center; }

@keyframes ad-msg { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

/* phones: icon-only launcher, panel becomes a bottom sheet */
@media (max-width: 760px) {
  :host { --ad-gap: 16px; }
  .launch { width: 52px; padding: 0; justify-content: center; }
  .launch .label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .launch .mark { width: 24px; height: 20px; }
  .panel { right: 0; bottom: 0; width: 100%; height: min(100dvh - 40px, 720px); border-radius: 18px 18px 0 0; border-bottom: 0; }
  .input { font-size: 16px; } /* stops iOS zooming on focus */
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
