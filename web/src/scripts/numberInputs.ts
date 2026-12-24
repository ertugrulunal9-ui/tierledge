/** Wiring shared by the small calculators: number boxes that fill a state, a shareable link and a copy button. */
const COPY_LABEL = 'Copy link to this estimate';

export interface NumberField<K extends string> {
  key: K;
  id: string;
  /** Name in the page address. */
  param: string;
}

/** The value held to the input's own min and max, or undefined when it is not a number. */
function parse(input: HTMLInputElement, raw: string): number | undefined {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return undefined;
  return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(n)));
}

/** Reads the address once, then calls `render` after every change. */
export function bindNumberInputs<K extends string>(state: Record<K, number>, fields: NumberField<K>[], path: string, copyId: string, render: () => void): void {
  const shareUrl = () => `${window.location.origin}${path}?${new URLSearchParams(fields.map((f) => [f.param, String(state[f.key])]))}`;
  const params = new URLSearchParams(window.location.search);
  for (const f of fields) {
    const input = document.getElementById(f.id) as HTMLInputElement;
    state[f.key] = parse(input, params.get(f.param) ?? '') ?? state[f.key];
    input.value = String(state[f.key]);
    const apply = (n: number) => {
      if (n === state[f.key]) return;
      state[f.key] = n;
      window.history.replaceState({}, '', shareUrl());
      render();
    };
    // The box itself is tidied on blur, not while typing.
    input.addEventListener('input', () => {
      const n = parse(input, input.value);
      // Half-typed numbers can be too small, so they wait. One above the maximum is priced at the maximum.
      if (n !== undefined && (n === Number(input.value) || n === Number(input.max))) apply(n);
    });
    input.addEventListener('change', () => {
      apply(parse(input, input.value) ?? state[f.key]);
      input.value = String(state[f.key]);
    });
  }

  const copy = document.getElementById(copyId)!;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      copy.textContent = 'Link copied';
    } catch {
      window.history.replaceState({}, '', shareUrl());
      copy.textContent = 'Copy the link from the address bar';
    }
    setTimeout(() => { copy.textContent = COPY_LABEL; }, 2000);
  });

  if (fields.some((f) => params.has(f.param))) render();
}

let announceTimer: number | undefined;
/** Screen readers get one short line once the user pauses, not a full table on every keystroke. */
export function announce(id: string, text: string): void {
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => { document.getElementById(id)!.textContent = text; }, 700);
}

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
