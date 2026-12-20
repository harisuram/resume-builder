import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { optimizeSummary } from "@/lib/ai";
import { AI_OWN_KEY_KEY, openAiSettings, resetAiSourceForTests, saveAiChoice, useAiSourceStore } from "@/lib/aiSource";
import { testOwnKey } from "@/lib/ownKeyAi";
import { useBuilderStore } from "@/lib/store";
import { SummaryForm } from "@/components/builder/sections/SummaryForm";
import { AiSourceHost } from "./AiControls";

// Relative paths: jest.mock resolves without the "@/" alias.
jest.mock("../../lib/ai", () => ({
  ...jest.requireActual("../../lib/ai"),
  optimizeSummary: jest.fn(),
}));
jest.mock("../../lib/ownKeyAi", () => ({ testOwnKey: jest.fn() }));
const mockOptimize = optimizeSummary as jest.Mock;
const mockTest = testOwnKey as jest.Mock;

function renderSummary() {
  act(() => {
    useBuilderStore.getState().resetStore();
    useBuilderStore.getState().setSummary("I build backends.");
  });
  render(
    <>
      <SummaryForm />
      <AiSourceHost />
    </>,
  );
}

const makeAtsFriendly = () => userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));
const dialog = () => screen.queryByRole("dialog", { name: "How should AI write for you?" });

beforeEach(() => {
  localStorage.clear();
  resetAiSourceForTests();
  mockOptimize.mockReset().mockResolvedValue("Backend engineer.");
  mockTest.mockReset();
});

