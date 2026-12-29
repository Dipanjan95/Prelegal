import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { createSaver } from "@/lib/saver";

const DELAY = 1000;

/** The saves that were asked for, each with a way to finish it. */
let saves: { version: string; succeed: () => void; fail: (error: Error) => void }[];
let saver: ReturnType<typeof createSaver>;

const draft = (version: string, id = "a") => ({
  id,
  kind: "pilot",
  edits: { product: version },
  startedOn: "2026-12-30",
});
const versions = () => saves.map((save) => save.version);
const status = (id = "a") => saver.stateOf(id).status;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  saves = [];
  saver = createSaver(
    ({ edits }) =>
      new Promise((succeed, fail) => saves.push({ version: edits.product, succeed, fail })),
  );
});
afterEach(() => vi.useRealTimers());

test("typing is saved once, after a pause", async () => {
  saver.schedule(draft("A"), DELAY);
  await wait(DELAY / 2);
  saver.schedule(draft("Ac"), DELAY);
  await wait(DELAY / 2);
  expect(versions()).toEqual([]);
  expect(status()).toBe("saving");
  await wait(DELAY / 2);
  expect(versions()).toEqual(["Ac"]);
  saves[0].succeed();
  await wait(0);
  expect(status()).toBe("saved");
  expect(saver.hasUnsaved()).toBe(false);
});

test("a change during a save is sent afterwards, so the latest version always wins", async () => {
  saver.schedule(draft("first"), 0);
  await wait(0);
  saver.schedule(draft("second"), 0);
  saver.schedule(draft("third"), 0);
  await wait(DELAY);
  expect(versions()).toEqual(["first"]);
  saves[0].succeed();
  await wait(0);
  expect(versions()).toEqual(["first", "third"]);
  expect(status()).toBe("saving");
  saves[1].succeed();
  await wait(0);
  expect(status()).toBe("saved");
});

test("a failed save says why, and is tried again with the next change", async () => {
  saver.schedule(draft("first"), 0);
  await wait(0);
  saves[0].fail(new ApiError(409, "You have 200 documents."));
  await wait(DELAY * 10);
  expect(saver.stateOf("a")).toEqual({
    status: "failed",
    message: "You have 200 documents.",
    isStored: false,
  });
  expect(versions()).toEqual(["first"]);
  expect(saver.hasUnsaved()).toBe(true);

  saver.schedule(draft("second"), 0);
  await wait(0);
  expect(versions()).toEqual(["first", "second"]);
});

test("flush saves everything now, and waits for it", async () => {
  saver.schedule(draft("one", "a"), DELAY);
  saver.schedule(draft("two", "b"), DELAY);
  let isDone = false;
  void saver.flush().then(() => (isDone = true));
  await wait(0);
  expect(versions()).toEqual(["one", "two"]);
  saves[0].succeed();
  await wait(0);
  expect(isDone).toBe(false);
  saves[1].succeed();
  await wait(0);
  expect(isDone).toBe(true);
  await wait(DELAY);
  expect(saves).toHaveLength(2);
});

describe("deleting", () => {
  /** Starts to delete the document, and returns a way to finish that. */
  function startDeleting() {
    const deletion = { hasStarted: false, isDone: false, finish: () => {}, fail: () => {} };
    saver
      .remove("a", () => {
        deletion.hasStarted = true;
        return new Promise((resolve, reject) => {
          deletion.finish = resolve;
          deletion.fail = () => reject(new Error("offline"));
        });
      })
      .then(() => (deletion.isDone = true), () => {});
    return deletion;
  }

  test("waits for a save that is going on, and stops the ones after it", async () => {
    saver.schedule(draft("first"), 0);
    await wait(0);
    saver.schedule(draft("second"), DELAY);
    const deletion = startDeleting();
    await wait(DELAY);
    // Otherwise the first save could bring the document back.
    expect(deletion.hasStarted).toBe(false);
    saves[0].succeed();
    await wait(0);
    deletion.finish();
    await wait(0);
    expect(deletion.isDone).toBe(true);
    saver.schedule(draft("late"), 0);
    await wait(DELAY);
    expect(versions()).toEqual(["first"]);
    expect(saver.hasUnsaved()).toBe(false);
  });

  test("goes on saving the document if it fails", async () => {
    saver.schedule(draft("first"), DELAY);
    const deletion = startDeleting();
    await wait(DELAY);
    expect(versions()).toEqual([]);
    deletion.fail();
    await wait(0);
    expect(versions()).toEqual(["first"]);
    saves[0].succeed();
    await wait(0);
    saver.schedule(draft("second"), 0);
    await wait(0);
    expect(versions()).toEqual(["first", "second"]);
  });
});

test("a document from the backend is the one to work on, unless there are newer changes", async () => {
  expect(saver.open(draft("stored"))).toEqual(draft("stored"));
  expect(saver.stateOf("a")).toEqual({ status: "saved", isStored: true });
  expect(saver.hasUnsaved()).toBe(false);

  saver.schedule(draft("newer"), 0);
  await wait(0);
  saves[0].fail(new Error("offline"));
  await wait(0);
  expect(saver.open(draft("stored"))).toEqual(draft("newer"));
});

test("a document stays stored while its next change is saved, and if that fails", async () => {
  saver.open(draft("stored"));
  saver.schedule(draft("newer"), 0);
  expect(saver.stateOf("a")).toMatchObject({ status: "saving", isStored: true });
  await wait(0);
  saves[0].fail(new Error("offline"));
  await wait(0);
  expect(saver.stateOf("a")).toMatchObject({ status: "failed", isStored: true });
});

test("every document can be saved again, also those without changes", async () => {
  saver.open(draft("one", "a"));
  saver.schedule(draft("two", "b"), 0);
  await wait(0);
  saves[0].succeed();
  await wait(0);
  void saver.saveAgain();
  await wait(0);
  expect(versions()).toEqual(["two", "one", "two"]);
});

test("listeners hear about each change", async () => {
  const listener = vi.fn();
  const stop = saver.subscribe(listener);
  saver.schedule(draft("first"), 0);
  expect(listener).toHaveBeenCalledOnce();
  stop();
  saver.schedule(draft("second"), 0);
  expect(listener).toHaveBeenCalledOnce();
});
