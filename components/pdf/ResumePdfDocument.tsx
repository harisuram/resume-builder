import { Document, Image, Link, Page, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { useContext, type ReactElement, type ReactNode } from "react";
import { bulletKind, hasAvatar, visiblePhoto } from "@/components/templates/shared/atoms";
import { SECTION_ICON_NAMES, markerIconName, type IconName } from "@/components/templates/shared/iconShapes";
import {
  DISPLAY_FONT_WEIGHT,
  getTheme,
  headerColor,
  paperColor,
  railBackground,
  type TemplateTheme,
} from "@/components/templates/shared/theme";
import { DEFAULT_DIAL_CODE } from "@/lib/countryCodes";
import { formatGrade } from "@/lib/grades";
import { linkHref } from "@/lib/link";
import { companyWithLocation, formatDateRange, formatMonth, isCurrentExperience } from "@/lib/date";
import { PAGE_INSET_PX, PAGE_PAD_X_PX, PAGE_PAD_Y_PX } from "@/lib/page";
import { mixHex, tintHex } from "@/lib/pdf/color";
import { SUMMARY_COPY, resumeSectionTitle } from "@/lib/persona";
import { NARROW_SECTION_KEYS, getRenderableSections, hasSummary, personalDetailRows } from "@/lib/resume";
import { renderableSkillGroups } from "@/lib/skillGroups";
import type { LetterContent } from "@/lib/coverLetter";
import type { BasicInfo, ResumeData, SectionKey, SkillGroup } from "@/lib/types";
import { CoverLetterBody } from "./CoverLetterBody";
import { PDF_DISPLAY, PDF_SANS, PDF_SERIF } from "./fonts";
import { VariantPages } from "./variantPages";
import { PdfBullet, PdfIcon } from "./PdfIcon";
import { WrapText, WrapWidth } from "./WrapText";
import { INLINE_LIST_SEPARATOR, withPdfText } from "./pdfText";

/** The HTML templates are designed in CSS px on a 794px-wide A4 sheet
 * (lib/page.ts); a PDF page is 595.28pt wide. 1px = 0.75pt, so every size
 * below is the HTML value passed through `pt()` — keeping the two engines on
 * the same proportions rather than two hand-tuned sets of numbers. */
export const pt = (px: number) => px * 0.75;

/** Font size plus line height for one run of text. Tailwind's preflight
 * gives all HTML text a 1.5 line height unless a leading-* class says
 * otherwise; react-pdf would fall back to the font's tighter metrics. Set per
 * text style rather than once on the page, because react-pdf resolves an
 * inherited multiplier against the ancestor's font size — a 26px name would
 * get the 12px body's line box and collide with the line below it. */
export const text = (px: number, lineHeight = 1.5) => ({ fontSize: pt(px), lineHeight });

export const INK = "#1b1812";
export const INK_SOFT = "#57524a";
export const INK_FAINT = "#8a8377";
const RULE = "#e4dfd2";
export const WHITE = "#ffffff";

/** How text reads on the surface it sits on: the resume's own paper, or a
 * solid-colour sidebar where the HTML switches to `text-white`, `/80`, `/60`
 * (resolved here against the rail colour, since react-pdf has no alpha text). */
export interface Ink {
  strong: string;
  soft: string;
  faint: string;
  /** Bullet marks, links and heading colour. */
  mark: string;
  /** True on a solid rail: headings go white and chip lists go inline. */
  light: boolean;
  /** The colour under the text, for blending the translucent heading chrome. */
  surface: string;
}

export const onPaper = (theme: TemplateTheme): Ink => ({
  strong: INK,
  soft: INK_SOFT,
  faint: INK_FAINT,
  mark: theme.accent,
  light: false,
  surface: paperColor(theme),
});

const onRail = (rail: string): Ink => ({
  strong: WHITE,
  soft: mixHex(WHITE, 80, rail),
  faint: mixHex(WHITE, 60, rail),
  mark: WHITE,
  light: true,
  surface: rail,
});

/** With `letter`, the same template draws a cover letter instead: each
 * layout keeps its own header (name, contact, photo, band or rail) and sets
 * the letter where the resume's sections would go. */
export function ResumePdfDocument({ data: raw, letter: rawLetter }: { data: ResumeData; letter?: LetterContent }) {
  // Zero-width characters in the text would let lines break mid-word.
  const data = withPdfText(raw);
  const letter = rawLetter && withPdfText(rawLetter);
  const theme = getTheme(data.templateId);
  const name = data.basicInfo.name || "Your Name";
  return (
    <Document
      title={letter ? `${name} - Cover letter` : name}
      author={name}
      creator="Free Resume Builder"
      producer="Free Resume Builder"
    >
      {theme.layout === "sidebar" ? (
        <SidebarPages data={data} theme={theme} letter={letter} />
      ) : theme.layout === "asymmetric" ? (
        <TwoColumnPages data={data} theme={theme} letter={letter} />
      ) : theme.layout === "labeled" ? (
        <LabeledPages data={data} theme={theme} letter={letter} />
      ) : (
        <SingleColumnPages data={data} theme={theme} letter={letter} />
      )}
    </Document>
  );
}

export const pageBase: Style = { fontFamily: PDF_SANS, ...text(12), color: INK, backgroundColor: WHITE };

/* ---------------------------------------------------------------- single */

function SingleColumnPages({ data, theme, letter }: { data: ResumeData; theme: TemplateTheme; letter?: LetterContent }) {
  // The bespoke single-column templates draw their own header and a few
  // section treatments (components/pdf/variantPages.tsx).
  if (theme.variant) return <VariantPages data={data} theme={{ ...theme, variant: theme.variant }} letter={letter} />;
  const band = theme.darkHeader ? headerColor(theme) : undefined;
  const sections = getRenderableSections(data);
  const ink = onPaper(theme);
  return (
    <Page
      size="A4"
      style={{
        ...pageBase,
        backgroundColor: paperColor(theme),
        // Every page starts below the same top inset the HTML print uses.
        paddingTop: pt(PAGE_INSET_PX),
        paddingBottom: pt(PAGE_PAD_Y_PX),
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: pt(24),
          paddingHorizontal: pt(32),
          // Page 1 keeps the same top inset as every other page, like the
          // HTML print. A colour band instead runs up to the paper edge and
          // takes the inset inside itself, as sheet 1 does in the preview.
          ...(band
            ? {
                backgroundColor: band,
                marginTop: -pt(PAGE_INSET_PX),
                paddingTop: pt(PAGE_INSET_PX + 28),
                paddingBottom: pt(28),
              }
            : { paddingTop: pt(32) }),
        }}
      >
        <View style={{ flex: 1 }}>
          <WrapWidth.Provider value={PAGE_WIDTH_PT - 2 * pt(32) - (hasAvatar(data, theme) ? pt(84) + pt(24) : 0)}>
          <WrapText
            style={{
              fontFamily: theme.fontDisplay === "serif" ? PDF_SERIF : PDF_SANS,
              ...text(26),
              fontWeight: 600,
              color: band ? WHITE : headerColor(theme),
              letterSpacing: theme.headingStyle === "tracked" ? pt(26) * 0.025 : 0,
            }}
          >
            {data.basicInfo.name || "Your Name"}
          </WrapText>
          <View style={{ marginTop: pt(8) }}>
            <ContactLine info={data.basicInfo} color={band ? mixHex(WHITE, 85, band) : INK_SOFT} />
          </View>
          </WrapWidth.Provider>
        </View>
        {hasAvatar(data, theme) && (
          <Avatar
            name={data.basicInfo.name || "?"}
            photo={visiblePhoto(data)}
            fill={band ? mixHex(WHITE, 20, band) : theme.accent}
            size={pt(84)}
          />
        )}
      </View>

      <View
        style={{
          paddingHorizontal: pt(32),
          paddingTop: pt(band ? 24 : 20),
          // No bottom padding: the page's own bottom inset already reserves
          // the margin. Padding here trails the last section, and when that
          // section ends just above the inset react-pdf carries the padding
          // alone onto a new, blank page.
          gap: pt(theme.density === "compact" ? 16 : 20),
        }}
      >
        {letter ? (
          <CoverLetterBody letter={letter} name={data.basicInfo.name || "Your Name"} theme={theme} ink={ink} />
        ) : (
          <>
            <Summary data={data} theme={theme} ink={ink} />
            {sections.map((key) => (
              <View key={key}>
                <PdfSection section={key} data={data} theme={theme} ink={ink} />
              </View>
            ))}
          </>
        )}
      </View>
    </Page>
  );
}

/* --------------------------------------------------------------- sidebar */

/** Rail share of the page width, as in SidebarLayout's 34/66 colgroup. */
const RAIL_SHARE = 0.34;
const PAGE_WIDTH_PT = 595.28;

function SidebarPages({ data, theme, letter }: { data: ResumeData; theme: TemplateTheme; letter?: LetterContent }) {
  const sections = getRenderableSections(data);
  const railSections = sections.filter((k) => NARROW_SECTION_KEYS.has(k));
  const mainSections = sections.filter((k) => !NARROW_SECTION_KEYS.has(k));
  const solid = theme.sidebarStyle === "solid";
  const right = theme.sidebarSide === "right";
  const railBg = railBackground(theme);
  // railBackground() may hand back a CSS color-mix() for tinted rails; the
  // PDF needs the resolved hex.
  const railFill = solid ? railBg : mixHex(theme.railColor ?? theme.accent, 8, paperColor(theme));
  const railInk = solid ? onRail(railFill) : onPaper(theme);
  const mainInk = onPaper(theme);
  const band = theme.darkHeader ? headerColor(theme) : undefined;
  const railWidth = PAGE_WIDTH_PT * RAIL_SHARE;
  const colPad = { paddingHorizontal: pt(PAGE_PAD_X_PX) };
  // A display face, when the theme names one, at the single weight it ships in.
  const nameFont: Style = theme.displayFont
    ? { fontFamily: PDF_DISPLAY[theme.displayFont], fontWeight: DISPLAY_FONT_WEIGHT[theme.displayFont] }
    : { fontFamily: theme.fontDisplay === "serif" ? PDF_SERIF : PDF_SANS, fontWeight: 600 };

  return (
    <Page
      size="A4"
      style={{
        ...pageBase,
        backgroundColor: paperColor(theme),
        // 4% top and bottom inset on every sheet — the HTML's repeating
        // thead/tfoot bands (page 1's top comes from the column padding).
        paddingTop: pt(PAGE_PAD_Y_PX),
        paddingBottom: pt(PAGE_PAD_Y_PX),
      }}
    >
      {/* The rail colour, repeated full-height on every page — the PDF twin
          of the print stylesheet's fixed .resume-rail-print-fill strip, so
          the rail never stops short where a page's text runs out. */}
      <View
        fixed
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          width: railWidth,
          ...(right ? { right: 0 } : { left: 0 }),
          backgroundColor: railFill,
        }}
      />

      {band && (
        <View
          style={{
            marginTop: -pt(PAGE_PAD_Y_PX),
            backgroundColor: band,
            paddingVertical: pt(PAGE_PAD_Y_PX),
            paddingHorizontal: pt(PAGE_PAD_X_PX * 2),
            flexDirection: "row",
            alignItems: "center",
            gap: pt(24),
          }}
        >
          <View style={{ flex: 1 }}>
            <WrapWidth.Provider value={PAGE_WIDTH_PT - 2 * pt(PAGE_PAD_X_PX * 2) - (hasAvatar(data, theme) ? pt(76) + pt(24) : 0)}>
              <WrapText style={{ ...nameFont, ...text(24), color: WHITE }}>{data.basicInfo.name || "Your Name"}</WrapText>
              <View style={{ marginTop: pt(6) }}>
                <ContactLine info={data.basicInfo} color={mixHex(WHITE, 85, band)} />
              </View>
            </WrapWidth.Provider>
          </View>
          {hasAvatar(data, theme) && (
            <Avatar name={data.basicInfo.name || "?"} photo={visiblePhoto(data)} fill={mixHex(WHITE, 20, band)} size={pt(76)} />
          )}
        </View>
      )}

      <View
        style={{
          flexDirection: right ? "row-reverse" : "row",
          // Under a name band the columns take page 1's top inset themselves.
          paddingTop: band ? pt(PAGE_PAD_Y_PX) : 0,
        }}
      >
        <View style={{ width: railWidth, ...colPad, gap: pt(20), color: railInk.strong }}>
          <WrapWidth.Provider value={railWidth - 2 * pt(PAGE_PAD_X_PX)}>
          {!band && (
            <View style={{ alignItems: "flex-start", gap: pt(12) }}>
              {hasAvatar(data, theme) && (
                <Avatar
                  name={data.basicInfo.name || "?"}
                  photo={visiblePhoto(data)}
                  fill={solid ? mixHex(WHITE, 20, railFill) : theme.accent}
                  size={pt(72)}
                />
              )}
              <WrapText
                style={{
                  ...nameFont,
                  ...(theme.displayFont ? text(22, 1.25) : text(19)),
                  color: solid ? WHITE : headerColor(theme),
                }}
              >
                {data.basicInfo.name || "Your Name"}
              </WrapText>
              <ContactLine info={data.basicInfo} color={solid ? mixHex(WHITE, 85, railFill) : INK_SOFT} stacked />
            </View>
          )}
          </WrapWidth.Provider>
          {/* A letter keeps the rail's name and contact, not its sections. */}
          {!letter && railSections.map((key) => (
            <View key={key}>
              <PdfSection section={key} data={data} theme={theme} ink={railInk} />
            </View>
          ))}
        </View>
        <View style={{ width: PAGE_WIDTH_PT - railWidth, ...colPad, gap: pt(20) }}>
          {letter ? (
            <CoverLetterBody letter={letter} name={data.basicInfo.name || "Your Name"} theme={theme} ink={mainInk} />
          ) : (
            <>
              <Summary data={data} theme={theme} ink={mainInk} />
              {mainSections.map((key) => (
                <View key={key}>
                  <PdfSection section={key} data={data} theme={theme} ink={mainInk} />
                </View>
              ))}
            </>
          )}
        </View>
      </View>
    </Page>
  );
}

