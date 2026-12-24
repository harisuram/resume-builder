import {
  findUngroundedClaims,
  groundBulletsRewrite,
  groundTextRewrite,
  partialRewriteMessage,
  rejectedRewriteMessage,
} from "./aiGrounding";
import { aiRequest } from "./aiTasks";

describe("findUngroundedClaims", () => {
  it("catches an added percentage", () => {
    expect(findUngroundedClaims("Cut page load time by 40%", ["Made pages load faster"])).toEqual(["40%"]);
  });

  it("catches an added tool or technology", () => {
    expect(findUngroundedClaims("Deployed services on Kubernetes and AWS", ["Deployed our services"])).toEqual([
      "Kubernetes",
      "AWS",
    ]);
  });

  it("catches an added team size, in digits or words", () => {
    expect(findUngroundedClaims("Led a team of 5 engineers", ["Led the backend team"])).toEqual(["5"]);
    expect(findUngroundedClaims("Led a team of five engineers", ["Led the backend team"])).toEqual(["five"]);
  });

  it("catches added money, durations, years and employers", () => {
    expect(findUngroundedClaims("Saved $2M in costs", ["Reduced costs"])).toEqual(["$2M"]);
    expect(findUngroundedClaims("Delivered in 6 months", ["Delivered the migration"])).toEqual(["6"]);
    expect(findUngroundedClaims("Joined in 2021 after working at Google", ["Joined the team"])).toEqual([
      "2021",
      "Google",
    ]);
    expect(findUngroundedClaims("Built a two-week onboarding plan", ["Built an onboarding plan"])).toEqual(["two-week"]);
  });

  it("passes a rewrite that only rephrases", () => {
    expect(
      findUngroundedClaims("Improved page load time by 40% using React and Node.js.", [
        "made pages load 40 percent faster with react and node js",
      ]),
    ).toEqual([]);
    expect(
      findUngroundedClaims("Streamlined onboarding for new hires; mentored one junior engineer.", [
        "I made onboarding easier and helped a junior engineer",
      ]),
    ).toEqual([]);
  });

  it("treats the same number written differently as the same claim", () => {
    expect(findUngroundedClaims("Grew revenue to $5k a month", ["grew revenue to 5,000 dollars monthly"])).toEqual([]);
    expect(findUngroundedClaims("Managed twelve clients", ["managed 12 clients"])).toEqual([]);
    expect(findUngroundedClaims("Managed 3 stores", ["managed three stores"])).toEqual([]);
  });

  it("does not flag re-cased words, plurals or ordinary sentence starts", () => {
    expect(findUngroundedClaims("Designed REST APIs. Reduced manual work.", ["designed rest api, reduced manual work"])).toEqual(
      [],
    );
    expect(findUngroundedClaims("Collaborated with Cross-Functional partners", ["worked with cross-functional partners"])).toEqual(
      [],
    );
  });

  it("accepts terms from the context the AI was given", () => {
    // "Resume" only changed case; "Builder" is new.
    expect(findUngroundedClaims("Built the Resume Builder in TypeScript", ["made a resume site"])).toEqual([
      "Builder",
      "TypeScript",
    ]);
    expect(findUngroundedClaims("Built the Resume Builder in TypeScript", ["made a resume site", "Resume Builder", "TypeScript"])).toEqual(
      [],
    );
  });

  it("flags term-like words even at the start of a sentence", () => {
    expect(findUngroundedClaims("GraphQL powers the new API layer.", ["built the api layer"])).toEqual(["GraphQL"]);
  });
});

describe("groundTextRewrite", () => {
  it("keeps a rewrite that only rephrases", () => {
    expect(groundTextRewrite("I work on payment backends.", "Backend engineer working on payment systems.")).toEqual({
      text: "Backend engineer working on payment systems.",
      claims: [],
    });
  });

  it("turns down a rewrite that adds a claim", () => {
    expect(groundTextRewrite("I work on payment backends.", "Backend engineer who scaled payments by 300% at Stripe.")).toEqual(
      { text: null, claims: ["300%", "Stripe"] },
    );
  });
});

describe("groundBulletsRewrite", () => {
  const original = ["Made pages load faster", "Helped new hires"];

  it("keeps every bullet when nothing was added", () => {
    const rewrite = ["Improved page load speed", "Mentored new hires"];
    expect(groundBulletsRewrite(original, rewrite)).toEqual({ bullets: rewrite, claims: [], kept: 0 });
  });

  it("puts back only the bullet that added something", () => {
    expect(groundBulletsRewrite(original, ["Cut page load time by 40%", "Mentored new hires"])).toEqual({
      bullets: ["Made pages load faster", "Mentored new hires"],
      claims: ["40%"],
      kept: 1,
    });
  });

  it("turns the rewrite down when every bullet added something", () => {
    expect(groundBulletsRewrite(original, ["Cut load time by 40%", "Mentored 6 new hires"])).toEqual({
      bullets: null,
      claims: ["40%", "6"],
      kept: 2,
    });
  });

  it("turns the rewrite down when the bullet count changed and something was added", () => {
    expect(groundBulletsRewrite(original, ["Cut load time by 40% and mentored new hires"]).bullets).toBeNull();
  });

  it("accepts the role and company as known", () => {
    expect(groundBulletsRewrite(["Built the checkout"], ["Built the Acme checkout"], ["Engineer", "Acme"]).claims).toEqual([]);
  });
});

describe("messages", () => {
  it("names what was added", () => {
    expect(rejectedRewriteMessage(["40%", "Kubernetes"])).toMatch(/“40%”, “Kubernetes”.*wasn't changed/);
    expect(partialRewriteMessage(["40%"], 1)).toMatch(/that point was kept as you wrote it/);
    expect(partialRewriteMessage(["40%", "AWS"], 2)).toMatch(/those 2 points were kept as you wrote them/);
  });
});

describe("rewrite prompts", () => {
  it.each([
    ["experience", { role: "Eng", company: "Acme", bullets: ["Did a thing"] }],
    ["summary", { kind: "summary", summary: "I work on backends." }],
    ["project", { kind: "project", name: "Site", description: "Made a site.", technologies: [] }],
    ["coverLetter", { kind: "coverLetter", section: "Opening", text: "I want this job." }],
  ])("%s forbids adding facts the text doesn't state", (_kind, body) => {
    const request = aiRequest(body);
    if ("error" in request) throw new Error(request.error);
    expect(request.task.system).toMatch(/Rephrase only/);
    expect(request.task.system).toMatch(/Never add numbers, metrics, percentages.*team sizes, tools, technologies, employers/);
    expect(request.task.system).not.toMatch(/implied/);
  });
});
