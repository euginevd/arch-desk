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
