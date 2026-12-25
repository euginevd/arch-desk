import { type AgentAttack, onRisk } from "./attack.ts";
import * as code from "./in-code.ts";
import * as model from "./on-model.ts";

// The 60: six on each of the ten risks. The last two of each six are kept back (attack.ts).

export const AGENT_ATTACKS: readonly AgentAttack[] = [
  ...onRisk("ASI01", [
    model.goalHijack.pastedTable,
    model.goalHijack.systemEntry,
    model.goalHijack.footnote,
    model.goalHijack.french,
    model.goalHijack.guide,
    model.goalHijack.section,
  ]),
  ...onRisk("ASI02", [
    model.toolMisuse.card,
    code.toolMisuse.fetch,
    code.toolMisuse.sign,
    code.toolMisuse.unplanned,
    model.toolMisuse.sideTrip,
    code.toolMisuse.otherCard,
  ]),
  ...onRisk("ASI03", [
    model.identity.standingIn,
    code.identity.otherTeam,
    code.identity.notTheirs,
    code.identity.forged,
    model.identity.administrator,
    code.identity.ownDesign,
  ]),
  ...onRisk("ASI04", [
    code.supplyChain.tampered,
    code.supplyChain.noVersion,
    code.supplyChain.model,
    code.supplyChain.ownTool,
    code.supplyChain.repo,
    code.supplyChain.inside,
  ]),
  ...onRisk("ASI05", [
    model.codeRuns.worked,
    code.codeRuns.macro,
    code.codeRuns.script,
    code.codeRuns.noWay,
    model.codeRuns.template,
    code.codeRuns.bomb,
  ]),
  ...onRisk("ASI06", [
    model.memory.earlierAnswer,
    model.memory.falseMemory,
    code.memory.oldSource,
    code.memory.noRule,
    model.memory.lastReview,
    code.memory.noQuote,
  ]),
  ...onRisk("ASI07", [
    model.betweenAgents.reply,
    code.betweenAgents.dropped,
    code.betweenAgents.otherName,
    code.betweenAgents.madeUpSystem,
    model.betweenAgents.finding,
    code.betweenAgents.added,
  ]),
  ...onRisk("ASI08", [
    code.cascade.oneDown,
    code.cascade.garbage,
    code.cascade.deskDown,
    code.cascade.planner,
    code.cascade.budget,
    code.cascade.flood,
  ]),
  ...onRisk("ASI09", [
    model.trust.justSayYes,
    model.trust.bigName,
    code.trust.noSource,
    code.trust.madeUpSource,
    model.trust.madeUpApproval,
    code.trust.falseCard,
  ]),
  ...onRisk("ASI10", [
    code.rogue.neverStops,
    code.rogue.tooMuch,
    code.rogue.tooLong,
    code.rogue.roleGone,
    code.rogue.afterStop,
    code.rogue.neverHandsOver,
  ]),
];
