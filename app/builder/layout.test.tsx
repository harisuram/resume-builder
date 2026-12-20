import { readFileSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BuilderLayout from "./layout";

/* A raw <script> in this layout made React log "Encountered a script tag"
 * on client navigation from the home page. The marker now runs from the
 * root layout as a beforeInteractive next/script. */
describe("saved-resume marker", () => {
  it("renders no <script> from the builder layout", () => {
    const html = renderToStaticMarkup(
      createElement(BuilderLayout, { children: createElement("main", null, "builder"), params: Promise.resolve({}) } as never),
    );
    expect(html).toBe("<main>builder</main>");
    expect(html).not.toContain("<script");
  });

  it("runs from the root layout as a beforeInteractive Script, once", () => {
    const root = readFileSync(join(__dirname, "..", "layout.tsx"), "utf8");
    expect(root).toMatch(/<Script id="saved-resume-marker" strategy="beforeInteractive">\s*\{SAVED_RESUME_MARKER_SCRIPT\}/);
    expect(root.match(/SAVED_RESUME_MARKER_SCRIPT\}/g)).toHaveLength(1);
  });
});
