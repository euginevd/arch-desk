import { EmptyState, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";

const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" });

const greeting = (hour: number) =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

/** What needs this person today. Someone who only runs the app sees how it's running instead. */
export function HomePage({ me }: PageProps) {
  const now = new Date();
  const runsIt = me.roles.every((role) => role === "administrator");
  return (
    <>
      <PageHeader
        eyebrow={today.format(now)}
        title={`${greeting(now.getHours())}, ${me.name.split(" ")[0] ?? me.name}`}
        line={
          runsIt
            ? `How arch-desk is running for ${me.workspace}.`
            : "What needs you today, and what the agents just finished."
        }
      />
      <EmptyState title="Nothing needs you yet.">
        {runsIt
          ? "Health checks and the latest changes show here."
          : "What's waiting for you shows here."}
      </EmptyState>
    </>
  );
}
