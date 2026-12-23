import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { AskBox } from "./AskBox";

const file = new File(["#"], "design.md");
function drop(files: File[]) {
  const form = screen.getByRole("textbox").closest("form");
  if (!form) throw new Error("The ask box has no form.");
  const over = createEvent.dragOver(form);
  fireEvent(form, over);
  const lit = form.className.includes("ask-over");
  fireEvent.dragLeave(form);
  fireEvent.drop(form, { dataTransfer: { files } });
  return { lit, taken: over.defaultPrevented };
}

it("passes a question on, and asks nothing when it's empty", async () => {
  const user = userEvent.setup();
  const onAsk = vi.fn();
  render(<AskBox prompt="Ask away" onAsk={onAsk} />);
  const box = screen.getByRole("textbox", { name: "Ask away" });
  await user.click(screen.getByRole("button", { name: "Ask" }));
  expect(onAsk).not.toHaveBeenCalled();
  expect(box).toHaveFocus();
  await user.type(box, " One{Shift>}{Enter}{/Shift}two {Enter}");
  expect(onAsk).toHaveBeenLastCalledWith("One\ntwo");
  expect(box).toHaveValue("");
  await user.type(box, "Why?");
  await user.click(screen.getByRole("button", { name: "Ask" }));
  expect(onAsk).toHaveBeenLastCalledWith("Why?");
});

it("has the two ways to start a solution design when the page is for that", async () => {
  const user = userEvent.setup();
  const [onUpload, onDraft] = [vi.fn(), vi.fn()];
  render(<AskBox prompt="Ask away" onAsk={vi.fn()} {...{ onUpload, onDraft }} onFiles={vi.fn()} />);
  expect(screen.getAllByRole("button")).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Upload solution design" }));
  expect(onUpload).toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Draft solution design" }));
  expect(onDraft).toHaveBeenCalled();
});

it("takes dropped files from someone who can send a design in", () => {
  const onFiles = vi.fn();
  render(<AskBox prompt="Ask away" onAsk={vi.fn()} onFiles={onFiles} />);
  expect(drop([file])).toEqual({ lit: true, taken: true });
  expect(onFiles).toHaveBeenCalledWith([file]);
  drop([]);
  expect(onFiles).toHaveBeenCalledTimes(1);
});

it("leaves a drop alone for anyone else", () => {
  render(<AskBox prompt="Ask away" onAsk={vi.fn()} />);
  expect(drop([file])).toEqual({ lit: false, taken: false });
});
