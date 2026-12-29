// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AgreementCreator } from "@/components/AgreementCreator";
import { downloadPdf } from "@/pdf/download-pdf";
import { choices, documentResponse, saveResponse } from "./fixtures";

vi.mock("@/pdf/download-pdf", () => ({ downloadPdf: vi.fn() }));

const preview = () => within(screen.getByRole("region", { name: "Agreement preview" }));
const field = (name: string) => screen.getByLabelText(name);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

async function open(agreement: string) {
  await press(new RegExp(`^${agreement}`));
  await screen.findByRole("region", { name: "Agreement preview" });
  await press("Edit details");
}
const download = () => userEvent.click(screen.getByRole("button", { name: "Download PDF" }));

async function fillInEverything() {
  await userEvent.type(field("Governing law"), "Delaware");
  await userEvent.type(field("Jurisdiction"), "New Castle, DE");
  for (const [party, company] of [["Party 1", "Acme"], ["Party 2", "Globex"]]) {
    await userEvent.type(field(`${party} company`), company);
    await userEvent.type(field(`${party} name`), `${company} Signer`);
    await userEvent.type(field(`${party} notice address`), `legal@${company}.example`);
  }
}

const fetchMock = vi.fn(async (url: string) => documentResponse(url)!);

beforeEach(async () => {
  vi.mocked(downloadPdf).mockReset();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    saveResponse(url, init) ?? fetchMock(url),
  );
  render(<AgreementCreator choices={choices} />);
  await open("Mutual Non-Disclosure Agreement");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the preview updates as the user types", async () => {
  expect(preview().getByText("[Governing law]")).toBeTruthy();
  await userEvent.type(field("Governing law"), "Delaware");
  expect(preview().queryByText("[Governing law]")).toBeNull();
  expect(preview().getByText(/Governing Law: Delaware/)).toBeTruthy();
});

test("the effective date starts as today", () => {
  const today = new Date().toLocaleDateString("en-US", { dateStyle: "long" });
  expect(preview().getByText(today)).toBeTruthy();
});

test("choosing an open-ended term switches off the year count", async () => {
  await userEvent.click(field("Until either party ends it"));
  expect(field("MNDA term in years")).toHaveProperty("disabled", true);
  expect(preview().getByText(/Expires ___ year\(s\)/)).toBeTruthy();
});

test("downloading with gaps lists what is missing instead of creating a file", async () => {
  await userEvent.type(field("Jurisdiction"), "New Castle, DE");
  await download();
  expect(downloadPdf).not.toHaveBeenCalled();
  const link = screen.getByRole("link", { name: "Governing law is required" });
  expect(link.getAttribute("href")).toBe("#governingLaw");
  expect(screen.queryByRole("link", { name: "Jurisdiction is required" })).toBeNull();

  await userEvent.type(field("Governing law"), "Delaware");
  expect(screen.queryByText("Governing law is required")).toBeNull();
});

test("a complete form downloads the agreement shown in the preview", async () => {
  await fillInEverything();
  await download();
  expect(downloadPdf).toHaveBeenCalledOnce();
  const [agreement, fileName] = vi.mocked(downloadPdf).mock.calls[0];
  expect(fileName).toBe("Mutual-NDA-Acme-Globex.pdf");
  expect(JSON.stringify(agreement)).toContain("legal@Globex.example");
  expect(JSON.stringify(agreement)).not.toContain('"missing":true');
});

test("a year count that is too large is rejected, not shortened", async () => {
  await fillInEverything();
  await userEvent.clear(field("MNDA term in years"));
  await userEvent.type(field("MNDA term in years"), "100");
  await download();
  expect(downloadPdf).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "MNDA term in years must be a whole number from 1 to 99" })).toBeTruthy();
});

test("long pasted text is kept whole and reported", async () => {
  await userEvent.click(field("MNDA modifications (optional)"));
  await userEvent.paste("x".repeat(6001));
  expect(field("MNDA modifications (optional)")).toHaveProperty("value.length", 6001);
  expect(screen.getByText(/it has 6,001 characters and the limit is 5,000/)).toBeTruthy();
});

test("unsupported characters are flagged while typing and block the download", async () => {
  await fillInEverything();
  await userEvent.type(field("Party 1 company"), " 山田");
  expect(screen.getByText("Party 1 company has characters the PDF can’t show: 山 田")).toBeTruthy();
  await download();
  expect(downloadPdf).not.toHaveBeenCalled();
});

test("a failed download says so and can be retried", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(downloadPdf).mockRejectedValueOnce(new Error("offline"));
  await fillInEverything();
  await download();
  expect(await screen.findByText(/The PDF couldn’t be created/)).toBeTruthy();
  await download();
  expect(downloadPdf).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/The PDF couldn’t be created/)).toBeNull();
});

test("each agreement keeps its details while the user looks at another", async () => {
  await userEvent.type(field("Governing law"), "Delaware");
  await press("Change agreement");
  expect(screen.getByRole("button", { name: /^Mutual Non-Disclosure Agreement.*\(started\)/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();

  await open("Pilot Agreement");
  expect(field("Governing Law")).toHaveProperty("value", "");
  await press("Change agreement");
  await open("Mutual Non-Disclosure Agreement");
  expect(field("Governing law")).toHaveProperty("value", "Delaware");
  // The files are only loaded once.
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("saying none explains what it means and settles the detail", async () => {
  await press("Change agreement");
  await open("Pilot Agreement");
  expect(preview().getByText("[General Cap Amount]")).toBeTruthy();
  const none = screen.getByRole("checkbox", {
    name: /General Cap Amount:\s*None\.\s*There is no limit in Section 5\.1/,
  });

  await userEvent.click(none);
  expect(preview().queryByText("[General Cap Amount]")).toBeNull();
  expect(field("General Cap Amount")).toHaveProperty("disabled", true);
  await userEvent.click(none);
  expect(preview().getByText("[General Cap Amount]")).toBeTruthy();
});

test("an answer can start with the word none", async () => {
  await press("Change agreement");
  await open("Business Associate Agreement");
  const answer = "none of the data may leave the US";
  await userEvent.type(field("Limitations"), answer);
  expect(field("Limitations")).toHaveProperty("value", answer);
  expect(preview().getByText(answer)).toBeTruthy();
});

test("the heading takes focus when the button that was pressed disappears", async () => {
  await press("Change agreement");
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  await press(/^AI Addendum/);
  expect(document.activeElement?.textContent).toBe("AI Addendum");
});

test("follow-up details only appear when they apply", async () => {
  await press("Change agreement");
  await open("Service Level Agreement");
  expect(screen.queryByLabelText("Uptime Credit")).toBeNull();
  await userEvent.type(field("Target Uptime"), "99.9%");
  expect(field("Uptime Credit")).toBeTruthy();
  expect(preview().getByText("[Uptime Credit]")).toBeTruthy();
});

test("an agreement that can't be loaded can be tried again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await press("Change agreement");
  fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
  await press(/^AI Addendum/);
  expect(await screen.findByText(/The agreement couldn’t be loaded/)).toBeTruthy();
  // The chat stays, because there are no details to edit yet.
  expect(screen.getByRole("log")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
  await press("Try again");
  expect(await screen.findByRole("region", { name: "Agreement preview" })).toBeTruthy();
});
