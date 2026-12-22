interface AssistantMarkProps {
  size?: number;
  /** The dots swell in turn while the assistant works. */
  working?: boolean;
}

/** The assistant's own mark: five dots in an arch over one more. It's never the logo. */
export function AssistantMark({ size = 22, working = false }: AssistantMarkProps) {
  return (
    <svg
      className={working ? "assistant-mark working" : "assistant-mark"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="12" fill="#1b2322" />
      <g fill="#5fd0cf">
        <circle className="dot dot-1" cx="6.3" cy="16" r="1.7" />
        <circle className="dot dot-2" cx="7.7" cy="10.3" r="1.7" />
        <circle className="dot dot-3" cx="12" cy="7" r="1.7" />
        <circle className="dot dot-4" cx="16.3" cy="10.3" r="1.7" />
        <circle className="dot dot-5" cx="17.7" cy="16" r="1.7" />
      </g>
      <circle cx="12" cy="15.5" r="2" fill="#fff" />
    </svg>
  );
}
