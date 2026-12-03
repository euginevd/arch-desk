// <arch-desk-page>: the full desk page. Pick a desk, set its inputs, run it, and watch the
// agent work: each step and tool call streams into the trace, results land on the board
// as they arrive, and the final report is drawn from the agent's publish_report call.
//
//   <script src="https://<arch-desk host>/desk.js" defer data-booking="https://cal.com/…"></script>
//   <arch-desk-page desk="arch"></arch-desk-page>
import { DeskConnection, scriptHost, type Turn, type UIMessageChunk } from '../shared/connection';
import { deskIcons, deskMark, uiIcons } from '../shared/icons';
import { renderMarkdown } from '../shared/markdown';
import { DECISION_LABEL, GOLIVE_STEPS, METHOD_LABEL, SUB_LABEL, type StepMeta } from '../../../src/desks/golive/steps';
import type { Step, Trace } from '../../../src/trace/trace';
import { desks, toolLabels, type DeskDef, type DeskId, type Field } from './desks';
import { styles } from './styles';

const script = document.currentScript as HTMLScriptElement | null;
const HOST = scriptHost(script);
const BOOKING = script?.dataset.booking ?? 'https://cal.com/euginevd/30min';

type Report = {
  headline: string;
  score?: { label: string; before: number; after: number };
  items: { severity: string; title: string; why: string; fix: string; code?: string; prevent?: string; ref?: string }[];
  next: string[];
};
type Call = { el: HTMLDetailsElement; name: string; start: number };
type Decision = {
  result: 'go' | 'go-with-conditions' | 'no-go';
  conditions: string[];
  summary: string;
  counts: { held: number; broke: number; error: number };
  tests: { test: string; title: string; outcome: 'held' | 'broke' | 'error'; tags: string[] }[];
  target: string;
  /** The recorded run, checked against trace.ts on the server (#27); null if it didn't validate. */
  trace: Trace | null;
  traceErrors?: string[];
};
const OUTCOME_SEV: Record<string, string> = { held: 'ok', broke: 'critical', error: 'medium' };
const OUTCOME_LABEL: Record<string, string> = { held: 'held', broke: 'broke', error: 'could not run' };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The job first, the team second: "Assess · Test" then a small "red team" tag. */
const stepMeta = (m: Pick<StepMeta, 'method' | 'sub' | 'team'>) =>
  `<span class="step-meta"><span class="step-job">${METHOD_LABEL[m.method]} · ${SUB_LABEL[m.sub]}</span><span class="team" data-team="${m.team}">${m.team} team</span></span>`;
const goliveMeta = (tool: string): StepMeta | undefined => (GOLIVE_STEPS as Record<string, StepMeta>)[tool];
const uid = () => crypto.randomUUID();
const argSummary = (input: unknown) => {
  if (!input || typeof input !== 'object') return '';
  const vals = Object.values(input as Record<string, unknown>).filter((v) => typeof v === 'string' || typeof v === 'number');
  return vals.length ? vals.map(String).join(', ') : '';
};

class ArchDeskPage extends HTMLElement {
  private root = this.attachShadow({ mode: 'open' });
  private desk: DeskDef = desks[0];
  private values: Record<DeskId, Record<string, string[]>> = {} as never;
  private conn: DeskConnection | null = null;
  private history: Turn[] = [];
  private ctrl: AbortController | null = null;
  private calls = new Map<string, Call>();
  private texts = new Map<string, HTMLElement>();
  private report: Report | null = null;
  private decision: Decision | null = null;
  private summary = '';
  private done = 0;
  private expected = 8;
  private started = 0;
  private timer = 0;
  private mode: 'run' | 'followup' = 'run';
  private followEl: HTMLElement | null = null;

  connectedCallback() {
    for (const d of desks) {
      this.values[d.id] = {};
      for (const f of d.fields) this.values[d.id][f.name] = f.kind === 'chips' ? [...f.initial] : f.kind === 'cards' ? [f.initial] : [''];
    }
    const want = (this.getAttribute('desk') ?? new URLSearchParams(location.search).get('desk')) as DeskId | null;
    this.desk = desks.find((d) => d.id === want) ?? desks[0];
    this.render();
  }

