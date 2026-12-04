import { useEscape } from "@arcvault/web-core/useEscape";
import { Check, ChevronsUpDown } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import type { Me } from "../api";
import { initials } from "../components/Sidebar";
import { ROLE_LABELS } from "../sides";
import { href } from "./routes";

/** The organisations you belong to. Opening one moves the whole console to it. */
export function OrgSwitcher({ me, orgId }: { me: Me; orgId: string }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = me.memberships.find((each) => each.org.id === orgId);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useEscape(panel, close);

  if (me.memberships.length < 2) {
    return (
      <div className="org-switch single">
        <span className="org-badge" aria-hidden="true">
          {initials(current?.org.name ?? "")}
        </span>
        <span className="org-name">{current?.org.name}</span>
      </div>
    );
  }

  return (
    <div className="org-switch-wrap" ref={panel}>
      <button
        ref={button}
        type="button"
        className="org-switch"
        aria-expanded={open}
        aria-controls={`${id}-orgs`}
        aria-label={`Organisation: ${current?.org.name ?? ""}`}
        onClick={() => {
          setOpen((now) => !now);
        }}
      >
        <span className="org-badge" aria-hidden="true">
          {initials(current?.org.name ?? "")}
        </span>
        <span className="org-name">{current?.org.name}</span>
        <ChevronsUpDown size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <ul id={`${id}-orgs`} className="org-menu">
          {me.memberships.map(({ org, role }) => (
            <li key={org.id}>
              <a
                href={href(org.id)}
                aria-current={org.id === orgId ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                }}
              >
                <span className="org-badge" aria-hidden="true">
                  {initials(org.name)}
                </span>
                <span className="org-menu-text">
                  <span>{org.name}</span>
                  <span className="org-menu-role">{ROLE_LABELS[role]}</span>
                </span>
                {org.id === orgId && (
                  <Check size={15} strokeWidth={2} aria-hidden="true" className="org-tick" />
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
