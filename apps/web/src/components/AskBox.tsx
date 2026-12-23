import { AssistantMark, Button, classes } from "@arch-desk/ui";
import { ArrowUp, FileUp, FolderGit2, Paperclip } from "lucide-react";
import { type DragEvent, useId, useRef, useState } from "react";
import "./AskBox.css";

interface AskBoxProps {
  /** Opens the assistant with this question. The box only passes it on. */
  onAsk: (question: string) => void;
  /** What the box says while it's empty. */
  prompt: string;
  /** The way to send a design in, as one main button. It takes the place of the two below. */
  onNew?: (() => void) | undefined;
  /** For someone who can send a design in: with files that were dropped, or none yet. */
  onFiles?: ((files: File[]) => void) | undefined;
  onRepo?: (() => void) | undefined;
  /** The whole page is about this box, so it's taller. */
  large?: boolean;
}

export function AskBox({ onAsk, prompt, onNew, onFiles, onRepo, large }: AskBoxProps) {
  const id = useId();
  const [question, setQuestion] = useState("");
  const [over, setOver] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  function ask(words: string) {
    if (!words.trim()) {
      box.current?.focus();
      return;
    }
    onAsk(words.trim());
    setQuestion("");
  }
  const drag = (event: DragEvent, on: boolean) => {
    if (!onFiles) return;
    event.preventDefault();
    setOver(on);
  };

  return (
    <>
      {/* Dropping files is a shortcut. The keyboard has the Add a file button. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <form
        className={classes(
          "ask",
          large && "ask-large",
          over && "ask-over",
          onNew && !question.trim() && "ask-idle",
        )}
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        onDragOver={(event) => {
          drag(event, true);
        }}
        onDragLeave={(event) => {
          drag(event, false);
        }}
        onDrop={(event) => {
          drag(event, false);
          const files = [...event.dataTransfer.files];
          if (files.length) onFiles?.(files);
        }}
      >
        <label className="visually-hidden" htmlFor={id}>
          {prompt}
        </label>
        {!large && <AssistantMark size={22} />}
        <textarea
          rows={1}
          id={id}
          ref={box}
          placeholder={prompt}
          maxLength={2000}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
          }}
          onKeyDown={(event) => {
            // Enter asks, and Shift and Enter starts a new line.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            ask(question);
          }}
        />
        <div className="ask-tools">
          {onNew && (
            <Button className="ask-new" onClick={onNew}>
              <FileUp size={17} strokeWidth={1.75} aria-hidden="true" />
              New request
            </Button>
          )}
          {onFiles && !onNew && (
            <Button
              variant="secondary"
              onClick={() => {
                onFiles([]);
              }}
            >
              <Paperclip size={16} strokeWidth={1.75} aria-hidden="true" />
              Add a file
            </Button>
          )}
          {onRepo && !onNew && (
            <Button variant="secondary" onClick={onRepo}>
              <FolderGit2 size={16} strokeWidth={1.75} aria-hidden="true" />
              Link a repo
            </Button>
          )}
          <Button type="submit" aria-label="Ask" className="ask-send">
            <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
          </Button>
        </div>
      </form>
    </>
  );
}