/* ------------------------------------------------------------ two column */

/** Top/bottom band on every sheet of the two-column family (print's 56px
 * repeating thead/tfoot). Page 1's header sits higher, at the layout's own
 * 28px (py-7) padding. */
const SPLIT_BAND_PX = 56;
const SPLIT_TOP_PX = 28;

function TwoColumnPages({ data, theme, letter }: { data: ResumeData; theme: TemplateTheme; letter?: LetterContent }) {
  const sections = getRenderableSections(data);
  const narrow = sections.filter((k) => NARROW_SECTION_KEYS.has(k));
  const wide = sections.filter((k) => !NARROW_SECTION_KEYS.has(k));
  const ink = onPaper(theme);

  return (
    <Page
      size="A4"
      style={{
        ...pageBase,
        backgroundColor: paperColor(theme),
        paddingTop: pt(SPLIT_BAND_PX),
        paddingBottom: pt(SPLIT_BAND_PX),
        paddingHorizontal: pt(32),
      }}
    >
      <View
        style={{
          marginTop: -pt(SPLIT_BAND_PX - SPLIT_TOP_PX),
          flexDirection: "row",
          alignItems: "center",
          gap: pt(20),
          borderBottomWidth: pt(2),
          borderBottomColor: theme.accent,
          paddingBottom: pt(12),
        }}
      >
        <View style={{ flex: 1 }}>
          <WrapWidth.Provider value={PAGE_WIDTH_PT - 2 * pt(32) - (hasAvatar(data, theme) ? pt(76) + pt(20) : 0)}>
            <WrapText style={{ ...text(25), fontWeight: 600, letterSpacing: -pt(25) * 0.025, color: headerColor(theme) }}>
              {data.basicInfo.name || "Your Name"}
            </WrapText>
            <View style={{ marginTop: pt(6) }}>
              <ContactLine info={data.basicInfo} color={INK_SOFT} />
            </View>
          </WrapWidth.Provider>
        </View>
        {hasAvatar(data, theme) && (
          <Avatar name={data.basicInfo.name || "?"} photo={visiblePhoto(data)} fill={theme.accent} size={pt(76)} />
        )}
      </View>

      {letter ? (
        <View style={{ marginTop: pt(24) }}>
          <CoverLetterBody letter={letter} name={data.basicInfo.name || "Your Name"} theme={theme} ink={ink} />
        </View>
      ) : (
      <View style={{ marginTop: pt(20), flexDirection: "row" }}>
        <View style={{ width: "32%", borderRightWidth: pt(1), borderRightColor: RULE, paddingRight: pt(20), gap: pt(16) }}>
          {narrow.map((key) => (
            <View key={key}>
              <PdfSection section={key} data={data} theme={theme} ink={ink} preferInline />
            </View>
          ))}
        </View>
        <View style={{ width: "68%", paddingLeft: pt(4), gap: pt(16) }}>
          <Summary data={data} theme={theme} ink={ink} />
          {wide.map((key) => (
            <View key={key}>
              {/* The 68% column wraps a bullet onto more lines than a full-
                  width page does; held whole, one long bullet that missed the
                  page left a block of blank space above the page break. */}
              <PdfSection section={key} data={data} theme={theme} ink={ink} fineBreaks />
            </View>
          ))}
        </View>
      </View>
      )}
    </Page>
  );
}

