import { SUMMARY_COPY } from "@/lib/persona";
import { getRenderableSections, hasSummary, sectionBreakProps } from "@/lib/resume";
import type { ResumeData } from "@/lib/types";
import type { NameHeadingLevel } from "../registry";
import { Avatar, ContactLine, hasAvatar, SummaryText, visiblePhoto } from "../shared/atoms";
import { ResumeSection } from "../shared/ResumeSection";
import { SectionHeading } from "../shared/SectionHeading";
import { headerColor, paperStyle, type TemplateTheme } from "../shared/theme";
import { VariantLayout } from "./VariantLayout";

export function SingleColumnLayout({
  data,
  theme,
  resumeTheme,
  headingLevel = "h1",
}: {
  data: ResumeData;
  theme: TemplateTheme;
  /** Overrides the resume's own light/dark surface — used only by templates
   * that expose a dark-mode toggle (Nocturne). */
  resumeTheme?: "light" | "dark";
  /** "h1" for the real document (builder pane, PDF export); "p" for
   * decorative marketing-site thumbnails so a page never gets more than
   * one real `<h1>`. */
  headingLevel?: NameHeadingLevel;
}) {
  if (theme.variant) {
    return <VariantLayout data={data} theme={{ ...theme, variant: theme.variant }} headingLevel={headingLevel} />;
  }
  const NameHeading = headingLevel;
  const sections = getRenderableSections(data);
  const fontClass = theme.fontDisplay === "serif" ? "font-serif" : "font-sans";
  const nameSizeClass = theme.headingStyle === "tracked" ? "tracking-wide" : "";

  // With a photo the header becomes a two-column row — name and contact keep
  // the left, the photo sits opposite them. Without one it collapses back to
  // the plain stacked header (a lone flex child spans the same width).
  const header = (
    <div
      className={`flex items-center gap-6 ${
        theme.darkHeader ? "resume-dark-header px-8 py-7 text-white" : "px-8 pt-8"
      }`}
      style={theme.darkHeader ? { background: headerColor(theme) } : undefined}
    >
      <div className="min-w-0 flex-1">
        <NameHeading
          className={`${fontClass} ${nameSizeClass} text-[26px] font-semibold max-w-full break-words ${
            resumeTheme === "dark" && !theme.darkHeader ? "text-[var(--r-ink)]" : ""
          }`}
          style={!theme.darkHeader && resumeTheme !== "dark" ? { color: headerColor(theme) } : undefined}
        >
          {data.basicInfo.name || "Your Name"}
        </NameHeading>
        <div className="mt-2">
          <ContactLine info={data.basicInfo} light={theme.darkHeader} />
        </div>
      </div>
      {hasAvatar(data, theme) && (
        <Avatar
          name={data.basicInfo.name || "?"}
          accent={theme.darkHeader ? "#ffffff33" : theme.accent}
          photo={visiblePhoto(data)}
          size={84}
        />
      )}
    </div>
  );

  return (
    <div className="resume-surface min-h-full" data-layout={theme.layout} data-resume-theme={resumeTheme} style={paperStyle(theme)}>
      {header}
      <div className={`resume-page-body relative flex flex-col px-8 ${theme.darkHeader ? "pt-6" : "pt-5"} pb-8 ${theme.density === "compact" ? "gap-4" : "gap-5"}`}>
        {hasSummary(data) && (
          <section {...sectionBreakProps(data, "summary")}>
            <SectionHeading theme={theme} section="summary" title={SUMMARY_COPY.label} />
            <SummaryText text={data.sections.summary} />
          </section>
        )}
        {sections.map((key) => (
          <section key={key} {...sectionBreakProps(data, key)}>
            <ResumeSection section={key} data={data} theme={theme} />
          </section>
        ))}
      </div>
    </div>
  );
}
