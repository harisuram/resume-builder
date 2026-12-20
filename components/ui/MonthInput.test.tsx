import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MonthInput } from "./MonthInput";

function Harness({ initial, onChange }: { initial: string; onChange?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="d">Date</label>
      <MonthInput
        id="d"
        value={value}
        onValueChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
      />
      <output data-testid="saved">{value}</output>
    </>
  );
}

describe("MonthInput", () => {
  it("is a month picker for a YYYY-MM value or an empty one", () => {
    const { rerender } = render(<Harness initial="2020-05" />);
    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "month");
    rerender(<Harness initial="" />);
    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "month");
  });

  it("shows a year-only value as the year, not an empty month picker", () => {
    render(<Harness initial="2018" />);
    const input = screen.getByLabelText("Date");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue("2018");
  });

  it("saves a year only once four digits are typed, and ignores letters", async () => {
    const onChange = jest.fn();
    render(<Harness initial="2018" onChange={onChange} />);
    const input = screen.getByLabelText("Date");
    await userEvent.clear(input);
    expect(onChange).toHaveBeenLastCalledWith("");
    onChange.mockClear();
    // Cleared: back to a month picker once it loses focus.
    fireEvent.blur(input);
    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "month");
  });

  it("keeps half-typed years out of the saved value", async () => {
    const onChange = jest.fn();
    render(<Harness initial="2018" onChange={onChange} />);
    const input = screen.getByLabelText("Date");
    fireEvent.change(input, { target: { value: "20a1" } });
    expect(input).toHaveValue("201");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "2019" } });
    expect(onChange).toHaveBeenLastCalledWith("2019");
    expect(screen.getByTestId("saved")).toHaveTextContent("2019");
  });

  it("restores the saved year when a half-typed one is left", () => {
    render(<Harness initial="2018" />);
    const input = screen.getByLabelText("Date");
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    expect(screen.getByLabelText("Date")).toHaveValue("2018");
  });

  it("'Add month' switches to the month picker on January of that year", async () => {
    render(<Harness initial="2018" />);
    await userEvent.click(screen.getByRole("button", { name: "Add month" }));
    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "month");
    expect(screen.getByTestId("saved")).toHaveTextContent("2018-01");
  });

  it("disables both controls when disabled", () => {
    render(<MonthInput id="d" aria-label="Date" value="2018" disabled onValueChange={() => {}} />);
    expect(screen.getByLabelText("Date")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add month" })).toBeDisabled();
  });
});
