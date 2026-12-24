import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Select,
  Skeleton,
} from "@arch-desk/ui";
import { ArrowRight, CircleAlert, FileUp, LayoutGrid, List, PenLine } from "lucide-react";
import { useState } from "react";
import type { DraftRow } from "../api";
import { Stages } from "../components/Stages";
import { UploadDesign } from "../components/UploadDesign";
import {
  badgeOf,
  count,
  draftNeeds,
  howTo,
  isMoving,
  needingYou,
  needs,
  type NeedsYou,
  refOf,
  stagesOf,
} from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import { GoLiveReview } from "./go-live/GoLiveReview";
import "./RequestsPage.css";

/** What this person's teams have submitted. #/requests/<id> is one of them, from start to finish. */
export function RequestsPage(props: PageProps) {
  const [design, part, review = null] = props.path;
  if (design && part === "go-live") {
    const base = ["requests", design, part];
    return (
      <GoLiveReview
        key={props.path.join(" ")}
        {...props}
        design={design}
        review={review}
        base={base}
      />
    );
  }
  return props.path.length ? <DesignPage key={props.path[0]} {...props} /> : <All {...props} />;
}

type Item =
  | { kind: "draft"; id: string; updated: string; submitted: string; draft: DraftRow }
  | ({
      kind: "design";
      id: string;
      updated: string;
      submitted: string;
      /** The next version, when they've already started it. */
      next: DraftRow | undefined;
    } & NeedsYou);

const SORTS = [
  { id: "attention", label: "Attention required" },
  { id: "updated", label: "Last updated" },
  { id: "submitted", label: "Submission date" },
] as const;
type Sort = (typeof SORTS)[number]["id"];

/** With this many or fewer, they can all be seen at once, so there's nothing to search or sort. */
const FEW = 3;
type View = "cards" | "list";
const VIEW = "arch-desk.designs-view";
/** The view they left it in. A browser can refuse to keep it. */
function lastView(): View {
  try {
    return window.localStorage.getItem(VIEW) === "list" ? "list" : "cards";
  } catch {
    return "cards";
  }
}

const isNeeded = (item: Item) =>
  item.kind === "design" && item.tasks.length + item.messages.length > 0;
const latest = (...times: string[]) => times.reduce((a, b) => (a > b ? a : b));

