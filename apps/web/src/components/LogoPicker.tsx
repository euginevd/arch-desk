import { Button, LinkButton } from "@arch-desk/ui";
import { useRef } from "react";
import type { Me, SettingsApi } from "../api";
import { tidyLogo } from "../tidy-logo";
import { WorkspaceTile } from "./WorkspaceTile";
import "./LogoPicker.css";

interface LogoPickerProps {
  api: SettingsApi;
  me: Me;
  busy: boolean;
  /** Does the work, shows what went wrong, then says these words. */
  save: (work: () => Promise<unknown>, words: string) => Promise<void>;
}

/** The company's logo, and the way to change it. Any picture will do: it's tidied before it's sent. */
export function LogoPicker({ api, me, busy, save }: LogoPickerProps) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="logo-picker">
      <WorkspaceTile name={me.workspace} logo={me.logo} />
      <Button variant="secondary" disabled={busy} onClick={() => picker.current?.click()}>
        {me.logo ? "Change the logo" : "Upload a logo"}
      </Button>
      {me.logo && (
        <LinkButton
          disabled={busy}
          onClick={() => void save(() => api.removeLogo(), "Logo removed.")}
        >
          Remove
        </LinkButton>
      )}
      <span className="muted small">Any picture will do. We trim and resize it for you.</span>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="Company logo"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void save(async () => api.setLogo(await tidyLogo(file)), "Logo saved.");
          // So the same file can be picked again after a problem.
          event.target.value = "";
        }}
      />
    </div>
  );
}
