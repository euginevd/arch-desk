import { AppShell, EmptyState, PageHeader } from "@arch-desk/ui";
import { useState } from "react";
import type { Api, Me } from "../api";
import { SignedIn } from "../components/SignedIn";
import { AgentsPage } from "./AgentsPage";
import { CustomersPage } from "./CustomersPage";
import { ReviewsPage } from "./ReviewsPage";
import { SettingsPage } from "./SettingsPage";
import { SystemsPage } from "./SystemsPage";
import { DESK_PAGES, type DeskPage, deskHref, useDeskRoute } from "./routes";

interface DeskProps {
  api: Api;
  me: Me;
  onSignedOut: () => void;
}

function EmptyPage({ page, me }: { page: DeskPage; me: Me }) {
  const first = me.name.split(" ")[0] ?? me.name;
  return (
    <>
      <PageHeader
        eyebrow="Architect desk"
        title={page.id === "home" ? `Welcome, ${first}` : page.label}
        line={
          page.id === "home"
            ? "Every customer, the agents' drafts, module switches and sign-off."
            : undefined
        }
      />
      <EmptyState title="Coming soon">{page.about}</EmptyState>
    </>
  );
}

function Missing() {
  return (
    <PageHeader
      eyebrow="Architect desk"
      title="There's no page here"
      line={
        <>
          <a href={deskHref("home")}>Go to Home</a>.
        </>
      }
    />
  );
}

export function Desk({ api, me, onSignedOut }: DeskProps) {
  const route = useDeskRoute();
  const current = route.page;
  const [leaving, setLeaving] = useState(false);
  const page = DESK_PAGES.find((each) => each.id === current);

  async function signOut() {
    setLeaving(true);
    try {
      await api.signOut();
    } finally {
      onSignedOut();
    }
  }

  return (
    <AppShell
      home={deskHref("home")}
      navLabel="Desk"
      nav={DESK_PAGES.map((each) => ({
        id: each.id,
        label: each.label,
        href: deskHref(each.id),
        icon: each.icon,
      }))}
      current={current}
      user={
        <SignedIn
          name={me.name}
          detail="Architect"
          leaving={leaving}
          onSignOut={() => void signOut()}
        />
      }
    >
      {!page ? (
        <Missing />
      ) : page.id === "customers" ? (
        <CustomersPage api={api} />
      ) : page.id === "reviews" ? (
        <ReviewsPage api={api} id={route.id} />
      ) : page.id === "systems" ? (
        <SystemsPage api={api} />
      ) : page.id === "agents" ? (
        <AgentsPage api={api} />
      ) : page.id === "settings" ? (
        <SettingsPage api={api} />
      ) : (
        <EmptyPage key={page.id} page={page} me={me} />
      )}
    </AppShell>
  );
}
