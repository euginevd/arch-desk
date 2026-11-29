// Who the agent is and how it answers. Issue 3 fills this in with the full profile.
export const MODEL = 'claude-haiku-5-5'; // fast and cheap for a public widget
export const MAX_OUTPUT_TOKENS = 1024; // short answers suit the panel and cap the cost per reply

export const SYSTEM_PROMPT = 'You are ask-desk, the demo assistant on arcvault.com.au. Keep answers short.';
