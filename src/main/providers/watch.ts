// What a request says on the wire that the model library doesn't pass on: the status and reply of a service that turned
// it down, how long it asks to be left, why it couldn't be reached, and each sign that it is still there.

export interface Wire {
  status?: number;
  body?: string;
  /** Seconds. */
  retryAfter?: number;
  /** The service says the same request would only fail again. */
  final?: boolean;
  unreachable?: string;
}

/** How many seconds a service asks to be left before the next try. */
function waitIn(headers: Headers): number | undefined {
  const ms = Number.parseFloat(headers.get('retry-after-ms') ?? '');
  if (ms >= 0) return Math.ceil(ms / 1000);
  const said = headers.get('retry-after');
  if (!said) return undefined;
  const wait = /^\s*[\d.]+\s*$/.test(said) ? Number.parseFloat(said) : (Date.parse(said) - Date.now()) / 1000;
  return Number.isFinite(wait) ? Math.max(0, Math.ceil(wait)) : undefined;
}

/** A fetch that notes what came back. `alive` is called for anything that arrives, a keep-alive too. */
export function watched(alive: () => void): { fetch: typeof fetch; wire: Wire } {
  const wire: Wire = {};
  const run: typeof fetch = async (input, init) => {
    for (const key of Object.keys(wire) as (keyof Wire)[]) delete wire[key];
    let res: Response;
    try {
      res = await fetch(input, init);
    } catch (err) {
      if (!init?.signal?.aborted) {
        const { normalizeProviderError } = await import('@earendil-works/pi-ai/utils/error-body');
        wire.unreachable = /^Could not connect to the model provider: ([^]+)/.exec(normalizeProviderError(err).message)?.[1] ?? '';
      }
      throw err;
    }
    alive();
    wire.status = res.status;
    const wait = waitIn(res.headers);
    if (wait !== undefined) wire.retryAfter = wait;
    if (res.headers.get('x-should-retry') === 'false') wire.final = true;
    const told = { status: res.status, statusText: res.statusText, headers: res.headers };
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      wire.body = body.slice(0, 20_000);
      return new Response(body, told);
    }
    if (!res.body) return res;
    return new Response(res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform: (piece, out) => (alive(), out.enqueue(piece)) })), told);
  };
  return { fetch: run, wire };
}