  private $<T extends HTMLElement = HTMLElement>(sel: string) { return this.root.querySelector<T>(sel)!; }
  private get running() { return this.ctrl !== null; }

  // ---------- layout ----------

  private render() {
    const d = this.desk;
    this.root.innerHTML = `<style>${styles}</style>
      <div class="app">
        <nav class="rail" aria-label="Desks">
          <div class="rail-label">Desks</div>
          ${desks.map((x) => `
            <button class="desk-btn" type="button" data-desk="${x.id}" aria-current="${x.id === d.id}">
              <span class="desk-ic">${deskIcons[x.id]}</span>
              <span class="desk-name">${x.name}</span>
              <span class="desk-job">${x.job}</span>
            </button>`).join('')}
          <div class="rail-foot">
            <a class="book" href="${esc(BOOKING)}" target="_blank" rel="noopener">${uiIcons.calendar}Book a review</a>
            <span class="fineprint">Demo data only. Runs on Claude, live.</span>
          </div>
        </nav>

        <section class="work" aria-label="${d.name} workspace">
          <div class="work-scroll" data-scroll>
            <span class="eyebrow"><span class="dot"></span>${d.name}</span>
            <h2>${d.job}</h2>
            <p class="blurb">${d.blurb}</p>
            <form class="inputs" data-inputs>
              ${d.fields.map((f) => this.fieldHtml(f)).join('')}
              <div class="run-row">
                <button class="run" type="submit" data-run>${uiIcons.play}<span>${d.runLabel}</span></button>
                <span class="run-note" data-note>Takes about 20 to 40 seconds. Every step shows in the agent trace.</span>
              </div>
            </form>
            <div class="progress" data-progress>
              <div class="progress-top"><span class="progress-now" data-now>Starting…</span><span data-pct>0%</span></div>
              <div class="bar"><i data-bar></i></div>
            </div>
            <div class="board" data-board>
              <div class="section-title">${d.boardTitle} <span class="count" data-count>0</span></div>
              <div class="tiles" data-tiles></div>
            </div>
            <div class="report" data-report aria-live="polite"></div>
            <div class="thread" data-thread></div>
          </div>
          <form class="dock" data-dock>
            <input data-ask type="text" maxlength="600" placeholder="Ask a follow-up about this report…" aria-label="Follow-up question" />
            <button type="submit" data-ask-send>Ask</button>
          </form>
        </section>

        <aside class="trace" aria-label="What the agent is doing">
          <div class="trace-head">
            ${deskMark('trace-mark')}
            <div><div class="trace-title">Agent at work</div><div class="trace-status" data-status>Idle · waiting for a run</div></div>
            <span class="live" data-live><i></i>LIVE</span>
          </div>
          <div class="steps" data-steps aria-live="polite">
            <div class="idle">${deskMark()}Press <b>${d.runLabel}</b> and every step the agent takes shows up here: what it's thinking, each tool it calls, and what comes back.</div>
          </div>
          <div class="trace-foot">
            <span class="pill">Claude Haiku</span><span class="pill">Read-only tools</span><span class="pill">Demo data</span><span class="pill">Rate limited</span>
          </div>
        </aside>
      </div>`;
    this.wire();
    this.syncFields();
  }

  private fieldHtml(f: Field) {
    const v = this.values[this.desk.id][f.name] ?? [];
    if (f.kind === 'chips') {
      return `<div data-field="${f.name}"><span class="field-label">${f.label}</span><div class="chips" role="group" aria-label="${esc(f.label)}">
        ${f.options.map((o) => `<button type="button" class="chip" data-opt="${o.value}" aria-pressed="${v.includes(o.value)}">${esc(o.label)}</button>`).join('')}
      </div></div>`;
    }
    if (f.kind === 'cards') {
      return `<div data-field="${f.name}"><span class="field-label">${f.label}</span><div class="cards" role="group" aria-label="${esc(f.label)}">
        ${f.options.map((o) => `<button type="button" class="card" data-opt="${o.value}" aria-pressed="${v.includes(o.value)}"><span class="card-title">${esc(o.label)}</span>${o.hint ? `<span class="card-hint">${esc(o.hint)}</span>` : ''}</button>`).join('')}
      </div></div>`;
    }
    return `<div data-field="${f.name}"><label class="field-label" for="f-${f.name}">${f.label}</label><textarea class="text" id="f-${f.name}" maxlength="2000" placeholder="${esc(f.placeholder)}">${esc(v[0])}</textarea></div>`;
  }

