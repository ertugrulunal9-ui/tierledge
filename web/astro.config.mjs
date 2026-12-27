import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PREFIX = 'virtual:data/';
const BUNDLE = fileURLToPath(new URL('./src/data/bundle.json', import.meta.url));

/** `import models from 'virtual:data/models'` is one part of the dataset, so a page does not send all of it to the browser. */
const dataParts = {
  name: 'data-parts',
  resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : null),
  load(id) {
    if (!id.startsWith(`\0${PREFIX}`)) return null;
    this.addWatchFile(BUNDLE);
    const key = id.slice(PREFIX.length + 1);
    const part = JSON.parse(readFileSync(BUNDLE, 'utf8'))[key];
    if (part === undefined) throw new Error(`data/ has no part named ${key}`);
    return `export default ${JSON.stringify(part)};`;
  },
};

export default {
  output: 'static',
  site: 'https://tierledge.com',
  vite: { plugins: [dataParts] },
};
