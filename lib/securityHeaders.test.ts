/**
 * public/_headers is what Cloudflare serves with every static page. These
 * pin the basic security headers and that none of them would block AdSense.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

function headersFor(path: string): Record<string, string> {
  const lines = readFileSync(join(__dirname, "../public/_headers"), "utf8").split("\n");
  const out: Record<string, string> = {};
  let inBlock = false;
  for (const line of lines) {
    if (line.startsWith("#") || line.trim() === "") continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === path;
      continue;
    }
    if (!inBlock) continue;
    const i = line.indexOf(":");
    out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

describe("security headers on every page", () => {
  const h = headersFor("/*");

  it("sets the basic ones", () => {
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["strict-transport-security"]).toMatch(/max-age=\d{7,}/);
    expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
  });

  it("leaves AdSense working", () => {
    const csp = h["content-security-policy"];
    // No allow-lists for scripts, frames, images or requests: AdSense needs
    // hosts that change.
    for (const directive of ["default-src", "script-src", "frame-src", "child-src", "img-src", "connect-src"]) {
      expect(csp).not.toContain(directive);
    }
    // Ad clicks open a new window, which same-origin COOP would cut off.
    expect(h["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
    expect(h["cross-origin-embedder-policy"]).toBeUndefined();
  });

  it("serves /ads.txt as plain text", () => {
    expect(headersFor("/ads.txt")["content-type"]).toBe("text/plain; charset=utf-8");
  });
});
