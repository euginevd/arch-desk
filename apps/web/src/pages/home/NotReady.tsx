import { Button, ButtonLink, ErrorNotice } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import { useCallback, useEffect } from "react";
import type { Api, Me } from "../../api";
import { type PortalId, PORTALS } from "../../portals";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import "./NotReady.css";

/** Often enough that the portal opens soon after the standards are published. */
const CHECKED_MS = 5_000;
const [ADMINISTRATOR] = PORTALS.admin.demo;

/** Where this person finishes setting up, if their roles let them. */
const setUpPage = ({ can }: Me) =>
  can.includes("workspace.manage")
    ? "overview"
    : can.includes("rules.publish")
      ? "connections"
      : null;

interface NotReadyProps {
  api: Api;
  me: Me;
  portal: PortalId;
  /** Reads the person again. The portal opens once that says arch-desk is set up. */
  refresh: () => Promise<void>;
  /** Someone else signed in, from the demo's button. */
  onMe: (me: Me) => void;
}

/** In place of a portal's pages until the standards are published. Nothing can be reviewed before. */
export function NotReady({ api, me, portal, refresh, onMe }: NotReadyProps) {
  const page = setUpPage(me);
  // They may have been published since this person's details were read.
  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);
  usePoll(refresh, true, CHECKED_MS);
  return (
    <section className="not-ready" aria-labelledby="not-ready">
      <h1 id="not-ready">arch-desk is still being set up</h1>
      <p>
        {page
          ? `The ${PORTALS[portal].name} opens once your standards are published. You can do that now.`
          : `The ${PORTALS[portal].name} opens once an administrator publishes your standards. This page checks by itself, so you can leave it open.`}
      </p>
      {page ? (
        <ButtonLink href={href(page)}>
          Finish setup
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </ButtonLink>
      ) : (
        me.demo && <AsAdministrator api={api} onMe={onMe} />
      )}
    </section>
  );
}

/** A demo has nobody else to wait for, so this signs in as its administrator. */
function AsAdministrator({ api, onMe }: Pick<NotReadyProps, "api" | "onMe">) {
  const { data } = useLoaded(useCallback(() => api.session.testAccounts(), [api]));
  const { busy, error, run } = useChange();
  const who = data?.find(({ key }) => key === ADMINISTRATOR);
  if (!who) return null;
  return (
    <>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <Button
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const administrator = await api.session.testSignIn(who.key);
            // The address goes first: this portal's door isn't theirs.
            window.location.hash = href("overview");
            onMe(administrator);
          })
        }
      >
        {busy ? "Signing in…" : `Continue as ${who.name.split(" ")[0] ?? who.name} to set it up`}
        <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </>
  );
}
