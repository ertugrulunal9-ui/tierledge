import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PREFIX = 'virtual:data/';
const BUNDLE = fileURLToPath(new URL('./src/data/bundle.json', import.meta.url));

/** Parts that are not one key of the bundle as it is. Only the SSO page prices single sign-on, and no script shows trials or feeds. */
const CUT = {
  services: (all) => all.services.map((s) => ({ ...s, sso: null, free_trial: null, rss_url: null })),
  sso_services: (all) => all.services.filter((s) => s.sso),
};

/** `import models from 'virtual:data/models'` is one part of the dataset, so a page does not send all of it to the browser. */
const dataParts = {
  name: 'data-parts',
  resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : null),
  load(id) {
    if (!id.startsWith(`\0${PREFIX}`)) return null;
    this.addWatchFile(BUNDLE);
    const key = id.slice(PREFIX.length + 1);
    const all = JSON.parse(readFileSync(BUNDLE, 'utf8'));
    const part = CUT[key] ? CUT[key](all) : all[key];
    if (part === undefined) throw new Error(`data/ has no part named ${key}`);
    return `export default ${JSON.stringify(part)};`;
  },
};

export default {
  output: 'static',
  site: 'https://tierledge.com',
  // Keeps the space where a line ends inside a sentence. Astro 7 drops it unless this is true, and words run together.
  compressHTML: true,
  vite: { plugins: [dataParts] },
};
