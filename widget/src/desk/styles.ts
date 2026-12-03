// Desk page styles. Three columns on wide screens: desk picker, workspace, and a dark
// agent trace so the AI's work is the thing that stands out. Stacks on tablets and phones.
import { tokens } from '../shared/tokens';

export const styles = tokens + /* css */ `
:host { display: block; font: 400 15px/1.55 var(--ad-font); color: var(--ad-ink); -webkit-font-smoothing: antialiased; }

.app {
  display: grid; grid-template-columns: 248px minmax(0, 1fr) 360px;
  min-height: min(860px, calc(100dvh - 96px));
  border: 1px solid var(--ad-rule); border-radius: 20px; overflow: hidden;
  background: var(--ad-paper-raised);
  box-shadow: 0 2px 6px rgba(20,17,13,.04), 0 30px 80px -40px rgba(20,17,13,.35);
}

/* ---- left: desk picker ---- */
.rail { display: flex; flex-direction: column; gap: 6px; padding: 20px 14px; border-right: 1px solid var(--ad-rule); background: var(--ad-paper); }
.rail-label { font: 500 11px/1 var(--ad-mono); letter-spacing: .12em; text-transform: uppercase; color: var(--ad-muted); padding: 4px 8px 10px; }
.desk-btn { display: grid; grid-template-columns: 34px 1fr; gap: 2px 10px; align-items: center; width: 100%; padding: 10px; border: 1px solid transparent; border-radius: 12px; background: transparent; text-align: left; cursor: pointer; transition: background-color .18s, border-color .18s; }
.desk-btn:hover { background: color-mix(in oklab, var(--ad-ink) 4%, transparent); }
.desk-btn[aria-current="true"] { background: var(--ad-paper-raised); border-color: var(--ad-rule); box-shadow: 0 1px 2px rgba(20,17,13,.05); }
.desk-btn:focus-visible { outline: 2px solid var(--ad-teal); outline-offset: 2px; }
.desk-ic { grid-row: span 2; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--ad-night); color: var(--ad-teal-bright); }
.desk-btn[aria-current="true"] .desk-ic { background: var(--ad-teal); color: var(--ad-paper); }
.desk-name { font: 500 13.5px/1.2 var(--ad-mono); }
.desk-job { font-size: 13px; line-height: 1.3; color: var(--ad-muted); }
.rail-foot { margin-top: auto; display: flex; flex-direction: column; gap: 10px; padding: 14px 6px 0; border-top: 1px solid var(--ad-rule); }
.book { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 42px; border-radius: 999px; background: var(--ad-night); color: var(--ad-on-dark); font: 500 14px/1 var(--ad-font); text-decoration: none; transition: background-color .18s; }
.book:hover { background: var(--ad-teal); }
.fineprint { font: 400 11.5px/1.45 var(--ad-mono); color: var(--ad-muted); }

/* ---- middle: workspace ---- */
.work { display: flex; flex-direction: column; min-width: 0; }
.work-scroll { flex: 1; overflow-y: auto; padding: 28px 32px 24px; scrollbar-width: thin; scrollbar-color: var(--ad-rule) transparent; }
.eyebrow { display: inline-flex; align-items: center; gap: 8px; font: 500 12px/1 var(--ad-mono); letter-spacing: .06em; color: var(--ad-teal); }
.eyebrow .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ad-teal); }
h2 { margin: 10px 0 8px; font-size: 28px; line-height: 1.15; letter-spacing: -.02em; font-weight: 600; }
.blurb { margin: 0 0 22px; max-width: 62ch; color: var(--ad-ink-soft); }

.inputs { display: flex; flex-direction: column; gap: 18px; padding: 20px; border: 1px solid var(--ad-rule); border-radius: 16px; background: var(--ad-paper); }
.inputs[data-locked] [data-field] { opacity: .55; pointer-events: none; }
.field-label { display: block; margin-bottom: 8px; font: 500 12px/1 var(--ad-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--ad-muted); }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { padding: 8px 14px; border: 1px solid var(--ad-rule-dashed); border-radius: 999px; background: transparent; font: 500 13.5px/1.2 var(--ad-font); cursor: pointer; transition: border-color .15s, background-color .15s, color .15s; }
.chip:hover { border-color: var(--ad-teal); }
.chip[aria-pressed="true"] { background: var(--ad-night); border-color: var(--ad-night); color: var(--ad-on-dark); }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.card { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 1px solid var(--ad-rule); border-radius: 12px; background: var(--ad-paper-raised); text-align: left; cursor: pointer; transition: border-color .15s, box-shadow .15s; }
.card:hover { border-color: var(--ad-rule-dashed); }
.card[aria-pressed="true"] { border-color: var(--ad-teal); box-shadow: 0 0 0 3px color-mix(in oklab, var(--ad-teal) 14%, transparent); }
.card-title { font-weight: 600; font-size: 14px; }
.card-hint { font-size: 12.5px; line-height: 1.4; color: var(--ad-muted); }
textarea.text { width: 100%; min-height: 96px; padding: 10px 12px; border: 1px solid var(--ad-rule); border-radius: 12px; background: var(--ad-paper-raised); resize: vertical; font-size: 14px; outline: none; }
textarea.text:focus { border-color: var(--ad-teal); box-shadow: 0 0 0 3px color-mix(in oklab, var(--ad-teal) 14%, transparent); }
.run-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.run { display: inline-flex; align-items: center; gap: 10px; height: 44px; padding: 0 20px 0 16px; border: 0; border-radius: 999px; background: var(--ad-teal); color: var(--ad-paper); font: 500 15px/1 var(--ad-font); cursor: pointer; transition: background-color .18s, transform .18s; }
.run:hover { background: var(--ad-teal-hover); transform: translateY(-1px); }
.run:disabled { opacity: .5; cursor: default; transform: none; }
.run.stop { background: var(--ad-night); }
.run-note { font: 400 12px/1.3 var(--ad-mono); color: var(--ad-muted); }

/* progress */
.progress { display: none; margin: 26px 0 0; }
.progress[data-on] { display: block; }
.progress-top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; font: 400 12.5px/1 var(--ad-mono); color: var(--ad-muted); }
.progress-now { color: var(--ad-ink); font-family: var(--ad-font); font-size: 14px; font-weight: 500; }
.bar { height: 4px; border-radius: 99px; background: var(--ad-rule); overflow: hidden; }
.bar > i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, var(--ad-teal), var(--ad-teal-bright)); transition: width .5s var(--ad-ease); }

/* live board */
.board { display: none; margin-top: 26px; }
.board[data-on] { display: block; }
.section-title { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; font: 500 12px/1 var(--ad-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--ad-muted); }
.section-title .count { padding: 3px 7px; border-radius: 99px; background: var(--ad-night); color: var(--ad-on-dark); letter-spacing: 0; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.tile { padding: 12px 14px; border: 1px solid var(--ad-rule); border-left-width: 3px; border-radius: 10px; background: var(--ad-paper); animation: ad-pop .45s var(--ad-ease) both; }
.tile[data-sev="critical"] { border-left-color: var(--ad-sev-critical); }
.tile[data-sev="high"] { border-left-color: var(--ad-sev-high); }
.tile[data-sev="medium"] { border-left-color: var(--ad-sev-medium); }
.tile[data-sev="low"] { border-left-color: var(--ad-sev-low); }
.tile[data-sev="ok"] { border-left-color: var(--ad-teal); }
.tile-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.tile-title { font-weight: 600; font-size: 13.5px; line-height: 1.35; }
.tile-sub { font: 400 12px/1.4 var(--ad-mono); color: var(--ad-muted); overflow-wrap: anywhere; }
.tile ul { margin: 6px 0 0; padding-left: 1.1em; font-size: 12.5px; color: var(--ad-ink-soft); }
.sev { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 5px; font: 600 10.5px/1 var(--ad-mono); letter-spacing: .06em; text-transform: uppercase; color: #fff; }
.sev[data-sev="critical"] { background: var(--ad-sev-critical); }
.sev[data-sev="high"] { background: var(--ad-sev-high); }
.sev[data-sev="medium"] { background: var(--ad-sev-medium); }
.sev[data-sev="low"] { background: var(--ad-sev-low); }
.sev[data-sev="ok"] { background: var(--ad-teal); }
.meter { display: grid; grid-template-columns: 150px 1fr 40px; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px dashed var(--ad-rule); animation: ad-pop .45s var(--ad-ease) both; }
.meter-bar { height: 8px; border-radius: 99px; background: var(--ad-rule); overflow: hidden; }
.meter-bar > i { display: block; height: 100%; width: 0; border-radius: inherit; background: var(--ad-teal); transition: width .9s var(--ad-ease); }
.meter-val { font: 500 13px/1 var(--ad-mono); text-align: right; }
.empty-board { padding: 18px; border: 1px dashed var(--ad-rule-dashed); border-radius: 12px; color: var(--ad-muted); font-size: 13.5px; }

/* report */
.report { display: none; margin-top: 30px; padding: 24px; border-radius: 18px; background: var(--ad-paper); border: 1px solid var(--ad-rule); animation: ad-pop .6s var(--ad-ease) both; }
.report[data-on] { display: block; }
.report:has(> .decision) { padding: 0; border: 0; background: none; }
.report-head { display: grid; grid-template-columns: 1fr auto; gap: 24px; align-items: center; margin-bottom: 20px; }
.report-head h3 { margin: 8px 0 0; font-size: 21px; line-height: 1.3; letter-spacing: -.01em; font-weight: 600; }
.ring { position: relative; width: 132px; height: 132px; }
.ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.ring circle { fill: none; stroke-width: 10; }
.ring .track { stroke: var(--ad-rule); }
.ring .after { stroke: color-mix(in oklab, var(--ad-teal) 30%, transparent); stroke-linecap: round; transition: stroke-dashoffset 1.2s var(--ad-ease) .5s; }
.ring .before { stroke: var(--ad-teal); stroke-linecap: round; transition: stroke-dashoffset 1.2s var(--ad-ease); }
.ring-num { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; }
.ring-cap { position: absolute; top: calc(100% + 8px); left: 50%; transform: translateX(-50%); width: 160px; text-align: center; font: 400 11.5px/1.4 var(--ad-mono); color: var(--ad-muted); }
.ring-cap b { color: var(--ad-teal); font-weight: 600; }
.ring { margin-bottom: 44px; }
.ring-num b { font-size: 30px; line-height: 1; letter-spacing: -.02em; }
.ring-num span { margin-top: 4px; font: 400 11px/1.2 var(--ad-mono); color: var(--ad-muted); }
.items { display: flex; flex-direction: column; gap: 8px; }
.item { border: 1px solid var(--ad-rule); border-radius: 12px; background: var(--ad-paper-raised); overflow: hidden; animation: ad-pop .45s var(--ad-ease) both; }
.item summary { display: grid; grid-template-columns: 28px auto 1fr 16px; gap: 10px; align-items: center; padding: 12px 14px; cursor: pointer; list-style: none; }
.item summary::-webkit-details-marker { display: none; }
.item summary:focus-visible { outline: 2px solid var(--ad-teal); outline-offset: -2px; }
.item-n { font: 500 12px/1 var(--ad-mono); color: var(--ad-muted); }
.item-title { font-weight: 600; font-size: 14px; line-height: 1.35; }
.item .chev { color: var(--ad-muted); transition: transform .2s; }
.item[open] .chev { transform: rotate(90deg); }
.item-body { display: grid; gap: 10px; padding: 0 14px 14px 52px; font-size: 14px; color: var(--ad-ink-soft); }
.item-body b { display: block; margin-bottom: 2px; font: 500 11px/1 var(--ad-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--ad-muted); }
.item-body pre { margin: 0; padding: 12px 14px; overflow-x: auto; border-radius: 10px; background: var(--ad-night); color: #CFE9E4; font: 12.5px/1.55 var(--ad-mono); }
.ref { display: inline-block; padding: 3px 8px; border-radius: 6px; background: color-mix(in oklab, var(--ad-teal) 10%, transparent); color: var(--ad-teal); font: 500 12px/1.3 var(--ad-mono); }
.next { margin: 20px 0 0; padding: 16px 18px; border-radius: 12px; background: var(--ad-night); color: var(--ad-on-dark); }
.next ol { margin: 8px 0 0; padding-left: 1.2em; }
.next li + li { margin-top: 4px; }
.next .section-title { color: var(--ad-on-dark-muted); margin: 0; }
.summary { margin-top: 18px; color: var(--ad-ink-soft); }
.report-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
.ghost { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; border: 1px solid var(--ad-rule-dashed); border-radius: 999px; background: transparent; font: 500 14px/1 var(--ad-font); text-decoration: none; cursor: pointer; }
.ghost:hover { border-color: var(--ad-teal); color: var(--ad-teal); }
.ghost.dark { background: var(--ad-night); border-color: var(--ad-night); color: var(--ad-on-dark); }
.ghost.dark:hover { background: var(--ad-teal); border-color: var(--ad-teal); color: var(--ad-paper); }
.failed { margin-top: 24px; padding: 14px 16px; border: 1px solid color-mix(in oklab, var(--ad-sev-critical) 40%, var(--ad-rule)); border-radius: 12px; background: color-mix(in oklab, var(--ad-sev-critical) 6%, var(--ad-paper)); }

/* follow-ups */
.thread { display: flex; flex-direction: column; gap: 12px; margin-top: 18px; }
.q { align-self: flex-end; max-width: 80%; padding: 9px 14px; border-radius: 14px 14px 4px 14px; background: var(--ad-night); color: var(--ad-on-dark); font-size: 14px; }
.a { max-width: 92%; padding: 10px 14px; border-radius: 4px 14px 14px 14px; border: 1px solid var(--ad-rule); background: var(--ad-paper); font-size: 14px; }
.dock { display: none; gap: 8px; padding: 12px 32px 16px; border-top: 1px solid var(--ad-rule); background: var(--ad-paper); }
.dock[data-on] { display: flex; }
.dock input { flex: 1; min-width: 0; height: 42px; padding: 0 14px; border: 1px solid var(--ad-rule); border-radius: 12px; background: var(--ad-paper-raised); outline: none; font-size: 15px; }
.dock input:focus { border-color: var(--ad-teal); box-shadow: 0 0 0 3px color-mix(in oklab, var(--ad-teal) 14%, transparent); }
.dock button { height: 42px; padding: 0 16px; border: 0; border-radius: 12px; background: var(--ad-teal); color: var(--ad-paper); font-weight: 500; cursor: pointer; }
.dock button:disabled { opacity: .45; cursor: default; }

/* ---- right: agent trace ---- */
.trace { display: flex; flex-direction: column; min-width: 0; background: var(--ad-night); color: var(--ad-on-dark); }
.trace-head { display: flex; align-items: center; gap: 12px; padding: 18px 18px 14px; border-bottom: 1px solid rgba(246,240,228,.08); }
.trace-head .mark { width: 26px; height: 21px; }
.trace-title { font-weight: 600; font-size: 14.5px; line-height: 1.2; }
.trace-status { font: 400 11.5px/1.3 var(--ad-mono); color: var(--ad-on-dark-muted); }
.live { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font: 500 11px/1 var(--ad-mono); color: var(--ad-on-dark-muted); }
.live i { width: 7px; height: 7px; border-radius: 50%; background: #4A5056; }
.live[data-on] { color: var(--ad-chev-1); }
.live[data-on] i { background: var(--ad-chev-1); box-shadow: 0 0 0 0 rgba(125,224,188,.6); animation: ad-ping 1.6s ease-out infinite; }
.steps { flex: 1; overflow-y: auto; padding: 14px 18px; display: flex; flex-direction: column; gap: 2px; scrollbar-width: thin; scrollbar-color: #2A3034 transparent; }
.idle { margin: auto 0; padding: 24px 6px; text-align: center; color: var(--ad-on-dark-muted); font-size: 13.5px; }
.idle .mark { width: 44px; height: 36px; margin: 0 auto 14px; opacity: .85; }
.say { padding: 8px 2px 8px 26px; position: relative; font-size: 13.5px; line-height: 1.5; color: #DCD5C8; animation: ad-fade .35s ease both; }
.say::before { content: ""; position: absolute; left: 8px; top: 15px; width: 5px; height: 5px; border-radius: 50%; background: var(--ad-chev-2); }
.call { margin: 4px 0; border: 1px solid rgba(246,240,228,.09); border-radius: 10px; background: var(--ad-night-raised); animation: ad-fade .35s ease both; }
.call summary { display: grid; grid-template-columns: 18px 1fr auto; gap: 8px; align-items: center; padding: 9px 10px; cursor: pointer; list-style: none; }
.call summary::-webkit-details-marker { display: none; }
.call-ic { display: grid; place-items: center; color: var(--ad-on-dark-muted); }
.call[data-state="running"] .call-ic { color: var(--ad-chev-2); animation: ad-spin 1s linear infinite; }
.call[data-state="done"] .call-ic { color: var(--ad-chev-1); }
.call[data-state="error"] .call-ic { color: #F08C78; }
.call-name { font: 500 12.5px/1.3 var(--ad-mono); color: var(--ad-on-dark); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.call-name em { font-style: normal; color: var(--ad-on-dark-muted); }
.call-ms { font: 400 11px/1 var(--ad-mono); color: var(--ad-on-dark-muted); }
.call pre { margin: 0; padding: 0 10px 10px 36px; max-height: 220px; overflow: auto; font: 11.5px/1.5 var(--ad-mono); color: #A9C9C3; white-space: pre-wrap; overflow-wrap: anywhere; }
/* ---- method steps (go-live desk): the job first, the team tag second ---- */
.step-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.step-job { font: 600 10.5px/1.3 var(--ad-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--ad-teal); }
.team { display: inline-flex; align-items: center; gap: 5px; font: 400 10.5px/1.3 var(--ad-mono); color: var(--ad-muted); }
.team::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--team, #999); box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); }
.team[data-team="white"] { --team: #F2EEE6; }
.team[data-team="red"] { --team: #D9573F; }
.team[data-team="green"] { --team: #3FA877; }
.team[data-team="purple"] { --team: #8E6FD1; }
.team[data-team="blue"] { --team: #3F86D1; }
.tile .step-meta { margin-bottom: 8px; }
.call.step summary { align-items: start; }
.call.step .call-ic { margin-top: 1px; }
.call-body { display: grid; gap: 3px; min-width: 0; }
.call .step-job { color: var(--ad-chev-1); }
.call .team { color: var(--ad-on-dark-muted); }
.step-title { font-weight: 500; font-size: 13.5px; line-height: 1.35; color: var(--ad-on-dark); }
.step-result { font-size: 12.5px; line-height: 1.45; color: #C9C1B3; }
.step-result:empty { display: none; }
.step-result .sev { height: 18px; margin-right: 4px; vertical-align: 1px; }
.step-tags { font: 400 11px/1.3 var(--ad-mono); color: var(--ad-muted); }
.call .step-tags { color: var(--ad-on-dark-muted); }

/* ---- the go-live decision card ---- */
.decision { --result: var(--ad-chev-1); padding: 22px 22px 18px; border-radius: 16px; background: var(--ad-night); color: var(--ad-on-dark); border-top: 4px solid var(--result); }
.decision[data-result="no-go"] { --result: #F08C78; }
.decision[data-result="go-with-conditions"] { --result: #E2B654; }
.decision .step-job { color: var(--ad-chev-1); }
.decision .team { color: var(--ad-on-dark-muted); }
.decision-label { margin-top: 14px; font: 500 12px/1.3 var(--ad-mono); color: var(--ad-on-dark-muted); }
.decision-result { margin-top: 4px; font: 600 clamp(30px, 5vw, 40px)/1.05 var(--ad-font); letter-spacing: -.01em; color: var(--result); }
.decision-counts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.count-chip { display: inline-flex; align-items: baseline; gap: 6px; padding: 5px 11px; border-radius: 99px; border: 1px solid rgba(246,240,228,.16); font: 400 13px/1.2 var(--ad-font); color: var(--ad-on-dark-muted); }
.count-chip b { font-size: 16px; color: var(--ad-on-dark); }
.count-chip[data-sev="critical"] b { color: #F08C78; }
.count-chip[data-sev="ok"] b { color: var(--ad-chev-1); }
.decision-why { margin: 14px 0 0; font-size: 15px; line-height: 1.55; color: var(--ad-on-dark); }
.decision-tests { list-style: none; margin: 16px 0 0; padding: 0; display: grid; gap: 8px; }
.decision-tests li { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 14px; }
.decision-tests .step-tags { color: var(--ad-on-dark-muted); }
.decision-conditions { margin-top: 18px; padding-top: 14px; border-top: 1px solid rgba(246,240,228,.1); }
.decision-sub { font: 500 11px/1 var(--ad-mono); letter-spacing: .1em; text-transform: uppercase; color: var(--ad-on-dark-muted); }
.decision-conditions ol { margin: 10px 0 0; padding-left: 20px; display: grid; gap: 6px; font-size: 14px; line-height: 1.5; }
.decision-sign { margin-top: 18px; font: 400 12px/1.4 var(--ad-mono); color: var(--ad-on-dark-muted); }
.trace-foot { display: flex; flex-wrap: wrap; gap: 6px; padding: 12px 18px 16px; border-top: 1px solid rgba(246,240,228,.08); }
.pill { padding: 4px 9px; border: 1px solid rgba(246,240,228,.14); border-radius: 99px; font: 400 11px/1.2 var(--ad-mono); color: var(--ad-on-dark-muted); }

@keyframes ad-pop { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes ad-fade { from { opacity: 0; transform: translateX(-4px); } to { opacity: 1; transform: none; } }
@keyframes ad-spin { to { transform: rotate(360deg); } }
@keyframes ad-ping { 0% { box-shadow: 0 0 0 0 rgba(125,224,188,.55); } 80%, 100% { box-shadow: 0 0 0 7px rgba(125,224,188,0); } }

/* tablets: picker becomes a row of tabs, trace sits under the workspace */
@media (max-width: 1100px) {
  .app { grid-template-columns: 1fr; min-height: 0; }
  .rail { flex-direction: row; flex-wrap: wrap; align-items: stretch; border-right: 0; border-bottom: 1px solid var(--ad-rule); padding: 12px; }
  .rail-label { display: none; }
  .desk-btn { width: auto; flex: 1 1 180px; }
  .rail-foot { display: none; }
  .trace { min-height: 360px; max-height: 70vh; }
}
@media (max-width: 640px) {
  .app { border-radius: 16px; }
  .desk-btn { flex: 1 1 100%; }
  .work-scroll { padding: 22px 16px 18px; }
  h2 { font-size: 24px; }
  .inputs { padding: 16px; }
  .report { padding: 18px 16px; }
  .report-head { grid-template-columns: 1fr; }
  .ring { width: 112px; height: 112px; }
  .item summary { grid-template-columns: auto 1fr 16px; row-gap: 6px; }
  .item-title { grid-column: 1 / -1; grid-row: 2; }
  .item .chev { grid-column: 3; grid-row: 1; }
  .item-body { padding-left: 14px; }
  .meter { grid-template-columns: 1fr 40px; }
  .meter-bar { grid-column: 1 / -1; grid-row: 2; }
  .dock { padding: 10px 16px 14px; }
  .dock input { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
