import { useRoute } from "../route";
import { type PortalId, portalAt, PORTALS } from "../portals";
import { JourneyScene } from "./JourneyScene";
import { ModelScene } from "./ModelScene";
import { ReviewScene } from "./ReviewScene";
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
        From design <em>to decision.</em>
      </>
    ),
    Scene: JourneyScene,
  },
  architect: {
    Title: () => (
      <>
        Reviewed by AI, <em>signed by you.</em>
      </>
    ),
    Scene: ReviewScene,
  },
  admin: {
    Title: () => (
      <>
        Every AI agent, <em>in view.</em>
      </>
    ),
    Scene: ModelScene,
  },
};
