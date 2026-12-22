import { Button, ErrorNotice, Field, Loading, PageHeader, Select } from "@arch-desk/ui";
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
      <PageHeader eyebrow={<a href={deskHref("reviews")}>Reviews</a>} title={name ?? "Review"} />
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
      <PageHeader
        eyebrow="Architect desk"
        title="Reviews"
        line="Start a review of an AI system and watch each step arrive. Each one waits for your sign-off."
      />

      {reviews && (
        <form className="start-review" onSubmit={(event) => void start(event)}>
          <Field label="System">
            <Select name="system" disabled={ready.length === 0}>
              {ready.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name} ({system.orgName})
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={busy || ready.length === 0}>
            {busy ? "Starting…" : "Start review"}
          </Button>
          <p className="field-hint">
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
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!reviews && !error && <Loading>Loading reviews…</Loading>}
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
