// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AgreementCreator } from "@/components/AgreementCreator";
import { downloadPdf } from "@/pdf/download-pdf";
import { choices, documentResponse, saveResponse } from "./fixtures";

vi.mock("@/pdf/download-pdf", () => ({ downloadPdf: vi.fn() }));

/** Answers for the AI. Requests for the agreements' files don't count. */
const fetchMock = vi.fn<typeof fetch>();

const preview = () => within(screen.getByRole("region", { name: "Agreement preview" }));
const conversation = () => within(screen.getByRole("log", { name: "Conversation" }));
const input = () => screen.getByLabelText<HTMLTextAreaElement>("Your message");
const say = (text: string) => userEvent.type(input(), `${text}{Enter}`);
const show = (view: string) => userEvent.click(screen.getByRole("button", { name: view }));

const answer = (
  updates = {},
  rejected: string[] = [],
  reply = "Noted.",
  document: string | null = "mutual-nda",
) => Response.json({ reply, document, updates, rejected });
const openFromList = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
  await screen.findByRole("region", { name: "Agreement preview" });
};
const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1]!.body as string);

/** Makes the AI wait until the test gives its answer. */
function holdAnswer() {
  let give!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
  return give;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(downloadPdf).mockReset();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    documentResponse(url) ?? saveResponse(url, init) ?? fetchMock(url, init),
  );
  render(<AgreementCreator choices={choices} />);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("before an agreement is chosen", () => {
  test("the page shows the chat and every agreement, without calling the AI", () => {
    expect(conversation().getByText(/I can help you create a legal agreement/)).toBeTruthy();
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(11);
    expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the AI can answer without opening one", async () => {
    fetchMock.mockResolvedValueOnce(answer({}, [], "I can’t make a will.", null));
    await say("I need a will");
    expect(await conversation().findByText("I can’t make a will.")).toBeTruthy();
    expect(conversation().queryByText(/recorded/i)).toBeNull();
    expect(sentBody().agreement).toBeNull();
    expect(screen.getByRole("region", { name: "Choose an agreement" })).toBeTruthy();
  });

  test("the AI can open one and fill it in from the same message", async () => {
    fetchMock.mockResolvedValueOnce(
      answer({ party1Company: "Acme", pilotPeriod: "60 days" }, [], "Let’s start.", "pilot"),
    );
    await say("A pilot agreement for Acme, 60 days");
    expect(await conversation().findByText("Opened the Pilot Agreement")).toBeTruthy();
    expect(conversation().getByText("Pilot Period: 60 days")).toBeTruthy();
    expect(conversation().getByText("Provider company: Acme")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: "Pilot Agreement" })).toBeTruthy();
    expect(preview().getByText("60 days")).toBeTruthy();
  });
});

describe("changing to another agreement", () => {
  test("the AI is asked to look back for details the first time", async () => {
    fetchMock.mockImplementation(async () => answer({}, [], "Noted.", "pilot"));
    await openFromList("Pilot Agreement");
    await say("Hello");
    await conversation().findByText("Noted.");
    await say("Hello again");
    await waitFor(() => expect(conversation().getAllByText("Noted.")).toHaveLength(2));
    expect(sentBody(0).agreement).toMatchObject({ document: "pilot", isNew: true });
    expect(sentBody(1).agreement).toMatchObject({ document: "pilot", isNew: false });
  });

  test("the AI doesn't replace details that are already in the other one", async () => {
    await openFromList("Pilot Agreement");
    await show("Edit details");
    await userEvent.type(screen.getByLabelText("Pilot Period"), "30 days");
    await userEvent.click(screen.getByRole("button", { name: "Change agreement" }));
    await openFromList("AI Addendum");

    fetchMock.mockResolvedValueOnce(
      answer({ pilotPeriod: "60 days", product: "Scanner" }, [], "Noted.", "pilot"),
    );
    await say("Back to the pilot");
    expect(await conversation().findByText("Product: Scanner")).toBeTruthy();
    expect(conversation().getByText(/Not recorded: Pilot Period/)).toBeTruthy();
    expect(preview().getByText("30 days")).toBeTruthy();
  });

  test("a late answer goes to the agreement it was about", async () => {
    await openFromList("Pilot Agreement");
    const give = holdAnswer();
    await say("60 days");
    await userEvent.click(screen.getByRole("button", { name: "Change agreement" }));
    await openFromList("AI Addendum");
    give(answer({ pilotPeriod: "60 days" }, [], "Noted.", "pilot"));
    expect(await conversation().findByText("Recorded in the Pilot Agreement")).toBeTruthy();
    expect(conversation().queryByText(/^Opened/)).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "AI Addendum" })).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Change agreement" }));
    await openFromList("Pilot Agreement");
    expect(preview().getByText("60 days")).toBeTruthy();
  });
});

