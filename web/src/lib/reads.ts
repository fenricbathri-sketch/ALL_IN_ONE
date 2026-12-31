/**
 * Every read this tab has on its way (the server API and Supabase), so a Refresh button can tell the truth: it spins
 * until the reads it started have really come back, and it knows whether one of them failed — even when the screen that
 * asked handles the error quietly. No screen has to report anything itself. (MASTER_IMPLEMENTATION_PROMPT Part 8.1)
 */
let open = 0;
/** Everybody who listens for failed reads now (a Refresh button, the shared check's reload); more than one at a time is fine. */
const listening = new Set<string[]>();

/** A read that says "the data did not arrive". A refusal (403), a locked page (423) or "not found" is an answer. */
const isFailure = (status: number) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;
const statusOf = (err: unknown) => {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : 0;
};
/**
 * For a page whose reload ended with an error: true = the data did not arrive, so what is on screen stays. False = the
 * server answered (signed out, no access any more, page locked, deleted), so the page clears what it shows. A 401 still
 * counts as a failed read for the Refresh button.
 */
export const didNotArrive = (err: unknown) => statusOf(err) !== 401 && isFailure(statusOf(err));
export const readFailed = (status: number, message: string) => {
  if (isFailure(status)) listening.forEach((mine) => mine.push(message));
};

/** Counts one read; `failed` looks at the error it ended with. */
export async function trackRead<T>(read: Promise<T>): Promise<T> {
  open++;
  try {
    return await read;
  } catch (e) {
    readFailed(statusOf(e), String((e as { message?: unknown } | null)?.message || 'The data did not load.'));
    throw e;
  } finally {
    open--;
  }
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Runs `start` and waits until no read is on its way any more (a screen may ask for a second thing after the first
 * answer, so it must stay quiet for a moment). Answers the messages of the reads that failed, each once.
 */
export async function readsOf(start: () => unknown, { quietMs = 80, limitMs = 45_000 } = {}): Promise<string[]> {
  const mine: string[] = [];
  listening.add(mine);
  const until = Date.now() + limitMs;
  try {
    await Promise.resolve(start()).catch((e) => void mine.push(String((e as Error)?.message || e)));
    let quiet = 0;
    while (quiet < quietMs) {
      if (Date.now() > until) {
        mine.push('The server is taking longer than usual.');
        break;
      }
      await pause(20);
      quiet = open > 0 ? 0 : quiet + 20;
    }
  } finally {
    listening.delete(mine);
  }
  return [...new Set(mine)];
}
