// SPDX-License-Identifier: AGPL-3.0-or-later
// Capture from your phone (3.1, 9 Dec 2026): the pure half. Which addresses count as this home network, how often one
// phone may send, what a sent capture may hold, and the small page the phone opens. The server is src/main/phone-
// capture.ts; Settings › Capture shows the link and its QR code.

/** IPv4 as a number, or null. */
export function ipv4Number(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return null;
  return parts.reduce((n, p) => n * 256 + Number(p), 0);
}

const inRange = (n: number, base: number[], bits: number) => {
  const b = base.reduce((x, p) => x * 256 + p, 0);
  const size = 2 ** (32 - bits);
  return n >= b && n < b + size;
};

/** Addresses on a home or office network (private ranges, link-local) and this PC itself. Anything from the internet,
 *  or through a carrier's shared range, is not. */
export function isLanAddress(raw: string | undefined | null): boolean {
  let ip = String(raw ?? '').trim().toLowerCase();
  if (!ip) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) ip = mapped[1];
  const n = ipv4Number(ip);
  if (n !== null) return inRange(n, [10, 0, 0, 0], 8) || inRange(n, [172, 16, 0, 0], 12) || inRange(n, [192, 168, 0, 0], 16) || inRange(n, [169, 254, 0, 0], 16) || inRange(n, [127, 0, 0, 0], 8);
  if (ip === '::1') return true;
  // IPv6 link-local (fe80::/10) and unique local (fc00::/7).
  return /^fe[89ab][0-9a-f]?:/.test(ip) || /^f[cd][0-9a-f]{0,2}:/.test(ip);
}

/** A private IPv4 address of this PC that a phone can reach (not this PC's own loopback). */
export const isShareableLan = (ip: string): boolean => ipv4Number(ip) !== null && isLanAddress(ip) && !ip.startsWith('127.') && !ip.startsWith('169.254.');

/** Network adapters that are never the home network: containers, virtual machines, VPNs (a phone can't reach them). */
const VIRTUAL = /^(docker|br-|veth|virbr|vmnet|vboxnet|lxc|lxd|cni|flannel|cali|tailscale|zt|utun|tun|ta[p]|wg)|vethernet|hyper-v|virtualbox|vmware|wsl|loopback/i;

/** This PC's home-network addresses in the order to offer them: Wi-Fi and wired adapters first, then 192.168, 10 and
 *  172.16–31 ranges; virtual adapters left out. */
export function rankLan(list: { name: string; address: string }[]): string[] {
  const score = (x: { name: string; address: string }) => (/^(wl|wi-?fi|wlan|en|eth|ethernet)/i.test(x.name) ? 0 : 10) + (x.address.startsWith('192.168.') ? 0 : x.address.startsWith('10.') ? 1 : 2);
  return [...new Set(list.filter((x) => isShareableLan(x.address) && !VIRTUAL.test(x.name)).sort((a, b) => score(a) - score(b)).map((x) => x.address))];
}

/**
 * How often one address may ask: `perMinute` requests in any minute, and after `badTries` wrong links in ten minutes it
 * is turned away for the rest of those ten minutes (so a wrong link can't be guessed).
 */
export class RateLimit {
  private hits = new Map<string, number[]>();
  private bad = new Map<string, number[]>();
  constructor(
    private perMinute = 30,
    private badTries = 8,
  ) {}

  private recent(map: Map<string, number[]>, who: string, now: number, span: number): number[] {
    const list = (map.get(who) ?? []).filter((t) => now - t < span);
    map.set(who, list);
    if (map.size > 500) for (const k of [...map.keys()].slice(0, 100)) map.delete(k);
    return list;
  }

  /** Whether this request may go ahead (it is counted). */
  allow(who: string, now = Date.now()): boolean {
    if (this.recent(this.bad, who, now, 600_000).length >= this.badTries) return false;
    const list = this.recent(this.hits, who, now, 60_000);
    if (list.length >= this.perMinute) return false;
    list.push(now);
    return true;
  }

