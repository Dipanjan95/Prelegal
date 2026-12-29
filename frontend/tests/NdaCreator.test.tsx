// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NdaCreator } from "@/components/NdaCreator";
import { loadNdaTemplate } from "@/lib/load-nda-template";
import { downloadPdf } from "@/pdf/download-pdf";

vi.mock("@/pdf/download-pdf", () => ({ downloadPdf: vi.fn() }));

const template = await loadNdaTemplate();
const preview = () => within(screen.getByRole("region", { name: "Agreement preview" }));
const field = (name: string, party?: string) =>
  (party ? within(screen.getByRole("group", { name: party })) : screen).getByLabelText(name);
const download = () => userEvent.click(screen.getByRole("button", { name: "Download PDF" }));

async function fillInEverything() {
  await userEvent.type(field("Governing law"), "Delaware");
  await userEvent.type(field("Jurisdiction"), "New Castle, DE");
  for (const [party, company] of [["Party 1", "Acme"], ["Party 2", "Globex"]]) {
    await userEvent.type(field("Company", party), company);
    await userEvent.type(field("Name of person signing", party), `${company} Signer`);
    await userEvent.type(field("Notice address", party), `legal@${company}.example`);
  }
}

beforeEach(async () => {
  vi.mocked(downloadPdf).mockReset();
  render(<NdaCreator template={template} />);
  await userEvent.click(screen.getByRole("button", { name: "Edit details" }));
});
afterEach(cleanup);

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
  await userEvent.type(field("Company", "Party 1"), " 山田");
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
