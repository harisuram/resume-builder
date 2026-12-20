import { pdfText } from "@/components/pdf/pdfText";
import { latinizeLookalikes } from "./homoglyphs";

/* QA saw "A / PIs", "(R / BAC)", "ac / cessibility", "ma / nagement",
 * "C / ommitlint" in Twin and Ember: Cyrillic/Greek look-alikes inside Latin
 * words. Reproduced with the real renderer (a Cyrillic "о" gave 9–10 broken
 * words per page in both templates; 0 after this). */
describe("latinizeLookalikes", () => {
  it.each([
    ["\u0410PIs", "APIs"],
    ["(R\u0412\u0410\u0421)", "(RBAC)"],
    ["a\u0441cessibility", "accessibility"],
    ["m\u0430nagement", "management"],
    ["\u0421ommitlint", "Commitlint"],
    ["T\u0443peScript", "TypeScript"],
    ["J\u0430v\u0430", "Java"],
    ["d\u0435vice-info", "device-info"],
    ["Co\u0501ePush", "CodePush"],
    ["b\u0456lling", "billing"],
    ["\u039fpenAI", "OpenAI"],
  ])("%p → %p", (input, expected) => {
    expect(latinizeLookalikes(input)).toBe(expected);
  });

  it("leaves whole Cyrillic and Greek words alone", () => {
    expect(latinizeLookalikes("Москва, Αθήνα")).toBe("Москва, Αθήνα");
    expect(latinizeLookalikes("Русский – Native")).toBe("Русский – Native");
  });

  it("fixes only the mixed word in a sentence", () => {
    expect(latinizeLookalikes("Built REST \u0410PIs in Москва")).toBe("Built REST APIs in Москва");
  });

  it("leaves plain Latin, accents and other scripts untouched", () => {
    for (const s of ["Café naïve résumé", "हरिदीप रेड्डी", "東京", "C# / C++ / .NET"]) expect(latinizeLookalikes(s)).toBe(s);
  });

  it("is applied to every string the PDF lays out", () => {
    expect(pdfText("state m\u0430nagement, \u0421ommitlint")).toBe("state management, Commitlint");
  });
});