describe("the chat about an agreement", () => {
  beforeEach(() => openFromList("Mutual Non-Disclosure Agreement"));


test("an answer fills in the agreement and lists what was recorded", async () => {
  fetchMock.mockResolvedValueOnce(
    answer({ governingLaw: "Delaware", mndaTerm: "fixed", mndaTermYears: "2" }),
  );
  await say("Delaware law, for two years");
  expect(await conversation().findByText("Governing law: Delaware")).toBeTruthy();
  expect(conversation().getByText("MNDA term: 2 years")).toBeTruthy();
  expect(preview().getByText(/Governing Law: Delaware/)).toBeTruthy();
  expect(preview().getByText(/Expires 2 years from/)).toBeTruthy();
  expect(input().value).toBe("");
});

test("open-ended terms and dates are listed in words", async () => {
  fetchMock.mockResolvedValueOnce(
    answer({
      mndaTerm: "untilTerminated",
      confidentialityTerm: "perpetual",
      effectiveDate: "2027-02-01",
    }),
  );
  await say("Keep it going");
  expect(await conversation().findByText("MNDA term: until terminated")).toBeTruthy();
  expect(conversation().getByText("Term of confidentiality: forever")).toBeTruthy();
  expect(conversation().getByText("Effective date: February 1, 2027")).toBeTruthy();
});

test("the AI is told what is recorded, suggested and missing", async () => {
  fetchMock.mockResolvedValueOnce(answer({ governingLaw: "Delaware", mndaTermYears: "3" }));
  fetchMock.mockResolvedValueOnce(answer());
  await say("Delaware, three years");
  await conversation().findByText("Governing law: Delaware");
  await say("Hello");
  await conversation().findByText("Nothing new was recorded.");

  expect(fetchMock.mock.calls[1][0]).toBe("/api/chat");
  const { messages, today, agreement } = sentBody(1);
  expect(messages.map((message: { role: string }) => message.role)).toEqual([
    "assistant", "user", "assistant", "user",
  ]);
  expect(messages[3]).toEqual({ role: "user", content: "Hello" });
  expect(agreement.document).toBe("mutual-nda");
  expect(agreement.values.governingLaw).toBe("Delaware");
  expect(agreement.values.effectiveDate).toBe(today);
  expect(agreement.values).not.toHaveProperty("jurisdiction");
  expect(agreement.suggested).toEqual(["purpose", "effectiveDate", "confidentialityTerm"]);
  expect(agreement.needed).toEqual([
    "party1Company", "party2Company", "jurisdiction",
    "party1Name", "party1Address", "party2Name", "party2Address",
  ]);
  expect(agreement.extras).toEqual(["modifications", "party1Title", "party2Title"]);
  expect(agreement.problems).toEqual([]);
});

test.each(["", "150"])("the AI is told that a term of %j years isn't finished", async (years) => {
  await show("Edit details");
  const count = screen.getByLabelText("MNDA term in years");
  await userEvent.clear(count);
  if (years) await userEvent.type(count, years);
  await show("Chat");
  fetchMock.mockResolvedValueOnce(answer());
  await say("What is left?");
  await conversation().findByText("Nothing new was recorded.");
  expect(sentBody().agreement.needed).toContain("mndaTerm");
});

test("a value that could not be used is pointed out", async () => {
  fetchMock.mockResolvedValueOnce(answer({}, ["effectiveDate"]));
  await say("Start on February 30");
  expect(await conversation().findByText(/Not recorded: Effective date/)).toBeTruthy();
});

test("characters that the PDF can't show are pointed out", async () => {
  fetchMock.mockResolvedValueOnce(answer({ party1Company: "山田" }));
  await say("We are 山田");
  expect(
    await conversation().findByText("Party 1 company has characters the PDF can’t show: 山 田"),
  ).toBeTruthy();
});

test("an edit made while waiting is kept", async () => {
  const give = holdAnswer();
  await say("Ohio law. We are Acme");
  expect(screen.getByText(/The AI is replying/)).toBeTruthy();
  await show("Edit details");
  await userEvent.type(screen.getByLabelText("Governing law"), "Texas");
  give(answer({ governingLaw: "Ohio", party1Company: "Acme" }));

  expect(await screen.findByText(/The AI has replied/)).toBeTruthy();
  await show("Chat");
  expect(await conversation().findByText("Party 1 company: Acme")).toBeTruthy();
  expect(conversation().getByText(/Not recorded: Governing law/)).toBeTruthy();
  expect(preview().getByText(/Governing Law: Texas/)).toBeTruthy();
});

test("the details view says what the AI is doing", async () => {
  const notice = () => screen.getAllByRole("status").at(-1)!.textContent;
  const give = holdAnswer();
  await say("Hello");
  await show("Edit details");
  expect(notice()).toBe("The AI is replying…");
  give(Response.json({ detail: "The AI couldn’t answer." }, { status: 502 }));
  await waitFor(() => expect(notice()).toBe("The AI couldn’t answer."));

  fetchMock.mockResolvedValueOnce(answer());
  await show("Chat");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await conversation().findByText("Noted.");
  await show("Edit details");
  expect(notice()).toBe("");
});

test("a second message can't be sent while waiting", async () => {
  const give = holdAnswer();
  await say("First");
  await say("Second");
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(input().value).toBe("Second");
  give(answer());
  await conversation().findByText("Noted.");
  expect(screen.queryByText(/The AI is replying/)).toBeNull();
});

test("a failure explains itself and gives the message back", async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json({ detail: "The AI has reached its limit." }, { status: 429 }),
  );
  await say("Delaware law");
  expect(await screen.findByText("The AI has reached its limit.")).toBeTruthy();
  expect(input().value).toBe("Delaware law");
  expect(conversation().queryByText("Delaware law")).toBeNull();

  fetchMock.mockResolvedValueOnce(answer({ governingLaw: "Delaware" }));
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await conversation().findByText("Governing law: Delaware")).toBeTruthy();
  expect(screen.queryByText("The AI has reached its limit.")).toBeNull();
});

