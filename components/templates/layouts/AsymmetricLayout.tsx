import { SUMMARY_COPY } from "@/lib/persona";
import { getRenderableSections, hasSummary, sectionBreakProps } from "@/lib/resume";
import type { ResumeData } from "@/lib/types";
import type { NameHeadingLevel } from "../registry";
import { Avatar, ContactLine, hasAvatar, SummaryText, visiblePhoto } from "../shared/atoms";
import { NARROW_SECTION_KEYS, ResumeSection } from "../shared/ResumeSection";
import { SectionHeading } from "../shared/SectionHeading";
import { headerColor, paperStyle, type TemplateTheme } from "../shared/theme";

/** Dense two-column CV: a brief narrow column (education, skills,
 * languages, and other compact lists) beside a dominant wide column carrying
 * the career narrative (summary, experience, projects, patents). */
export function AsymmetricLayout({
  data,
  theme,
  headingLevel = "h1",
}: {
  data: ResumeData;
  theme: TemplateTheme;
  /** "h1" for the real document (builder pane, PDF export); "p" for
   * decorative marketing-site thumbnails so a page never gets more than
   * one real `<h1>`. */
  headingLevel?: NameHeadingLevel;
}) {
  const NameHeading = headingLevel;
  const sections = getRenderableSections(data);
  const narrow = sections.filter((k) => NARROW_SECTION_KEYS.has(k));
  const wide = sections.filter((k) => !NARROW_SECTION_KEYS.has(k));

  return (
    <div className="resume-surface resume-split-page min-h-full px-8 py-7" data-layout={theme.layout} style={paperStyle(theme)}>
      <div className="flex items-center gap-5 border-b-2 pb-3" style={{ borderColor: theme.accent }}>
        <div className="min-w-0 flex-1">
          <NameHeading className="text-[25px] font-semibold tracking-tight max-w-full break-words" style={{ color: headerColor(theme) }}>
            {data.basicInfo.name || "Your Name"}
          </NameHeading>
          <div className="mt-1.5">
            <ContactLine info={data.basicInfo} />
          </div>
        </div>
        {hasAvatar(data, theme) && (
          <Avatar name={data.basicInfo.name || "?"} accent={theme.accent} photo={visiblePhoto(data)} size={76} />
        )}
      </div>

      <table className="resume-split-columns mt-5 w-full" role="presentation">
        {/* Fixed table layout sizes columns off the *first* row. Off-print
         * that is the tbody row, whose cells carry 32/68 — but print promotes
         * the thead to a repeating header group, and its pad cells have no
         * width, so the columns silently fell back to an even 50/50. The wide
         * column lost a third of its width, every line rewrapped, and the PDF
         * ran four sheets longer than the preview. An explicit colgroup pins
         * the split in every mode (the sidebar table carries one for the
         * mirror-image reason). */}
        <colgroup>
          <col style={{ width: "32%" }} />
          <col style={{ width: "68%" }} />
        </colgroup>
        <thead className="resume-split-page-pad">
          <tr>
            <th className="resume-split-pad-narrow" aria-hidden="true">
              {"\u00a0"}
            </th>
            <th className="resume-split-pad-wide" aria-hidden="true">
              {"\u00a0"}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td data-resume-column="rail" className="resume-split-narrow relative w-[32%] align-top" style={{ verticalAlign: "top" }}>
              <div className="border-r border-[var(--r-border)] pr-5">
                {narrow.map((key) => (
                  <section key={key} {...sectionBreakProps(data, key)}>
                    <ResumeSection section={key} data={data} theme={theme} preferInline />
                  </section>
                ))}
              </div>
            </td>
            <td data-resume-column="main" className="resume-split-wide relative align-top" style={{ verticalAlign: "top" }}>
              <div className="pl-1">
                {hasSummary(data) && (
                  <section {...sectionBreakProps(data, "summary")}>
                    <SectionHeading theme={theme} section="summary" title={SUMMARY_COPY.label} />
                    <SummaryText text={data.sections.summary} />
                  </section>
                )}
                {wide.map((key) => (
                  <section key={key} {...sectionBreakProps(data, key)}>
                    <ResumeSection section={key} data={data} theme={theme} />
                  </section>
                ))}
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot className="resume-split-page-pad-foot">
          <tr>
            <td className="resume-split-pad-narrow" aria-hidden="true">
              {"\u00a0"}
            </td>
            <td className="resume-split-pad-wide" aria-hidden="true">
              {"\u00a0"}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
