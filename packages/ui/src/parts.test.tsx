import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AppShell,
  AssistantMark,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Dialog,
  Drawer,
  EmptyState,
  Field,
  Input,
  LevelBadge,
  LinkButton,
  Loading,
  Meter,
  Notice,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  StatusBadge,
  Steps,
  Switch,
  Table,
  TabPanel,
  Tabs,
  Textarea,
  Timeline,
  Toast,
} from "./index";

afterEach(() => {
  vi.useRealTimers();
});

describe("AssistantMark", () => {
  const mark = () => document.querySelector(".assistant-mark");

  it("has five steps, and is left out for a screen reader", () => {
    render(<AssistantMark />);
    expect(mark()?.querySelectorAll(".step")).toHaveLength(5);
    expect(mark()).toHaveAttribute("aria-hidden", "true");
    expect(mark()).toHaveAttribute("class", "assistant-mark");
  });

  it("draws longer steps when it's small, so they stay clear on a button", () => {
    const shapes = (size: number) => {
      const { unmount } = render(<AssistantMark size={size} />);
      const drawn = [...document.querySelectorAll(".step")].map((step) => step.getAttribute("d"));
      unmount();
      return drawn;
    };
    expect(shapes(16)).toEqual(shapes(22));
    expect(shapes(22)).not.toEqual(shapes(44));
  });

  it("lights its steps while the assistant thinks, and breathes while something loads", () => {
    const { rerender } = render(<AssistantMark working />);
    expect(mark()).toHaveClass("working");
    rerender(<AssistantMark loading />);
    expect(mark()).toHaveClass("loading-mark");
    expect(mark()).not.toHaveClass("working");
  });

  it("is the sign on every loading line, which still says it in words", () => {
    render(<Loading>Loading the designs…</Loading>);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the designs…");
    expect(mark()).toHaveClass("loading-mark");
  });
});

