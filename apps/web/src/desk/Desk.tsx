import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { useState } from "react";
import type { Api, Me } from "../api";
import { Sidebar } from "../components/Sidebar";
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
  const heading = useFocusHeading();
  const first = me.name.split(" ")[0] ?? me.name;
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          {page.id === "home" ? `Welcome, ${first}` : page.label}
        </h1>
        {page.id === "home" && (
          <p className="page-lede">
            Every customer, the agents&apos; drafts, module switches and sign-off.
          </p>
        )}
      </header>
      <section className="empty" aria-label="Coming soon">
        <p className="eyebrow">Coming soon</p>
        <p className="empty-text">{page.about}</p>
      </section>
    </>
  );
}

function Missing() {
  const heading = useFocusHeading();
  return (
    <header className="page-head">
      <p className="eyebrow">Architect desk</p>
      <h1 ref={heading} tabIndex={-1}>
        There&apos;s no page here
      </h1>
      <p className="page-lede">
        <a href={deskHref("home")}>Go to Home</a>.
      </p>
    </header>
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
    <div className="console">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Sidebar
        home={deskHref("home")}
        label="Desk"
        groups={(["Work", "Desk"] as const).map((group) => ({
          title: group,
          items: DESK_PAGES.filter((each) => each.group === group).map((each) => ({
            id: each.id,
            label: each.label,
            href: deskHref(each.id),
            icon: each.icon,
          })),
        }))}
        current={current}
        user={{ name: me.name, role: "Architect" }}
        leaving={leaving}
        onSignOut={() => void signOut()}
      />
      <main className="console-main" id="main">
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
      </main>
    </div>
  );
}
