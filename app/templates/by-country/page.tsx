import Link from "next/link";
import { Lead, MarketingPage, PageTitle } from "@/components/site/MarketingPage";
import { TemplateGrid } from "@/components/site/TemplateGrid";
import { COUNTRY_REGIONS, photoAdviceLabel } from "@/components/templates/shared/countryTemplates";
import { getTheme } from "@/components/templates/shared/theme";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/templates/by-country");

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--color-ink-faint)]">{label}</dt>
      <dd className="mt-0.5 text-[13.5px] font-medium text-[var(--color-ink)]">{value}</dd>
    </div>
  );
}

export default function TemplatesByCountryPage() {
  return (
    <MarketingPage>
      <div className="mx-auto w-full min-w-0 max-w-6xl pb-10">
        <div className="animate-fade-up mx-auto w-full max-w-3xl md:mx-0">
          <p className="text-[13px] font-medium">
            <Link href="/templates" className="text-[var(--color-accent)] hover:underline">
              ← All templates
            </Link>
          </p>
          <PageTitle>Resume templates by country</PageTitle>
          <Lead>
            What a resume should look like changes from country to country: how long it runs, whether it has a photo,
            and which section comes first. Each region below has two templates and a few notes. In the builder, these
            templates can also put your sections in the order that region expects. You choose whether to use it, and
            you can undo it.
          </Lead>
        </div>

        <nav aria-label="Regions" className="mt-8">
          <ul role="list" className="flex flex-wrap gap-2">
            {COUNTRY_REGIONS.map((region) => (
              <li key={region.id}>
                <a
                  href={`#${region.slug}`}
                  className="inline-flex rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-[12.5px] font-medium text-[var(--color-ink-soft)] transition hover:border-[var(--color-accent)]/35 hover:text-[var(--color-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                >
                  {region.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {COUNTRY_REGIONS.map((region) => (
          <section
            key={region.id}
            id={region.slug}
            aria-labelledby={`${region.slug}-title`}
            className="mt-12 scroll-mt-24 border-t border-[var(--color-border)] pt-8 sm:mt-14"
          >
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-10">
              <div className="min-w-0">
                <h2
                  id={`${region.slug}-title`}
                  className="font-display text-[22px] font-semibold tracking-tight text-[var(--color-ink)] sm:text-[26px]"
                >
                  <a href={`#${region.slug}`} className="hover:underline">
                    {region.label}
                  </a>
                </h2>
                <dl className="mt-4 grid grid-cols-2 gap-4">
                  <Fact label="Length" value={region.pageLength} />
                  <Fact label="Photo" value={photoAdviceLabel(region.photo)} />
                </dl>
              </div>
              <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--color-ink-soft)] lg:mt-1">
                {region.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
            <TemplateGrid templates={region.templateIds.map(getTheme)} titleAs="h3" />
          </section>
        ))}
      </div>
    </MarketingPage>
  );
}