/* --------------------------------------------------------------- labeled */

/** Label column: `minmax(7.5rem, 22%)` of the 730px content width. */
const LABEL_COLUMN_PX = Math.max(120, (794 - 64) * 0.22);

function LabeledPages({ data, theme, letter }: { data: ResumeData; theme: TemplateTheme; letter?: LetterContent }) {
  const sections = getRenderableSections(data);
  const ink = onPaper(theme);
  const info = data.basicInfo;
  const hasContact = Boolean(
    info.location || info.email || info.phone || info.links.linkedin || info.links.github || info.links.portfolio,
  );
  const rows: { key: string; title: string; body: ReactNode }[] = [];
  if (hasContact) {
    rows.push({
      key: "contact",
      title: "Personal Information",
      body: (
        <WrapWidth.Provider value={PAGE_WIDTH_PT - 2 * pt(32) - (pt(LABEL_COLUMN_PX) + pt(24))}>
          <ContactGrid info={info} />
        </WrapWidth.Provider>
      ),
    });
  }
  if (!letter && hasSummary(data)) {
    rows.push({
      key: "summary",
      title: "Profile",
      body: <Text style={{ ...text(12.5), lineHeight: 1.625 }}>{data.sections.summary}</Text>,
    });
  }
  for (const key of letter ? [] : sections) {
    rows.push({
      key,
      title: key === "experience" ? "Work experience" : resumeSectionTitle(key, data),
      body: <PdfSection section={key} data={data} theme={theme} ink={ink} hideHeading />,
    });
  }

  return (
    <Page
      size="A4"
      style={{
        ...pageBase,
        backgroundColor: paperColor(theme),
        // The whole CV takes the template's face, not only the name.
        fontFamily: theme.fontDisplay === "serif" ? PDF_SERIF : PDF_SANS,
        paddingTop: pt(PAGE_INSET_PX),
        paddingBottom: pt(PAGE_PAD_Y_PX),
        paddingHorizontal: pt(32),
      }}
    >
      <View style={{ paddingTop: pt(32), alignItems: "center", gap: pt(12) }}>
        {hasAvatar(data, theme) && (
          <Avatar name={info.name || "?"} photo={visiblePhoto(data)} fill={theme.accent} size={pt(72)} />
        )}
        <WrapWidth.Provider value={PAGE_WIDTH_PT - 2 * pt(32)}>
          <WrapText align="center" style={{ ...text(26), fontWeight: 600, letterSpacing: -pt(26) * 0.025, color: headerColor(theme) }}>
            {info.name || "Your Name"}
          </WrapText>
        </WrapWidth.Provider>
      </View>

      <View style={{ marginTop: pt(24), gap: pt(theme.density === "compact" ? 16 : 20) }}>
        {rows.map((row, i) => {
          const rule = i > 0 ? pt(1) : 0;
          return (
            // The content column carries its own indent, so a section that
            // runs onto the next page stays in its column there. The label
            // is drawn into the gutter from an unbreakable marker at the top
            // of the content, together with the hairline over every section
            // after the first: the marker keeps room for the section's first
            // lines (minPresenceAhead), so the label never ends a page with
            // its section on the next, and when it moves, the section's
            // content (every later sibling) moves with it. As a separate
            // column (a row's first child) the label was either ignored for
            // keeps or, held whole, dropped from the row on the next page,
            // which then set the content out at the margin.
            <View key={row.key} style={{ marginLeft: pt(LABEL_COLUMN_PX) + pt(24) }}>
              <BreakAnchor />
              <View
                wrap={false}
                minPresenceAhead={labelKeep(row.key)}
                style={rule ? { borderTopWidth: rule, borderTopColor: INK_FAINT, paddingTop: pt(16) } : undefined}
              >
                <Text
                  style={{
                    position: "absolute",
                    left: -(pt(LABEL_COLUMN_PX) + pt(24)),
                    top: pt(2) - rule,
                    width: pt(LABEL_COLUMN_PX),
                    ...text(13, 1.375),
                    fontWeight: 600,
                  }}
                >
                  {row.title}
                </Text>
              </View>
              {row.body}
            </View>
          );
        })}
        {letter && (
          <View style={rows.length > 0 ? { borderTopWidth: pt(1), borderTopColor: INK_FAINT, paddingTop: pt(20) } : undefined}>
            <CoverLetterBody letter={letter} name={info.name || "Your Name"} theme={theme} ink={ink} />
          </View>
        )}
      </View>
    </Page>
  );
}

