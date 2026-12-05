import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState, type SubmitEvent } from "react";
import { type AiSystem, ApiError, type Api, type Review } from "../api";
import { ReviewList } from "../components/ReviewList";
import { ReviewView } from "../components/ReviewView";
import { deskHref } from "./routes";

const problem = (caught: unknown) =>
  caught instanceof ApiError ? caught.message : "Something went wrong.";

const reviewHref = (id: string) => `${deskHref("reviews")}/${id}`;

/** One review's timeline, live. */
function OneReview({ api, id }: { api: Api; id: string }) {
  const heading = useFocusHeading();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let open = true;
    api.review(null, id).then(
      ({ review }) => {
        if (open) setName(review.systemName);
      },
      () => undefined,
    );
    return () => {
      open = false;
    };
  }, [api, id]);
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">
          <a href={deskHref("reviews")}>Reviews</a>
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {name ?? "Review"}
        </h1>
      </header>
      <ReviewView
        key={id}
        api={api}
        org={null}
        id={id}
        canControl
        onOpen={(next) => {
          window.location.hash = reviewHref(next);
        }}
      />
    </>
  );
}

/** Every review, and Start review: pick the system. */
function AllReviews({ api }: { api: Api }) {
  const heading = useFocusHeading();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [systems, setSystems] = useState<AiSystem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let open = true;
    Promise.all([api.listReviews(null), api.listSystems(null)]).then(
      ([list, known]) => {
        if (!open) return;
        setReviews(list);
        setSystems(known);
      },
      (caught: unknown) => {
        if (open) setError(problem(caught));
      },
    );
    return () => {
      open = false;
    };
  }, [api]);

  const ready = systems.filter(
    (system) => (system.repo || system.endpoint) && system.endpoint?.status !== "pending",
  );

  async function start(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget.elements.namedItem("system");
    const system = element instanceof HTMLSelectElement ? element.value : "";
    setBusy(true);
    setError(null);
    try {
      const review = await api.startReview(system);
      window.location.hash = reviewHref(review.id);
    } catch (caught) {
      setError(problem(caught));
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Reviews
        </h1>
        <p className="page-lede">
          Start a review of an AI system and watch each step arrive. Each one waits for your
          sign-off.
        </p>
      </header>

      {reviews && (
        <form className="start-review" onSubmit={(event) => void start(event)}>
          <label>
            System
            <select name="system" disabled={ready.length === 0}>
              {ready.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name} ({system.orgName})
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button primary" disabled={busy || ready.length === 0}>
            {busy ? "Starting…" : "Start review"}
          </button>
          <p className="source-help">
            {ready.length === 0 ? (
              <>
                No system is ready: connect a repository or approve an endpoint on{" "}
                <a href={deskHref("systems")}>Systems</a>.
              </>
            ) : (
              "This method version runs Scope, Test and Sign off. With no test endpoint, Test shows Not tested."
            )}
          </p>
        </form>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {!reviews && !error && (
        <p role="status" className="checking">
          <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
          Loading reviews…
        </p>
      )}
      {reviews && (
        <ReviewList
          reviews={reviews}
          href={reviewHref}
          showOrg={(orgId) => systems.find((each) => each.orgId === orgId)?.orgName ?? orgId}
        />
      )}
    </>
  );
}

export function ReviewsPage({ api, id }: { api: Api; id: string | null }) {
  return id ? <OneReview key={id} api={api} id={id} /> : <AllReviews api={api} />;
}
