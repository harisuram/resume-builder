import { Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";

/**
 * Text that wraps inside its column even when a single word is too long for
 * it — an email, a LinkedIn URL, or a long name in a sidebar rail.
 *
 * react-pdf breaks lines only at spaces: fonts.ts turns hyphenation off, and
 * a hyphenation point would draw a "-" into the middle of an address anyway
 * (textkit's breakLines inserts one at every such break). So a long word ran
 * straight past the column edge.
 *
 * Text with no long word renders exactly as a plain <Text> did. Otherwise
 * it is laid out as a wrapping row of pieces: each long word is cut after
 * its separators (/ . @ - _ …) and, failing those, every PIECE_CHARS
 * characters; the row wraps between pieces the way the HTML wraps with
 * overflow-wrap. Nothing is cut off and the size stays the same.
 */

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
 * its spaces as no-break spaces. */
export function wrapPieces(value: string): string[] | null {
  const words = value.split(" ").filter(Boolean);
  if (!words.some((word) => word.length > LONG_WORD_CHARS)) return null;
  return words.flatMap((word, w) => {
    const parts = word.length > LONG_WORD_CHARS ? splitWord(word) : [word];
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
  const pieces = wrapPieces(children);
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
