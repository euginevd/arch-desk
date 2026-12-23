// What each model provider says it keeps of what's sent to it. A person reads this and confirms it
// before any design is sent (Settings, AI model). Every line was checked against the provider's own
// pages on the day below. When one changes, change the day too, and everyone is asked again.

export interface Provider {
  /** As ModelOption names it. */
  id: string;
  name: string;
  /** The day these facts were checked, which is also their version. */
  checkedOn: string;
  /** One plain sentence each. */
  facts: readonly string[];
  /** What only an agreement with the provider can settle. */
  agree: string;
  sources: readonly { title: string; url: string }[];
}

export const PROVIDERS: readonly Provider[] = [
  {
    id: "anthropic",
    name: "Anthropic",
    checkedOn: "2026-12-23",
    facts: [
      "It deletes what's sent and what comes back within 30 days, unless you've agreed something else.",
      "It can keep what it flags as breaking its usage policy for up to 2 years, and longer where the law says so.",
      "It doesn't train its models on either, unless your organisation opts in or sends it feedback.",
      "With a zero data retention agreement it doesn't keep them after it answers, apart from what the law or its usage policy needs.",
    ],
    agree:
      "arch-desk can't see what your organisation has agreed with Anthropic. If designs mustn't be kept at all, get a zero data retention agreement first.",
    sources: [
      {
        title: "How long Anthropic keeps your organisation's data",
        url: "https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data",
      },
      {
        title: "Whether your data trains its models",
        url: "https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training",
      },
      {
        title: "Zero data retention, model by model",
        url: "https://platform.claude.com/docs/en/manage-claude/api-and-data-retention",
      },
    ],
  },
];
