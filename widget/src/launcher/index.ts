// "Ask ArcVault" launcher and panel, as one embeddable script.
//
//   <script src="https://<arch-desk host>/widget.js" defer
//           data-expand-url="/desk"              (optional: shows the Expand icon)
//           data-starters="Question one|Question two|Question three"></script>
//
// The script mounts an <arch-desk> element whose Shadow DOM holds the UI, and talks
// to the agent on the host the script was loaded from. Any element on the page with
// [data-arch-desk-open] also opens the panel; window.ArchDesk.open() / .close() work too.
import { DeskConnection, type Turn } from '../shared/connection';
import { deskMark, icons } from '../shared/icons';
import { renderMarkdown } from '../shared/markdown';
import { styles } from './styles';

const DEFAULT_STARTERS = [
  'What does ArcVault do?',
  'How do I secure AI agents on AWS?',
  'How does an AI Security Review work?',
];
const GREETING = "Hi, I'm the ArcVault desk. Ask about cloud or AI security, or how ArcVault works.";
const STORE = 'arch-desk';

type State = 'idle' | 'thinking' | 'streaming';
type Config = { host: string; expandUrl: string | null; starters: string[] };

const uid = () => crypto.randomUUID();

function readConfig(): Config {
  const script = document.currentScript as HTMLScriptElement | null;
  const src = script?.src ? new URL(script.src) : new URL(location.href);
  const starters = script?.dataset.starters?.split('|').map((s) => s.trim()).filter(Boolean);
  return {
    host: src.host,
    expandUrl: script?.dataset.expandUrl ?? null,
    starters: starters?.length ? starters : DEFAULT_STARTERS,
  };
}

class ArchDesk extends HTMLElement {
  private cfg!: Config;
  private conn: DeskConnection | null = null;
  private sessionId = uid();
  private history: Turn[] = [];
  private state: State = 'idle';
  private ctrl: AbortController | null = null;
  private opener: HTMLElement | null = null;
  private $!: <T extends HTMLElement>(sel: string) => T;

