export type CsvValue = string | number | boolean | null | undefined;

const cell = (v: CsvValue): string => {
  const text = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** One line per row, with the keys of the first row as the header. Empty cells mean the vendor publishes no value. */
export function csvResponse(rows: Record<string, CsvValue>[]): Response {
  const columns = Object.keys(rows[0]);
  const lines = [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((line) => line.map(cell).join(','));
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