/** What a label keeps beside it: room for its section's first entry, so the
 * label can't end a page with that entry on the next. Sections whose first
 * entry is one unbreakable block (withFirstEntry) get room for a typical
 * one — about four lines. */
function labelKeep(key: string): number {
  if (key === "contact" || key === "summary") return HEADING_KEEP_PT;
  return headingKeep(key as SectionKey) ?? pt(64);
}

/** The labeled CV's Personal Information row: contact items in two columns. */
function ContactGrid({ info }: { info: BasicInfo }) {
  const items = contactItems(info);
  const width = useContext(WrapWidth);
  if (items.length === 0) return null;
  // Each item: half the row, less its right padding, icon and gap.
  const itemText = width === undefined ? undefined : width / 2 - pt(12) - pt(14) - pt(6);
  return (
    <WrapWidth.Provider value={itemText}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: pt(6) }}>
      {items.map((item, i) => (
        <View key={i} style={{ width: "50%", paddingRight: pt(12), flexDirection: "row", alignItems: "flex-start", gap: pt(6) }}>
          <View style={{ marginTop: pt(2) }}>
            <PdfIcon name={item.icon} size={pt(14)} color={INK_SOFT} opacity={0.8} />
          </View>
          <WrapText boxStyle={{ flex: 1 }} style={{ ...text(12), color: INK_SOFT }}>
            {item.text}
          </WrapText>
        </View>
      ))}
    </View>
    </WrapWidth.Provider>
  );
}

/* ---------------------------------------------------------------- pieces */

export function Summary({ data, theme, ink }: { data: ResumeData; theme: TemplateTheme; ink: Ink }) {
  if (!hasSummary(data)) return null;
  return (
    <View>
      <SectionHeading theme={theme} section="summary" title={SUMMARY_COPY.label} ink={ink} />
      <Text style={{ ...text(12.5), lineHeight: 1.625, color: ink.strong }}>{data.sections.summary}</Text>
    </View>
  );
}

function formatPhone(info: BasicInfo): string {
  return `${info.phoneCountryCode || DEFAULT_DIAL_CODE} ${info.phone}`;
}

export function contactItems(info: BasicInfo): { icon: IconName; text: string }[] {
  return [
    info.location && { icon: "pin" as const, text: info.location },
    info.email && { icon: "mail" as const, text: info.email },
    info.phone && { icon: "phone" as const, text: formatPhone(info) },
    info.links.linkedin && { icon: "linkedin" as const, text: info.links.linkedin },
    info.links.github && { icon: "github" as const, text: info.links.github },
    info.links.portfolio && { icon: "globe" as const, text: info.links.portfolio },
  ].filter(Boolean) as { icon: IconName; text: string }[];
}

export function ContactLine({ info, color, stacked = false }: { info: BasicInfo; color: string; stacked?: boolean }) {
  const items = contactItems(info);
  const width = useContext(WrapWidth);
  if (items.length === 0) return null;
  // An item can take the whole line, less its icon and the gap after it.
  const itemText = width === undefined ? undefined : width - pt(12) - pt(4);
  return (
    <WrapWidth.Provider value={itemText}>
    <View
      style={
        stacked
          ? { flexDirection: "column", alignSelf: "stretch", rowGap: pt(4) }
          : { flexDirection: "row", flexWrap: "wrap", columnGap: pt(12), rowGap: pt(4) }
      }
    >
      {items.map((item, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", gap: pt(4), maxWidth: "100%" }}>
          <View style={{ marginTop: pt(2) }}>
            <PdfIcon name={item.icon} size={pt(12)} color={color} opacity={0.8} />
          </View>
          <WrapText boxStyle={stacked ? { flex: 1 } : undefined} style={{ ...text(12), color }}>
            {item.text}
          </WrapText>
        </View>
      ))}
    </View>
    </WrapWidth.Provider>
  );
}

export function Avatar({ name, photo, fill, size }: { name: string; photo?: string; fill: string; size: number }) {
  if (photo) {
    // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image is a PDF drawing primitive, not an <img>; it takes no alt
    return <Image src={photo} style={{ width: size, height: size, borderRadius: size / 2, objectFit: "cover" }} />;
  }
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: fill,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: WHITE, fontWeight: 600, fontSize: Math.round(size * 0.28) }}>{initials}</Text>
    </View>
  );
}

interface SectionHeadingProps {
  theme: TemplateTheme;
  section: SectionKey;
  title: string;
  ink: Ink;
  /** Space (pt) the heading needs below it, in place of the default. */
  keepPt?: number;
}

/** A section title that never ends a page on its own, in every layout.
 * react-pdf ignores `minPresenceAhead` on a first child (see BreakAnchor),
 * and a heading is usually its section's first child — so it brings its
 * own anchor, and by default keeps room for what its first entry keeps. */
export function SectionHeading(props: SectionHeadingProps) {
  const keepPt = props.keepPt ?? headingKeep(props.section) ?? HEADING_KEEP_PT;
  // One unbreakable box carrying the keep. A heading that ran a few points
  // past the bottom margin was otherwise split rather than moved — react-pdf
  // only weighs minPresenceAhead for an element that fits — leaving the
  // title alone on the page and its rule (and everything under it) on the
  // next.
  return (
    <>
      <BreakAnchor />
      <View wrap={false} minPresenceAhead={keepPt}>
        <SectionHeadingMark {...props} keepPt={keepPt} />
      </View>
    </>
  );
}

