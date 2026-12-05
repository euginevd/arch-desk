import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import {
  ApiError,
  type Api,
  type Me,
  type Org,
  type OrgCondition,
  type OrgFinding,
  type OrgPack,
  packUrl,
  type Review,
} from "../api";
import { SEVERITY_LABEL } from "../components/FindingsView";
import { RESULT_LABEL } from "../components/SignOffView";
import { Sidebar } from "../components/Sidebar";
import { ReviewList } from "../components/ReviewList";
import { ReviewView } from "../components/ReviewView";
import { Systems } from "../components/Systems";
import { ROLE_LABELS } from "../sides";
import { ICONS } from "./icons";
import { OrgSwitcher } from "./OrgSwitcher";
import { GROUPS, href, PAGES, type PageDef, useHashRoute, visiblePages } from "./routes";

interface ConsoleProps {
  api: Api;
  me: Me;
  onSignedOut: () => void;
}

type OrgState =
  | { status: "ready"; orgId: string; org: Org }
  | { status: "failed"; orgId: string; message: string };

/** Integrations: the organisation's AI systems and their sources. Admins make changes. */
function IntegrationsPage({ api, org }: { api: Api; org: Org }) {
  const heading = useFocusHeading();
  const admin = org.role === "customer_admin";
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{org.org.name}</p>
        <h1 ref={heading} tabIndex={-1}>
          Integrations
        </h1>
        <p className="page-lede">
          Your AI systems and what the review agents read: each one&apos;s repository, and a test
          endpoint the architect approves before it&apos;s tested.
          {!admin && " Your admin can change these."}
        </p>
      </header>
      <Systems api={api} org={org.org.id} canEdit={admin} canApprove={false} />
    </>
  );
}

/** AI security reviews: the organisation's reviews, and each one's timeline, read only. */
function ReviewsPage({ api, org, id }: { api: Api; org: Org; id: string | null }) {
  const heading = useFocusHeading();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const one = id ? reviews?.find((each) => each.id === id) : undefined;

  useEffect(() => {
    let live = true;
    api.listReviews(org.org.id).then(
      (list) => {
        if (live) setReviews(list);
      },
      (caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      },
    );
    return () => {
      live = false;
    };
  }, [api, org.org.id]);

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">
          {id ? <a href={href(org.org.id, "reviews")}>AI security reviews</a> : org.org.name}
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {id ? (one?.systemName ?? "Review") : "AI security reviews"}
        </h1>
        {!id && (
          <p className="page-lede">
            Each review of your AI systems, step by step as the review agents run it. The architect
            signs off each go-live decision.
          </p>
        )}
      </header>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {id ? (
        <ReviewView key={id} api={api} org={org.org.id} id={id} canControl={false} />
      ) : (
        reviews && (
          <ReviewList reviews={reviews} href={(each) => `${href(org.org.id, "reviews")}/${each}`} />
        )
      )}
    </>
  );
}

