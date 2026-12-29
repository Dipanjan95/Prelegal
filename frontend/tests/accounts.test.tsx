// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AuthPage } from "@/components/AuthPage";
import { SessionGate } from "@/components/Session";
import { request, setPageOwner } from "@/lib/api";
import { saver } from "@/lib/saver";
import { supportDialogs } from "./setup-dialog";

const replace = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ replace }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

supportDialogs();
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => Response.json(body, { status });
const account = { email: "ada@example.com" };
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

async function fillIn(email: string, password: string) {
  if (email) await userEvent.type(screen.getByLabelText("Email"), email);
  await userEvent.type(screen.getByLabelText("Password"), password);
}

beforeEach(() => {
  replace.mockReset();
  fetchMock.mockReset();
  setPageOwner("");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("signing in and up", () => {
  test.each([
    ["sign-in", "Sign in", "/api/auth/session"],
    ["sign-up", "Create account", "/api/auth/sign-up"],
  ] as const)("the %s page sends the details and opens My documents", async (mode, button, path) => {
    fetchMock.mockResolvedValueOnce(json(null)).mockResolvedValueOnce(json(account));
    render(<AuthPage mode={mode} />);
    await fillIn(account.email, "password 1");
    await press(button);
    await waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith("/my-documents/"));
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(path);
    expect(JSON.parse(init!.body as string)).toEqual({ ...account, password: "password 1" });
  });

  test("a mistake is explained, and can be corrected", async () => {
    fetchMock
      .mockResolvedValueOnce(json(null))
      .mockResolvedValueOnce(json({ detail: "The email or password is wrong." }, 401));
    render(<AuthPage mode="sign-in" />);
    await fillIn(account.email, "guess");
    await press("Sign in");
    expect(await screen.findByText("The email or password is wrong.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toHaveProperty("disabled", false);
    expect(replace).not.toHaveBeenCalled();
  });

  test("a user who is already signed in goes to their documents", async () => {
    fetchMock.mockResolvedValueOnce(json(account));
    render(<AuthPage mode="sign-in" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/my-documents/"));
  });

  test("signing up says that documents are drafts, and are erased on a restart", () => {
    fetchMock.mockResolvedValueOnce(json(null));
    render(<AuthPage mode="sign-up" />);
    expect(screen.getByText(/Have a lawyer review it/)).toBeTruthy();
    expect(screen.getByText(/erased when Prelegal restarts/)).toBeTruthy();
  });

  test("the browser has no named fields to put in the URL", () => {
    fetchMock.mockResolvedValueOnce(json(null));
    render(<AuthPage mode="sign-in" />);
    const form = screen.getByLabelText<HTMLInputElement>("Password").form!;
    expect([...new FormData(form).keys()]).toEqual([]);
  });
});

describe("pages for users", () => {
  function Page() {
    return (
      <main>
        <p>Private page</p>
        <input aria-label="Work" />
        <button onClick={() => request("GET", "/documents").catch(() => {})}>Load</button>
      </main>
    );
  }
  const show = () => render(<SessionGate><Page /></SessionGate>);

  test("nothing shows until the user is known", async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    show();
    expect(screen.queryByText(/Private page/)).toBeNull();
    expect(screen.getByText(/Loading your account/)).toBeTruthy();
    answer(json(account));
    expect(await screen.findByText("Private page")).toBeTruthy();
  });

  test("someone who isn't signed in goes to the sign-in page", async () => {
    fetchMock.mockResolvedValueOnce(json(null));
    show();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(screen.queryByText(/Private page/)).toBeNull();
  });

  test("a failed check can be tried again", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(json(account));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Private page/)).toBeTruthy();
  });

  test("requests say whose page they are from", async () => {
    fetchMock.mockResolvedValueOnce(json(account)).mockResolvedValueOnce(json([]));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Load" }));
    expect(fetchMock.mock.lastCall![1]!.headers).toEqual({
      "X-Prelegal-User": "ada%40example.com",
    });
  });

  test("Escape can't close the form for signing in again", async () => {
    fetchMock.mockResolvedValueOnce(json(account));
    show();
    fetchMock.mockResolvedValueOnce(json({ detail: "Sign in to continue." }, 401));
    await userEvent.click(await screen.findByRole("button", { name: "Load" }));
    const dialog = await screen.findByRole<HTMLDialogElement>("dialog");
    // Browsers close it when the user presses Escape twice.
    dialog.close();
    expect(dialog.open).toBe(true);
  });

  test("when the session ends, the user signs in again without losing work", async () => {
    const saveAgain = vi.spyOn(saver, "saveAgain").mockResolvedValue();
    fetchMock.mockResolvedValueOnce(json(account));
    show();
    await userEvent.type(await screen.findByLabelText("Work"), "Half a contract");
    fetchMock.mockResolvedValueOnce(json({ detail: "Sign in to continue." }, 401));
    await press("Load");

    const dialog = within(await screen.findByRole("dialog"));
    // Only the same user can go on with this work.
    expect(dialog.getByText(account.email)).toBeTruthy();
    expect(dialog.queryByLabelText("Email")).toBeNull();
    // After a restart, the account has to be created again.
    await userEvent.click(dialog.getByRole("button", { name: "Create the account again" }));
    fetchMock.mockResolvedValueOnce(json(account, 201));
    await userEvent.type(dialog.getByLabelText("Password"), "password 1");
    await userEvent.click(dialog.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [url, init] = fetchMock.mock.lastCall!;
    expect(url).toBe("/api/auth/sign-up");
    expect(JSON.parse(init!.body as string)).toEqual({ ...account, password: "password 1" });
    // The new account doesn't have the documents that were saved before the restart.
    expect(saveAgain).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Work")).toHaveProperty("value", "Half a contract");
    expect(replace).not.toHaveBeenCalled();
  });

  test("signing out warns about changes that aren't saved", async () => {
    fetchMock.mockResolvedValueOnce(json(account));
    show();
    vi.spyOn(saver, "hasUnsaved").mockReturnValue(true);
    await userEvent.click(await screen.findByRole("button", { name: /ada@example.com/ }));
    await press("Sign out");
    expect(await screen.findByText(/Signing out loses them/)).toBeTruthy();
    await press("Stay signed in");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("the account menu closes when the user presses somewhere else", async () => {
    fetchMock.mockResolvedValueOnce(json(account));
    show();
    await userEvent.click(await screen.findByRole("button", { name: /ada@example.com/ }));
    await userEvent.pointer({ keys: "[MouseLeft]", target: screen.getByText("Private page") });
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  test("the account menu shows the user, and closes with Escape", async () => {
    fetchMock.mockResolvedValueOnce(json(account));
    show();
    const button = await screen.findByRole("button", { name: /ada@example.com/ });
    await userEvent.click(button);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