  /** A wrong link from this address. */
  wrong(who: string, now = Date.now()): void {
    this.recent(this.bad, who, now, 600_000).push(now);
  }
}

export interface PhoneNote {
  kind: 'note' | 'task';
  text: string;
}

/* wave D */
/** The day as the phone may read it when "Today on the phone" is on (3.1 wave D, item #9, LAN only): today's open
 *  tasks (and late ones) and the day's agenda, as plain words. Nothing else in the notes is ever read through it. */
export interface PhoneDay {
  date: string;
  tasks: { words: string; late: boolean; where: string }[];
  agenda: { time: string; title: string }[];
}
/* end wave D */

export const PHONE_TEXT_MAX = 8000;
export const PHONE_PHOTO_MAX = 15 * 1024 * 1024;

/** What the phone sent, made safe: a note or a task, its words (no control characters, at most PHONE_TEXT_MAX). */
export function cleanPhoneNote(raw: unknown): PhoneNote | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = typeof r.text === 'string' ? r.text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, PHONE_TEXT_MAX) : '';
  if (!text) return null;
  return { kind: r.kind === 'task' ? 'task' : 'note', text };
}

/** The link a phone opens: this PC's address on the home network, the port and the pairing token. */
export const phoneLink = (address: string, port: number, token: string): string => `http://${address}:${port}/c/${token}`;

/** A token as made by the server: 22–64 URL-safe letters. */
export const tokenValid = (t: string): boolean => /^[A-Za-z0-9_-]{22,64}$/.test(t);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page the phone opens: a box for a note or a task, a photo button, and what was sent. Plain HTML; its script runs
 *  under the nonce only, and it talks only to the address it came from. */
