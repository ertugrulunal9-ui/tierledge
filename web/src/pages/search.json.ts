import bundle from '../data/bundle.json';
import { searchEntries } from '../lib/searchIndex';
import type { Dataset } from '../lib/types';

/** What the search page looks through. It loads this file when it opens, so no other page sends it. */
export function GET(): Response {
  return new Response(JSON.stringify(searchEntries(bundle as Dataset)), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
