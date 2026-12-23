import { Avatar, IconButton } from "@arch-desk/ui";
import { LogOut } from "lucide-react";

interface SignedInProps {
  name: string;
  /** Under the name: the person's role. */
  detail: string;
  leaving: boolean;
  onSignOut: () => void;
}

/** The signed-in person at the right of the menu bar, and the way out. */
export function SignedIn({ name, detail, leaving, onSignOut }: SignedInProps) {
  return (
    <div className="signed-in">
      <Avatar name={name} />
      <span className="signed-in-name">
        {name}
        <span className="signed-in-detail">{detail}</span>
      </span>
      <IconButton label="Sign out" disabled={leaving} onClick={onSignOut}>
        <LogOut size={17} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
