# Free Resume Builder

A resume builder with every section available and none required — skip what
doesn't belong, then pick a template. Next.js (App Router) + TypeScript +
Tailwind CSS + Zustand. No backend, no database — everything lives in client
state plus `localStorage`.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## AI features

Resume import, “Make ATS-friendly” (experience, summary, projects), “Suggest
points”, and the cover letter’s “Enhance with AI” all run the same tasks
(`lib/aiTasks.ts`, `lib/resumeImport/aiTask.ts`). The first time someone
clicks an AI button they choose where those go:

- **Free AI** — `/api/optimize` and `/api/import` on the server, which try
  free providers in order and only report “limit used up” when every one has
  refused (`lib/optimizeServer.ts`):
  1. Groq `openai/gpt-oss-120b` (or `GROQ_MODEL`), then `openai/gpt-oss-20b`,
     then `qwen/qwen3.8-27b` — Groq limits each model separately.
  2. Mistral `ministral-14b-latest` (or `MISTRAL_MODEL`), then
     `ministral-8b-latest`.

  “Suggest points” uses the Groq models only; after that the modal shows 20
  of the job family’s 100 built-in points (`lib/bulletLibrary/`). Imports the
  local parser can read on its own skip the AI entirely.
- **Their own API key** — OpenAI, Anthropic, Groq, Mistral, or OpenRouter,
  called straight from the browser (`lib/ownKeyAi.ts`); the key never reaches
  the server and is kept in memory unless they tick “Remember”.

Every provider is used on its free tier only: none has a payment method, so
running out means a refusal, never a bill. Keep it that way — don’t add a
card or enable pay-as-you-go on Groq, Mistral, or Cloudflare.

### Switching providers on and off

Two settings, both documented in `lib/aiConfig.ts` and `.env.example`:

| Setting | Where | Default | Values |
| --- | --- | --- | --- |
| `AI_PROVIDERS` | Server, read on every request (`wrangler.jsonc` vars, `.env.local`) | `groq,mistral` | Free providers in the order they're tried: `mistral,groq`, `groq`, `mistral`, or empty to turn free AI off |
| `NEXT_PUBLIC_AI_OPTIONS` | Browser, fixed at `next build` (a build variable) | `free,own` | `free` hides the own-key option, `own` offers only an own key, empty removes the AI buttons |

Unknown words are ignored, so a typo can't switch everything off. Built-in
suggested points and the offline import reader work in every setting.

### Keys

1. Copy `.env.example` to `.env.local` (and `.dev.vars.example` to
   `.dev.vars` for `wrangler dev`).
