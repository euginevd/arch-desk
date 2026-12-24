import { ButtonLink, Panel } from "@arch-desk/ui";
import type { Home, Me } from "../../api";
import { Step, Steps } from "../../components/Steps";
import { href } from "../../route";

type Facts = NonNullable<Home["administrator"]>;

/** Whether anything has come in to review yet. Until then these stay on the page. */
export const hasStarted = ({ model, week }: Facts) => Boolean(model.ran) || week.sentIn > 0;

/** After setup, what gets people using it. None of it holds anything up. */
export function NextSteps({ me, facts }: { me: Me; facts: Facts }) {
  return (
    <Panel title="What to do next" className="next-steps">
      <Steps label="What to do next">
        <Step
          n={1}
          is={facts.people > 1 ? "done" : "now"}
          title="Add your people"
          says={
            facts.people > 1
              ? `${String(facts.people)} people have access.`
              : "Only you have access so far. Add the architects who review, and the project teams who send designs in."
          }
        >
          <ButtonLink small variant="secondary" href={href("settings", "people")}>
            Open People and roles
          </ButtonLink>
        </Step>
        <Step
          n={2}
          is="now"
          title="Send in the first design"
          says="A project team does this from the Requester portal. It can start from one of your templates."
        >
          {me.demo && (
            <ButtonLink small href={href("requester")}>
              Open the Requester portal
            </ButtonLink>
          )}
        </Step>
      </Steps>
    </Panel>
  );
}