describe("Dialog", () => {
  function Asks({ onClose = vi.fn() }: { onClose?: () => void }) {
    const [open, setOpen] = useState(false);
    const close = () => {
      setOpen(false);
      onClose();
    };
    return (
      <>
        <Button
          onClick={() => {
            setOpen(true);
          }}
        >
          Remove
        </Button>
        {open && (
          <Dialog
            title="Remove this person?"
            onClose={close}
            actions={
              <>
                <Button>Yes, remove</Button>
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
              </>
            }
          >
            <Field label="Why">
              <Input data-autofocus />
            </Field>
          </Dialog>
        )}
      </>
    );
  }

  it("still closes on Escape when its button switched off and dropped the focus", async () => {
    const user = userEvent.setup();
    render(<Asks />);
    await user.click(screen.getByRole("button", { name: "Remove" }));
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.tab();
    expect(screen.getByRole("textbox", { name: "Why" })).toHaveFocus();
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("starts on the marked control, keeps Tab inside, and goes back on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Asks onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "Remove" });
    await user.click(opener);
    expect(screen.getByRole("dialog", { name: "Remove this person?" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    const why = screen.getByLabelText("Why");
    expect(why).toHaveFocus();

    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.tab();
    expect(why).toHaveFocus();

    // Typing redraws the dialog. Focus stays put.
    await user.type(why, "Left");
    expect(why).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("focuses the box when nothing is marked, and Shift+Tab still stays inside", async () => {
    const user = userEvent.setup();
    render(
      <Dialog title="Signed" onClose={vi.fn()} actions={<Button>Close</Button>}>
        <p>The team can build it.</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });
});

describe("Drawer", () => {
  it("covers the page for a finding, and closes from its button or outside", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Drawer title="Security architect" onClose={onClose}>
        Customer data leaves Australia.
      </Drawer>,
    );
    const drawer = screen.getByRole("dialog", { name: "Security architect" });
    expect(drawer).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Close" }));
    const scrim = document.querySelector(".scrim");
    if (scrim) await user.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("floats beside a page that stays usable, for the assistant", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { unmount } = render(
      <>
        <button type="button">On the page</button>
        <Drawer
          title="Ask the desk"
          modal={false}
          mark={<AssistantMark />}
          footer={<Input aria-label="Your question" data-autofocus />}
          onClose={onClose}
        >
          Ask about a design.
        </Drawer>
      </>,
    );
    expect(screen.getByRole("complementary", { name: "Ask the desk" })).toBeInTheDocument();
    expect(document.querySelector(".scrim")).toBeNull();
    expect(screen.getByLabelText("Your question")).toHaveFocus();

    // Escape on the page is the page's own.
    const page = screen.getByRole("button", { name: "On the page" });
    await user.click(page);
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Your question"));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();

    // Closing it leaves focus alone once the person has gone back to the page.
    await user.click(page);
    unmount();
  });
});

describe("Tabs", () => {
  function Sections() {
    const [open, setOpen] = useState<"all" | "draft" | "signed">("all");
    return (
      <>
        <Tabs
          label="Decisions"
          tabs={[
            { id: "all", label: "All" },
            { id: "draft", label: "Draft", badge: "1 to sign" },
            { id: "signed", label: "Signed" },
          ]}
          current={open}
          onChange={setOpen}
        />
        <TabPanel id={open}>Showing {open}</TabPanel>
      </>
    );
  }

  it("moves with the arrow keys, Home and End, and has one tab stop", async () => {
    const user = userEvent.setup();
    render(<Sections />);
    await user.tab();
    expect(screen.getByRole("tab", { name: "All" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Draft/ })).toHaveFocus();
    expect(screen.getByRole("tabpanel", { name: /Draft/ })).toHaveTextContent("Showing draft");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Signed" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "All" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}{Home}");
    expect(screen.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
  });

  it("opens a tab on a click", async () => {
    render(<Sections />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "Signed" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Showing signed");
  });
});

describe("Toast", () => {
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };

  it("goes after a while, but not while someone's on it", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<Toast message="Saved." onClose={onClose} duration={1000} />);
    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("Saved.");
    fireEvent.pointerEnter(screen.getByText("Saved."));
    wait(5000);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerLeave(screen.getByText("Saved."));
    wait(1000);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps its live region when it's empty, and can be dismissed", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Toast message={null} onClose={onClose} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    rerender(<Toast message="Sent." onClose={onClose} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Field", () => {
  it("ties its label, hint and error to the control", () => {
    render(
      <Field label="Owner" hint="A team, not a person." error="Name the owner.">
        <Input />
      </Field>,
    );
    const owner = screen.getByLabelText("Owner");
    expect(owner).toHaveAccessibleDescription("A team, not a person. Name the owner.");
    expect(owner).toBeInvalid();
    expect(screen.getByRole("alert")).toHaveTextContent("Name the owner.");
  });
});

describe("the parts together", () => {
  it("draws every part with the names a screen reader needs", () => {
    render(
      <>
        <AppShell
          home="#/home"
          nav={[
            { id: "home", label: "Home", href: "#/home" },
            { id: "designs", label: "Designs", href: "#/designs" },
          ]}
          current="designs"
          assistant={<Button>Ask the desk</Button>}
          user={<Avatar name="alex reid" />}
        >
          <PageHeader title="Designs" line="Every design being worked on." />
          <Notice tone="warn">One review is stuck.</Notice>
          <Panel title="Findings" note="3 found" actions={<LinkButton>Export</LinkButton>}>
            <Table label="Open findings">
              <tbody>
                <tr>
                  <td>
                    <LevelBadge level="high" /> <StatusBadge status="accepted" />
                    <StatusBadge status="open">To triage</StatusBadge> <Badge>Shared</Badge>
                  </td>
                </tr>
              </tbody>
            </Table>
          </Panel>
          <Panel label="No heading">
            <Field label="Level">
              <Select>
                <option>High</option>
              </Select>
            </Field>
            <Field label="Why">
              <Textarea mono />
            </Field>
            <Switch checked label="Portfolio Team" />
            <ButtonLink href="/pack.zip" variant="secondary">
              Download
            </ButtonLink>
          </Panel>
          <Steps label="Progress" steps={["Intake", "Architects", "Signed"]} current={1} />
          <Timeline label="Trail" items={[{ title: "Submitted", detail: "18 Dec" }]} />
          <Meter label="Used in reviews" value={30} max={40} />
          <EmptyState title="No designs yet">Add one to start.</EmptyState>
          <Skeleton rows={2} />
        </AppShell>
      </>,
    );
    expect(screen.getByRole("link", { name: "arch-desk home" })).toContainElement(
      document.querySelector("img"),
    );
    expect(screen.getByRole("link", { name: "Designs" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Designs" })).toHaveFocus();
    expect(screen.getByText("AR")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("region", { name: "Findings" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "No heading" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Open findings" })).toBeInTheDocument();
    expect(screen.getByText("To triage")).toHaveClass("badge-warn");
    expect(screen.getByRole("switch", { name: "Portfolio Team" })).toBeChecked();
    expect(screen.getByText("Architects")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("Architects")).toHaveTextContent("Architects, in progress");
    expect(screen.getByRole("meter", { name: "Used in reviews" })).toHaveAttribute(
      "aria-valuenow",
      "30",
    );
    expect(document.querySelector(".meter rect")).toHaveAttribute("width", "75");
    // The CSP refuses inline styles.
    expect(document.querySelector("[style]")).toBeNull();
  });
});

describe("the menu on a phone", () => {
  it("scrolls sideways to the open page when it's out of sight", () => {
    const scrollBy = vi.fn();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return this.tagName === "NAV" ? new DOMRect(0, 0, 300, 40) : new DOMRect(500, 0, 80, 40);
    });
    Element.prototype.scrollBy = scrollBy;
    render(
      <AppShell home="#/" nav={[{ id: "last", label: "Last", href: "#/last" }]} current="last">
        page
      </AppShell>,
    );
    expect(scrollBy).toHaveBeenCalledWith({ left: 476 });
    vi.restoreAllMocks();
  });
});