const dayOf = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** Evidence: each signed review's evidence pack, with the hash recorded at sign-off. */
function EvidencePage({ api, org }: { api: Api; org: Org }) {
  const heading = useFocusHeading();
  const [rows, setRows] = useState<OrgPack[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.packs(org.org.id).then(
      (list) => {
        if (live) setRows(list);
      },
      (caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      },
    );
    return () => {
      live = false;
    };
  }, [api, org.org.id]);

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{org.org.name}</p>
        <h1 ref={heading} tabIndex={-1}>
          Evidence
        </h1>
        <p className="page-lede">
          The signed evidence pack for each review. Check a copy against the hash recorded when it
          was signed.
        </p>
      </header>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {rows?.length === 0 && (
        <section className="empty" aria-label="Nothing yet">
          <p className="empty-text">No signed reviews yet.</p>
        </section>
      )}
      {rows && rows.length > 0 && (
        <section className="findings" aria-label="Evidence packs">
          <table className="threat-table findings-table">
            <thead>
              <tr>
                <th scope="col">System</th>
                <th scope="col">Decision</th>
                <th scope="col">Signed</th>
                <th scope="col">Pack</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((each) => (
                <tr key={each.reviewId}>
                  <td>
                    <a href={`${href(org.org.id, "reviews")}/${each.reviewId}`}>
                      {each.systemName ?? each.systemId}
                    </a>
                  </td>
                  <td>{RESULT_LABEL[each.result]}</td>
                  <td>
                    {dayOf(each.signedAt)}
                    <span className="threat-reason">{each.signedBy}</span>
                  </td>
                  <td>
                    <a href={packUrl("app", org.org.id, each.reviewId)} download>
                      Download
                    </a>
                    <span className="threat-reason pack-hash" title={each.sha256}>
                      SHA-256 <code>{each.sha256.slice(0, 16)}…</code>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

/**
 * Actions and the risk register: the findings the architect confirmed (each with its fix and
 * owner), or the risks they accepted (each with an owner and an expiry). Read only.
 */
function FindingsPage({ api, org, kind }: { api: Api; org: Org; kind: "actions" | "risk" }) {
  const heading = useFocusHeading();
  const [rows, setRows] = useState<OrgFinding[] | null>(null);
  const [conditions, setConditions] = useState<OrgCondition[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind !== "actions") return;
    let live = true;
    api.conditions(org.org.id).then(
      (list) => {
        if (live) setConditions(list);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, org.org.id, kind]);

  useEffect(() => {
    let live = true;
    (kind === "actions" ? api.actions(org.org.id) : api.risks(org.org.id)).then(
      (list) => {
        if (live) setRows(list);
      },
      (caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      },
    );
    return () => {
      live = false;
    };
  }, [api, org.org.id, kind]);

  const reviewHref = (each: OrgFinding) => `${href(org.org.id, "reviews")}/${each.reviewId}`;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{org.org.name}</p>
        <h1 ref={heading} tabIndex={-1}>
          {kind === "actions" ? "Actions" : "Risk register"}
        </h1>
        <p className="page-lede">
          {kind === "actions"
            ? "What the architect confirmed in your reviews, each with the fix and who owns it."
            : "Risks the architect accepted for now, each with an owner and the date it runs out."}
        </p>
      </header>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {conditions.length > 0 && (
        <section className="findings" aria-label="Conditions">
          <table className="threat-table findings-table">
            <thead>
              <tr>
                <th scope="col">Condition</th>
                <th scope="col">System</th>
                <th scope="col">Owner</th>
                <th scope="col">Due</th>
              </tr>
            </thead>
            <tbody>
              {conditions.map((each) => (
                <tr key={`${each.reviewId}/${each.id}`}>
                  <td>
                    <span className="threat-title">
                      <a href={`${href(org.org.id, "reviews")}/${each.reviewId}`}>{each.text}</a>
                    </span>
                    <span className="threat-on">A condition of {RESULT_LABEL[each.result]}</span>
                  </td>
                  <td>{each.systemName ?? each.systemId}</td>
                  <td>{each.owner}</td>
                  <td>{dayOf(each.dueOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {rows?.length === 0 && conditions.length === 0 && (
        <section className="empty" aria-label="Nothing yet">
          <p className="empty-text">
            {kind === "actions" ? "No actions yet." : "No accepted risks."}
          </p>
        </section>
      )}
      {rows && rows.length > 0 && (
        <section className="findings" aria-label={kind === "actions" ? "Actions" : "Risks"}>
          <table className="threat-table findings-table">
            <thead>
              <tr>
                <th scope="col">Severity</th>
                <th scope="col">{kind === "actions" ? "Action" : "Risk"}</th>
                <th scope="col">System</th>
                <th scope="col">Owner</th>
                <th scope="col">{kind === "actions" ? "Confirmed" : "Until"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((each) => (
                <tr key={`${each.reviewId}/${each.id}`}>
                  <td>
                    <span className={`severity severity-${each.severity}`}>
                      {SEVERITY_LABEL[each.severity]}
                    </span>
                  </td>
                  <td>
                    <span className="threat-title">
                      <a href={reviewHref(each)}>{each.title}</a>
                    </span>
                    <span className="threat-on">
                      {kind === "actions" ? each.fix : (each.reason ?? "")}
                    </span>
                  </td>
                  <td>{each.systemName ?? each.systemId}</td>
                  <td>{each.owner}</td>
                  <td>
                    {kind === "actions"
                      ? each.decidedAt
                        ? dayOf(each.decidedAt)
                        : ""
                      : each.expiresOn
                        ? dayOf(each.expiresOn)
                        : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function Page({ page, org, me }: { page: PageDef; org: Org; me: Me }) {
  const heading = useFocusHeading();
  const first = me.name.split(" ")[0] ?? me.name;
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{org.org.name}</p>
        <h1 ref={heading} tabIndex={-1}>
          {page.id === "home" ? `Welcome, ${first}` : page.label}
        </h1>
        {page.id === "home" && (
          <p className="page-lede">
            Your organisation&apos;s reviews, actions and evidence, and the architect&apos;s
            sign-off on each decision.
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

function Missing({ org }: { org: Org }) {
  const heading = useFocusHeading();
  return (
    <header className="page-head">
      <p className="eyebrow">{org.org.name}</p>
      <h1 ref={heading} tabIndex={-1}>
        This page isn&apos;t switched on
      </h1>
      <p className="page-lede">
        It isn&apos;t part of {org.org.name}&apos;s plan, or your role can&apos;t open it.{" "}
        <a href={href(org.org.id)}>Go to Home</a>.
      </p>
    </header>
  );
}

export function Console({ api, me, onSignedOut }: ConsoleProps) {
  const route = useHashRoute();
  const fallback = me.memberships[0]?.org.id ?? "";
  const known = me.memberships.some((each) => each.org.id === route.org);
  const orgId = known && route.org ? route.org : fallback;
  const [loaded, setLoaded] = useState<OrgState | null>(null);
  // Until the switched-to organisation answers, the console shows it as loading.
  const state = loaded?.orgId === orgId ? loaded : null;
  const [leaving, setLeaving] = useState(false);

  // An address for an organisation you aren't in opens your first one instead.
  useEffect(() => {
    if (!known) window.history.replaceState(null, "", href(fallback));
  }, [known, fallback]);

  useEffect(() => {
    let live = true;
    api.org(orgId).then(
      (org) => {
        if (live) setLoaded({ status: "ready", orgId, org });
      },
      (error: unknown) => {
        if (!live) return;
        setLoaded({
          status: "failed",
          orgId,
          message: error instanceof ApiError ? error.message : "Something went wrong.",
        });
      },
    );
    return () => {
      live = false;
    };
  }, [api, orgId]);

  async function signOut() {
    setLeaving(true);
    try {
      await api.signOut();
    } finally {
      onSignedOut();
    }
  }

  const org = state?.status === "ready" ? state.org : null;
  const pages = org ? visiblePages(org.features, org.role === "customer_admin") : [];
  const page = pages.find((each) => each.id === route.page);
  const exists = PAGES.some((each) => each.id === route.page);

  return (
    <div className="console">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Sidebar
        home={href(orgId)}
        label="Console"
        top={<OrgSwitcher me={me} orgId={orgId} />}
        groups={GROUPS.map((group) => ({
          title: group,
          items: pages
            .filter((each) => each.group === group)
            .map((each) => ({
              id: each.id,
              label: each.label,
              href: href(orgId, each.id),
              icon: ICONS[each.id],
            })),
        }))}
        current={route.page}
        user={{ name: me.name, role: org ? ROLE_LABELS[org.role] : "" }}
        leaving={leaving}
        onSignOut={() => void signOut()}
      />
      <main className="console-main" id="main">
        {!state && (
          <p role="status" className="checking">
            <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
            Opening your organisation…
          </p>
        )}
        {state?.status === "failed" && (
          <p role="alert" className="field-error">
            {state.message}
          </p>
        )}
        {org &&
          (page?.id === "reviews" ? (
            <ReviewsPage key={org.org.id} api={api} org={org} id={route.id ?? null} />
          ) : page?.id === "actions" || page?.id === "risk" ? (
            <FindingsPage key={`${org.org.id}/${page.id}`} api={api} org={org} kind={page.id} />
          ) : page?.id === "evidence" ? (
            <EvidencePage key={org.org.id} api={api} org={org} />
          ) : page?.id === "integrations" ? (
            <IntegrationsPage key={org.org.id} api={api} org={org} />
          ) : page ? (
            <Page key={`${org.org.id}/${page.id}`} page={page} org={org} me={me} />
          ) : (
            <Missing key={`${org.org.id}/${route.page}/${String(exists)}`} org={org} />
          ))}
      </main>
    </div>
  );
}