function All({ api, unread }: PageProps) {
  // Home has the designs and what each one needs from the team, from the same moment.
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: drafts } = useLoaded(api.drafts.list);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<Sort>("attention");
  const [view, setView] = useState<View>(lastView);
  const team = home?.projectTeam;
  const designs = team?.designs ?? [];
  usePoll(reload, designs.some(isMoving));

  const needing = needingYou(team, unread);
  const rest = designs.filter((each) => !needing.some(({ design }) => design.id === each.id));
  // The ones that need this person are first already, the most serious on top.
  const every: Item[] = [
    ...needing,
    ...rest.map((design): NeedsYou => ({ design, tasks: [], messages: [] })),
  ].map((each) => ({
    kind: "design",
    id: each.design.id,
    next: drafts?.find(({ of }) => of === each.design.id),
    submitted: each.design.submittedAt,
    updated: latest(
      each.design.since,
      each.design.submittedAt,
      ...each.messages.map(({ at }) => at),
    ),
    ...each,
  }));
  const unsent = (drafts ?? []).map((draft): Item => ({
    ...{ kind: "draft", id: draft.id, updated: draft.at, submitted: "", draft },
  }));
  const all = [...every, ...unsent];

  const wanted = search.trim().toLowerCase();
  const found = all.filter((item) =>
    (item.kind === "draft"
      ? `${titleOf(item.draft)} ${item.draft.of ?? ""}`
      : `${item.design.id} ${item.design.name} ${item.design.team.name}`
    )
      .toLowerCase()
      .includes(wanted),
  );
  const statuses = [
    { id: "all", says: "All statuses", has: () => true },
    { id: "needs", says: "Needs you", has: isNeeded },
    { id: "draft", says: "Draft", has: (item: Item) => item.kind === "draft" },
    ...[...new Map(designs.map(({ status: { key, says } }) => [key, says]))].map(([id, says]) => ({
      ...{ id, says },
      has: (item: Item) => item.kind === "design" && item.design.status.key === id,
    })),
  ].map((each) => ({ ...each, n: found.filter(each.has).length }));
  const shown = found.filter(statuses.find((each) => each.id === status)?.has ?? (() => true));
  const finished = (item: Item) => item.kind === "design" && item.design.column === "signed";
  const groups =
    sort === "attention"
      ? [
          { title: "Needs you", items: shown.filter(isNeeded) },
          { title: "Drafts", items: shown.filter((each) => each.kind === "draft") },
          {
            title: "With the AI reviewers or your human reviewer",
            items: shown.filter(
              (each) => each.kind === "design" && !isNeeded(each) && !finished(each),
            ),
          },
          { title: "Finished", items: shown.filter((each) => finished(each) && !isNeeded(each)) },
        ]
      : [
          {
            title: sort === "updated" ? "Last updated first" : "Last submitted first",
            items: [...shown].sort((a, b) => b[sort].localeCompare(a[sort])),
          },
        ];

  const start = (
    <>
      <ButtonLink variant="secondary" href={href("requester", "draft")}>
        <PenLine size={16} strokeWidth={1.75} aria-hidden="true" />
        Draft solution design
      </ButtonLink>
      <Button
        onClick={() => {
          setSending(true);
        }}
      >
        <FileUp size={17} strokeWidth={1.75} aria-hidden="true" />
        Upload solution design
      </Button>
    </>
  );
  const pick = (next: View) => () => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW, next);
    } catch {
      // It's only kept for next time.
    }
  };
  return (
    <div className="mine">
      <PageHeader title="Your solution designs" actions={all.length > 0 && start} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !home ? (
        <>
          <Loading>Loading your designs…</Loading>
          <Skeleton rows={4} />
        </>
      ) : all.length ? (
        <>
          {all.length > FEW && (
            <div className="mine-bar" role="group" aria-label="Find a design">
              <Input
                type="search"
                aria-label="Search designs"
                placeholder="Search designs"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
              <Select
                aria-label="Status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                }}
              >
                {statuses.map(({ id, says, n }) => (
                  <option key={id} value={id}>
                    {says} ({n})
                  </option>
                ))}
              </Select>
              <label className="mine-sort">
                Sort by
                <Select
                  value={sort}
                  onChange={(event) => {
                    setSort(SORTS.find(({ id }) => id === event.target.value)?.id ?? "attention");
                  }}
                >
                  {SORTS.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </Select>
              </label>
              <span className="mine-views">
                <IconButton label="Cards" aria-pressed={view === "cards"} onClick={pick("cards")}>
                  <LayoutGrid size={17} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
                <IconButton label="List" aria-pressed={view === "list"} onClick={pick("list")}>
                  <List size={17} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
              </span>
            </div>
          )}
          <p className={shown.length ? "visually-hidden" : "muted"} role="status">
            {!shown.length
              ? "No designs match. Try fewer words, or another status."
              : (wanted || status !== "all") && `${count(shown.length, "design")} shown`}
          </p>
          {groups.map(({ title, items }) =>
            items.length ? (
              <section key={title} aria-label={title}>
                <h2 className="mine-group">
                  {title} <span>{items.length}</span>
                </h2>
                <ul className={view === "list" ? "mine-list" : "mine-cards"}>
                  {items.map((item) => (
                    <li key={item.id}>
                      {view === "list" ? <Row item={item} /> : <Card item={item} />}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )}
        </>
      ) : (
        <EmptyState title="No designs yet" action={<span className="mine-start">{start}</span>}>
          Upload a solution design, or draft one with the desk. Five AI reviewers read it, then a
          human reviewer decides.
        </EmptyState>
      )}
      {sending && (
        <UploadDesign
          api={api.drafts}
          onClose={() => {
            setSending(false);
          }}
        />
      )}
    </div>
  );
}

const titleOf = (draft: DraftRow) => draft.name || "Untitled solution";

/** Its name, as the link the whole card or row opens. */
function Open({ item }: { item: Item }) {
  return item.kind === "draft" ? (
    <a className="mine-open" href={href("requester", "draft", item.id)}>
      {titleOf(item.draft)}
    </a>
  ) : (
    <a className="mine-open" href={href("requests", item.id)}>
      {item.design.name}
    </a>
  );
}

function Ref({ item }: { item: Item }) {
  if (item.kind === "design") {
    return `${refOf(item.design)} · Submitted ${day(item.design.submittedAt)}`;
  }
  const { of, at, by } = item.draft;
  return `${of ? `${of} · Next version` : "Draft"} · Changed ${day(at)}${by ? `, shared by ${by}` : ""}`;
}

/** What the architects wrote, and the way to answer it. */
function Messages({ item }: { item: Item }) {
  const [first] = item.kind === "design" ? item.messages : [];
  if (!first || item.kind !== "design") return null;
  const from = [...new Set(item.messages.map(({ by }) => by))];
  return (
    <a
      className="mine-message"
      href={
        first.comment
          ? href("requests", item.id, "comments", first.comment)
          : href("requests", item.id, "messages", first.id)
      }
    >
      {count(item.messages.length, "new message")}
      {from.length === 1 && ` from ${from[0] ?? ""}`}
    </a>
  );
}

/** The way on: the next version when they've started it, or the design. */
function Onward({ to, next, name }: { to: string; next: DraftRow | undefined; name: string }) {
  if (next) {
    return (
      <a
        className="mine-view"
        href={href("requester", "draft", next.id)}
        aria-label={`Continue your draft of ${name}`}
      >
        Continue your draft
        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </a>
    );
  }
  // The name opens the same page, and is the one a keyboard or a screen reader needs.
  return (
    <a className="mine-view" href={to} tabIndex={-1} aria-hidden="true">
      View design
      <ArrowRight size={15} strokeWidth={1.75} />
    </a>
  );
}

/** One design: where it stands, who has it, and what happens next. */
function Card({ item }: { item: Item }) {
  if (item.kind === "draft") {
    return (
      <article className="mine-card short">
        <div className="mine-head">
          <h3>
            <Open item={item} />
          </h3>
          <Badge tone="neutral">{draftNeeds(item.draft)}</Badge>
          <p>
            <Ref item={item} />
          </p>
        </div>
      </article>
    );
  }
  const { design, tasks } = item;
  const [task, ...more] = tasks;
  const badge = badgeOf(design.status);
  const short = design.column === "signed" && !task;
  const to = href("requests", design.id, ...(task?.kind === "go-live" ? ["go-live"] : []));
  return (
    <article className={short ? "mine-card short" : "mine-card"}>
      <div className="mine-head">
        <h3>
          <Open item={item} />
        </h3>
        <Badge tone={badge.tone}>{badge.says}</Badge>
        <p>
          <Ref item={item} />
          <Messages item={item} />
        </p>
      </div>
      {!short && <Stages stages={stagesOf(design.status)} />}
      {task ? (
        <div className="mine-next needs">
          <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
          <p>
            <span className="visually-hidden">Action required: </span>
            <b>{needs(task, design)}</b>
            <small>{more.length ? `And ${String(more.length)} more` : howTo(task, design)}</small>
          </p>
          <Onward to={to} next={item.next} name={design.name} />
        </div>
      ) : (
        !short && (
          <div className="mine-next">
            <p>{design.who.says}</p>
            <Onward to={to} next={undefined} name={design.name} />
          </div>
        )
      )}
    </article>
  );
}

/** The same on one line, for someone with a lot of them. */
function Row({ item }: { item: Item }) {
  const draft = item.kind === "draft";
  const task = draft ? undefined : item.tasks[0];
  const badge = draft ? { tone: "neutral" as const, says: "Draft" } : badgeOf(item.design.status);
  return (
    <article className="mine-row">
      <div>
        <h3>
          <Open item={item} />
        </h3>
        <p>
          <Ref item={item} />
        </p>
      </div>
      <Badge tone={badge.tone}>{badge.says}</Badge>
      <p className={task ? "needs" : undefined}>
        {draft ? draftNeeds(item.draft) : task ? needs(task, item.design) : item.design.who.says}
        <Messages item={item} />
      </p>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </article>
  );
}
