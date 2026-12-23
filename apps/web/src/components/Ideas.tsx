import "./Ideas.css";

/** A few questions worth asking. They stay as they are, so nobody loses the one they were reading. */
export function Ideas({
  ideas,
  onAsk,
}: {
  ideas: readonly string[];
  onAsk: (question: string) => void;
}) {
  return (
    <ul className="ideas" aria-label="Questions to ask">
      {ideas.map((idea) => (
        <li key={idea}>
          <button
            type="button"
            onClick={() => {
              onAsk(idea);
            }}
          >
            {idea}
          </button>
        </li>
      ))}
    </ul>
  );
}
