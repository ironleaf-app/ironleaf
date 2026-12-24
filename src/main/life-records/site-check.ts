// Visiting a business's website to see that it is up (src/main/life-records/business.ts). The address stands in a note,
// and anything can write a note: an AI, a page saved from the web, someone in a shared vault. So a note never sends this
// computer anywhere by itself. An address is visited on the daily beat, or for an AI, only once the person has pressed
// Check now on that very address on this PC; what they pressed is kept in Ironleaf's own data. Every visit keeps the web
// reader's rules (src/main/web-read.ts), and an address may not carry a question: what follows a "?" can be anybody's
// words on their way out.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../save-guard';
import { AddressRefused, certificateEnds, readCapped, webAddress, webGet, type HostLookup, type PinnedFetch, type SecureConnect } from '../web-read';

/** A site's address as it is visited, or why it isn't (AddressRefused, in words for the person). */
export function siteAddress(raw: string): string {
  const url = webAddress(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`, { usualPorts: true });
  if (url.username || url.password) throw new AddressRefused('That address has a sign-in in it. Take it out, then check again.');
  if (url.search) throw new AddressRefused(`That address has more after a “?”, which could carry words from your notes to the site, so it isn’t visited. Use ${url.origin}${url.pathname} and check again.`);
  url.hash = '';
  return url.href;
}

/** How a site did: no answer is a null status. */
export interface SiteFound {
  status: number | null;
  ms: number | null;
  body: string;
  certificateEnds: Date | null;
}

/** The network, as a test stands in for it. */
export interface SiteWeb {
  lookup?: HostLookup;
  transport?: PinnedFetch;
  connect?: SecureConnect;
}

const PAGE_MOST = 2_000_000;

/** One read-only visit, and its certificate's last day. Throws AddressRefused when the address, or where it sends
 *  visitors, isn't one that may be visited; a site that only didn't answer says so. */
export async function visitSite(address: string, web: SiteWeb = {}): Promise<SiteFound> {
  const began = Date.now();
  let status: number | null = null;
  let ms: number | null = null;
  let body = '';
  try {
    const res = await webGet(address, { ...web, usualPorts: true, timeoutMs: 10_000, headers: { 'user-agent': 'Ironleaf website check' } });
    status = res.status;
    ms = Date.now() - began;
    body = (await readCapped(res, PAGE_MOST).catch(() => ({ text: '' }))).text;
  } catch (err) {
    if (err instanceof AddressRefused) throw err;
    return { status: null, ms: null, body: '', certificateEnds: null };
  }
  return { status, ms, body, certificateEnds: await certificateEnds(address, { ...web, usualPorts: true }).catch(() => null) };
}

const KEPT_MOST = 500;

/** The addresses the person has checked themselves on this PC. */
export class CheckedByHand {
  private readonly file: string | null;
  private readonly at: Map<string, string>;
  private writing: Promise<void> = Promise.resolve();

  constructor(dataDir: string | undefined, private readonly log: (message: string) => void = () => undefined) {
    this.file = dataDir ? path.join(dataDir, 'site-checks.json') : null;
    let kept: unknown = null;
    try {
      if (this.file) kept = JSON.parse(readFileSync(this.file, 'utf8'));
    } catch {
      // None yet, or a file that can't be read: they are asked for once more.
    }
    const all = (kept as { addresses?: unknown } | null)?.addresses;
    this.at = new Map(Object.entries(all && typeof all === 'object' ? all : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  }

  has(address: string): boolean {
    return this.at.has(address);
  }

  add(address: string, day: string): void {
    this.at.delete(address);
    this.at.set(address, day);
    for (const old of [...this.at.keys()].slice(0, Math.max(0, this.at.size - KEPT_MOST))) this.at.delete(old);
    const file = this.file;
    if (!file) return;
    const words = `${JSON.stringify({ version: 1, addresses: Object.fromEntries(this.at) }, null, 1)}\n`;
    this.writing = this.writing.then(() => writeFileAtomic(file, words)).catch((err: unknown) => this.log(`website checks: ${err instanceof Error ? err.message : String(err)}`));
  }

  /** Everything written so far is on the disk. */
  settled(): Promise<void> {
    return this.writing;
  }
}
