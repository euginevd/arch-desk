// ArcVault site tokens as CSS variables on the component host. A host page can override
// any --ad-* variable on the element.
export const tokens = /* css */ `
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
  --ad-teal-bright: #2BC6C6;
  --ad-night: #07090A;
  --ad-night-raised: #12171A;
  --ad-on-dark: #F6F0E4;
  --ad-on-dark-muted: rgba(246, 240, 228, .62);
  --ad-chev-1: #7DE0BC;
  --ad-chev-2: #2BC6C6;
  --ad-chev-3: #1FA6B4;
  --ad-sev-critical: #B4432F;
  --ad-sev-high: #C7742B;
  --ad-sev-medium: #A98A26;
  --ad-sev-low: #6F675B;
  --ad-font: "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
  --ad-mono: "Geist Mono", ui-monospace, "Cascadia Mono", monospace;
  --ad-ease: cubic-bezier(.16, .7, .25, 1);
}
*, *::before, *::after { box-sizing: border-box; }
button, input, textarea, select { font: inherit; color: inherit; }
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

/* rendered markdown */
.md p { margin: 0 0 .55em; } .md p:last-child { margin-bottom: 0; }
.md ul, .md ol { margin: .3em 0 .6em; padding-inline-start: 1.2em; }
.md li + li { margin-top: .25em; }
.md h3 { font-size: 1em; font-weight: 600; margin: .5em 0 .3em; }
.md strong { font-weight: 600; }
.md code { font: .86em var(--ad-mono); background: color-mix(in oklab, var(--ad-ink) 7%, transparent); border-radius: 4px; padding: .1em .35em; }
.md pre { margin: .5em 0; padding: 10px 12px; overflow-x: auto; border-radius: 8px; background: var(--ad-night); color: #C9C1B3; }
.md pre code { background: none; padding: 0; color: inherit; }
.md a { color: var(--ad-teal); text-decoration: underline; text-underline-offset: 3px; }
`;
