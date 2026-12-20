import { expect, test, type Page, type Request } from "@playwright/test";
import { MOBILE_TOUR_DISMISSED_KEY, TOUR_DISMISSED_KEY } from "@/lib/builderTour";
import { nearBottomResume } from "./fixtures/nearBottomResume";

/**
 * The AI choice in a real browser: the first AI click asks "free AI or your
 * own key?", the free chain's answers and limits reach the page, the built-in
 * points take over from AI suggestions, and an own key goes straight to its
 * provider. Every AI response is faked, so no real provider is called.
 */

const SUMMARY = "I build backend services in Go and like mentoring.";
const REWRITTEN = "Backend engineer who builds services in Go and mentors teammates.";

async function seed(page: Page, extra: Record<string, string> = {}) {
  await page.goto("/");
  await page.evaluate(
    ([json, tour, mobileTour, more]) => {
      localStorage.clear();
      localStorage.setItem("resumeData", json);
      localStorage.setItem(tour, "1");
      localStorage.setItem(mobileTour, "1");
      for (const [key, value] of Object.entries(JSON.parse(more))) localStorage.setItem(key, value as string);
    },
    [JSON.stringify(nearBottomResume("atlas")), TOUR_DISMISSED_KEY, MOBILE_TOUR_DISMISSED_KEY, JSON.stringify(extra)] as const,
  );
}

/** Opens the Summary step with a short summary ready to rewrite. */
async function openSummary(page: Page) {
  await page.goto("/builder");
  await page.getByRole("navigation", { name: "Resume sections" }).getByRole("button", { name: "Summary", exact: true }).click();
  await page.getByLabel("Professional summary").fill(SUMMARY);
}

const chooser = (page: Page) => page.getByRole("dialog", { name: "How should AI write for you?" });
const makeAtsFriendly = (page: Page) => page.getByRole("button", { name: /Make ATS-friendly/ }).click();

/** Records every request to this site's AI endpoints. */
function watchServerAi(page: Page): Request[] {
  const calls: Request[] = [];
  page.on("request", (request) => {
    if (/\/api\/(optimize|import)/.test(request.url())) calls.push(request);
  });
  return calls;
}

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

test("a new visitor picks free AI on the first click, and the summary is rewritten", async ({ page }) => {
  await page.route("**/api/optimize", (route) => route.fulfill(json({ summary: REWRITTEN })));
  await seed(page);
  await openSummary(page);

  await makeAtsFriendly(page);
  await expect(chooser(page)).toBeVisible();
  await chooser(page).getByRole("radio", { name: /Free AI/ }).check();
  await chooser(page).getByRole("button", { name: "Save" }).click();

  await expect(page.getByLabel("Professional summary")).toHaveValue(REWRITTEN);
  await expect(chooser(page)).toBeHidden();

  // Picked once: the next click goes straight to the AI.
  await page.getByLabel("Professional summary").fill(SUMMARY);
  await makeAtsFriendly(page);
  await expect(page.getByLabel("Professional summary")).toHaveValue(REWRITTEN);
  await expect(chooser(page)).toBeHidden();
});