export function phonePage(o: { vault: string; nonce: string; /* wave D */ today?: boolean }): string {
  const css = `
:root{color-scheme:light dark;--bg:Canvas;--fg:CanvasText;--muted:GrayText;--acc:#1f6f4a;--card:color-mix(in srgb,CanvasText 5%,Canvas)}
*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg)}
header{background:var(--acc);color:#fff;padding:18px 18px 22px}header h1{margin:0;font-size:20px}header p{margin:4px 0 0;opacity:.85;font-size:14px}
main{padding:16px;display:grid;gap:14px;max-width:560px;margin:0 auto}
.seg{display:grid;grid-template-columns:1fr 1fr;background:var(--card);border-radius:12px;padding:4px}
.seg button{border:0;background:none;padding:10px;border-radius:9px;font:inherit;color:inherit}
.seg button[aria-pressed=true]{background:var(--bg);font-weight:600;box-shadow:0 1px 3px #0003}
textarea{width:100%;min-height:150px;padding:14px;border-radius:12px;border:1px solid color-mix(in srgb,CanvasText 20%,Canvas);font:inherit;background:var(--bg);color:inherit;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;border-radius:12px;border:0;font:600 16px system-ui,sans-serif;background:var(--acc);color:#fff}
.btn.alt{background:var(--card);color:var(--fg)}
#said{min-height:1.4em;font-size:14px;color:var(--muted)}#said.ok{color:var(--acc);font-weight:600}
ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}li{background:var(--card);border-radius:10px;padding:10px 12px;font-size:14px}
h2{margin:6px 0 0;font-size:15px}.late{color:#b4442c;font-weight:600}.when{color:var(--muted);font-variant-numeric:tabular-nums;margin-right:8px}#day[hidden]{display:none}input[type=file]{display:none}.hint{margin:-6px 0 0;font-size:13px;color:var(--muted)}`;
  const js = `
const base=location.pathname.replace(/\\/$/,'');let kind='note';
const said=(t,ok)=>{const s=document.getElementById('said');s.textContent=t;s.className=ok?'ok':''};
const sent=(t)=>{const li=document.createElement('li');li.textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+' · '+t;document.getElementById('sent').prepend(li)};
for(const b of document.querySelectorAll('.seg button'))b.onclick=()=>{kind=b.dataset.kind;for(const x of document.querySelectorAll('.seg button'))x.setAttribute('aria-pressed',x===b);document.getElementById('text').placeholder=kind==='task'?'A task, e.g. Call the plumber Friday':'Type a note…'};
document.getElementById('send').onclick=async()=>{const box=document.getElementById('text');const text=box.value.trim();if(!text){said('Type something first.');return}
said('Sending…');try{const r=await fetch(base+'/add',{method:'post',headers:{'content-type':'application/json'},body:JSON.stringify({kind,text})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'It wasn’t sent.');box.value='';said(j.words||'In your Inbox.',true);sent(text.split('\\n')[0].slice(0,80))}catch(e){said(e.message||'It wasn’t sent. Is Ironleaf open on your PC?')}};
const upload=async(e,mode)=>{const f=e.target.files&&e.target.files[0];if(!f)return;said(mode==='document'?'Sending the page…':'Sending the photo…');
try{const note=document.getElementById('text').value.trim();const r=await fetch(base+'/photo',{method:'post',headers:{'content-type':f.type||'application/octet-stream','x-note':encodeURIComponent(note.slice(0,500)),'x-mode':mode},body:f});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'The photo wasn’t sent.');if(note)document.getElementById('text').value='';said(j.words||'Photo in your Inbox.',true);sent((mode==='document'?'Page':'Photo')+(note?' · '+note.slice(0,60):''))}catch(err){said(err.message||'The photo wasn’t sent.')}e.target.value=''};
const day=document.getElementById('day');if(day){fetch(base+'/today').then(r=>r.ok?r.json():null).then(d=>{if(!d)return;day.hidden=false;const fill=(id,list,row)=>{const ul=document.getElementById(id);ul.textContent='';if(!list.length){const li=document.createElement('li');li.textContent=id==='tasks'?'Nothing due today.':'Nothing on the calendar.';ul.append(li);return}for(const x of list)ul.append(row(x))};
fill('tasks',d.tasks,(t)=>{const li=document.createElement('li');li.textContent=t.words;if(t.late){const s=document.createElement('span');s.className='late';s.textContent=' · late';li.append(s)}return li});
fill('agenda',d.agenda,(a)=>{const li=document.createElement('li');const w=document.createElement('span');w.className='when';w.textContent=a.time;li.append(w,a.title);return li})}).catch(()=>{})}
document.getElementById('photo').onchange=(e)=>upload(e,'photo');document.getElementById('scan').onchange=(e)=>upload(e,'document');`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#1f6f4a"><title>Ironleaf capture</title><style nonce="${o.nonce}">${css}</style></head><body>
<header><h1>Capture to Ironleaf</h1><p>Goes to the Inbox in ${esc(o.vault || 'your notes')}</p></header>
<main><div class="seg" role="group" aria-label="What it is"><button data-kind="note" aria-pressed="true">Note</button><button data-kind="task" aria-pressed="false">Task</button></div>
<label for="text" style="position:absolute;left:-9999px">Your words</label><textarea id="text" placeholder="Type a note…" autofocus></textarea>
<div class="row"><button class="btn" id="send">Send to Inbox</button><label class="btn alt" for="photo">Take a photo<input id="photo" type="file" accept="image/*" capture="environment"></label></div>
<label class="btn alt" for="scan">Scan a page<input id="scan" type="file" accept="image/*" capture="environment"></label><p class="hint">A page goes to the scanner on your PC, to square up and file.</p>
<div id="said" role="status"></div><ul id="sent" aria-label="Sent from this phone"></ul>${o.today ? '<section id="day" hidden><h2>Today’s tasks</h2><ul id="tasks"></ul><h2>The day’s agenda</h2><ul id="agenda"></ul></section>' : ''}</main>
<script nonce="${o.nonce}">${js}</script></body></html>`;
}
