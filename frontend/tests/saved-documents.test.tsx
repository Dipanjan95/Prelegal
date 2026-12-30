// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Editor } from "@/components/Editor";
import { MyDocuments } from "@/components/MyDocuments";
import type { SavedDocument } from "@/lib/documents";
import { saver } from "@/lib/saver";
import { choices, definitions, documentResponse, fillIn, saveResponse, saves, templateOf } from "./fixtures";
import { supportDialogs } from "./setup-dialog";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.query),
}));

supportDialogs();
const fetchMock = vi.fn<typeof fetch>();
const preview = () => within(screen.getByRole("region", { name: "Agreement preview" }));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const answer = (document: string, updates: object) =>
  Response.json({ reply: "Noted.", document, updates, rejected: [] });

let nextId = 0;
const savedDocument = (changes: Partial<SavedDocument> = {}): SavedDocument => ({
  id: `saved-${nextId++}`,
  kind: "pilot",
  edits: { party1Company: "Acme", party2Company: "Globex" },
  startedOn: "2026-01-15",
  updatedAt: "2026-12-30T10:00:00.000Z",
  ...changes,
});

beforeEach(() => {
  address.query = "";
  saves.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    documentResponse(url) ?? saveResponse(url, init) ?? fetchMock(url, init),
  );
});
afterEach(async () => {
  cleanup();
  // The saver outlives the page, so its last save belongs to this test.
  await saver.flush();
  vi.unstubAllGlobals();
});

