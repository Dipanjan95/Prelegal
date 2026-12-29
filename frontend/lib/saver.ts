import { ApiError } from "./api";
import { saveDraft, type Draft } from "./documents";

export type SaveState = {
  /** "new" is a document that has nothing to save yet. */
  status: "new" | "saving" | "saved" | "failed";
  /** Why it failed. */
  message?: string;
  /** Whether the backend has the document, though perhaps not its last changes. */
  isStored: boolean;
};

type Job = {
  /** The latest version. */
  draft: Draft;
  /** Whether the latest version still has to be sent. */
  isDirty: boolean;
  /** Whether the user is deleting the document, so that it isn't saved now. */
  isPaused: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** The save that is going on. There is only one for each document at a time. */
  running?: Promise<void>;
  state: SaveState;
};

const NEW: SaveState = { status: "new", isStored: false };

/**
 * Knows the latest version of every document that the user worked on since the site
 * was loaded, and saves it, always ending with the latest version.
 */
export function createSaver(save: (draft: Draft) => Promise<void>) {
  const jobs = new Map<string, Job>();
  const deleted = new Set<string>();
  const listeners = new Set<() => void>();

  function setState(job: Job, state: Partial<SaveState>) {
    job.state = { ...job.state, message: undefined, ...state };
    listeners.forEach((listener) => listener());
  }

  function run(job: Job): Promise<void> {
    clearTimeout(job.timer);
    job.running ??= saveUntilClean(job).finally(() => (job.running = undefined));
    return job.running;
  }

  async function saveUntilClean(job: Job) {
    while (job.isDirty && !job.isPaused) {
      job.isDirty = false;
      setState(job, { status: "saving" });
      try {
        await save(job.draft);
      } catch (error) {
        job.isDirty = true;
        const message = error instanceof ApiError ? error.message : undefined;
        return setState(job, { status: "failed", message });
      }
      setState(job, { status: "saved", isStored: true });
    }
  }

  const hasWork = (job: Job) => job.isDirty || job.running !== undefined;

  /** Saves everything now. Afterwards, `hasUnsaved` tells whether that worked. */
  async function flush() {
    await Promise.all([...jobs.values()].filter(hasWork).map(run));
  }

  return {
    flush,

    /**
     * Takes over a document that was loaded from the backend, and returns the version
     * to work on. That is the one from here, if its last changes couldn't be saved.
     */
    open(loaded: Draft): Draft {
      const job = jobs.get(loaded.id);
      if (job && hasWork(job)) return job.draft;
      jobs.set(loaded.id, {
        draft: loaded,
        isDirty: false,
        isPaused: false,
        state: { status: "saved", isStored: true },
      });
      return loaded;
    },

    /** Saves a draft after a delay, unless it changes again before then. */
    schedule(draft: Draft, delay: number) {
      if (deleted.has(draft.id)) return;
      const job = jobs.get(draft.id) ?? { draft, isDirty: true, isPaused: false, state: NEW };
      jobs.set(draft.id, job);
      job.draft = draft;
      job.isDirty = true;
      clearTimeout(job.timer);
      job.timer = setTimeout(() => run(job), delay);
      setState(job, { status: "saving" });
    },

    /** Saves every document again, because the backend has lost them all. */
    async saveAgain() {
      for (const job of jobs.values()) {
        job.isDirty = true;
        job.state = { ...job.state, isStored: false };
      }
      await flush();
    },

    /**
     * Deletes a document with the given function, without a save bringing it back. If
     * that fails, the document is saved as before.
     */
    async remove(id: string, deleteDocument: () => Promise<void>) {
      const job = jobs.get(id);
      if (job) {
        clearTimeout(job.timer);
        job.isPaused = true;
        await job.running;
      }
      try {
        await deleteDocument();
        deleted.add(id);
        jobs.delete(id);
      } finally {
        if (job) job.isPaused = false;
        if (job?.isDirty && jobs.has(id)) void run(job);
      }
    },

    has: (id: string) => jobs.has(id),
    hasUnsaved: () => [...jobs.values()].some(hasWork),
    stateOf: (id: string | undefined) => (id && jobs.get(id)?.state) || NEW,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Saves the documents of every page, so that leaving a page doesn't stop it. Signing
 * out loads the site again, which starts a new one.
 */
export const saver = createSaver(saveDraft);
