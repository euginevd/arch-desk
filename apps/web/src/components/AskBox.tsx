import { Button } from "@arch-desk/ui";
import { FolderGit2, Paperclip } from "lucide-react";
import { type DragEvent, useId, useRef, useState } from "react";
import "./AskBox.css";

interface AskBoxProps {
  /** Opens the assistant with this question. The box only passes it on. */
  onAsk: (question: string) => void;
  /** What the box says while it's empty. */
  prompt: string;
  /** Questions to start from. Picking one asks it. */
  ideas?: readonly string[];
  /** For someone who can send a design in: with files that were dropped, or none yet. */
  onFiles?: ((files: File[]) => void) | undefined;
  onRepo?: (() => void) | undefined;
}

export function AskBox({ onAsk, prompt, ideas = [], onFiles, onRepo }: AskBoxProps) {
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
        className={over ? "ask ask-over" : "ask"}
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
        <textarea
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
        <div className="ask-foot">
          {onFiles && (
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
          {onRepo && (
            <Button variant="secondary" onClick={onRepo}>
              <FolderGit2 size={16} strokeWidth={1.75} aria-hidden="true" />
              Link a repo
            </Button>
          )}
          <Button type="submit">Start</Button>
        </div>
      </form>
      {ideas.length > 0 && (
        <div className="ask-ideas" role="group" aria-label="Questions to start from">
          {ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => {
                ask(idea);
              }}
            >
              {idea}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
