import { AppShell, PageHeader } from "@arch-desk/ui";
import { useCallback, useEffect, useState } from "react";
import { adminPlace, sectionsIn } from "../admin";
import type { Api, Me } from "../api";
import { PROJECT_URL } from "../local";
import { barFor, firstPage, MENU, pageFor, PASSKEYS } from "../menu";
import { NotReady } from "../pages/home/NotReady";
import { SetUpPage } from "../pages/SetUpPage";
import { href, type Route } from "../route";
import { PORTAL_IDS, type PortalId, portalOn, PORTALS, portalsOf } from "../portals";
import { useNeeding } from "../use-needing";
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

/** The same thing's address in the other portal. */
function twinOf({ page, path }: Route): [string, ...string[]] | null {
  const [design, part, ...rest] = path;
  if (page === "designs") return ["requests", ...path];
  if (page === "go-live") {
    return design && design !== "reviews"
      ? ["requests", design, "go-live", ...path.slice(1)]
      : ["requests"];
  }
  if (page !== "requests") return null;
  return design && part === "go-live" ? ["go-live", design, ...rest] : ["designs", ...path];
}

/** Everything after sign-in: the menu this person's roles give them, and the open page. */
export function Workspace({ api, me, route, onMe, onSignedOut }: WorkspaceProps) {
  const page = pageFor(route.page, me);
  const portals = portalsOf(me);
  // A page in more than one portal stays in the one that's open.
  const [picked, setPicked] = useState<PortalId>(() => {
    const here = portalOn(window.location.pathname);
    return here && portals.includes(here) ? here : (portals[0] ?? "architect");
  });
  const portal = !page || page.portals.includes(picked) ? picked : (page.portals[0] ?? picked);
  if (portal !== picked) setPicked(portal);
  // Nothing can be reviewed before the standards are published, so until then there's only setup, for
  // whoever can do it. The server refuses new designs too. Their own passkeys stay in reach, and so
  // does Governance for a lead reviewer, who can publish them.
  const early = me.setUp === false;
  const settingUp = early && portal === "admin" && me.can.includes("workspace.manage");
  const sections = sectionsIn(portal, me);
  const place = page && adminPlace(sections, route);
  const publishes = me.can.includes("rules.publish");
  const closed = early && (settingUp || !publishes || (portal === "architect" && !place));
  const waits = closed && page?.id !== PASSKEYS.id;
  const searchable =
    portal === "admin"
      ? sections.flatMap(({ pages }) => pages.map(({ label, at }) => ({ id: at.join("/"), label })))
      : MENU.filter((each) => each.portals.includes(portal) && each.shows(me));
  // A first page they can't open sends them to their own. A design has a page in two.
  const twin = twinOf(route);
  const instead = page
    ? null
    : twin && pageFor(twin[0], me)
      ? href(...twin)
      : PORTAL_IDS.some((id) => PORTALS[id].page === route.page)
        ? href(firstPage(portal, me))
        : null;
  useEffect(() => {
    if (instead) window.location.replace(instead);
  }, [instead]);
  // The portal that's open is in the address, whichever link opened the page.
  const first = route.page === PORTALS[portal].page && route.path.length === 0;
  useEffect(() => {
    if (instead) return;
    const { pathname, search, hash } = window.location;
    const tidy = PORTALS[portal].path + (first ? "" : hash);
    if (pathname + search + hash !== tidy) window.history.replaceState(null, "", tidy);
  }, [instead, portal, first, route]);
  const refresh = useCallback(async () => {
    onMe(await api.session.me());
  }, [api, onMe]);

  // Something the person confirmed in the panel changes what the page shows, so it loads again. An
  // open design keeps itself up to date, and may hold words they haven't sent.
  const [changes, setChanges] = useState(0);
  const onChanged = () => {
    if (!(["designs", "requests", "go-live"].includes(route.page) && route.path.length))
      setChanges((n) => n + 1);
  };
  const desk = useDesk(api.desk, [route.page, ...route.path].join("/"), onChanged);

  const asks = me.features.includes("ask-the-desk");

  // A quiet count beside Designs: the ones that need this person, as Home and Designs count them.
  const inbox = !closed && portal === "requester" && me.can.includes("messages.read");
  const { unread, look } = useUnread(api.messages.list, inbox);
  const needing = useNeeding(api.home.get, inbox, unread, [route.page, ...route.path].join("/"));

  const title = waits
    ? settingUp
      ? "Set up"
      : "Being set up"
    : (place?.page.label ?? page?.label ?? "No page here");
  useEffect(() => {
    document.title = `${title} · ${PORTALS[portal].name}`;
  }, [title, portal]);

  return (
    <>
      <AppShell
        // Setup is their first page until it's done, so from there the way out is where they came in.
        home={waits && settingUp ? PROJECT_URL : href(firstPage(portal, me))}
        brand={early && !me.named ? undefined : { name: me.workspace, logo: me.logo }}
        flat={portal === "admin" || Boolean(place)}
        portal={
          portals.length > 1 ? (
            <PortalMenu portals={portals} open={portal} />
          ) : (
            <small>{PORTALS[portal].name}</small>
          )
        }
        // A project team has a handful of designs and a chat that finds the rest, so it does without.
        search={
          portal !== "requester" &&
          !closed && (
            <QuickSearch
              pages={searchable}
              designs={me.can.includes("designs.read") ? api.designs.list : undefined}
              inside={
                me.can.includes("designs.read") && me.features.includes("design-search")
                  ? api.designs.search
                  : undefined
              }
              onAsk={asks && me.can.includes("designs.read") ? desk.onAsk : undefined}
            />
          )
        }
        nav={[
          ...(early || portal === "admin" ? [] : barFor(portal, me)).map(({ id, label, icon }) => ({
            ...{ id, label, icon, href: href(id) },
            ...(id === "requests" &&
              needing > 0 && {
                count: needing,
                counts: needing === 1 ? "needs you" : "need you",
              }),
          })),
          ...(settingUp || (early && !publishes) ? [] : sections).map(
            ({ id, label, icon, pages: [first] }) => ({
              ...{ id, label, icon },
              href: href(...(first?.at ?? [])),
            }),
          ),
        ]}
        current={place?.section.id ?? route.page}
        pages={
          place && !closed
            ? {
                label: place.section.label,
                items: place.section.pages.map(({ label, at }) => ({
                  ...{ id: at.join("/"), label },
                  href: href(...at),
                })),
                current: place.page.at.join("/"),
              }
            : undefined
        }
        // Both of these have the chat on the page, and so does a draft, so a second way in isn't needed.
        assistant={
          asks &&
          !closed &&
          !["requester", "home"].includes(route.page) && <AskDeskButton desk={desk} />
        }
        user={
          <PersonMenu
            api={api.session}
            me={me}
            onSignedOut={() => {
              // Back to this portal's own sign-in page, whatever page they were on.
              window.history.replaceState(null, "", PORTALS[portal].path);
              onSignedOut();
            }}
          />
        }
      >
        {waits && settingUp ? (
          <SetUpPage api={api} me={me} refresh={refresh} />
        ) : waits ? (
          <NotReady api={api} me={me} portal={portal} refresh={refresh} onMe={onMe} />
        ) : page ? (
          // Someone else signing in starts every page afresh.
          <page.Page
            key={`${page.id} ${me.email} ${String(changes)}`}
            api={api}
            me={me}
            path={route.path}
            refresh={refresh}
            unread={unread}
            onAsk={asks ? desk.onAsk : undefined}
            onRead={look}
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
        {asks && desk.open && <AskDesk desk={desk} name={me.name} starters={starters(me, route)} />}
      </AppShell>
    </>
  );
}
