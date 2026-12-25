/** Wiring shared by the small calculators: controls that fill a state of numbers, a shareable link and a copy button. */
const COPY_LABEL = 'Copy link to this estimate';

export interface NumberField<K extends string> {
  key: K;
  id: string;
  /** Name in the page address. */
  param: string;
}

type Control = HTMLInputElement | HTMLSelectElement;

/** A checkbox counts as 1 or 0. */
const read = (input: Control): string => (input instanceof HTMLInputElement && input.type === 'checkbox' ? String(Number(input.checked)) : input.value);
function write(input: Control, n: number): void {
  if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = n === 1;
  else input.value = String(n);
}

/** The value held to the control's own choices or min and max, or undefined when it is not a number. */
function parse(input: Control, raw: string): number | undefined {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return undefined;
  if (input instanceof HTMLSelectElement) return [...input.options].some((o) => o.value === String(n)) ? n : undefined;
  if (input.type === 'checkbox') return n === 0 || n === 1 ? n : undefined;
  return Math.min(Number(input.max), Math.max(Number(input.min), Number.isInteger(Number(input.step)) ? Math.round(n) : n));
}

let pressed = false;
// A right-click or long press can end in a menu that takes the release away.
const RELEASES = ['pointerup', 'pointercancel', 'contextmenu'];
for (const type of ['pointerdown', ...RELEASES]) window.addEventListener(type, () => { pressed = type === 'pointerdown'; }, true);

/**
 * Runs `draw` once no press is under way. Leaving a number box by pressing a link redraws the page, and
 * a link or button that is replaced while it is pressed never gets its click.
 */
export function afterPress(draw: () => void): void {
  if (!pressed) {
    setTimeout(draw);
    return;
  }
  const done = () => {
    for (const type of RELEASES) window.removeEventListener(type, done);
    setTimeout(draw);
  };
  for (const type of RELEASES) window.addEventListener(type, done);
}

/**
 * How a value is written in the address. A choice from a list that changes goes by its `data-name`,
 * so an old link still means the same choice.
 */
function urlText(id: string, n: number): string {
  const input = document.getElementById(id);
  const option = input instanceof HTMLSelectElement ? [...input.options].find((o) => o.value === String(n)) : undefined;
  return option?.dataset.name ?? String(n);
}

/** The number behind such a name. Anything else is returned as it is. */
const fromUrl = (input: Control, raw: string): string =>
  (input instanceof HTMLSelectElement ? [...input.options].find((o) => o.dataset.name === raw)?.value : undefined) ?? raw;

/** The state as it appears in the page address. */
export const numbersQuery = <K extends string>(state: Record<K, number>, fields: NumberField<K>[]): string =>
  new URLSearchParams(fields.map((f) => [f.param, urlText(f.id, state[f.key])])).toString();

/**
 * Makes links inside `box` take the numbers along when someone follows them. In the page they stay plain,
 * so search engines see one address for each page.
 */
export function carryNumbers<K extends string>(box: HTMLElement, state: Record<K, number>, fields: NumberField<K>[]): void {
  for (const type of ['pointerdown', 'click', 'contextmenu']) {
    box.addEventListener(type, (e) => {
      const link = (e.target as Element).closest('a');
      if (link) link.search = numbersQuery(state, fields);
    });
  }
}

/**
 * Reads the address once, then calls `render` after every change. Returns a function to call when the
 * state was changed elsewhere, such as by an example button.
 */
export function bindNumberInputs<K extends string>(state: Record<K, number>, fields: NumberField<K>[], path: string, copyId: string, render: () => void): () => void {
  const shareUrl = () => `${window.location.origin}${path}?${numbersQuery(state, fields)}`;
  const params = new URLSearchParams(window.location.search);
  const start = { ...state };
  const changed = (draw = render) => {
    window.history.replaceState({}, '', shareUrl());
    draw();
  };
  for (const f of fields) {
    const input = document.getElementById(f.id) as Control;
    state[f.key] = parse(input, fromUrl(input, params.get(f.param) ?? '')) ?? state[f.key];
    write(input, state[f.key]);
    const apply = (n: number, draw?: () => void) => {
      if (n === state[f.key]) return;
      state[f.key] = n;
      changed(draw);
    };
    // The box itself is tidied on blur, not while typing.
    input.addEventListener('input', () => {
      const n = parse(input, read(input));
      // Half-typed numbers can be too small, so they wait. One above the maximum is priced at the maximum.
      if (n !== undefined && (n === Number(read(input)) || (input instanceof HTMLInputElement && n === Number(input.max)))) apply(n);
    });
    input.addEventListener('change', () => {
      apply(parse(input, read(input)) ?? state[f.key], () => afterPress(render));
      write(input, state[f.key]);
    });
  }

  // Back and Forward between parts of this page show an older address: the numbers on screen win.
  window.addEventListener('popstate', () => {
    const address = new URLSearchParams(window.location.search);
    if (fields.some((f) => (address.get(f.param) ?? urlText(f.id, start[f.key])) !== urlText(f.id, state[f.key]))) window.history.replaceState({}, '', `${shareUrl()}${window.location.hash}`);
  });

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
  return () => {
    for (const f of fields) write(document.getElementById(f.id) as Control, state[f.key]);
    changed();
  };
}

let announceTimer: number | undefined;
/** Screen readers get one short line once the user pauses, not a full table on every keystroke. */
export function announce(id: string, text: string): void {
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => { document.getElementById(id)!.textContent = text; }, 700);
}