describe("saving", () => {
  beforeEach(() => void render(<Editor choices={choices} />));

  test("looking at an agreement saves nothing, and the first detail does", async () => {
    await press(/^Pilot Agreement/);
    await screen.findByRole("region", { name: "Agreement preview" });
    await press("Edit details");
    expect(screen.getByText("Saves as you go")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Pilot Period"), " ");
    await userEvent.type(screen.getByLabelText("Pilot Period"), "60 days");
    expect(await screen.findByText("Saved", {}, { timeout: 3000 })).toBeTruthy();
    expect(saves).toHaveLength(1);
    expect(saves[0].kind).toBe("pilot");
    // The suggestions aren't saved as if the user had confirmed them.
    expect(saves[0].edits).toEqual({ pilotPeriod: " 60 days" });
    expect(window.location.search).toBe(`?id=${saves[0].id}`);
    // Loading the page again opens the document, also while a change is being saved.
    await userEvent.type(screen.getByLabelText("Pilot Period"), "!");
    expect(screen.getByText("Saving…")).toBeTruthy();
    expect(window.location.search).toBe(`?id=${saves[0].id}`);
  });

  test("the AI's details are saved at once, in a document for each agreement", async () => {
    const say = (text: string) =>
      userEvent.type(screen.getByLabelText("Your message"), `${text}{Enter}`);
    fetchMock.mockResolvedValueOnce(answer("pilot", { party1Company: "Acme" }));
    await say("A pilot for Acme");
    await waitFor(() => expect(saves).toHaveLength(1));
    fetchMock.mockResolvedValueOnce(answer("ai-addendum", { party1Company: "Acme" }));
    await say("And an AI addendum");
    await waitFor(() => expect(saves).toHaveLength(2));
    fetchMock.mockResolvedValueOnce(answer("ai-addendum", { party2Company: "Globex" }));
    await say("With Globex");
    await waitFor(() => expect(saves).toHaveLength(3));

    expect(saves.map(({ kind }) => kind)).toEqual(["pilot", "ai-addendum", "ai-addendum"]);
    expect(saves[1].id).not.toBe(saves[0].id);
    expect(saves[2].id).toBe(saves[1].id);
    expect(saves[2].edits).toEqual({ party1Company: "Acme", party2Company: "Globex" });
  });
});

describe("opening a saved document", () => {
  test("a late answer from the AI doesn't undo what the user did since", async () => {
    const document = savedDocument();
    await openSaved(document);
    let give!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
    await userEvent.type(screen.getByLabelText("Your message"), "60 days{Enter}");
    cleanup();

    await openSaved(document);
    await press("Edit details");
    await userEvent.type(screen.getByLabelText("Product"), "Scanner");
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    give(answer("pilot", { pilotPeriod: "60 days" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(saves).toHaveLength(1);
    expect(saves[0].edits.product).toBe("Scanner");
  });

  test("changes that couldn't be saved are still there", async () => {
    const document = savedDocument();
    const tooLong = "x".repeat(20_001);
    await openSaved(document);
    await press("Edit details");
    await userEvent.type(screen.getByLabelText("Pilot Period"), "60 days");
    await userEvent.click(screen.getByLabelText("Product"));
    await userEvent.paste(tooLong);
    expect(await screen.findByText(/One of the details is too long/, {}, { timeout: 3000 }))
      .toBeTruthy();
    expect(saves).toEqual([]);
    cleanup();

    fetchMock.mockResolvedValueOnce(Response.json([document]));
    render(<MyDocuments definitions={definitions} />);
    expect(await screen.findByText("Your last changes aren’t saved.")).toBeTruthy();
    cleanup();

    await openSaved(document);
    await press("Edit details");
    expect(screen.getByLabelText("Pilot Period")).toHaveProperty("value", "60 days");
    await userEvent.clear(screen.getByLabelText("Product"));
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    expect(saves[0].edits).toMatchObject({ pilotPeriod: "60 days", product: "" });
  });

  async function openSaved(document: SavedDocument) {
    address.query = `id=${document.id}`;
    fetchMock.mockResolvedValueOnce(Response.json(document));
    render(<Editor choices={choices} />);
    await screen.findByRole("region", { name: "Agreement preview" });
  }

  test("its details and its start date come back, and nothing is saved", async () => {
    await openSaved(savedDocument());
    expect(fetchMock.mock.calls[0][0]).toMatch(/^\/api\/documents\/saved-/);
    expect(screen.getByRole("heading", { level: 1, name: "Pilot Agreement" })).toBeTruthy();
    expect(preview().getAllByText("Acme").length).toBeGreaterThan(0);
    // The effective date was suggested when the document was started.
    expect(preview().getByText("January 15, 2026")).toBeTruthy();
    expect(screen.getByText(/You’re back in your Pilot Agreement/)).toBeTruthy();
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(saves).toEqual([]);
  });

  test("changes are saved in the same document, also when a detail is removed", async () => {
    const document = savedDocument({ edits: { pilotPeriod: "9" } });
    await openSaved(document);
    await press("Edit details");
    await userEvent.type(screen.getByLabelText("Pilot Period"), "{Backspace}");
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    expect(saves[0]).toMatchObject({
      id: document.id,
      edits: { pilotPeriod: "" },
      startedOn: "2026-01-15",
    });
  });

  test("the AI is told what is recorded", async () => {
    await openSaved(savedDocument());
    fetchMock.mockResolvedValueOnce(answer("pilot", {}));
    await userEvent.type(screen.getByLabelText("Your message"), "Hello{Enter}");
    await screen.findByText("Noted.");
    const { agreement } = JSON.parse(fetchMock.mock.lastCall![1]!.body as string);
    expect(agreement.values).toMatchObject({ party1Company: "Acme", effectiveDate: "2026-01-15" });
    expect(agreement.suggested).toEqual(["effectiveDate"]);
  });

  test("a document that is gone is explained", async () => {
    address.query = "id=gone";
    fetchMock.mockResolvedValueOnce(Response.json({ detail: "It is gone." }, { status: 404 }));
    render(<Editor choices={choices} />);
    expect(await screen.findByText("This document doesn’t exist")).toBeTruthy();
  });

  test("a failed load can be tried again", async () => {
    address.query = "id=saved";
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<Editor choices={choices} />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    fetchMock.mockResolvedValueOnce(Response.json(savedDocument()));
    await userEvent.click(retry);
    expect(await screen.findByRole("region", { name: "Agreement preview" })).toBeTruthy();
  });
});

describe("My documents", () => {
  const show = (documents: SavedDocument[]) => {
    fetchMock.mockResolvedValueOnce(Response.json(documents));
    render(<MyDocuments definitions={definitions} />);
  };
  const rows = async () =>
    within(await screen.findByRole("list", { name: "Documents" })).getAllByRole("listitem");

  test("each document shows its parties and what is left to do", async () => {
    const finished = fillIn(templateOf("ai-addendum").definition);
    show([
      savedDocument({ id: "one" }),
      savedDocument({ id: "two", kind: "ai-addendum", edits: finished }),
      savedDocument({ id: "three", edits: { pilotPeriod: "60 days" } }),
    ]);
    const [one, two, three] = (await rows()).map((row) => within(row));
    expect(one.getByText("Acme and Globex")).toBeTruthy();
    expect(one.getByText(/^Incomplete: \d+ details left$/)).toBeTruthy();
    expect(one.getByRole("link", { name: /^Open the Pilot Agreement/ }).getAttribute("href"))
      .toMatch(/^\/create\/?\?id=one$/);
    expect(two.getByText("Ready to download")).toBeTruthy();
    expect(three.getByText("No companies yet")).toBeTruthy();
    expect(screen.getByText(/Have a lawyer review each one/)).toBeTruthy();
    expect(screen.getByText(/erased when Prelegal restarts/)).toBeTruthy();
  });

  test("an empty list invites the user to start", async () => {
    show([]);
    expect(await screen.findByText("Start your first document")).toBeTruthy();
    expect(screen.getByRole("link", { name: "New document" }).getAttribute("href")).toMatch(/^\/create\/?$/);
  });

  test("deleting asks first", async () => {
    show([savedDocument({ id: "one" }), savedDocument({ id: "two" })]);
    const remove = async () =>
      userEvent.click(within((await rows())[0]).getByRole("button", { name: /^Delete/ }));
    await remove();
    await press("Keep it");
    expect(fetchMock).toHaveBeenCalledOnce();

    await remove();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await press("Delete document");
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "My documents" }));
    expect(fetchMock.mock.lastCall!.slice(0, 2)).toEqual([
      "/api/documents/one", expect.objectContaining({ method: "DELETE" }),
    ]);
  });

  test("a document can't be kept once it is being deleted", async () => {
    show([savedDocument()]);
    await userEvent.click(within((await rows())[0]).getByRole("button", { name: /^Delete/ }));
    let finish!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await press("Delete document");
    await press("Keep it");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Delete this document?" })).toBeTruthy();
    finish(new Response(null, { status: 204 }));
    expect(await screen.findByText("Start your first document")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("deleting a document with unsaved changes ends the warning about them", async () => {
    const document = savedDocument();
    saver.open(document);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
      init?.method === "PUT" ? Promise.reject(new TypeError("offline")) : fetchMock(url, init),
    );
    saver.schedule({ ...document, edits: { party1Company: "Acme, Inc." } }, 0);
    show([document]);
    expect(await screen.findByText("Your last changes aren’t saved.")).toBeTruthy();

    await userEvent.click(within((await rows())[0]).getByRole("button", { name: /^Delete/ }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await press("Delete document");
    expect(await screen.findByText("Start your first document")).toBeTruthy();
    expect(screen.queryByText("Your last changes aren’t saved.")).toBeNull();
  });

  test("a document that couldn't be deleted stays, and is still saved", async () => {
    const document = savedDocument();
    show([document]);
    await userEvent.click(within((await rows())[0]).getByRole("button", { name: /^Delete/ }));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await press("Delete document");
    expect(await screen.findByText(/couldn’t be deleted/)).toBeTruthy();
    expect(await rows()).toHaveLength(1);
    cleanup();

    address.query = `id=${document.id}`;
    fetchMock.mockResolvedValueOnce(Response.json(document));
    render(<Editor choices={choices} />);
    await screen.findByRole("region", { name: "Agreement preview" });
    await press("Edit details");
    await userEvent.type(screen.getByLabelText("Pilot Period"), "9");
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
  });

  test("a failed load can be tried again", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<MyDocuments definitions={definitions} />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    fetchMock.mockResolvedValueOnce(Response.json([savedDocument()]));
    await userEvent.click(retry);
    expect(await rows()).toHaveLength(1);
  });
});
