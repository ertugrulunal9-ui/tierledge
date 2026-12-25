declare module 'opentype.js' {
  export interface Font {
    charToGlyphIndex(char: string): number;
    getAdvanceWidth(text: string, size: number): number;
    getPath(text: string, x: number, y: number, size: number): { toPathData(decimals: number): string };
  }
  const opentype: { parse(data: ArrayBuffer): Font };
  export default opentype;
}
