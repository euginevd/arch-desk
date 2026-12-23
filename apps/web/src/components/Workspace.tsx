import { AppShell, PageHeader } from "@arch-desk/ui";
import { SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Api, Me } from "../api";
import { barFor, firstPage, MENU, pageFor, SETTINGS } from "../menu";
import { href, type Route } from "../route";
import { PORTAL_IDS, type PortalId, PORTALS, portalsOf } from "../portals";
import { useUnread } from "../use-unread";
import { AskDesk, AskDeskButton } from "./ask/AskDesk";
import { starters } from "./ask/starters";
import { useDesk } from "./ask/use-desk";
import { PersonMenu } from "./PersonMenu";
import { PortalMenu } from "./PortalMenu";
import { QuickSearch } from "./QuickSearch";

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
  const portals = portalsOf(me);
  // A page in more than one portal stays in the one that's open.
  const [picked, setPicked] = useState<PortalId>(portals[0] ?? "architect");
  const portal = !page || page.portals.includes(picked) ? picked : (page.portals[0] ?? picked);
  if (portal !== picked) setPicked(portal);
  const searchable = [...MENU, SETTINGS].filter(
    (each) => each.id !== "testing" && each.portals.includes(portal) && each.shows(me),
  );
  // Someone who came in by another portal's door goes to their own. A design has a page in two.
  const twin = { designs: "requests", requests: "designs" }[route.page];
  const instead = page
    ? null
    : twin && pageFor(twin, me)
      ? href(twin, ...route.path)
      : PORTAL_IDS.some((id) => PORTALS[id].page === route.page)
        ? href(firstPage(portal, me))
        : null;
  useEffect(() => {
    if (instead) window.location.replace(instead);
  }, [instead]);
  const refresh = useCallback(async () => {
    onMe(await api.session.me());
  }, [api, onMe]);

  // Something the person confirmed in the panel changes what the page shows, so it loads again. An
  // open design keeps itself up to date, and may hold words they haven't sent.
  const [changes, setChanges] = useState(0);
  const onChanged = () => {
    if (!(["designs", "requests"].includes(route.page) && route.path.length))
      setChanges((n) => n + 1);
  };
  const desk = useDesk(api.desk, [route.page, ...route.path].join("/"), onChanged);

  // A quiet count beside Messages.
  const inbox = portal === "requester" && me.can.includes("messages.read");
  const { unread, look: onRead } = useUnread(api.messages.unread, inbox);

  useEffect(() => {
    document.title = `${page?.label ?? "No page here"} · ${PORTALS[portal].name}`;
  }, [page, portal]);

  return (
    <>
      <AppShell
        home={href(firstPage(portal, me))}
        portal={
          portals.length > 1 ? (
            <PortalMenu portals={portals} open={portal} />
          ) : (
            <small>{PORTALS[portal].name}</small>
          )
        }
        // A project team has a handful of designs and a chat that finds the rest, so it does without.
        search={
          portal !== "requester" && (
            <QuickSearch
              pages={searchable}
              designs={me.can.includes("designs.read") ? api.designs.list : undefined}
              onAsk={me.can.includes("designs.read") ? desk.onAsk : undefined}
            />
          )
        }
        nav={barFor(portal, me).map(({ id, label, icon }) => ({
          ...{ id, label, icon, href: href(id) },
          ...(id === "messages" && unread > 0 && { count: unread, counts: "unread" }),
        }))}
        current={route.page}
        // The requester's Home is all about the chat, and so is a draft, so a second way in isn't needed.
        assistant={route.page !== "requester" && <AskDeskButton desk={desk} />}
        user={
          <>
            {portal === "admin" && SETTINGS.shows(me) && (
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
            onRead={onRead}
          />
        ) : (
          <PageHeader
            key={route.page}
            title="There's no page here"
            line={
              <>
                Or your role can't open it.{" "}
                <a href={href(firstPage(portal, me))}>Go to your first page</a>.
              </>
            }
          />
        )}
        {desk.open && <AskDesk desk={desk} name={me.name} starters={starters(me, route)} />}
      </AppShell>
    </>
  );
}
