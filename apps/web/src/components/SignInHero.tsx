import { useRoute } from "../route";
import { type PortalId, portalAt, PORTALS } from "../portals";
import { TEAMS } from "../teams";
import { AgentIcon } from "./AgentIcon";
import { SampleTracker } from "./SampleTracker";
import "./SignInHero.css";

/** The left of the sign-in page. Everybody signs in the same way, and each portal has its own. */
export function SignInHero() {
  const id = portalAt(useRoute().page);
  const { Title, Scene } = HEROES[id];
  return (
    <section className="signin-hero" key={id}>
      <h1>
        <Title />
      </h1>
      <p className="signin-lede">{PORTALS[id].line}</p>
      <Scene />
    </section>
  );
}

const HEROES: Record<PortalId, { Title: () => React.ReactNode; Scene: () => React.ReactNode }> = {
  requester: {
    Title: () => (
      <>
        From design <em>to signed.</em>
      </>
    ),
    Scene: SampleTracker,
  },
  architect: {
    Title: () => (
      <>
        Reviewed by AI, <em>signed by you.</em>
      </>
    ),
    Scene: LeadTeam,
  },
  admin: {
    Title: () => (
      <>
        Every AI agent, <em>in view.</em>
      </>
    ),
    Scene: AllTeams,
  },
};

/** The five architects, with the lead in the middle. */
function LeadTeam() {
  return (
    <div className="team-scene">
      <svg viewBox="0 0 560 360" preserveAspectRatio="none" aria-hidden="true">
        <path d="M280 160C200 160 170 62 76 62M280 160C360 160 390 62 484 62M280 160C200 160 170 268 76 268M280 160C360 160 390 268 484 268" />
      </svg>
      <ul aria-label="The AI architects">
        {TEAMS.architecture.agents.map(([agent, name]) => (
          <li key={agent}>
            <AgentIcon agent={agent} />
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** All fifteen agents, a team to a row. */
function AllTeams() {
  return (
    <ul className="all-teams" aria-label="The agent teams">
      {Object.values(TEAMS).map((team) => (
        <li key={team.name}>
          <b>{team.name}</b>
          <span aria-hidden="true">
            {team.agents.map(([agent]) => (
              <AgentIcon key={agent} agent={agent} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