describe("first AI click", () => {
  it("asks which AI to use before rewriting anything", async () => {
    renderSummary();
    await makeAtsFriendly();
    expect(dialog()).toBeInTheDocument();
    expect(mockOptimize).not.toHaveBeenCalled();
  });

  it("rewrites once free AI is picked, and doesn't ask again", async () => {
    renderSummary();
    await makeAtsFriendly();
    await userEvent.click(screen.getByRole("radio", { name: /Free AI/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockOptimize).toHaveBeenCalledWith("I build backends."));
    expect(dialog()).not.toBeInTheDocument();

    await makeAtsFriendly();
    expect(dialog()).not.toBeInTheDocument();
    expect(mockOptimize).toHaveBeenCalledTimes(2);
  });

  it("does nothing when cancelled, and asks again next time", async () => {
    renderSummary();
    await makeAtsFriendly();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(dialog()).not.toBeInTheDocument();
    expect(mockOptimize).not.toHaveBeenCalled();
    expect(useAiSourceStore.getState().mode).toBeNull();

    await makeAtsFriendly();
    expect(dialog()).toBeInTheDocument();
  });

  it("closes on Escape without saving", async () => {
    renderSummary();
    await makeAtsFriendly();
    await userEvent.keyboard("{Escape}");
    expect(dialog()).not.toBeInTheDocument();
    expect(mockOptimize).not.toHaveBeenCalled();
  });
});

describe("own key", () => {
  async function pickOwnKey() {
    renderSummary();
    await makeAtsFriendly();
    await userEvent.click(screen.getByRole("radio", { name: /My own API key/ }));
  }

  it("needs a key before it can be saved", async () => {
    await pickOwnKey();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("keeps the key for this visit only unless asked to remember it", async () => {
    await pickOwnKey();
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockOptimize).toHaveBeenCalled());
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "own", provider: "openai", key: "sk-user" });
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBeNull();
  });

  it("saves the key on this device when remember is ticked", async () => {
    await pickOwnKey();
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("checkbox", { name: /Remember my key/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBe("sk-user");
  });

  it("suggests each provider's model", async () => {
    await pickOwnKey();
    expect(screen.getByLabelText("Model")).toHaveValue("gpt-5-mini");
    await userEvent.selectOptions(screen.getByLabelText("Provider"), "anthropic");
    expect(screen.getByLabelText("Model")).toHaveValue("claude-opus-5-5");
    expect(screen.getByRole("link", { name: "Get a key" })).toHaveAttribute(
      "href",
      "https://console.anthropic.com/settings/keys",
    );
  });

  it("keeps a model the person typed when they switch provider", async () => {
    await pickOwnKey();
    await userEvent.clear(screen.getByLabelText("Model"));
    await userEvent.type(screen.getByLabelText("Model"), "my-model");
    await userEvent.selectOptions(screen.getByLabelText("Provider"), "groq");
    expect(screen.getByLabelText("Model")).toHaveValue("my-model");
  });

  it("tests the key before relying on it", async () => {
    mockTest.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Your AI key wasn't accepted."));
    await pickOwnKey();
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    expect(await screen.findByText("Key works with gpt-5-mini.")).toBeInTheDocument();
    expect(mockTest).toHaveBeenCalledWith({ provider: "openai", model: "gpt-5-mini", key: "sk-user" });

    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    expect(await screen.findByText("Your AI key wasn't accepted.")).toBeInTheDocument();
  });
});

describe("Test key", () => {
  it("ignores a test's answer once the key has been edited", async () => {
    let finish: () => void = () => {};
    mockTest.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    renderSummary();
    await makeAtsFriendly();
    await userEvent.click(screen.getByRole("radio", { name: /My own API key/ }));
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    await userEvent.type(screen.getByLabelText("API key"), "x");
    await act(async () => finish());
    expect(screen.queryByText(/Key works/)).not.toBeInTheDocument();
  });
});

describe("leaving the page", () => {
  it("cancels an open choice so it can't reappear on the next page", async () => {
    const { unmount } = render(<AiSourceHost />);
    let answer: Promise<boolean> = Promise.resolve(true);
    act(() => {
      answer = openAiSettings();
    });
    unmount();
    await expect(answer).resolves.toBe(false);
    expect(useAiSourceStore.getState().dialogOpen).toBe(false);
  });
});

describe("the site's AI options", () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_AI_OPTIONS;
  });

  it("asks only for the key when the site offers only an own key", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "own";
    renderSummary();
    await makeAtsFriendly();
    expect(await screen.findByRole("dialog", { name: "Add your AI key" })).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockOptimize).toHaveBeenCalled());
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "own", key: "sk-user" });
  });

  it("rewrites straight away with no settings link when only free AI is offered", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "free";
    renderSummary();
    expect(screen.queryByRole("button", { name: "AI settings" })).not.toBeInTheDocument();
    await makeAtsFriendly();
    expect(dialog()).not.toBeInTheDocument();
    await waitFor(() => expect(mockOptimize).toHaveBeenCalledWith("I build backends."));
  });

  it("doesn't offer an own key in the limit notice when the site has none", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "free";
    localStorage.setItem("ai-optimize-limited-until", String(Date.now() + 60_000));
    renderSummary();
    expect(await screen.findByText(/Free AI limit reached/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use your own key" })).not.toBeInTheDocument();
  });

  it("shows no AI buttons when the site offers no AI", () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "";
    renderSummary();
    expect(screen.queryByRole("button", { name: /Make ATS-friendly/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Free AI limit reached/)).not.toBeInTheDocument();
  });
});

describe("changing it later", () => {
  it("opens from the AI settings link", async () => {
    saveAiChoice({ mode: "free", provider: "openai", model: "gpt-5-mini", key: "", remember: false });
    renderSummary();
    await userEvent.click(screen.getByRole("button", { name: "AI settings" }));
    expect(dialog()).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Free AI/ })).toBeChecked();
  });

  it("offers an own key where the buttons were once the free limit is used up", async () => {
    saveAiChoice({ mode: "free", provider: "openai", model: "gpt-5-mini", key: "", remember: false });
    localStorage.setItem("ai-optimize-limited-until", String(Date.now() + 60_000));
    renderSummary();
    expect(await screen.findByText(/Free AI limit reached/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make ATS-friendly/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Use your own key" }));
    await userEvent.click(screen.getByRole("radio", { name: /My own API key/ }));
    await userEvent.type(screen.getByLabelText("API key"), "sk-user");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // The free limit doesn't apply to the person's own key.
    expect(await screen.findByRole("button", { name: /Make ATS-friendly/ })).toBeInTheDocument();
    expect(screen.queryByText(/Free AI limit reached/)).not.toBeInTheDocument();
  });
});
