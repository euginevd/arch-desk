import { Button } from "@arch-desk/ui";
import { ArrowUp } from "lucide-react";
import "../../components/AskBox.css";
import "../DraftPage.css";

/** One line to type in, with its arrow. Enter sends it. */
export function SayBox({
  label,
  placeholder,
  value,
  busy,
  onChange,
  onSend,
}: {
  label: string;
  placeholder: string;
  value: string;
  busy: boolean;
  onChange: (words: string) => void;
  onSend: () => void;
}) {
  const send = () => {
    if (value.trim() && !busy) onSend();
  };
  return (
    <form
      className="draft-form"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        aria-label={label}
        rows={1}
        maxLength={2000}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          send();
        }}
      />
      <Button type="submit" aria-label="Send" className="ask-send" disabled={busy || !value.trim()}>
        <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
      </Button>
    </form>
  );
}