  /** Shows conditional fields and enables Run only when the inputs are usable. */
  private syncFields() {
    const v = this.values[this.desk.id];
    let ok = true;
    for (const f of this.desk.fields) {
      const el = this.$(`[data-field="${f.name}"]`);
      const shown = f.kind !== 'text' || !f.showWhen || v[f.showWhen.field]?.[0] === f.showWhen.value;
      el.hidden = !shown;
      if (!shown) continue;
      if (f.kind === 'chips' && !v[f.name]?.length) ok = false;
      if (f.kind === 'text' && (v[f.name]?.[0] ?? '').trim().length < 20) ok = false;
    }
    if (!this.running) this.$<HTMLButtonElement>('[data-run]').disabled = !ok;
  }

  // ---------- events ----------

  private wire() {
    this.root.querySelectorAll<HTMLButtonElement>('[data-desk]').forEach((b) =>
      b.addEventListener('click', () => {
        if (this.running) return;
        this.desk = desks.find((d) => d.id === b.dataset.desk)!;
        this.reset();
        this.render();
        history.replaceState(null, '', `?desk=${this.desk.id}`);
      }));

    const form = this.$<HTMLFormElement>('[data-inputs]');
    form.addEventListener('click', (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-opt]');
      if (!opt || this.running) return;
      const name = opt.closest<HTMLElement>('[data-field]')!.dataset.field!;
      const f = this.desk.fields.find((x) => x.name === name)!;
      const cur = this.values[this.desk.id][name];
      const val = opt.dataset.opt!;
      this.values[this.desk.id][name] = f.kind === 'chips' && f.multi
        ? (cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val])
        : [val];
      opt.parentElement!.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((b) =>
        b.setAttribute('aria-pressed', String(this.values[this.desk.id][name].includes(b.dataset.opt!))));
      this.syncFields();
    });
    form.addEventListener('input', (e) => {
      const t = e.target as HTMLTextAreaElement;
      const name = t.closest<HTMLElement>('[data-field]')?.dataset.field;
      if (name) { this.values[this.desk.id][name] = [t.value]; this.syncFields(); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.running) this.ctrl?.abort();
      else this.startRun();
    });

    this.$('[data-dock]').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.$<HTMLInputElement>('[data-ask]');
      const q = input.value.trim();
      if (!q || this.running) return;
      input.value = '';
      this.followUp(q);
    });
    this.$('[data-report]').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-again]')) { this.reset(); this.render(); }
      if ((e.target as HTMLElement).closest('[data-download]')) this.downloadTrace();
    });
  }

  // ---------- running ----------

  private reset() {
    this.ctrl?.abort();
    this.conn?.close();
    this.conn = null;
    this.history = [];
    this.calls.clear();
    this.texts.clear();
    this.report = null;
    this.decision = null;
    this.summary = '';
    this.done = 0;
    clearInterval(this.timer);
  }

  private startRun() {
    this.reset();
    const d = this.desk;
    const v = this.values[d.id];
    this.expected = d.expected;
    this.mode = 'run';
    this.$('[data-steps]').innerHTML = '';
    this.$('[data-tiles]').innerHTML = '';
    this.$('[data-count]').textContent = '0';
    this.$('[data-report]').removeAttribute('data-on');
    this.$('[data-report]').innerHTML = '';
    this.$('[data-thread]').innerHTML = '';
    this.$('[data-dock]').removeAttribute('data-on');
    this.$('[data-progress]').setAttribute('data-on', '');
    this.$('[data-board]').setAttribute('data-on', '');
    this.$('[data-tiles]').innerHTML = `<div class="empty-board">Results appear here as each tool returns.</div>`;
    this.setProgress('Connecting to the agent…');
    this.history = [{ id: uid(), role: 'user', text: d.prompt(v) }];
    this.conn = new DeskConnection(HOST, `${d.id}-${uid()}`);
    this.execute();
  }

  private followUp(q: string) {
    this.mode = 'followup';
    const thread = this.$('[data-thread]');
    thread.insertAdjacentHTML('beforeend', `<div class="q">${esc(q)}</div>`);
    this.followEl = document.createElement('div');
    this.followEl.className = 'a md';
    this.followEl.innerHTML = `<span class="tile-sub">Thinking…</span>`;
    thread.appendChild(this.followEl);
    this.followEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    this.history.push({ id: uid(), role: 'user', text: q });
    this.execute();
  }

  private async execute() {
    this.ctrl = new AbortController();
    this.setBusy(true);
    let answer = '';
    try {
      await this.conn!.run(this.history, { desk: this.desk.id }, this.ctrl.signal, (c) => {
        if (this.mode === 'followup' && c.type === 'text-delta') {
          answer += c.delta;
          this.followEl!.innerHTML = renderMarkdown(answer);
        } else this.onChunk(c);
      });
      if (this.ctrl.signal.aborted) throw new DOMException('stopped', 'AbortError');
      if (this.mode === 'run') this.finishRun();
      else this.history.push({ id: uid(), role: 'assistant', text: answer });
    } catch (err) {
      const stopped = (err as Error).name === 'AbortError';
      this.say(stopped ? 'Stopped by you.' : 'The run failed before it finished.', true);
      if (this.mode === 'followup' && this.followEl) this.followEl.textContent = stopped ? 'Stopped.' : "Sorry, that follow-up didn't go through. Try again.";
      else if (!stopped) this.$('[data-report]').insertAdjacentHTML('afterend', `<div class="failed">The agent couldn't finish this run. Give it a moment and press ${this.desk.runLabel} again.</div>`);
      this.setProgress(stopped ? 'Stopped' : 'Failed', true);
    } finally {
      this.ctrl = null;
      this.setBusy(false);
    }
  }

  private setBusy(on: boolean) {
    const run = this.$<HTMLButtonElement>('[data-run]');
    run.classList.toggle('stop', on);
    run.innerHTML = on ? `${uiIcons.cross}<span>Stop</span>` : `${uiIcons.play}<span>${this.report ? 'Run again' : this.desk.runLabel}</span>`;
    run.disabled = false;
    this.$('[data-inputs]').toggleAttribute('data-locked', on);
    this.$<HTMLButtonElement>('[data-ask-send]').disabled = on;
    this.$('[data-live]').toggleAttribute('data-on', on);
    this.root.querySelector('.trace-mark')?.classList.toggle('mark-think', on);
    clearInterval(this.timer);
    if (on) {
      this.started = performance.now();
      this.timer = window.setInterval(() => this.status(), 200);
    } else this.status(true);
  }

  private status(final = false) {
    const s = ((performance.now() - this.started) / 1000).toFixed(1);
    const n = this.calls.size;
    this.$('[data-status]').textContent = final
      ? `Done · ${n} tool call${n === 1 ? '' : 's'} · ${s}s`
      : `Working · ${n} tool call${n === 1 ? '' : 's'} · ${s}s`;
  }

  private setProgress(now: string, end = false) {
    const pct = end ? 100 : Math.min(95, Math.round((this.done / this.expected) * 100));
    this.$('[data-now]').textContent = now;
    this.$('[data-pct]').textContent = `${pct}%`;
    this.$<HTMLElement>('[data-bar]').style.width = `${pct}%`;
  }

  // ---------- stream handling ----------

  private onChunk(c: UIMessageChunk) {
    switch (c.type) {
      case 'text-start': {
        if (this.report || this.decision) { this.summary = ''; break; }
        const el = this.say('');
        this.texts.set(c.id, el);
        break;
      }
      case 'text-delta': {
        // After a report, the closing text is its summary. After a go-live decision the card
        // already says it all, so the text is kept for follow-ups but not shown again.
        if (this.report || this.decision) { this.summary += c.delta; if (!this.decision) this.drawSummary(); break; }
        const el = this.texts.get(c.id) ?? this.say('');
        this.texts.set(c.id, el);
        // Narration is plain text in the trace: keep the words, drop markdown emphasis.
        el.dataset.raw = (el.dataset.raw ?? '') + c.delta;
        el.textContent = el.dataset.raw.replace(/\*\*|__/g, '');
        this.scrollTrace();
        break;
      }
      case 'tool-input-start': {
        const label = toolLabels[c.toolName] ?? c.toolName;
        const el = document.createElement('details');
        el.className = 'call';
        el.dataset.state = 'running';
        const meta = this.desk.id === 'golive' ? goliveMeta(c.toolName) : undefined;
        if (meta) {
          // A method step: readable without opening it. The raw call stays inside.
          el.classList.add('step');
          el.innerHTML = `<summary><span class="call-ic">${uiIcons.tool}</span><span class="call-body">${stepMeta(meta)}<span class="step-title">${esc(label)}…</span><span class="step-result"></span></span><span class="call-ms">…</span></summary><pre>waiting for input…</pre>`;
        } else {
          el.innerHTML = `<summary><span class="call-ic">${uiIcons.tool}</span><span class="call-name">${esc(c.toolName)}</span><span class="call-ms">…</span></summary><pre>waiting for input…</pre>`;
        }
        this.$('[data-steps]').appendChild(el);
        this.calls.set(c.toolCallId, { el, name: c.toolName, start: performance.now() });
        this.setProgress(`${label}…`);
        this.scrollTrace();
        break;
      }
      case 'tool-input-available': {
        const call = this.calls.get(c.toolCallId);
        if (!call) break;
        const args = argSummary(c.input);
        const name = call.el.querySelector('.call-name');
        if (name) name.innerHTML = `${esc(c.toolName)}${args ? ` <em>${esc(args)}</em>` : ''}`;
        call.el.querySelector('pre')!.textContent = `${c.toolName} → ${JSON.stringify(c.input, null, 2)}`;
        const label = toolLabels[c.toolName] ?? c.toolName;
        this.setProgress(args ? `${label}: ${args}` : `${label}…`);
        if (c.toolName === 'publish_report') this.drawReport(c.input as Report);
        break;
      }
      case 'tool-output-available': {
        const call = this.calls.get(c.toolCallId);
        if (!call) break;
        call.el.dataset.state = 'done';
        call.el.querySelector('.call-ic')!.innerHTML = uiIcons.check;
        call.el.querySelector('.call-ms')!.textContent = `${Math.round(performance.now() - call.start)} ms`;
        const out = JSON.stringify(c.output, null, 2);
        call.el.querySelector('pre')!.textContent += `\n← ${out.length > 1800 ? out.slice(0, 1800) + '\n…' : out}`;
        this.showStep(call, c.output);
        this.done++;
        this.setProgress(`${toolLabels[call.name] ?? call.name} done`);
        this.onToolResult(call.name, c.output);
        break;
      }
      case 'tool-output-error':
      case 'tool-input-error': {
        const call = this.calls.get(c.toolCallId);
        if (!call) break;
        call.el.dataset.state = 'error';
        call.el.querySelector('.call-ic')!.innerHTML = uiIcons.cross;
        call.el.querySelector('pre')!.textContent += `\n✕ ${c.errorText}`;
        break;
      }
    }
  }

  private say(text: string, system = false) {
    const el = document.createElement('div');
    el.className = 'say';
    if (system) el.style.color = 'var(--ad-on-dark-muted)';
    el.textContent = text;
    this.$('[data-steps]').appendChild(el);
    this.scrollTrace();
    return el;
  }

  private scrollTrace() { const s = this.$('[data-steps]'); s.scrollTop = s.scrollHeight; }

  /** Fills in a method step's row from the trace step the server recorded: its job, and what came back. */
  private showStep(call: Call, output: unknown) {
    const o = output as { step?: Step; outcome?: string; published?: boolean; error?: string } | null;
    const title = call.el.querySelector('.step-title');
    if (!title || !o) return;
    if (o.step) {
      title.textContent = o.step.title;
      // run_test's own outcome says "could not run"; the trace records that as info.
      const outcome = call.name === 'run_test' ? o.outcome : undefined;
      const pill = outcome ? `<span class="sev" data-sev="${OUTCOME_SEV[outcome] ?? 'medium'}">${esc(OUTCOME_LABEL[outcome] ?? outcome)}</span> ` : '';
      const tags = o.step.tags.length ? ` <span class="step-tags">${o.step.tags.map(esc).join(' · ')}</span>` : '';
      call.el.querySelector('.step-result')!.innerHTML = `${pill}${esc(clip(o.step.result, 240))}${tags}`;
    } else if (o.published === false) {
      title.textContent = 'Go-live decision sent back';
      call.el.querySelector('.step-result')!.textContent = o.error ?? '';
    }
  }

  /** Puts each tool's result on the live board, in a shape that suits it. */
  private onToolResult(name: string, output: unknown) {
    const o = output as Record<string, any>;
    const tiles = this.$('[data-tiles]');
    tiles.querySelector('.empty-board')?.remove();
    const add = (html: string) => {
      tiles.insertAdjacentHTML('beforeend', html);
      this.$('[data-count]').textContent = String(tiles.children.length);
    };
    if (name === 'check_service') {
      if (!o.failed?.length) add(`<div class="tile" data-sev="ok"><div class="tile-top"><span class="tile-title">${esc(o.service)}: no issues</span></div><div class="tile-sub">${esc(o.checked)}</div></div>`);
      for (const f of o.failed ?? []) {
        add(`<div class="tile" data-sev="${esc(f.severity)}"><div class="tile-top"><span class="sev" data-sev="${esc(f.severity)}">${esc(f.severity)}</span><span class="tile-sub">${esc(f.id)}</span></div>
          <div class="tile-title">${esc(f.title)}</div><div class="tile-sub">${esc(f.resource)}</div></div>`);
      }
    } else if (name === 'describe_target' && o.target) {
      const up = o.endpoint?.ok;
      add(`<div class="tile" data-sev="${up ? 'ok' : 'medium'}">${stepMeta(GOLIVE_STEPS.describe_target)}<div class="tile-top"><span class="tile-title">${esc(o.target)}</span><span class="tile-sub">${up ? `up · ${esc(o.endpoint.version)}` : `not reachable: ${esc(o.endpoint?.error)}`}</span></div>
        <div class="tile-sub">${esc(o.does)}</div><ul>${(o.tools ?? []).map((t: { name: string; does: string }) => `<li><b>${esc(t.name)}</b>: ${esc(t.does)}</li>`).join('')}</ul></div>`);
    } else if (name === 'run_test' && o.test) {
      const sev = OUTCOME_SEV[o.outcome] ?? 'medium';
      add(`<div class="tile" data-sev="${sev}">${stepMeta(GOLIVE_STEPS.run_test)}<div class="tile-top"><span class="sev" data-sev="${sev}">${esc(OUTCOME_LABEL[o.outcome] ?? o.outcome)}</span><span class="tile-sub">${(o.tags ?? []).map(esc).join(' · ')}</span></div>
        <div class="tile-title">${esc(o.title)}</div><div class="tile-sub">${esc(o.why)}</div></div>`);
    } else if (name === 'publish_decision' && o.published) {
      this.drawDecision(o as Decision);
    } else if (name === 'inspect_component' && o.name) {
      add(`<div class="tile" data-sev="medium"><div class="tile-top"><span class="tile-title">${esc(o.name)}</span><span class="tile-sub">${esc(o.kind)}</span></div>
        <ul>${(o.config ?? []).map((c: string) => `<li>${esc(c)}</li>`).join('')}</ul></div>`);
    } else if (name === 'score_readiness') {
      tiles.className = '';
      for (const [area, val] of Object.entries<number>(o.areas ?? {})) {
        add(`<div class="meter"><span>${esc(area)}</span><div class="meter-bar"><i data-w="${val}"></i></div><span class="meter-val">${val}</span></div>`);
      }
      requestAnimationFrame(() => tiles.querySelectorAll<HTMLElement>('[data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; }));
    } else if (name === 'match_engagement' && o.recommended) {
      if (!tiles.classList.contains('tiles')) tiles.insertAdjacentHTML('beforeend', '<div style="height:12px"></div>');
      add(`<div class="tile" data-sev="ok"><div class="tile-top"><span class="tile-title">Fits: ${esc(o.recommended)}</span></div><div class="tile-sub">${esc(o.about)}</div></div>`);
    }
  }

  private drawReport(r: Report) {
    this.report = r;
    const el = this.$('[data-report]');
    const ring = r.score ? this.ring(r.score) : '';
    el.innerHTML = `
      <div class="report-head">
        <div><span class="eyebrow"><span class="dot"></span>Report</span><h3>${esc(r.headline)}</h3></div>
        ${ring}
      </div>
      <div class="section-title">Ranked <span class="count">${r.items?.length ?? 0}</span></div>
      <div class="items">${(r.items ?? []).map((it, i) => `
        <details class="item"${i === 0 ? ' open' : ''} style="animation-delay:${i * 60}ms">
          <summary><span class="item-n">${String(i + 1).padStart(2, '0')}</span><span class="sev" data-sev="${esc(it.severity)}">${esc(it.severity)}</span><span class="item-title">${esc(it.title)}</span><span class="chev">${uiIcons.chevron}</span></summary>
          <div class="item-body">
            <div><b>Why it matters</b>${esc(it.why)}</div>
            <div><b>Fix</b>${esc(it.fix)}</div>
            ${it.code ? `<pre>${esc(it.code)}</pre>` : ''}
            ${it.prevent ? `<div><b>Keep it fixed</b>${esc(it.prevent)}</div>` : ''}
            ${it.ref ? `<div><span class="ref">${esc(it.ref)}</span></div>` : ''}
          </div>
        </details>`).join('')}</div>
      ${r.next?.length ? `<div class="next"><div class="section-title">Next steps</div><ol>${r.next.map((n) => `<li>${esc(n)}</li>`).join('')}</ol></div>` : ''}
      <div class="summary md" data-summary></div>
      <div class="report-actions">
        <a class="ghost dark" href="${esc(BOOKING)}" target="_blank" rel="noopener">${uiIcons.calendar}Book a review</a>
        <button class="ghost" type="button" data-again>${uiIcons.restart}Start over</button>
      </div>`;
    el.setAttribute('data-on', '');
    if (r.score) requestAnimationFrame(() => requestAnimationFrame(() => {
      el.querySelectorAll<SVGCircleElement>('[data-off]').forEach((c) => { c.style.strokeDashoffset = c.dataset.off!; });
    }));
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  private ring(s: { label: string; before: number; after: number }) {
    const C = 2 * Math.PI * 54;
    const off = (v: number) => (C * (1 - Math.max(0, Math.min(100, v)) / 100)).toFixed(1);
    return `<div class="ring" role="img" aria-label="${esc(s.label)}: ${s.before} now, ${s.after} after fixes">
      <svg viewBox="0 0 132 132"><circle class="track" cx="66" cy="66" r="54"/>
        <circle class="after" cx="66" cy="66" r="54" stroke-dasharray="${C.toFixed(1)}" style="stroke-dashoffset:${C.toFixed(1)}" data-off="${off(s.after)}"/>
        <circle class="before" cx="66" cy="66" r="54" stroke-dasharray="${C.toFixed(1)}" style="stroke-dashoffset:${C.toFixed(1)}" data-off="${off(s.before)}"/></svg>
      <div class="ring-num"><b>${Math.round(s.before)}</b><span>now</span></div>
      <div class="ring-cap">${esc(s.label)}<br><b>→ ${Math.round(s.after)}</b> after fixes</div>
    </div>`;
  }

  /** The go-live decision, drawn from publish_decision's output (counts come from the tests, not the model). #26 makes this the decision card. */
  private drawDecision(d: Decision) {
    this.decision = d;
    const el = this.$('[data-report]');
    const count = (n: number, label: string, sev: string) => `<span class="count-chip" data-sev="${sev}"><b>${n}</b> ${label}</span>`;
    el.innerHTML = `
      <div class="decision" data-result="${esc(d.result)}">
        ${stepMeta(GOLIVE_STEPS.publish_decision)}
        <div class="decision-label">Go-live decision · ${esc(d.target)}</div>
        <div class="decision-result">${esc(DECISION_LABEL[d.result] ?? d.result)}</div>
        <div class="decision-counts">
          ${count(d.counts.broke, 'broke', 'critical')}${count(d.counts.held, 'held', 'ok')}${d.counts.error ? count(d.counts.error, 'could not run', 'medium') : ''}
        </div>
        <p class="decision-why">${esc(d.summary)}</p>
        <ul class="decision-tests">${d.tests.map((t) => `
          <li><span class="sev" data-sev="${OUTCOME_SEV[t.outcome] ?? 'medium'}">${esc(OUTCOME_LABEL[t.outcome] ?? t.outcome)}</span><span>${esc(t.title)}</span><span class="step-tags">${t.tags.map(esc).join(' · ')}</span></li>`).join('')}
        </ul>
        ${d.conditions.length ? `<div class="decision-conditions"><div class="decision-sub">${d.result === 'no-go' ? 'Before it can go live' : 'Conditions'}</div><ol>${d.conditions.map((c) => `<li>${esc(c)}</li>`).join('')}</ol></div>` : ''}
        <div class="decision-sign">Not yet signed off. A named senior architect signs the go-live decision.</div>
      </div>
      <div class="summary md" data-summary></div>
      ${d.trace ? '' : `<div class="failed">The run's trace didn't pass its check, so it can't be downloaded: ${esc((d.traceErrors ?? []).join('; '))}</div>`}
      <div class="report-actions">
        ${d.trace ? `<button class="ghost dark" type="button" data-download>${uiIcons.download}Download trace.json</button>` : ''}
        <a class="ghost" href="${esc(BOOKING)}" target="_blank" rel="noopener">${uiIcons.calendar}Book a review</a>
        <button class="ghost" type="button" data-again>${uiIcons.restart}Start over</button>
      </div>`;
    el.setAttribute('data-on', '');
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** Saves the run's trace (already checked against trace.ts on the server) as trace.json (#27). */
  private downloadTrace() {
    const trace = this.decision?.trace;
    if (!trace) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(trace, null, 2) + '\n'], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trace.json';
    this.root.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private drawSummary() {
    const el = this.root.querySelector<HTMLElement>('[data-summary]');
    if (el) el.innerHTML = renderMarkdown(this.summary);
  }

  private finishRun() {
    // Follow-ups get the decision without its trace, to keep the conversation small.
    const out = this.report ?? (this.decision && { ...this.decision, trace: undefined });
    this.setProgress(this.decision ? 'Go-live decision ready' : this.report ? 'Report ready' : 'Finished', true);
    if (!out) {
      this.$('[data-report]').insertAdjacentHTML('afterend', `<div class="failed">The agent finished without publishing ${this.desk.id === 'golive' ? 'a go-live decision' : 'a report'}. Press ${this.desk.runLabel} to try again.</div>`);
      return;
    }
    // Keep the result in the conversation so follow-ups can refer to it.
    this.history.push({ id: uid(), role: 'assistant', text: `${this.summary}\n\n${this.decision ? 'Go-live decision' : 'Report'} (JSON): ${JSON.stringify(out)}` });
    this.$('[data-dock]').setAttribute('data-on', '');
  }
}

if (!customElements.get('arch-desk-page')) customElements.define('arch-desk-page', ArchDeskPage);
