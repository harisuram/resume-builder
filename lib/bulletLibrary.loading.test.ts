import { libraryBulletSuggestions } from "./bulletSuggestions";

// Each family file reports when it's loaded, so the test can see which ones
// a role pulled in.
const loaded: string[] = [];
jest.mock("./bulletLibrary/pharmacy", () => {
  loaded.push("pharmacy");
  return { __esModule: true, default: Array.from({ length: 100 }, (_, i) => `Dispensed order ${i}`) };
});
jest.mock("./bulletLibrary/software", () => {
  loaded.push("software");
  return { __esModule: true, default: [] };
});

it("loads only the family the role belongs to", async () => {
  await libraryBulletSuggestions("Pharmacist", new Set());
  expect(loaded).toEqual(["pharmacy"]);
});
