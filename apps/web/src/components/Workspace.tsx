import { AppShell, PageHeader } from "@arch-desk/ui";
import { SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Api, Me } from "../api";
import { MENU, pageFor, SETTINGS } from "../menu";
import { href, type Route } from "../route";
import { type TeamId, TEAMS } from "../teams";
import { AskDesk, AskDeskButton } from "./ask/AskDesk";
import { starters } from "./ask/starters";
import { useDesk } from "./ask/use-desk";
import { PersonMenu } from "./PersonMenu";
import { QuickSearch } from "./QuickSearch";
import { TeamMenu } from "./TeamMenu";

const TEAM_IDS = Object.keys(TEAMS) as TeamId[];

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
  const pages = MENU.filter((each) => each.shows(me));
  const teams = TEAM_IDS.filter((id) => pages.some((each) => each.team === id));
  // A team's own page opens its menu. A page they share keeps the menu that was open.
  const [picked, setPicked] = useState<TeamId>("architecture");
  const team = page?.team ?? picked;
  if (team !== picked) setPicked(team);
  const refresh = useCallback(async () => {
    onMe(await api.session.me());
  }, [api, onMe]);

  // Something the person confirmed in the panel changes what the page shows, so it loads again. An
  // open design keeps itself up to date, and may hold words they haven't sent.
  const [changes, setChanges] = useState(0);
  const onChanged = () => {
    if (!(route.page === "designs" && route.path.length)) setChanges((n) => n + 1);
  };
  const desk = useDesk(api.desk, [route.page, ...route.path].join("/"), onChanged);

  useEffect(() => {
    document.title = `${page?.label ?? "No page here"} · arch-desk`;
  }, [page]);

  return (
    <>
      <AppShell
        home={href(TEAMS[team].page)}
        team={
          teams.length > 1 ? (
            <TeamMenu teams={teams} open={team} />
          ) : (
            <small>Architecture governance</small>
          )
        }
        search={
          <QuickSearch
            pages={[...pages, ...(SETTINGS.shows(me) ? [SETTINGS] : [])]}
            designs={me.can.includes("designs.read") ? api.designs.list : undefined}
            onAsk={me.can.includes("designs.read") ? desk.onAsk : undefined}
          />
        }
        nav={pages
          .filter((each) => !each.team || each.team === team)
          .map(({ id, label, icon }) => ({
            id,
            label,
            icon,
            href: href(id),
          }))}
        current={route.page}
        assistant={<AskDeskButton desk={desk} />}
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
            key={`${page.id} ${me.email} ${String(changes)}`}
            api={api}
            me={me}
            path={route.path}
            refresh={refresh}
            onAsk={desk.onAsk}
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
        {desk.open && <AskDesk desk={desk} name={me.name} starters={starters(me, route)} />}
      </AppShell>
    </>
  );
}