/** What a heading keeps under it when its section names nothing more. */
export const HEADING_KEEP_PT = pt(40);

export function SectionHeadingMark({ theme, section, title, ink, keepPt }: SectionHeadingProps) {
  const { accent, headingStyle, italicHeadings } = theme;
  const color = ink.light ? WHITE : accent;
  const titleStyle: Style = {
    ...text(12.5),
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: pt(12.5) * (headingStyle === "tracked" ? 0.2 : headingStyle === "plain" ? 0 : 0.025),
    fontStyle: italicHeadings ? "italic" : "normal",
    color,
  };
  // Headings never end a page on their own — the HTML print does the same
  // with `break-after: avoid`.
  const keep = { marginBottom: pt(8), minPresenceAhead: keepPt ?? pt(40) };
  const iconName = SECTION_ICON_NAMES[section];

  switch (headingStyle) {
    case "icon":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: keep.marginBottom,
            flexDirection: "row",
            alignItems: "center",
            gap: pt(6),
            borderBottomWidth: pt(1),
            borderBottomColor: ink.light ? mixHex(WHITE, 35, ink.surface) : tintHex(accent, 35),
            paddingBottom: pt(4),
          }}
        >
          {iconName && <PdfIcon name={iconName} size={pt(14)} color={color} />}
          <Text style={titleStyle}>{title}</Text>
        </View>
      );
    case "rule-partial":
      return (
        <View minPresenceAhead={keep.minPresenceAhead} style={{ marginBottom: keep.marginBottom }}>
          <Text style={titleStyle}>{title}</Text>
          <View style={{ marginTop: pt(4), height: pt(2), width: pt(36), backgroundColor: color }} />
        </View>
      );
    case "rule-full":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{ marginBottom: keep.marginBottom, borderBottomWidth: pt(2), borderBottomColor: color, paddingBottom: pt(4) }}
        >
          <Text style={titleStyle}>{title}</Text>
        </View>
      );
    case "boxed":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: keep.marginBottom,
            alignSelf: "flex-start",
            backgroundColor: ink.light ? mixHex(WHITE, 16, ink.surface) : tintHex(accent, 16),
            paddingHorizontal: pt(8),
            paddingVertical: pt(2),
            borderRadius: pt(4),
          }}
        >
          <Text style={titleStyle}>{title}</Text>
        </View>
      );
    case "tracked-rule":
      return (
        // The hairline runs the full width behind the title, which masks it
        // with the paper colour — no stretching flex child (react-pdf can
        // divide by a zero-height fragment for one at a page break).
        <View minPresenceAhead={keep.minPresenceAhead} style={{ marginBottom: pt(10) }}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: pt(8),
              height: pt(1),
              backgroundColor: ink.light ? mixHex(WHITE, 35, ink.surface) : tintHex(accent, 22),
            }}
          />
          <Text
            wrap={false}
            style={{
              alignSelf: "flex-start",
              paddingRight: pt(12),
              backgroundColor: ink.surface,
              ...text(11),
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: pt(11) * 0.28,
              color,
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "serif-title":
      return (
        <View minPresenceAhead={keep.minPresenceAhead} style={{ marginBottom: pt(10) }}>
          <Text
            style={{
              ...text(17, 1.25),
              fontFamily: theme.displayFont ? PDF_DISPLAY[theme.displayFont] : undefined,
              fontWeight: 600,
              color: ink.light ? WHITE : headerColor(theme),
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "centered":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{ marginBottom: pt(10), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: pt(12) }}
        >
          <View style={{ width: pt(40), height: pt(1), backgroundColor: tintHex(accent, 45) }} />
          <Text style={{ ...text(11.5), fontWeight: 600, textTransform: "uppercase", letterSpacing: pt(11.5) * 0.24, color }}>
            {title}
          </Text>
          <View style={{ width: pt(40), height: pt(1), backgroundColor: tintHex(accent, 45) }} />
        </View>
      );
    case "code":
      return (
        <View minPresenceAhead={keep.minPresenceAhead} style={{ marginBottom: pt(10) }}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: pt(9),
              height: 0,
              borderTopWidth: pt(1),
              borderTopStyle: "dashed",
              borderTopColor: tintHex(headerColor(theme), 22),
            }}
          />
          <Text
            wrap={false}
            style={{
              alignSelf: "flex-start",
              paddingRight: pt(10),
              backgroundColor: ink.surface,
              ...text(12),
              fontFamily: PDF_DISPLAY.mono,
              fontWeight: 600,
              color: headerColor(theme),
            }}
          >
            <Text style={{ color: accent }}>~/</Text>
            {title.toLowerCase()}
          </Text>
        </View>
      );
    case "bar":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{ marginBottom: pt(10), borderLeftWidth: pt(3), borderLeftColor: accent, paddingLeft: pt(10) }}
        >
          <Text
            style={{ ...text(11.5), fontWeight: 600, textTransform: "uppercase", letterSpacing: pt(11.5) * 0.2, color: headerColor(theme) }}
          >
            {title}
          </Text>
        </View>
      );
    case "tile":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{ marginBottom: pt(10), flexDirection: "row", alignItems: "center", gap: pt(8) }}
        >
          <View style={{ width: pt(8), height: pt(8), borderRadius: pt(2), backgroundColor: accent }} />
          <Text
            style={{
              ...text(12),
              fontFamily: theme.displayFont ? PDF_DISPLAY[theme.displayFont] : undefined,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: pt(12) * 0.14,
              color: headerColor(theme),
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "marker":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: keep.marginBottom,
            flexDirection: "row",
            alignItems: "center",
            gap: pt(8),
            borderBottomWidth: pt(1),
            borderBottomColor: ink.light ? mixHex(WHITE, 35, ink.surface) : mixHex(accent, 30, ink.surface),
            paddingBottom: pt(4),
          }}
        >
          <View
            style={{
              width: pt(22),
              height: pt(22),
              borderRadius: pt(4),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: ink.light ? mixHex(WHITE, 20, ink.surface) : accent,
            }}
          >
            <PdfIcon name={markerIconName(section)} size={pt(13)} color={WHITE} />
          </View>
          <Text style={{ ...titleStyle, letterSpacing: pt(12.5) * 0.12, color }}>
            {title}
          </Text>
        </View>
      );
    case "diamond":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{ marginBottom: pt(10), flexDirection: "row", alignItems: "center", gap: pt(8) }}
        >
          <View style={{ width: pt(7), height: pt(7), backgroundColor: color, transform: "rotate(45deg)" }} />
          <Text
            style={{
              ...text(13),
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: pt(13) * 0.06,
              color,
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "divider":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: keep.marginBottom,
            borderTopWidth: pt(1),
            borderTopColor: ink.light ? mixHex(WHITE, 35, ink.surface) : mixHex(accent, 40, ink.surface),
            paddingTop: pt(12),
          }}
        >
          <Text
            style={{
              ...text(13.5),
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: pt(13.5) * 0.04,
              color,
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "pill":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: pt(10),
            alignSelf: "flex-start",
            backgroundColor: ink.light ? mixHex(WHITE, 16, ink.surface) : mixHex(accent, 14, ink.surface),
            paddingHorizontal: pt(14),
            paddingVertical: pt(4),
            borderRadius: pt(12),
          }}
        >
          <Text
            style={{
              ...text(12),
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: pt(12) * 0.1,
              color,
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "band":
      return (
        <View
          minPresenceAhead={keep.minPresenceAhead}
          style={{
            marginBottom: pt(10),
            backgroundColor: ink.light ? WHITE : accent,
            paddingHorizontal: pt(8),
            paddingVertical: pt(4),
            alignItems: "center",
          }}
        >
          <Text
            style={{
              ...text(12),
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: pt(12) * 0.14,
              textAlign: "center",
              color: ink.light ? ink.surface : WHITE,
            }}
          >
            {title}
          </Text>
        </View>
      );
    case "tracked":
    case "plain":
    default:
      return (
        <View minPresenceAhead={keep.minPresenceAhead} style={{ marginBottom: keep.marginBottom }}>
          <Text style={titleStyle}>{title}</Text>
        </View>
      );
  }
}