  init(cfg: Config) {
    this.cfg = cfg;
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? 'null');
      if (saved?.sessionId && Array.isArray(saved.history)) { this.sessionId = saved.sessionId; this.history = saved.history; }
    } catch { /* storage blocked: start fresh */ }

    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${styles}</style>
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="ad-title" hidden>
        <header class="bar">
          <span class="avatar">${deskMark('head-mark')}</span>
          <span class="head">
            <span class="name" id="ad-title">Ask ArcVault <span class="badge">Demo</span></span>
            <span class="status" data-status>Answers from the ArcVault site</span>
          </span>
          ${cfg.expandUrl ? `<a class="ibtn" href="${cfg.expandUrl}" aria-label="Expand to the full desk page" title="Expand">${icons.expand}</a>` : ''}
          <button class="ibtn" type="button" data-reset aria-label="Start a new conversation" title="New conversation">${icons.reset}</button>
          <button class="ibtn" type="button" data-close aria-label="Close">${icons.close}</button>
        </header>
        <div class="log" data-log aria-live="polite"></div>
        <form class="dock" data-form>
          <div class="field">
            <textarea class="input" data-input rows="1" maxlength="2000" placeholder="Ask a cloud or AI security question…" aria-label="Your question"></textarea>
            <button class="send" type="submit" data-send aria-label="Send">${icons.send}</button>
          </div>
          <p class="fine">Demo · AI answers can be wrong · Don't share personal or sensitive details</p>
        </form>
      </section>
      <button class="launch" type="button" data-launch aria-haspopup="dialog" aria-expanded="false">
        ${deskMark('launch-mark')}<span class="label">Ask ArcVault</span>
      </button>`;

    this.$ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    this.wire();
    if (this.history.length) this.restore(); else this.greet();
    this.syncSend();
  }

  // ---- open / close (the pill morphs into the panel) ----

  open(opener?: HTMLElement) {
    const panel = this.$('.panel');
    if (!panel.hidden) return;
    this.opener = opener ?? null;
    this.style.setProperty('--pill-w', `${this.$('.launch').offsetWidth}px`);
    panel.hidden = false;
    panel.classList.remove('morph-out');
    panel.classList.add('morph-in');
    this.toggleAttribute('data-open', true);
    this.$('[data-launch]').setAttribute('aria-expanded', 'true');
    this.$<HTMLTextAreaElement>('[data-input]').focus({ preventScroll: true });
    this.scrollEnd();
  }

  close() {
    const panel = this.$('.panel');
    if (panel.hidden) return;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      panel.hidden = true;
      panel.classList.remove('morph-out');
      this.toggleAttribute('data-open', false);
      (this.opener ?? this.$('[data-launch]')).focus({ preventScroll: true });
      this.opener = null;
    };
    this.$('[data-launch]').setAttribute('aria-expanded', 'false');
    panel.classList.remove('morph-in');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    panel.classList.add('morph-out');
    panel.addEventListener('animationend', done, { once: true });
    setTimeout(done, 400); // fallback if the animation is skipped (hidden tab, odd browsers)
  }

  // ---- conversation ----

  private persist() {
    try { sessionStorage.setItem(STORE, JSON.stringify({ sessionId: this.sessionId, history: this.history })); } catch {}
  }

  private scrollEnd() { const log = this.$('[data-log]'); log.scrollTop = log.scrollHeight; }

  private addRow(role: 'user' | 'assistant', html: string) {
    const row = document.createElement('div');
    row.className = `row ${role}`;
    const msg = document.createElement('div');
    msg.className = 'msg';
    if (role === 'assistant') { row.innerHTML = `<span class="pic">${deskMark()}</span>`; msg.innerHTML = html; }
    else msg.textContent = html;
    row.appendChild(msg);
    this.$('[data-log]').appendChild(row);
    this.scrollEnd();
    return msg;
  }

  private greet() {
    this.$('[data-log]').innerHTML = '';
    this.addRow('assistant', renderMarkdown(GREETING));
    const chips = document.createElement('div');
    chips.className = 'chips';
    chips.dataset.chips = '';
    for (const q of this.cfg.starters) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = q;
      chips.appendChild(b);
    }
    this.$('[data-log]').appendChild(chips);
  }

  private restore() {
    this.$('[data-log]').innerHTML = '';
    for (const t of this.history) this.addRow(t.role, t.role === 'assistant' ? renderMarkdown(t.text) : t.text);
    // A question left unanswered (failed, or the page closed mid-answer) gets a retry.
    if (this.history.at(-1)?.role === 'user') this.showFailed(this.addRow('assistant', ''));
  }

  private showFailed(msg: HTMLElement) {
    msg.classList.add('failed');
    msg.innerHTML = `<p>Sorry, the desk couldn't answer just now.</p>
      <div class="note"><button class="retry" type="button" data-retry>${icons.retry}Try again</button></div>`;
  }

  private setState(s: State) {
    this.state = s;
    const busy = s !== 'idle';
    const send = this.$<HTMLButtonElement>('[data-send]');
    send.classList.toggle('stop', busy);
    send.innerHTML = busy ? icons.stop : icons.send;
    send.setAttribute('aria-label', busy ? 'Stop the answer' : 'Send');
    this.$('.head-mark').classList.toggle('mark-think', s === 'thinking');
    this.$('[data-status]').textContent =
      s === 'thinking' ? 'Thinking…' : s === 'streaming' ? 'Answering…' : 'Answers from the ArcVault site';
    this.syncSend();
  }

  private syncSend() {
    const send = this.$<HTMLButtonElement>('[data-send]');
    send.disabled = this.state === 'idle' && !this.$<HTMLTextAreaElement>('[data-input]').value.trim();
  }

  private async ask(question: string) {
    question = question.trim();
    if (this.state !== 'idle' || !question) return;
    this.$('[data-chips]')?.remove();
    this.addRow('user', question);
    this.history.push({ id: uid(), role: 'user', text: question });
    this.persist();
    await this.answer();
  }

  /** Streams an answer to the last user turn; renders thinking, streaming, done, stopped and failed. */
  private async answer() {
    const msg = this.addRow('assistant', `<span class="thinking">${deskMark('mark-think')}Thinking</span>`);
    this.setState('thinking');
    this.ctrl = new AbortController();
    const timer = setTimeout(() => this.ctrl?.abort('timeout'), 60_000);
    let text = '';
    try {
      this.conn ??= new DeskConnection(this.cfg.host, this.sessionId);
      await this.conn.ask(this.history, this.ctrl.signal, (delta) => {
        if (!text) { this.setState('streaming'); msg.classList.add('streaming'); }
        text += delta;
        msg.innerHTML = renderMarkdown(text);
        this.scrollEnd();
      });
      if (this.ctrl.signal.aborted && this.ctrl.signal.reason !== 'timeout') throw new DOMException('stopped', 'AbortError');
      if (!text) throw new Error('empty answer');
      msg.classList.remove('streaming');
      this.history.push({ id: uid(), role: 'assistant', text });
    } catch (err) {
      msg.classList.remove('streaming');
      const stopped = (err as Error).name === 'AbortError' && this.ctrl?.signal.reason !== 'timeout';
      if (stopped) {
        // Keep what arrived; it becomes part of the conversation.
        if (text) this.history.push({ id: uid(), role: 'assistant', text });
        msg.insertAdjacentHTML('beforeend', `<div class="note">Stopped</div>`);
        if (!text) msg.innerHTML = `<div class="note" style="margin:0">Stopped before an answer</div>`;
      } else {
        this.showFailed(msg);
      }
    } finally {
      clearTimeout(timer);
      this.ctrl = null;
      this.persist();
      this.setState('idle');
    }
  }

  private retry(btn: HTMLElement) {
    if (this.state !== 'idle') return;
    btn.closest('.row')?.remove();
    this.answer();
  }

  private reset() {
    if (this.state !== 'idle') return;
    this.conn?.close();
    this.conn = null;
    this.sessionId = uid();
    this.history = [];
    this.persist();
    this.greet();
    this.$<HTMLTextAreaElement>('[data-input]').focus();
  }

  // ---- events ----

  private wire() {
    const input = this.$<HTMLTextAreaElement>('[data-input]');
    const autosize = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 120)}px`; };

    this.$('[data-launch]').addEventListener('click', () => this.open());
    this.$('[data-close]').addEventListener('click', () => this.close());
    this.$('[data-reset]').addEventListener('click', () => this.reset());
    input.addEventListener('input', () => { autosize(); this.syncSend(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.$<HTMLFormElement>('[data-form]').requestSubmit(); }
    });
    this.$('[data-form]').addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.state !== 'idle') { this.ctrl?.abort(); return; } // the send button is Stop while answering
      const q = input.value;
      input.value = ''; autosize();
      this.ask(q);
    });
    this.$('[data-log]').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const chip = t.closest<HTMLButtonElement>('.chip');
      if (chip) return this.ask(chip.textContent ?? '');
      const retry = t.closest<HTMLElement>('[data-retry]');
      if (retry) this.retry(retry);
    });
    // Escape closes from anywhere while open
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.hasAttribute('data-open')) this.close();
    });
    // [data-arch-desk-open] anywhere on the host page opens the panel
    document.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-arch-desk-open]');
      if (!t) return;
      e.preventDefault();
      this.open(t);
    });
  }
}

declare global { interface Window { ArchDesk?: { open(): void; close(): void } } }

if (!customElements.get('arch-desk')) {
  customElements.define('arch-desk', ArchDesk);
  const cfg = readConfig(); // must run while document.currentScript is set
  const mount = () => {
    const el = document.createElement('arch-desk') as ArchDesk;
    document.body.appendChild(el);
    el.init(cfg);
    window.ArchDesk = { open: () => el.open(), close: () => el.close() };
  };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
}