test.each([
  ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["a response that isn't from the API", async () => new Response("<html>", { status: 502 })],
  ["a rejected request", async () => Response.json({ detail: [{}] }, { status: 422 })],
])("the user is told about %s", async (_, respond) => {
  fetchMock.mockImplementationOnce(respond);
  await say("Hello");
  expect(await screen.findByText(/Prelegal can’t be reached/)).toBeTruthy();
  expect(input().value).toBe("Hello");
});

test("a message that is too long is kept, not sent", async () => {
  await userEvent.click(input());
  await userEvent.paste("x".repeat(10_001));
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/That message is too long/)).toBeTruthy();
  expect(input().value.length).toBe(10_001);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a detail that is too long for the AI is named", async () => {
  await show("Edit details");
  await userEvent.click(screen.getByLabelText("MNDA modifications (optional)"));
  await userEvent.paste("x".repeat(20_001));
  await show("Chat");
  await say("Hello");
  expect(
    await screen.findByText("MNDA modifications is too long. Shorten it in Edit details."),
  ).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("Shift+Enter starts a new line, and a blank message isn't sent", async () => {
  await userEvent.type(input(), "{Enter}");
  await userEvent.type(input(), "One{Shift>}{Enter}{/Shift}Two");
  expect(input().value).toBe("One\nTwo");
  expect(fetchMock).not.toHaveBeenCalled();
});

test("the conversation is still there after editing details", async () => {
  fetchMock.mockResolvedValueOnce(answer({}, [], "Who will sign?"));
  await say("Hello");
  await conversation().findByText("Who will sign?");
  await show("Edit details");
  expect(screen.queryByRole("log")).toBeNull();
  await show("Chat");
  expect(conversation().getByText("Who will sign?")).toBeTruthy();
});

test("downloading too early from the chat opens the details that are missing", async () => {
  await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  expect(downloadPdf).not.toHaveBeenCalled();
  const link = screen.getByRole("link", { name: "Governing law is required" });
  expect(document.activeElement?.contains(link)).toBe(true);
  expect(screen.getByRole("textbox", { name: "Governing law" })).toBeTruthy();
});

test("an NDA completed in the chat can be downloaded from there", async () => {
  fetchMock.mockResolvedValueOnce(
    answer({
      governingLaw: "Delaware",
      jurisdiction: "New Castle, DE",
      ...Object.fromEntries(
        ["party1", "party2"].flatMap((party) =>
          ["Company", "Name", "Address"].map((part) => [party + part, `${party} ${part}`]),
        ),
      ),
    }),
  );
  await say("Everything at once");
  await conversation().findByText("Governing law: Delaware");
  await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(downloadPdf).toHaveBeenCalledOnce());
  expect(vi.mocked(downloadPdf).mock.calls[0][1]).toBe(
    "Mutual-NDA-party1-Company-party2-Company.pdf",
  );
});
});
