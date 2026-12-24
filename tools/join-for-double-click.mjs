// Chrome loads no modules from a page opened by double-click. This joins the ones in game/ into one plain script for that
// case, module by module and otherwise unchanged: node tools/join-for-double-click.mjs. Over http the page never uses it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const GAME = new URL('../game/', import.meta.url);
export const JOINED = fileURLToPath(new URL('opened-from-disk.min.js', GAME));

const IMPORT = /^import (?:\{ ([^}]+) \} from )?'\.\/([\w-]+)\.js';$/gm;
const EXPORT = /^export (?=(?:async )?(?:const|function) ?(\w+))/gm;
const WORKER = "new Worker(new URL('./bot-sandbox-worker.js', import.meta.url), { type: 'module' })";

/** `entry` and everything it imports, each in a function of its own that hands out what it exports. */
function join(entry) {
  const done = new Set();
  const parts = [];
  const variable = (name) => name.replace(/-/g, '_');
  const add = (name) => {
    if (done.has(name)) return;
    done.add(name);
    const source = readFileSync(new URL(`${name}.js`, GAME), 'utf8').replaceAll('\r\n', '\n');
    for (const [, , needed] of source.matchAll(IMPORT)) add(needed);
    const given = [...source.matchAll(EXPORT)].map(([, one]) => one);
    const body = source.replace(IMPORT, (_, names, from) => (names ? `const { ${names} } = ${variable(from)};` : '')).replace(EXPORT, '');
    parts.push(`const ${variable(name)} = (() => {\n${body}return { ${given.join(', ')} };\n})();\n`);
  };
  add(entry);
  return parts.join('');
}

export function joinForDoubleClick() {
  const page = join('app');
  if (page.split(WORKER).length !== 2) throw new Error('typed-bots-run-in-a-sandbox.js starts its worker in another way now; teach this tool about it.');
  const worker = JSON.stringify(join('bot-sandbox-worker'));
  return `// Written by tools/join-for-double-click.mjs from the modules beside it. Change those, not this.\n(() => {\nconst workerSource = ${worker};\n${page.replace(WORKER, () => "new Worker(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })))")}})();\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(JOINED, joinForDoubleClick());
  console.log(`Wrote ${JOINED}`);
}
