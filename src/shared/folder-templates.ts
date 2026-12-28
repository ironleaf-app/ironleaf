// A template of its own for a folder (9.0): the folder's path, then the template's. The nearest folder above one with no
// template of its own gives it theirs ("Clients" also starts what is made in "Clients/Harbour").

export const cleanTemplatePath = (path: string): string => path.replace(/\\/g, '/').replace(/^\/+/, '').trim();

export function templateFor(all: Record<string, string> | undefined, folder: string): string | undefined {
  if (!all) return undefined;
  const has = new Map(Object.entries(all).map(([k, v]) => [k.toLowerCase(), v]));
  for (let at = folder.replace(/^\/+|\/+$/g, '').toLowerCase(); at; at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '') if (has.has(at)) return has.get(at);
  return undefined;
}
