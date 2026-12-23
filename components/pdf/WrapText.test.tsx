import { render } from "@testing-library/react";
import { LONG_WORD_CHARS, PIECE_CHARS, WrapText, wrapPieces } from "./WrapText";

jest.mock("@react-pdf/renderer", () => jest.requireActual<typeof import("../../test-utils/reactPdfMock")>("../../test-utils/reactPdfMock").reactPdfMock());

const EMAIL = "venkata.satyanarayana.harideep@longcompanyexample.com";
const LINKEDIN = "linkedin.com/in/alexandra-montgomery-3b41a5127";
const NBSP = "\u00A0";

describe("wrapPieces", () => {
  it("leaves ordinary text alone, including a 20-letter double surname", () => {
    expect(wrapPieces("Alexandra Montgomery-Whitfield")).toBeNull();
    expect(wrapPieces("alexandra@example.co")).toBeNull();
    expect("Montgomery-Whitfield").toHaveLength(LONG_WORD_CHARS);
  });

  it.each([EMAIL, LINKEDIN])("cuts %s after its separators, losing nothing", (value) => {
    const pieces = wrapPieces(value)!;
    expect(pieces.join("")).toBe(value);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(PIECE_CHARS);
  });

  it("prefers breaks after an address's separators", () => {
    expect(wrapPieces(LINKEDIN)).toEqual(["linkedin.", "com/", "in/", "alexandra-", "montgomery-", "3b41a5127"]);
    expect(wrapPieces(EMAIL)).toEqual(["venkata.", "satyanarayan", "a.", "harideep@", "longcompanye", "xample.", "com"]);
  });

  it("cuts a long word with no separators every PIECE_CHARS characters", () => {
    const word = "Venkatasatyanarayanamurthy";
    expect(wrapPieces(word)).toEqual(["Venkatasatya", "narayanamurt", "hy"]);
  });

  it("keeps the gaps between words, as no-break spaces at the ends of words", () => {
    const pieces = wrapPieces("Venkatasatyanarayanamurthy Montgomery-Whitfield")!;
    expect(pieces.join("")).toBe(`Venkatasatyanarayanamurthy${NBSP}Montgomery-Whitfield`);
    expect(pieces).toContain(`hy${NBSP}`);
  });
});

describe("WrapText", () => {
  it("renders text that fits as one Text, exactly as before", () => {
    const { container } = render(<WrapText style={{ fontSize: 9 }}>Alexandra Montgomery-Whitfield</WrapText>);
    const texts = container.querySelectorAll('[data-pdf="Text"]');
    expect(texts).toHaveLength(1);
    expect(texts[0].textContent).toBe("Alexandra Montgomery-Whitfield");
  });

  it("lays a long address out as a wrapping row that can't outgrow its column", () => {
    const { container } = render(
      <WrapText style={{ fontSize: 9 }} boxStyle={{ flex: 1 }}>
        {EMAIL}
      </WrapText>,
    );
    const row = container.firstElementChild!;
    const style = JSON.parse(row.getAttribute("data-style")!);
    expect(style).toMatchObject({ flexDirection: "row", flexWrap: "wrap", maxWidth: "100%", flex: 1 });
    expect(row.textContent).toBe(EMAIL);
    // Same type size on every piece: the text is never shrunk to fit.
    for (const piece of Array.from(row.children)) {
      expect(JSON.parse(piece.getAttribute("data-style")!).fontSize).toBe(9);
    }
  });
});
