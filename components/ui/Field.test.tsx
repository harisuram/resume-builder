import { render, screen } from "@testing-library/react";
import { FieldGroup, TextInput } from "./Field";

describe("FieldGroup message line", () => {
  // jsdom can't measure layout, so this pins the structure that keeps the
  // height: a message line that's there, at one line's height, with or
  // without an error — an error appearing on blur doesn't push the form down
  // and move the button being clicked.
  function slot(container: HTMLElement) {
    return container.querySelector("[data-field-message]") as HTMLElement;
  }

  it("keeps one line for the message before any error shows", () => {
    const { container } = render(
      <FieldGroup label="Email" htmlFor="email">
        <TextInput id="email" />
      </FieldGroup>,
    );
    expect(slot(container)).toBeInTheDocument();
    expect(slot(container).className).toContain("min-h-[1.5em]");
    expect(slot(container)).toBeEmptyDOMElement();
  });

  it("puts the error in that same line", () => {
    const { container, rerender } = render(
      <FieldGroup label="Email" htmlFor="email">
        <TextInput id="email" />
      </FieldGroup>,
    );
    const before = slot(container);
    rerender(
      <FieldGroup label="Email" htmlFor="email" error="Enter a valid email address.">
        <TextInput id="email" invalid />
      </FieldGroup>,
    );
    expect(slot(container)).toBe(before);
    expect(before).toContainElement(screen.getByRole("alert"));
    expect(screen.getByRole("alert")).toHaveAttribute("id", "email-error");
  });
});
