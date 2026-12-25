import { SIGN_IN } from "../../local";
import { Button, Dialog, Field, Input } from "@arch-desk/ui";
import { useState } from "react";
import type { Link } from "../../api";
import { href } from "../../route";
import { when } from "../../when";

/** A one-time sign-in link, shown once. The server keeps only its fingerprint. */
export function SignInLink({
  name,
  link,
  onClose,
}: {
  name: string;
  link: Link;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const address = `${window.location.origin}${SIGN_IN}${href("enrol", link.token)}`;
  const copy = () => {
    navigator.clipboard.writeText(address).then(
      () => {
        setCopied(true);
      },
      () => undefined, // The box is selected on focus, so it can still be copied by hand.
    );
  };
  return (
    <Dialog
      title={`A sign-in link for ${name}`}
      onClose={onClose}
      actions={
        <>
          <Button data-autofocus onClick={copy}>
            Copy the link
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
          <span className="muted small" role="status">
            {copied && "Copied."}
          </span>
        </>
      }
    >
      <p>
        Send it to {name} yourself, privately. Whoever opens it first can set up the sign-in and
        come in as {name}. It works once, until {when(link.expiresAt)}, and it isn't shown again.
      </p>
      <Field label="Link">
        <Input
          readOnly
          mono
          value={address}
          onFocus={(event) => {
            event.target.select();
          }}
        />
      </Field>
    </Dialog>
  );
}
