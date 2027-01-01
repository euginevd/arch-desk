import {
  Bot,
  Building2,
  ClipboardCheck,
  Coins,
  Compass,
  Cpu,
  DoorClosed,
  Files,
  FileText,
  FlaskConical,
  Hammer,
  LayoutGrid,
  Lightbulb,
  ListTree,
  type LucideIcon,
  Map as MapIcon,
  MessageSquareReply,
  MessageSquareText,
  PenLine,
  PencilRuler,
  Route,
  Scale,
  ScanSearch,
  Shapes,
  ShieldAlert,
  ShieldCheck,
  TextQuote,
  TriangleAlert,
  Workflow,
  Wrench,
} from "lucide-react";

/** One icon each. The All portals page's picture uses the same set. */
const ICONS: Partial<Record<string, LucideIcon>> = {
  "chief-architect": Compass,
  "enterprise-architect": Building2,
  "domain-architect": Shapes,
  "solution-architect": PencilRuler,
  "security-architect": ShieldCheck,
  "lead-analyst": ClipboardCheck,
  "test-analyst": FlaskConical,
  "remediation-analyst": Wrench,
  "compliance-analyst": Scale,
  "risk-analyst": TriangleAlert,
  "threat-analyst": ShieldAlert,
  planner: ListTree,
  builder: Hammer,
  verifier: FlaskConical,
  gatekeeper: DoorClosed,
  "request-helper": MessageSquareText,
  "request-adviser": Lightbulb,
  "case-writer": FileText,
  "design-writer": PenLine,
  "design-checker": ScanSearch,
  "document-sorter": Files,
  "section-rewriter": TextQuote,
  "finding-answerer": MessageSquareReply,
  "diagram-redrawer": Workflow,
  "lead-planner": MapIcon,
  "portfolio-planner": LayoutGrid,
  // These four only show on plans from before there were two planners.
  "application-planner": LayoutGrid,
  "technology-planner": Cpu,
  "cost-planner": Coins,
  "roadmap-planner": Route,
};

interface AgentIconProps {
  /** The agent's name, such as "chief-architect". One with no icon of its own gets a plain robot. */
  agent: string;
  large?: boolean;
  /** It isn't on yet, so it's drawn lighter. */
  coming?: boolean;
}

/** An agent's icon. The agent's name is always written beside it, so this is only a picture. */
export function AgentIcon({ agent, large, coming }: AgentIconProps) {
  const Icon = ICONS[agent] ?? Bot;
  return (
    <span
      className={["agent-icon", large && "large", coming && "coming"].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <Icon strokeWidth={1.7} />
    </span>
  );
}
