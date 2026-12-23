import { useCallback } from "react";
import type { ReviewApi, ReviewedDesign } from "../../api";
import { Differences } from "../../components/Differences";
import { count } from "../../design-words";
import { useLoaded } from "../../use-loaded";
import "../draft/WhatChanged.css";

/** What's new in this version, for someone who has read the last one that was signed. */
export function ChangedSince({
  api,
  page: { id, shown, textDeleted, decision },
}: {
  api: ReviewApi;
  page: ReviewedDesign;
}) {
  const load = useCallback(
    () => (shown > 1 && !textDeleted ? api.changes(id, shown) : Promise.resolve(null)),
    [api, id, shown, textDeleted],
  );
  const { data } = useLoaded(load);
  if (!data?.since) return null;
  const { since, changes } = data;
  const was = `Version ${String(since.version)}`;
  return (
    <section className="changed changed-since" aria-labelledby="changed-since">
      <header>
        <h2 id="changed-since">Changed since version {since.version}</h2>
        <p>
          {!since.signed
            ? "The version before"
            : decision?.status === "signed"
              ? "The last one that was signed"
              : "It stays approved until this one is signed"}
        </p>
      </header>
      <p className="changed-says">
        {changes.length
          ? `${count(changes.length, "section")}. The rest says the same.`
          : "Nothing. Both say the same."}
      </p>
      <Differences
        changes={changes}
        labels={[was, `Version ${String(shown)}`]}
        open={() => changes.length === 1}
      />
    </section>
  );
}
