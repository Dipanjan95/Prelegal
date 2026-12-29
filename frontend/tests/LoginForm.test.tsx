// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LoginForm } from "@/components/LoginForm";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const signIn = () => userEvent.click(screen.getByRole("button", { name: "Sign in" }));

beforeEach(() => {
  push.mockReset();
  render(<LoginForm />);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("signing in with blank fields opens the page for creating agreements", async () => {
  await signIn();
  expect(push).toHaveBeenCalledExactlyOnceWith("/create/");
});

test("any details are accepted, and are neither sent nor saved", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await userEvent.type(screen.getByLabelText("Email"), "not an email");
  await userEvent.type(screen.getByLabelText("Password"), "secret");
  await signIn();
  expect(push).toHaveBeenCalledExactlyOnceWith("/create/");
  expect(fetch).not.toHaveBeenCalled();
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

test("the browser has no named fields to put in the URL", () => {
  const form = screen.getByLabelText<HTMLInputElement>("Password").form!;
  expect([...new FormData(form).keys()]).toEqual([]);
});
