import { href, useRoute } from "../route";
import { TEAMS, teamFor } from "../teams";
import { AgentIcon } from "./AgentIcon";

/** The left of the sign-in page: one sign-in for everybody, and the team whose page you're opening. */
export function SignInHero() {
  const team = teamFor(useRoute().page);
  return (
    <section className="signin-hero" key={team.page}>
      <h1>{team.name}</h1>
      <p className="signin-lede">{team.line}</p>
      <div className="team-scene">
        <svg viewBox="0 0 560 360" preserveAspectRatio="none" aria-hidden="true">
          <path d="M280 160C200 160 170 62 76 62M280 160C360 160 390 62 484 62M280 160C200 160 170 268 76 268M280 160C360 160 390 268 484 268" />
        </svg>
        <ul aria-label="The team's agents">
          {team.agents.map(([agent, name]) => (
            <li key={agent}>
              <AgentIcon agent={agent} />
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Under the card: the other teams. One sign-in opens all of them, so this only changes the page. */
export function OtherTeams() {
  const open = teamFor(useRoute().page);
  return (
    <nav className="other-teams" aria-label="Other teams">
      {Object.values(TEAMS)
        .filter((team) => team !== open)
        .map((team) => (
          <a key={team.page} href={href(team.page)}>
            <AgentIcon agent={team.agents[0][0]} />
            <span>{team.name}</span>
            {team.preview && <small>Preview</small>}
          </a>
        ))}
    </nav>
  );
}