/** Title-and-date row shared by education, experience and additional. Kept
 * together with the first line under it so a role never ends a page alone. */
export function EntryHeader({ title, date, ink, keepPt }: { title: ReactNode; date?: string; ink: Ink; keepPt?: number }) {
  return (
    <View
      wrap={false}
      minPresenceAhead={keepPt ?? pt(18)}
      style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: pt(12) }}
    >
      <Text style={{ ...text(13), fontWeight: 600, color: ink.strong }}>{title}</Text>
      {date ? <Text style={{ ...text(11.5), color: ink.faint }}>{date}</Text> : null}
    </View>
  );
}

/** Bullet text: 12px at a 1.375 line height. */
const BULLET_LINE_PT = pt(12) * 1.375;
/** Standard widow/orphan control: a bullet that splits across pages keeps
 * at least BULLET_ORPHANS lines with its mark and carries at least
 * BULLET_WIDOWS to the next page, so a bullet of three lines or fewer always
 * moves whole and only a longer one splits. */
const BULLET_ORPHANS = 2;
const BULLET_WIDOWS = 2;
/** Height the mark's unbreakable column claims when react-pdf decides where
 * to break, in lines: orphans + widows - 1. With less room the mark breaks
 * and the whole bullet moves. With that much room the text can always split
 * legally — react-pdf won't split a text of fewer than orphans + widows
 * lines at all, and a keep shorter than this let a 3-line bullet's mark stay
 * while all its lines moved, leaving a lone dash. */
const BULLET_KEEP_LINES = BULLET_ORPHANS + BULLET_WIDOWS - 1;
/** That height in pt, plus a hair so rounding in the line boxes can't let the
 * mark stay while the text's lines all move. */
export const BULLET_KEEP_PT = BULLET_KEEP_LINES * BULLET_LINE_PT + 0.5;
/** What a heading or role title keeps under it: enough for its first
 * bullet to stay (whole if short, at least two lines if long). */
export const TITLE_BULLETS_KEEP_PT = BULLET_KEEP_PT;
/** A bullet up to this long runs to three lines at most in any main column
 * (about 75 characters a line in the narrowest), and a bullet of three lines
 * can't split under the orphans/widows rule anyway. Kept as one unit, it
 * reserves no room for lines it doesn't have — the splittable row's mark
 * holds BULLET_KEEP_PT, which moved a short last bullet that fitted onto the
 * next page. */
export const WHOLE_BULLET_MAX_CHARS = 150;

export function Bullets({
  items,
  theme,
  ink,
  first = false,
  splitLong = false,
}: {
  items: string[];
  theme: TemplateTheme;
  ink: Ink;
  first?: boolean;
  /** Let a bullet that doesn't fit break between its lines (mark kept with
   * the first lines) instead of moving whole to the next page: every bullet
   * (true, the two-column family's wide column), or only bullets long
   * enough to split at all ("long"; shorter ones stay whole units). */
  splitLong?: boolean | "long";
}) {
  const cleaned = items.filter(Boolean);
  if (cleaned.length === 0) return null;
  const kind = bulletKind(theme);
  const markTop = pt(12 * 0.35);
  const markSize = pt(8);
  const textStyle: Style = { flex: 1, ...text(12), lineHeight: 1.375, color: ink.strong };
  return (
    <View style={{ marginTop: first ? 0 : pt(4), gap: pt(2) }}>
      {cleaned.map((item, i) =>
        splitLong === true || (splitLong === "long" && item.length > WHOLE_BULLET_MAX_CHARS) ? (
          // Splittable row. react-pdf splits a row's children independently,
          // so the mark sits in an unbreakable column BULLET_KEEP_LINES
          // tall: with less room than that left on the page the mark breaks
          // and takes the text (every child after it) to the next page with
          // it. With the room, the mark stays and the text splits under the
          // orphans/widows rule beside it.
          // Negative margins hand the reserved height (and the mark's width)
          // back, so the row is laid out exactly as tall as its text; the
          // indent lives on the text, so lines continued on the next page —
          // where the mark doesn't follow — stay in line with the first.
          <View key={i} style={{ flexDirection: "row" }}>
            {/* So a mark that breaks never leaves the row with nothing on
                this page: react-pdf answers that by keeping the whole row
                here when it's also its list's first, past the bottom margin. */}
            <BreakAnchor />
            <View
              wrap={false}
              style={{
                width: markSize,
                marginRight: -markSize,
                paddingTop: markTop,
                height: BULLET_KEEP_PT,
                marginBottom: markTop + markSize - BULLET_KEEP_PT,
              }}
            >
              <PdfBullet kind={kind} size={markSize} color={ink.mark} />
            </View>
            <Text
              orphans={BULLET_ORPHANS}
              widows={BULLET_WIDOWS}
              style={{ ...textStyle, marginLeft: markSize + pt(6) }}
            >
              {item}
            </Text>
          </View>
        ) : (
          // One unit: react-pdf splits a row's children independently, so a
          // bullet whose text didn't fit left its mark alone at the foot of the
          // page and started the next one with an unmarked line.
          <View key={i} wrap={false} style={{ flexDirection: "row", gap: pt(6) }}>
            <View style={{ marginTop: markTop }}>
              <PdfBullet kind={kind} size={markSize} color={ink.mark} />
            </View>
            <Text style={textStyle}>{item}</Text>
          </View>
        ),
      )}
    </View>
  );
}

