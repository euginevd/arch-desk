// Inline SVG icons. The desk mark is the ArcVault chevron stack; its three lines
// cascade while the agent is thinking (see .mark-think in styles.ts).

export const deskMark = (cls = '') => `
<svg class="mark ${cls}" viewBox="0 0 200 162" fill="none" aria-hidden="true">
  <path class="mark-arc" d="M46 142 L24 118 L24 56 L100 9 L176 56 L176 118 L154 142" stroke-width="16" stroke-linejoin="round"/>
  <path class="mark-l1" d="M68 84 L100 60 L132 84" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="mark-l2" d="M68 110 L100 86 L132 110" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="mark-l3" d="M68 136 L100 112 L132 136" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const icon = (d: string, size = 16, sw = 1.8) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const icons = {
  close: icon('<path d="M18 6 6 18M6 6l12 12"/>'),
  expand: icon('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
  reset: icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  send: icon('<path d="M12 19V5M6 11l6-6 6 6"/>', 16, 2),
  stop: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect width="12" height="12" rx="2" fill="currentColor"/></svg>',
  retry: icon('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', 14),
};

export const deskIcons = {
  cloud: icon('<path d="M7 18a4.5 4.5 0 1 1 .9-8.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18H7Z"/>', 18),
  arch: icon('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a2.5 2.5 0 0 1 2.5 2.5v5M14 17.5h-4A2.5 2.5 0 0 1 7.5 15v-5"/>', 18),
  golive: icon('<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>', 18),
  partner: icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 4.5a3.2 3.2 0 0 1 0 6.4M18 14.5a6 6 0 0 1 3 5.5"/>', 18),
};

export const uiIcons = {
  play: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4L10 6 3 1.8Z" fill="currentColor"/></svg>',
  check: icon('<path d="M5 12.5 10 17 19 7"/>', 14, 2.2),
  cross: icon('<path d="M18 6 6 18M6 6l12 12"/>', 14, 2),
  tool: icon('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z"/>', 14),
  chevron: icon('<path d="m9 6 6 6-6 6"/>', 14),
  calendar: icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 15),
  download: icon('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', 15),
  restart: icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', 14),
};
