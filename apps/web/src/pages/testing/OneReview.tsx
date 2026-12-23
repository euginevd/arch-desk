import { PageHeader } from "@arch-desk/ui";
import { useEffect, useState } from "react";
import { ReviewView } from "../../components/ReviewView";
import type { PageProps } from "../../menu";
import { go, href } from "../../route";

/** One review's timeline, live. */
export function OneReview({ api: { testing: api }, me, id }: PageProps & { id: string }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let open = true;
    api.review(id).then(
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
      <PageHeader
        eyebrow={<a href={href("testing")}>Go-live testing</a>}
        title={name ?? "Review"}
      />
      <ReviewView
        key={id}
        api={api}
        id={id}
        canControl={me.can.includes("testing.run")}
        onOpen={(next) => {
          go("testing", "reviews", next);
        }}
      />
    </>
  );
}