/** Zero-size first child. react-pdf only honours `minPresenceAhead` (or
 * lets an unbreakable child move on) when something precedes it in its
 * container: as a first child it stays put, so a heading or role title was
 * left alone at the foot of a page while everything under it moved on — and
 * a first child with nothing left on the page made react-pdf keep its whole
 * container there, past the bottom margin. An anchor ahead of it lets it go. */
export function BreakAnchor() {
  return <View style={{ width: 0, height: 0 }} />;
}

/** EntryHeader on one line (13px at 1.5). */
export const ENTRY_HEADER_PT = pt(13) * 1.5;
/** Below a role title: Bullets' top margin and its first bullet's keep, so a
 * role that crosses the page break starts with its title and at least two
 * lines (or its whole first bullet, if that is short) on the first page. */
export const ENTRY_BULLETS_KEEP_PT = pt(4) + TITLE_BULLETS_KEEP_PT;
/** Below a project title: its description under the same orphans/widows
 * rule as a bullet (whole if three lines or fewer). */
const DESCRIPTION_KEEP_PT = BULLET_KEEP_PT;

/** What a section heading keeps with it: the first entry's title and the
 * lines that title itself keeps, so the chain never strands the heading.
 * Sections whose first entry is one unbreakable block are held together
 * with their heading instead (see withFirstEntry); the rest keep the
 * default. */
function headingKeep(section: SectionKey): number | undefined {
  switch (section) {
    case "keyAchievements":
      return TITLE_BULLETS_KEEP_PT;
    case "experience":
    case "internships":
    case "partTime":
      return ENTRY_HEADER_PT + ENTRY_BULLETS_KEEP_PT;
    case "projects":
      return ENTRY_HEADER_PT + DESCRIPTION_KEEP_PT;
    default:
      return undefined;
  }
}

export function itemGap(theme: TemplateTheme) {
  return pt(theme.density === "compact" ? 10 : 14);
}

export function displayLink(url: string) {
  return url.replace(/^https?:\/\//, "");
}

export function PdfSection({
  section,
  data,
  theme,
  ink,
  preferInline = false,
  hideHeading = false,
  fineBreaks = false,
  card,
}: {
  section: SectionKey;
  data: ResumeData;
  theme: TemplateTheme;
  ink: Ink;
  /** Chip lists as one inline line — the two-column layout's narrow column. */
  preferInline?: boolean;
  /** The layout draws the title itself (the labeled CV's label column). */
  hideHeading?: boolean;
  /** Every bullet may split between lines (see Bullets' splitLong): the
   * two-column family's wide column, which wraps bullets onto many lines. */
  fineBreaks?: boolean;
  /** Draws the section as a card (Tessera): given the section's head — its
   * heading, plus the first entry where entries are unbreakable blocks — the
   * room the head keeps below it for the first lines of what follows, and
   * the rest of the section. */
  card?: (parts: CardParts) => ReactElement;
}) {
  const title = resumeSectionTitle(section, data);
  // Page breaks may fall inside a long bullet or project description (see
  // Bullets' splitLong), and headings, role and project titles are kept with
  // the first lines under them — in every layout.
  const heading = hideHeading ? null : <SectionHeading theme={theme} section={section} title={title} ink={ink} />;
  // A card's head holds the heading on its own: the card keeps room for
  // what follows, and moves whole (background and padding with it) when the
  // head and that room don't fit.
  const mark = hideHeading ? null : <SectionHeadingMark theme={theme} section={section} title={title} ink={ink} />;
  const titled = (content: ReactNode) =>
    card ? card({ head: mark, keepPt: headingKeep(section) ?? HEADING_KEEP_PT, body: content }) : (
      <>
        {heading}
        {content}
      </>
    );
  const firstEntry = (gap: number, entries: ReactNode[]) => {
    if (!card) return withFirstEntry(heading, gap, entries);
    const [first, ...rest] = entries;
    return card({
      head: (
        <>
          {mark}
          {first}
        </>
      ),
      keepPt: 0,
      body: rest.length > 0 ? <View style={{ marginTop: gap, gap }}>{rest}</View> : null,
    });
  };
  const compact = preferInline || theme.density === "compact";
  const s = data.sections;
  const split = fineBreaks ? true : "long";

  switch (section) {
    case "summary":
      return null;
    case "keyAchievements":
      return titled(
        <>
          <Bullets items={s.keyAchievements!} theme={theme} ink={ink} first splitLong={split} />
        </>,
      );
    case "education":
      return firstEntry(
        itemGap(theme),
        s.education!.map((edu, i) => (
              <View key={i} wrap={false}>
                <EntryHeader title={edu.institution} date={formatDateRange(edu.startDate, edu.endDate)} ink={ink} />
                {/* One string: separate text children let react-pdf break a
                    line before the comma (", Computer Architecture"). */}
                <Text style={{ ...text(12), color: ink.soft }}>
                  {`${edu.degree}${edu.fieldOfStudy ? `, ${edu.fieldOfStudy}` : ""}${formatGrade(edu) ? ` · ${formatGrade(edu)}` : ""}`}
                </Text>
                {edu.coursework && edu.coursework.length > 0 && (
                  <Text style={{ marginTop: pt(2), ...text(11.5), color: ink.faint }}>
                    <Text style={{ fontWeight: 500, color: ink.soft }}>Coursework: </Text>
                    {edu.coursework.join(", ")}
                  </Text>
                )}
              </View>
            )),
      );
    case "experience":
    case "internships":
    case "partTime":
      return titled(
        <>
          <View style={{ gap: itemGap(theme) }}>
            {s[section]!.map((exp, i) => (
              // Fragmentable, like the HTML: a long role splits across pages
              // between bullets instead of jumping whole to the next sheet.
              <View key={i}>
                <BreakAnchor />
                <EntryHeader
                  keepPt={exp.bullets.some(Boolean) ? ENTRY_BULLETS_KEEP_PT : undefined}
                  title={
                    <>
                      {exp.role}
                      <Text style={{ fontWeight: 400, color: ink.soft }}>{companyWithLocation(exp) ? ` ${companyWithLocation(exp)}` : ""}</Text>
                    </>
                  }
                  date={formatDateRange(exp.startDate, exp.endDate, isCurrentExperience(exp))}
                  ink={ink}
                />
                <Bullets items={exp.bullets} theme={theme} ink={ink} splitLong={split} />
              </View>
            ))}
          </View>
        </>,
      );
    case "projects":
      return titled(
        <>
          <View style={{ gap: itemGap(theme) }}>
            {s.projects!.map((project, i) => (
              <View key={i}>
                <BreakAnchor />
                <View
                  wrap={false}
                  minPresenceAhead={DESCRIPTION_KEEP_PT}
                  style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: pt(8) }}
                >
                  <Text style={{ ...text(13), fontWeight: 600, color: ink.strong }}>{project.name}</Text>
                  {project.link && (
                    <Link src={linkHref(project.link)} style={{ ...text(11), color: ink.mark, textDecoration: "underline" }}>
                      {displayLink(project.link)}
                    </Link>
                  )}
                </View>
                <Text orphans={BULLET_ORPHANS} widows={BULLET_WIDOWS} style={{ ...text(12), lineHeight: 1.375, color: ink.strong }}
                >
                  {project.description}
                </Text>
                {project.technologies && project.technologies.length > 0 && (
                  <Text style={{ marginTop: pt(2), ...text(11), color: ink.faint }}>{project.technologies.join(" · ")}</Text>
                )}
              </View>
            ))}
          </View>
        </>,
      );
    case "skills": {
      const groups = renderableSkillGroups(data);
      return titled(
        <>
          {groups ? (
            <SkillGroupLines groups={groups} ink={ink} />
          ) : (
            <ChipOrInline items={s.skills!} accent={theme.accent} inline={compact || ink.light} ink={ink} />
          )}
        </>,
      );
    }
    case "hobbies":
    case "softSkills":
      return titled(
        <>
          <ChipOrInline items={s[section]!} accent={theme.accent} inline={compact || ink.light} ink={ink} />
        </>,
      );
    case "certifications":
      return firstEntry(
        pt(6),
        s.certifications!.map((cert, i) => (
              <View key={i} wrap={false} style={{ flexDirection: "row", alignItems: "flex-start", gap: pt(6) }}>
                <View style={{ marginTop: pt(2) }}>
                  <PdfIcon name="certification" size={pt(12)} color={ink.faint} />
                </View>
                <Text style={{ flex: 1, ...text(12), color: ink.strong }}>
                  <Text style={{ fontWeight: 600 }}>{cert.name}</Text> — {cert.issuer}
                  <Text style={{ color: ink.faint }}> · {formatMonth(cert.date)}</Text>
                </Text>
              </View>
            )),
      );
    case "patents":
      return firstEntry(
        pt(6),
        s.patents!.map((patent, i) => (
              <View key={i} wrap={false}>
                <Text style={{ ...text(12), fontWeight: 600, color: ink.strong }}>{patent.title}</Text>
                <Text style={{ ...text(12), color: ink.soft }}>
                  {[patent.number, patent.office, patent.date ? formatMonth(patent.date) : ""].filter(Boolean).join(" · ")}
                  {patent.link && (
                    <>
                      {" · "}
                      <Link src={linkHref(patent.link)} style={{ color: ink.mark, textDecoration: "underline" }}>
                        {displayLink(patent.link)}
                      </Link>
                    </>
                  )}
                </Text>
              </View>
            )),
      );
    case "languages":
      return titled(
        <>
          <View style={{ gap: pt(2) }}>
            {s.languages!.map((lang, i) => (
              <Text key={i} wrap={false} style={{ ...text(12), color: ink.strong }}>
                <Text style={{ fontWeight: 600 }}>{lang.name}</Text>
                <Text style={{ color: ink.faint }}> — {lang.level}</Text>
              </Text>
            ))}
          </View>
        </>,
      );
    case "personalDetails":
      return firstEntry(0, [
          <View key="details" wrap={false} style={{ gap: pt(2) }}>
            {personalDetailRows(s.personalDetails).map((row) => (
              <Text key={row.label} style={{ ...text(12), color: ink.strong }}>
                <Text style={{ fontWeight: 600 }}>{`${row.label}:`}</Text>
                <Text style={{ color: ink.soft }}>{` ${row.value}`}</Text>
              </Text>
            ))}
          </View>,
      ]);
    case "additional":
      return firstEntry(
        itemGap(theme),
        s.additional!.items.map((item, i) => (
              <View key={i} wrap={false}>
                <EntryHeader
                  title={
                    <>
                      {item.title}
                      {item.subtitle ? <Text style={{ fontWeight: 400, color: ink.soft }}> · {item.subtitle}</Text> : null}
                    </>
                  }
                  date={item.date}
                  ink={ink}
                />
                <Bullets items={item.bullets} theme={theme} ink={ink} />
              </View>
            )),
      );
  }
}

