import {
  ChartColumn,
  FileCheck,
  Globe,
  House,
  Layers,
  ListChecks,
  Plug,
  ShieldCheck,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { PageId } from "./routes";

export const ICONS: Record<PageId, LucideIcon> = {
  home: House,
  reviews: ShieldCheck,
  actions: ListChecks,
  evidence: FileCheck,
  "essential-eight": Layers,
  reports: ChartColumn,
  risk: TriangleAlert,
  trust: Globe,
  integrations: Plug,
  people: Users,
};
