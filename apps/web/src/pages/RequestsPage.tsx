import type { PageProps } from "../menu";
import { HomePage } from "./HomePage";

/** The Requester portal's first page. */
export function RequestsPage(props: PageProps) {
  return <HomePage {...props} />;
}