/** A card section's parts (see PdfSection's `card`). */
export interface CardParts {
  head: ReactNode;
  keepPt: number;
  body: ReactNode;
}

/** A section whose entries are each one unbreakable block: the heading and
 * the first entry go to the page together, so the heading can't be left at
 * the foot of one page with its first entry on the next. The rest follow at
 * the same gap. A heading's keep can't do this on its own — an entry can be
 * taller than any fixed keep. */
function withFirstEntry(heading: ReactNode, gap: number, entries: ReactNode[]) {
  const [first, ...rest] = entries;
  if (first === undefined) return heading;
  return (
    <>
      <BreakAnchor />
      <View wrap={false}>
        {heading}
        {first}
      </View>
      {rest.length > 0 && <View style={{ marginTop: gap, gap }}>{rest}</View>}
    </>
  );
}

/** Mirror of the HTML SkillGroupList: one "Title: a, b, c" line per group,
 * 6px apart (space-y-1.5), each held on one page as a unit. */
export function SkillGroupLines({ groups, ink }: { groups: SkillGroup[]; ink: Ink }) {
  return (
    <View style={{ gap: pt(6) }}>
      {groups.map((group, i) => (
        <Text key={i} wrap={false} style={{ ...text(12), lineHeight: 1.625, color: ink.strong }}>
          {group.title ? <Text style={{ fontWeight: 600 }}>{`${group.title}: `}</Text> : null}
          {group.skills.join(", ")}
        </Text>
      ))}
    </View>
  );
}

export function ChipOrInline({ items, accent, inline, ink }: { items: string[]; accent: string; inline: boolean; ink: Ink }) {
  if (inline) {
    return <Text style={{ ...text(12), lineHeight: 1.625, color: ink.strong }}>{items.join(INLINE_LIST_SEPARATOR)}</Text>;
  }
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: pt(6) }}>
      {items.map((item, i) => (
        // wrap={false}: a chip is one unit. Split by a page break, its
        // background stayed at the foot of the page as an empty pill and its
        // label started the next page on a torn half.
        <Text
          key={i}
          wrap={false}
          style={{
            ...text(11),
            fontWeight: 500,
            color: accent,
            backgroundColor: tintHex(accent, 14),
            paddingHorizontal: pt(8),
            paddingVertical: pt(2),
            borderRadius: 999,
          }}
        >
          {item}
        </Text>
      ))}
    </View>
  );
}
