import { AppShell, PageHeader } from "@arch-desk/ui";
import { SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect } from "react";
import type { Api, Me } from "../api";
import { MENU, pageFor, SETTINGS } from "../menu";
import { href, type Route } from "../route";
import { DemoBanner } from "./DemoBanner";
import { PersonMenu } from "./PersonMenu";

interface WorkspaceProps {
  api: Api;
  me: Me;
  route: Route;
  onMe: (me: Me) => void;
  onSignedOut: () => void;
}

/** Everything after sign-in: the menu this person's roles give them, and the open page. */
export function Workspace({ api, me, route, onMe, onSignedOut }: WorkspaceProps) {
  const page = pageFor(route.page, me);
  const refresh = useCallback(async () => {
    onMe(await api.session.me());
  }, [api, onMe]);

  useEffect(() => {
    document.title = `${page?.label ?? "No page here"} · arch-desk`;
  }, [page]);

  return (
    <>
      {me.demo && <DemoBanner />}
      <AppShell
        home={href("home")}
        nav={MENU.filter((each) => each.shows(me)).map(({ id, label, icon }) => ({
          id,
          label,
          icon,
          href: href(id),
        }))}
        current={route.page}
        user={
          <>
            {SETTINGS.shows(me) && (
              <a
                className="icon-button"
                href={href(SETTINGS.id)}
                aria-label={SETTINGS.label}
                title={SETTINGS.label}
                aria-current={route.page === SETTINGS.id ? "page" : undefined}
              >
                <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
              </a>
            )}
            <PersonMenu api={api.session} me={me} onMe={onMe} onSignedOut={onSignedOut} />
          </>
        }
      >
        {page ? (
          // Someone else signing in starts every page afresh.
          <page.Page
            key={`${page.id} ${me.email}`}
            api={api}
            me={me}
            path={route.path}
            refresh={refresh}
          />
        ) : (
          <PageHeader
            key={route.page}
            title="There's no page here"
            line={
              <>
                Or your role can't open it. <a href={href("home")}>Go to Home</a>.
              </>
            }
          />
        )}
      </AppShell>
    </>
  );
}
