import { Font, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { createContext, useContext } from "react";
import { PDF_SANS, PDF_SERIF } from "./fonts";

/**
 * Text that wraps inside its column even when a single word is too long for
 * it — an email, a LinkedIn URL, or a long name in a sidebar rail.
 *
 * react-pdf breaks lines only at spaces: fonts.ts turns hyphenation off, and
 * a hyphenation point would draw a "-" into the middle of an address anyway
 * (textkit's breakLines inserts one at every such break). So a long word ran
 * straight past the column edge.
 *
 * A word that fits on a line renders as one plain <Text>, so an email or a
 * URL stays one continuous run of text in the PDF (what an applicant
 * tracking system, or our own importer, reads back). Only a word too wide
 * for its column is laid out as a wrapping row of pieces: cut after its
 * separators (/ . @ - _ …) and, failing those, every PIECE_CHARS
 * characters; the row wraps between pieces the way the HTML wraps with
 * overflow-wrap. Nothing is cut off and the size stays the same.
 *
 * Whether a word fits is measured with the embedded font's own metrics
 * against the width the column gives (WrapWidth). Where the column's width
 * isn't given, or its font isn't loaded yet, a word longer than
 * LONG_WORD_CHARS is treated as too wide.
 */

/** The width, in pt, a WrapText inside has for one line. Provided by the
 * layouts around their headers and contact lines. */
export const WrapWidth = createContext<number | undefined>(undefined);

/** Room kept on a line beyond the measured word: textkit and this
 * measurement round differently, and a word that just fits is better split
 * than drawn a point past its column. */
const FIT_SLACK_PT = 2;

/** Width of `word` set in `style`, in pt, with the embedded font's metrics —
 * or null when the font isn't loaded (see preloadPdfFonts). With no font
 * family in the style (it's inherited) both body families are measured and
 * the wider is taken. */
/** The part of a loaded fontkit font measuring needs. */
interface MeasurableFont {
  layout: (text: string) => { advanceWidth: number; glyphs: unknown[] };
  unitsPerEm: number;
}

export function measureWord(word: string, style: Style): number | null {
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : null;
  if (!fontSize) return null;
  const shown = style.textTransform === "uppercase" ? word.toUpperCase() : word;
  const families = typeof style.fontFamily === "string" ? [style.fontFamily] : [PDF_SANS, PDF_SERIF];
  const letterSpacing = typeof style.letterSpacing === "number" ? style.letterSpacing : 0;
  let widest = 0;
  for (const fontFamily of families) {
    let data: MeasurableFont | null;
    try {
      const source = Font.getFont({
        fontFamily,
        fontWeight: (typeof style.fontWeight === "number" ? style.fontWeight : 400) as never,
        fontStyle: (style.fontStyle === "italic" ? "italic" : "normal") as never,
      }) as unknown as { data?: MeasurableFont | null } | undefined;
      data = source?.data ?? null;
    } catch {
      return null;
    }
    if (!data || typeof data.layout !== "function") return null;
    const run = data.layout(shown);
    widest = Math.max(widest, (run.advanceWidth / data.unitsPerEm) * fontSize + letterSpacing * run.glyphs.length);
  }
  return widest;
}

/** Words longer than this are split. Up to it, every column the templates
 * use fits a word at the sizes they set names and contact text in, so an
 * ordinary name (a 20-letter double surname such as "Montgomery-Whitfield")
 * keeps rendering as the one Text it always was. */
export const LONG_WORD_CHARS = 20;
/** Longest piece a split word is cut into. */
export const PIECE_CHARS = 12;

const AFTER_SEPARATOR = /(?<=[/.@\-_?&=#+:,])/;
/** Between words: a no-break space, so the gap is drawn (a trailing ASCII
 * space at the end of a piece would be dropped by the line breaker). */
const WORD_GAP = "\u00A0";

function splitWord(word: string): string[] {
  return word
    .split(AFTER_SEPARATOR)
    .filter(Boolean)
    .flatMap((part) => (part.length <= PIECE_CHARS ? [part] : (part.match(new RegExp(`[^]{1,${PIECE_CHARS}}`, "g")) ?? [part])));
}

/** The pieces `value` is laid out in, or null when no word needs splitting
 * (render it as one Text). Joined back together they read as `value` with
 * its spaces as no-break spaces. `tooWide` says which words can't fit on a
 * line; by default, those longer than LONG_WORD_CHARS. */
export function wrapPieces(value: string, tooWide: (word: string) => boolean = (word) => word.length > LONG_WORD_CHARS): string[] | null {
  const words = value.split(" ").filter(Boolean);
  if (!words.some(tooWide)) return null;
  return words.flatMap((word, w) => {
    const parts = tooWide(word) ? splitWord(word) : [word];
    return parts.map((part, p) => (p === parts.length - 1 && w < words.length - 1 ? part + WORD_GAP : part));
  });
}

export function WrapText({
  children,
  style,
  boxStyle,
  align = "left",
}: {
  children: string;
  /** Type style: font, size, colour, letter spacing. */
  style: Style;
  /** Box style: flex, width, margins. Applied to the Text, or to the row. */
  boxStyle?: Style;
  align?: "left" | "center";
}) {
  const width = useContext(WrapWidth);
  const pieces = wrapPieces(children, (word) => {
    const measured = width === undefined ? null : measureWord(word, style);
    if (width === undefined || measured === null) return word.length > LONG_WORD_CHARS;
    return measured > width - FIT_SLACK_PT;
  });
  if (!pieces) {
    return <Text style={{ ...boxStyle, ...style, ...(align === "center" ? { textAlign: "center" } : {}) }}>{children}</Text>;
  }
  return (
    <View
      style={{
        flexShrink: 1,
        maxWidth: "100%",
        ...boxStyle,
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
      }}
    >
      {pieces.map((piece, i) => (
        <Text key={i} style={style}>
          {piece}
        </Text>
      ))}
    </View>
  );
}
