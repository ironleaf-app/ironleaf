// Loads one of the app's TypeScript modules into a test: bundled in memory, nothing left on disk. `stand` gives stand-ins
// for modules it leans on that need a window ({ './store': 'export const toast = …' }), named as the module names them.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const root = path.join(import.meta.dirname, '..');
/** A module in memory has no address of its own; older packages inside it ask for one to find Node's parts. */
const here = JSON.stringify(pathToFileURL(path.join(root, 'package.json')).href);

export async function load(file, stand = {}) {
  const standIns = { name: 'stand-ins', resolveId: (id) => (id in stand ? `\0stand:${id}` : null), load: (id) => (id.startsWith('\0stand:') ? stand[id.slice(7)] : null) };
  const bundle = await rolldown({ input: path.join(root, file), platform: 'node', logLevel: 'silent', plugins: [standIns] });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  const code = output[0].code.replaceAll('import.meta.url', here);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
