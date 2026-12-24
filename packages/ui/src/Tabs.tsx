import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { useCurrentInView } from "./useCurrentInView";

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  /** How many there are inside. It shows in a badge of its own, and not at all when it's 0. */
  count?: number;
  /** Something waiting in this tab, such as "2 to triage". */
  badge?: ReactNode;
}

interface TabsProps<Id extends string> {
  /** Names the set for screen readers. */
  label: string;
  tabs: readonly TabItem<Id>[];
  current: Id;
  onChange: (id: Id) => void;
}

const tabId = (id: string) => `tab-${id}`;
const panelId = (id: string) => `panel-${id}`;

/** One tab stop. Arrow keys, Home and End move between the tabs and open each. */
export function Tabs<Id extends string>({ label, tabs, current, onChange }: TabsProps<Id>) {
  const list = useRef<HTMLDivElement>(null);
  useCurrentInView(list, current);

  function onKeyDown(event: KeyboardEvent, at: number) {
    const to = {
      ArrowRight: (at + 1) % tabs.length,
      ArrowLeft: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    const next = to === undefined ? undefined : tabs[to];
    if (!next) return;
    event.preventDefault();
    onChange(next.id);
    document.getElementById(tabId(next.id))?.focus();
  }

  return (
    <div className="tabs" ref={list} role="tablist" aria-label={label}>
      {tabs.map((tab, at) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={tabId(tab.id)}
          className="tab"
          aria-selected={tab.id === current}
          aria-controls={tab.id === current ? panelId(tab.id) : undefined}
          tabIndex={tab.id === current ? 0 : -1}
          onClick={() => {
            onChange(tab.id);
          }}
          onKeyDown={(event) => {
            onKeyDown(event, at);
          }}
        >
          {tab.label}
          {tab.count ? (
            <>
              {" "}
              <span className="tab-count">{tab.count}</span>
            </>
          ) : null}
          {tab.badge && <span className="tab-badge">{tab.badge}</span>}
        </button>
      ))}
    </div>
  );
}

/** What the open tab shows. Its id is the tab's id. */
export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)}>
      {children}
    </div>
  );
}