test("once every free provider is out, the page says so and offers an own key", async ({ page }) => {
  await page.route("**/api/optimize", (route) =>
    route.fulfill(json({ error: "The free AI rewrite limit is used up.", code: "quota" }, 429)),
  );
  await seed(page, { "ai-source-v1": JSON.stringify({ mode: "free", provider: "openai", model: "gpt-5-mini", remember: false }) });
  await openSummary(page);

  await makeAtsFriendly(page);
  await expect(page.getByText("The free AI rewrite limit is used up.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Make ATS-friendly/ })).toBeHidden();
  await expect(page.getByText("Free AI limit reached for now.")).toBeVisible();
  await expect(page.getByLabel("Professional summary")).toHaveValue(SUMMARY);

  await page.getByRole("button", { name: "Use your own key" }).click();
  await expect(chooser(page)).toBeVisible();
});

test("suggested points come from the built-in library when the AI can't answer", async ({ page }) => {
  await page.route("**/api/optimize", (route) => route.fulfill(json({ error: "busy", code: "unavailable" }, 503)));
  await seed(page, { "ai-source-v1": JSON.stringify({ mode: "free", provider: "openai", model: "gpt-5-mini", remember: false }) });
  await page.goto("/builder");
  await page.getByRole("navigation", { name: "Resume sections" }).getByRole("button", { name: "Experience", exact: true }).click();

  await page.getByRole("button", { name: /Suggest points/ }).first().click();
  const modal = page.getByRole("dialog", { name: "Accountant" });
  await expect(modal.getByText("Suggested points")).toBeVisible();
  const points = modal.locator("ul button > span:first-child");
  await expect(points).toHaveCount(20);
  const first = await points.allTextContents();

  await modal.getByRole("button", { name: /Get new points/ }).click();
  await expect.poll(async () => (await points.allTextContents()).join("|")).not.toBe(first.join("|"));
  const second = await points.allTextContents();
  expect(second.filter((point) => first.includes(point))).toEqual([]);

  await modal.getByRole("button", { name: "Add all (20)" }).click();
  await expect(modal.getByText("points added")).toContainText("20");
  await expect(modal.getByRole("button", { name: "Add all (0)" })).toBeDisabled();
  await expect(modal.getByRole("button", { name: second[0] })).toHaveText(/Added/);
});

test.describe("with the visitor's own key", () => {
  async function chooseOwnKey(page: Page, { remember = false } = {}) {
    await makeAtsFriendly(page);
    await chooser(page).getByRole("radio", { name: /My own API key/ }).check();
    await chooser(page).getByLabel("API key", { exact: true }).fill("sk-visitor");
    if (remember) await chooser(page).getByRole("checkbox", { name: /Remember my key/ }).check();
    await chooser(page).getByRole("button", { name: "Save" }).click();
  }

  test("the rewrite goes straight to their provider, and the key is gone after a reload", async ({ page }) => {
    const serverCalls = watchServerAi(page);
    let auth = "";
    await page.route("https://api.openai.com/v1/chat/completions", (route) => {
      auth = route.request().headers()["authorization"] ?? "";
      return route.fulfill(json({ choices: [{ message: { content: JSON.stringify({ summary: REWRITTEN }) } }] }));
    });
    await seed(page);
    await openSummary(page);
    await chooseOwnKey(page);

    await expect(page.getByLabel("Professional summary")).toHaveValue(REWRITTEN);
    expect(auth).toBe("Bearer sk-visitor");
    expect(serverCalls).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem("ai-own-key-v1"))).toBeNull();

    // A key that wasn't remembered is asked for again after a reload.
    await page.reload();
    await page.getByRole("navigation", { name: "Resume sections" }).getByRole("button", { name: "Summary", exact: true }).click();
    await makeAtsFriendly(page);
    await expect(chooser(page)).toBeVisible();
    await expect(chooser(page).getByRole("radio", { name: /My own API key/ })).toBeChecked();
    await expect(chooser(page).getByLabel("API key", { exact: true })).toHaveValue("");
  });

  test("a remembered key is still there after a reload", async ({ page }) => {
    await page.route("https://api.openai.com/v1/chat/completions", (route) =>
      route.fulfill(json({ choices: [{ message: { content: JSON.stringify({ summary: REWRITTEN }) } }] })),
    );
    await seed(page);
    await openSummary(page);
    await chooseOwnKey(page, { remember: true });
    await expect(page.getByLabel("Professional summary")).toHaveValue(REWRITTEN);

    await page.reload();
    await page.getByRole("navigation", { name: "Resume sections" }).getByRole("button", { name: "Summary", exact: true }).click();
    await page.getByLabel("Professional summary").fill(SUMMARY);
    await makeAtsFriendly(page);
    await expect(page.getByLabel("Professional summary")).toHaveValue(REWRITTEN);
    await expect(chooser(page)).toBeHidden();
  });

  test("a rejected key says so and leaves the text alone, without falling back to free AI", async ({ page }) => {
    const serverCalls = watchServerAi(page);
    await page.route("https://api.openai.com/v1/chat/completions", (route) =>
      route.fulfill(json({ error: { message: "Incorrect API key provided" } }, 401)),
    );
    await seed(page);
    await openSummary(page);
    await chooseOwnKey(page);

    await expect(page.getByText("Your AI key wasn't accepted. Check it in AI settings.")).toBeVisible();
    await expect(page.getByLabel("Professional summary")).toHaveValue(SUMMARY);
    expect(serverCalls).toEqual([]);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true });

  test("the AI choice fits the screen", async ({ page }) => {
    await seed(page);
    await page.goto("/builder");
    await page.getByRole("button", { name: "Open sections menu" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Summary", exact: true }).click();
    await page.getByLabel("Professional summary").fill(SUMMARY);
    await makeAtsFriendly(page);
    await chooser(page).getByRole("radio", { name: /My own API key/ }).check();

    for (const control of [chooser(page).getByLabel("API key", { exact: true }), chooser(page).getByRole("button", { name: "Save" })]) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box!.x >= 0 && box!.x + box!.width <= 360).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test("a resume the builder can read on its own is imported without asking the AI", async ({ page }) => {
  const serverCalls = watchServerAi(page);
  await page.goto("/");
  await page.evaluate(
    ([tour, mobileTour]) => {
      localStorage.clear();
      localStorage.setItem(tour, "1");
      localStorage.setItem(mobileTour, "1");
    },
    [TOUR_DISMISSED_KEY, MOBILE_TOUR_DISMISSED_KEY] as const,
  );
  await page.goto("/builder");
  const resume = `ASHA RAO
asha.rao@example.com | +91 98765 43210 | Pune, Maharashtra

WORK EXPERIENCE
Data Analyst | Northwind Retail | Jun 2022 – Present
- Built the weekly sales dashboard used by store managers

EDUCATION
B.Tech, Computer Science | Example Institute of Technology | 2018 – 2022

SKILLS
Python, SQL, Excel`;
  const files = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import resume" }).click();
  await (await files).setFiles({ name: "asha.txt", mimeType: "text/plain", buffer: Buffer.from(resume) });

  await expect.poll(async () => page.evaluate(() => localStorage.getItem("resumeData")), { timeout: 30_000 }).not.toBeNull();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("resumeData") ?? "{}"));
  expect(saved.sections.experience[0]).toMatchObject({ company: "Northwind Retail" });
  expect(serverCalls).toEqual([]);
});
