import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";

/** One design's review page. This holds its place until the real one is here (#95). */
export function DesignPage({ path }: PageProps) {
  return (
    <PageHeader
      eyebrow={<a href={href("designs")}>Back to designs</a>}
      title={path[0]}
      line="This design's review shows here."
    />
  );
}
