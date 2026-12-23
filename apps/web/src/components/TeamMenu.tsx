import { useEscape } from "@arch-desk/ui";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { href } from "../route";
import { type TeamId, TEAMS } from "../teams";
import { AgentIcon } from "./AgentIcon";
import "./TeamMenu.css";

interface TeamMenuProps {
  /** The teams this person can open. */
  teams: readonly TeamId[];
  open: TeamId;
}

/** Under the name in the header: the team that's open, and the way to the others. */
export function TeamMenu({ teams, open: current }: TeamMenuProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEscape(
    box,
    useCallback(() => {
      setOpen(false);
      button.current?.focus();
    }, []),
  );
  useEffect(() => {
    if (!open) return;
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [open]);

  return (
    <div className="team-menu" ref={box}>
      <button
        type="button"
        ref={button}
        aria-expanded={open}
        aria-controls="team-menu"
        onClick={() => {
          setOpen(!open);
        }}
      >
        {TEAMS[current].name}
        <ChevronDown size={13} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <ul id="team-menu" aria-label="Teams">
          {teams.map((id) => {
            const team = TEAMS[id];
            return (
              <li key={id}>
                <a
                  href={href(team.page)}
                  aria-current={id === current ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  <AgentIcon agent={team.agents[0][0]} />
                  <span>
                    {team.name}
                    <small>{team.when}</small>
                  </span>
                  {id === current && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
