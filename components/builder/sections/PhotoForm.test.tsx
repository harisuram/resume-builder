import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastHost } from "@/components/ui/Toast";
import { useBuilderStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast";
import { decodeImage } from "@/lib/decodeImage";
import { PhotoForm } from "./PhotoForm";

// jsdom can't decode images; each test says whether the browser could.
jest.mock("../../../lib/decodeImage", () => ({ decodeImage: jest.fn() }));
const mockDecode = decodeImage as jest.MockedFunction<typeof decodeImage>;

beforeEach(() => {
  mockDecode.mockReset().mockResolvedValue({ width: 400, height: 400 });
  act(() => {
    useBuilderStore.getState().resetStore();
    useToastStore.getState().clear();
  });
});

function makeImageFile(name = "photo.png", type = "image/png") {
  return new File(["fake-image-bytes"], name, { type });
}

function renderPhoto() {
  return render(
    <>
      <PhotoForm />
      <ToastHost />
    </>,
  );
}

function fileInput() {
  return document.querySelector('input[type="file"]') as HTMLInputElement;
}

describe("PhotoForm", () => {
  it("shows 'No photo' and an upload button when nothing is set", () => {
    renderPhoto();
    expect(screen.getByText("No photo")).toBeInTheDocument();
    const upload = screen.getByRole("button", { name: "Upload photo" });
    expect(upload).toBeInTheDocument();
    expect(screen.getByText("No photo").closest("div.flex")?.parentElement?.className).toContain("items-center");
  });

  it("opens the crop modal after choosing an image file", async () => {
    renderPhoto();
    await userEvent.upload(fileInput(), makeImageFile());
    const dialog = await screen.findByRole("dialog", { name: "Crop photo" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toBe(document.body);
  });

  it("rejects a non-image file with an error, without opening the crop modal", async () => {
    renderPhoto();
    // fireEvent bypasses userEvent's own `accept`-attribute filtering, so this
    // exercises the app's own defensive MIME check (a real browser only
    // filters the file *picker* by `accept` — drag-and-drop can still hand it
    // a non-matching file).
    fireEvent.change(fileInput(), { target: { files: [new File(["notes"], "notes.txt", { type: "text/plain" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/doesn't look like an image/);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows an image the browser can't read as an error next to the button, without opening the crop window", async () => {
    mockDecode.mockRejectedValue(new Error("undecodable image"));
    renderPhoto();
    await userEvent.upload(fileInput(), makeImageFile("photo.heic", "image/heic"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't read that image. Use a JPG, PNG or WebP file.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useBuilderStore.getState().photo).toBeNull();
    // The error goes once a good image is picked.
    mockDecode.mockResolvedValue({ width: 400, height: 400 });
    await userEvent.upload(fileInput(), makeImageFile());
    expect(await screen.findByRole("dialog", { name: "Crop photo" })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't read that image/)).not.toBeInTheDocument();
  });

  it("rejects an image over 2 MB with a toast that includes the file size", async () => {
    renderPhoto();
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput(), { target: { files: [big] } });

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((el) => /2\.0 MB/.test(el.textContent ?? "") && /under 2 MB/.test(el.textContent ?? ""))).toBe(
      true,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows Edit and Remove once a photo is set, and Remove clears it", async () => {
    act(() => useBuilderStore.getState().setPhoto("data:image/jpeg;base64,abc123"));
    renderPhoto();
    expect(screen.queryByRole("button", { name: "Replace photo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload photo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(useBuilderStore.getState().photo).toBeNull();
    expect(screen.getByText("No photo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeInTheDocument();
  });

  it("shows a skipped notice when skipped, and the form again once un-skipped", () => {
    act(() => {
      useBuilderStore.getState().setPhoto("data:image/jpeg;base64,abc123");
      useBuilderStore.getState().toggleSkipSection("photo");
    });
    const { rerender } = renderPhoto();
    expect(screen.getByText(/Photo is skipped/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();

    act(() => useBuilderStore.getState().toggleSkipSection("photo"));
    rerender(
      <>
        <PhotoForm />
        <ToastHost />
      </>,
    );
    expect(screen.queryByText(/Photo is skipped/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("opens the crop modal pre-loaded with the existing photo via Edit", async () => {
    act(() => useBuilderStore.getState().setPhoto("data:image/jpeg;base64,abc123"));
    renderPhoto();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Crop photo" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toBe(document.body);
  });

  it("closes the crop modal on Escape or Cancel without keeping a photo", async () => {
    renderPhoto();
    await userEvent.upload(fileInput(), makeImageFile());
    expect(await screen.findByRole("dialog", { name: "Crop photo" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Crop photo" })).not.toBeInTheDocument();
    expect(useBuilderStore.getState().photo).toBeNull();

    await userEvent.upload(fileInput(), makeImageFile());
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Crop photo" })).not.toBeInTheDocument();
    expect(useBuilderStore.getState().photo).toBeNull();
  });
});