2. `GROQ_API_KEY` — a free key from [console.groq.com/keys](https://console.groq.com/keys).
3. `MISTRAL_API_KEY` (optional) — from [console.mistral.ai/api-keys](https://console.mistral.ai/api-keys)
   on the free plan (phone number, no card). In
   [admin.mistral.ai](https://admin.mistral.ai) → Privacy, turn off
   “Anonymous improvement data” so resumes aren’t used for training. The free
   plan answers 0 requests a minute on Small and Medium, which is why the
   chain uses the Ministral models.
4. Restart `npm run dev`.

Neither key is `NEXT_PUBLIC_`; both stay on the server. Production: set both
as Worker **secrets** (`npx wrangler secret put GROQ_API_KEY`, then
`MISTRAL_API_KEY`). The static export does not include the Next.js routes;
the Worker at `workers/index.ts` serves `/api/optimize` and `/api/import`
instead.

## Testing

```bash
npm test              # run once
npm run test:watch    # watch mode
npm run test:coverage # with a coverage report
```

Jest + React Testing Library, colocated as `*.test.ts(x)` next to the code
they cover: every `lib/` module, every form and store action, all 31
templates (rendered with both a fully populated and an empty resume), the
builder shell → export flow end to end, and the AdSense slot's
enabled/disabled/no-fill states.

### Printed-PDF page gaps (Playwright)

```bash
npm run test:e2e         # all templates, headless Chromium
npm run test:e2e -- -g dossier   # one template
npm run test:e2e:ui      # pick and watch cases interactively
```

jsdom cannot paginate, so page breaks have no unit test. `e2e/pdf-gaps.spec.ts`
drives a real Chromium instead: for **every** template in the registry it
seeds the builder with a fixture long enough to print ~10+ pages
(`e2e/fixtures/longResume.ts`), walks to the export step, fires the same
`resume:prepare-print` the Download button fires, prints through the real
`@page` rules, and reads the PDF back with `pdfjs-dist` to measure how much
of each sheet is empty.

A sheet fails when it ends earlier than the layout can explain. Content
flows continuously into the print root, so a sheet only stops early when the
print engine refuses to split the next run of content — a
`.break-inside-avoid` entry, or a heading glued to the entry after it. The
tallest such run is measured live from the print DOM and becomes that
template's gap budget (capped at 30% of a sheet, so one runaway block cannot
license its own hole). The suite flags:

- a trailing or interior blank sheet,
- an unbreakable block taller than 55% of a sheet,
- an interior sheet with more empty space at the bottom than the budget,
- the same for the main column alone on two-column templates, where a
  full-height rail otherwise hides the hole,
- a sheet after the first that starts more than 10% of the way down.

Failures attach the offending PDF and a per-sheet JSON report. Thresholds
live in one place, `e2e/helpers/gapBudget.ts`. `npm run test:e2e` starts
`next dev` itself, or reuses one already on :3000.

## Architecture notes

- **Static export.** `next build` sets `output: "export"` (via `scripts/build.mjs`).
  The app ships as static HTML/CSS/JS on Cloudflare Workers assets. The
  exceptions are `/api/optimize` (the free AI chain) and `/api/import` (resume
  parse): a Worker in production (`run_worker_first`: `/api/*` only, so page
  views stay on the free CDN), and Next.js POST routes under `next dev` only.
- **State** lives in a single Zustand store (`lib/store.ts`) shared by every
  form and the live preview, so edits reflect instantly with no prop drilling.
- **Templates** (`components/templates/`) are config-driven: three layout
  shells (single column, sidebar, asymmetric two-column) plus a per-template
  `TemplateTheme` object (accent color, heading style, density, font
  pairing...) cover every template: 75 at the time of writing, 53 in
  `shared/theme.ts` plus 22 country templates in `shared/countryTemplates.ts`
  (grouped by region on `/templates/by-country`). Adding one is a new theme
  entry, not new layout code.
- **Preview = export.** `ResumePreviewFrame` is the one component that renders
  a resume; it's used for the live preview and, tagged with an id, as the
  print target — so a download can never visually drift from what was
  previewed. PDF goes through the browser's print pipeline against the
  actual selected template, laid out on the same A4 box (`lib/page.ts`:
  A4 width × height at 96dpi, zero margin).

## Ads (Google AdSense)

The AdSense loader (`adsbygoogle.js?client=ca-pub-9224755974440077`), the
`google-adsense-account` meta tag, and `/ads.txt` ship with this site's
publisher id. Set `NEXT_PUBLIC_ADSENSE_CLIENT_ID` to empty or `ca-pub-000…`
to turn that off for a preview build.

In-page `AdSlot` units still need slot ids (`NEXT_PUBLIC_ADSENSE_SLOT_*`).
Until those are set, every slot stays out of the layout; Auto ads can still
run from the loader script. A filled unit is the only thing that takes
space — unfilled or blocked requests never leave a blank box.

Four slots. Inside the builder, every unit is kept away from form fields
and buttons (AdSense restricts ads on form-only screens and placements that
invite accidental clicks), and only one is on screen at a time:
- **Landing page** — between the feature grid and the footer, well below the
  primary "Build my resume" CTA.
- **Builder preview top** — top of the right preview column, above the live
  résumé, desktop only, hidden on the export step.
- **Builder preview** — mobile only, after the form on each step. Save & Next
  is fixed to the bottom of the viewport there, and the pane's bottom padding
  keeps the unit clear of it.
- **Export page** — below the full résumé preview on the Preview & download
  step, never beside the Download button.

Each `AdSlot` stays collapsed — no label, no reserved space — until Google
reports a fill (`data-ad-status="filled"`). An unfilled or blocked request
never leaves a blank box behind; the `ins` tag remains in the DOM so
AdSense's crawler can still see the unit. `/ads.txt` is generated from the same client id
so Google can verify the site as an authorized seller. Note that a brand-new
AdSense account still needs Google's manual site review before any ad
actually serves — this wiring is necessary but not sufficient for that.

## Deploying to Cloudflare (free plan)

This app is a **static export** plus one tiny Worker for `/api/optimize` and
`/api/import`. That
split is what makes the free plan fit: HTML/CSS/JS is served from the CDN
(unlimited) and only free-AI calls count as Worker requests (100,000/day on
the free plan). Own-key AI never touches the Worker.

**Build variables** (`NEXT_PUBLIC_*`) are baked in at `next build`. **Secrets**
(`GROQ_API_KEY`, `MISTRAL_API_KEY`) are Worker secrets at runtime.

### Dashboard (recommended)

1. [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → Create → connect this GitHub repo.
2. Framework preset: **None**. Build command: `npm run build`. Deploy command: leave default (`npx wrangler deploy`).
3. Set **build** environment variables:
   - `NEXT_PUBLIC_SITE_URL` — your real domain (`https://example.com`)
   - AdSense `NEXT_PUBLIC_ADSENSE_SLOT_*` to show in-page units (the publisher snippet is already the site default)
   - Set `NEXT_PUBLIC_ADSENSE_CLIENT_ID` only if you need to override or disable ads
4. After the first deploy, set the AI secrets (Settings → Variables and Secrets):
   - `GROQ_API_KEY` — encrypt / secret (never a plain text var)
   - `MISTRAL_API_KEY` — optional free fallback, also a secret
   - `GROQ_MODEL` is already defaulted in `wrangler.jsonc`

Free-plan notes:
- Static assets do **not** invoke the Worker (`run_worker_first` is only `/api/*`).
- The AI calls are I/O-bound, so they stay under the free 10 ms CPU budget.
- Stay on the **Workers Free** plan: it has no overage, so nothing can bill.
- Skip extra products (KV, D1, R2, Workers AI) — they are unused and would
  add quota you do not need.

### CLI

```bash
npx wrangler login
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put MISTRAL_API_KEY   # optional
npm run deploy
```

`npm run deploy` runs `next build` then `wrangler deploy`. Dry-run without
uploading: `npm run deploy:dry-run`.

`public/_headers` sets security headers and a one-year immutable cache on
`_next/static/*`, so repeat visits barely touch the network.

If the site is already a **Pages** project, you can keep using it: build
command `npm run build`, output directory `out`. This repo has no Pages
Function, though, so `/api/*` (free AI and resume import) only works on
Workers. New projects should use Workers (above) — Cloudflare is not adding
features to Pages.

## Project structure

```
app/                   Routes: landing, how-to, private, templates (+ by-country), ATS, privacy, about; /builder (noindex); sitemap, robots, ads.txt
components/ads/        AdSlot — the one place that knows how to render (or skip) an ad
components/site/       Marketing chrome (header, footer) shared by indexable pages
components/builder/    The wizard: section nav, forms, preview, export
components/templates/  Template registry, layout shells, shared render atoms
components/ui/         Small shared UI primitives (Button, Field, Switch, ...)
lib/                   Data model, Zustand store, section config, localStorage/ads config
workers/               Cloudflare Worker for POST /api/optimize and /api/import (free-plan CDN for the rest)
functions/             Pages Function adapter if the site is still on Pages
test-utils/            Shared fixtures for tests (not part of the app bundle)
e2e/                   Playwright: prints every template to a real multi-page PDF and measures page gaps
```
