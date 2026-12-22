/**
 * @jest-environment node
 *
 * Bug 2 at the route: POST /api/import must return Backend starting with
 * "Java" even though Languages lists Java too. Only the network call to the
 * AI provider is stubbed (it answers with the groups the file lists);
 * everything else — the route, provider handling, parsing the answer,
 * normalising it — is the real code.
 */
import { handleImportPost } from "@/lib/importServer";

const RESUME_TEXT = `Sam Lee
Senior Frontend Engineer

SKILLS
Languages: JavaScript (ES6+), TypeScript, Java, HTML5, CSS3
Backend (working knowledge): Java, Spring Boot, Spring Data JPA, Spring Security
(JWT/OAuth2), SQL, Redis, Apache Kafka, RabbitMQ, Liquibase
`;

const BACKEND = ["Java", "Spring Boot", "Spring Data JPA", "Spring Security (JWT/OAuth2)", "SQL", "Redis", "Apache Kafka", "RabbitMQ", "Liquibase"];

const MODEL_ANSWER = JSON.stringify({
  basicInfo: { name: "Sam Lee", title: "Senior Frontend Engineer" },
  skillGroups: [
    { title: "Languages", skills: ["JavaScript (ES6+)", "TypeScript", "Java", "HTML5", "CSS3"] },
    { title: "Backend (working knowledge)", skills: BACKEND },
  ],
});

describe("POST /api/import", () => {
  beforeEach(() => {
    global.fetch = jest.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: MODEL_ANSWER } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ) as typeof fetch;
  });
  afterEach(() => jest.restoreAllMocks());

  it("returns Backend starting with Java while Languages keeps Java too", async () => {
    const res = await handleImportPost(
      new Request("http://localhost/api/import", { method: "POST", body: JSON.stringify({ text: RESUME_TEXT }) }),
      { GROQ_API_KEY: "test" },
    );
    expect(res.status).toBe(200);
    const { resume } = await res.json();
    const group = (title: string) => resume.skillGroups.find((g: { title: string }) => g.title === title)?.skills;
    expect(group("Backend (working knowledge)")).toEqual(BACKEND);
    expect(group("Languages")).toContain("Java");
  });
});
