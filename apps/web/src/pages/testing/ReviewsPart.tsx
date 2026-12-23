import { Button, ErrorNotice, Field, Loading, Select } from "@arch-desk/ui";
import { useEffect, useState, type SubmitEvent } from "react";
import { type AiSystem, problem, type Review } from "../../api";
import { ReviewList } from "../../components/ReviewList";
import type { PageProps } from "../../menu";
import { go, href } from "../../route";
import { TestingHeader } from "./TestingHeader";

/** Every review, and Start review: pick the system. */
export function ReviewsPart({ api: { testing: api }, me }: PageProps) {
  const runs = me.can.includes("testing.run");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [systems, setSystems] = useState<AiSystem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let open = true;
    Promise.all([api.reviews(), api.systems()]).then(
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
      go("testing", "reviews", review.id);
    } catch (caught) {
      setError(problem(caught));
      setBusy(false);
    }
  }

  return (
    <>
      <TestingHeader
        me={me}
        part=""
        line="Each AI system is tested before it goes live, and a named architect signs the decision."
      />

      {reviews && runs && (
        <form className="start-review" onSubmit={(event) => void start(event)}>
          <Field label="System">
            <Select name="system" disabled={ready.length === 0}>
              {ready.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name}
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
                <a href={href("testing", "systems")}>Systems</a>.
              </>
            ) : (
              "A system with no test endpoint is only read, so its tests show as not run."
            )}
          </p>
        </form>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!reviews && !error && <Loading>Loading reviews…</Loading>}
      {reviews && <ReviewList reviews={reviews} href={(id) => href("testing", "reviews", id)} />}
    </>
  );
}
