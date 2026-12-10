import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';

let cachedFont;
function loadFont() {
  if (!cachedFont) {
    const data = readFileSync(new URL('./assets/fonts/Baloo2-Bold.ttf', import.meta.url));
    cachedFont = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  }
  return cachedFont;
}

// Las curvas usan una fuente empaquetada; el runtime no necesita fuentes del sistema.
export function layoutText(text, { size = 32, maxWidth = 900, maxHeight = 120, minSize = 23, maxLines = 3 } = {}) {
  const font = loadFont();
  const value = String(text).normalize('NFC');
  if (!value.trim() || value.includes('\uFFFD')) throw new Error('Texto vacio o con caracteres de sustitucion');
  for (const character of value) {
    if (!/\s/u.test(character) && (!font.hasChar(character) || font.charToGlyphIndex(character) === 0)) {
      throw new Error(`La fuente empaquetada no contiene el caracter U+${character.codePointAt(0).toString(16).toUpperCase()}`);
    }
  }
  const measure = (line, fontSize) => {
    const path = font.getPath(line, 0, 0, fontSize);
    const bounds = path.getBoundingBox();
    return { path, bounds, width: bounds.x2 - bounds.x1 + fontSize * 0.035 };
  };
  for (let fontSize = size; fontSize >= Math.min(size, minSize); fontSize--) {
    const wrapped = [];
    for (const word of value.trim().split(/\s+/u)) {
      const last = wrapped.length - 1;
      const candidate = last >= 0 ? `${wrapped[last]} ${word}` : word;
      if (last >= 0 && measure(candidate, fontSize).width <= maxWidth) wrapped[last] = candidate;
      else wrapped.push(word);
    }
    const measured = wrapped.map((line) => measure(line, fontSize));
    const leading = fontSize + 6;
    const stroke = fontSize * 0.035;
    const top = Math.min(...measured.map(({ bounds }, index) => bounds.y1 + index * leading)) - stroke / 2;
    const bottom = Math.max(...measured.map(({ bounds }, index) => bounds.y2 + index * leading)) + stroke / 2;
    if (wrapped.length <= maxLines && bottom - top <= maxHeight && measured.every((line) => line.width <= maxWidth)) {
      return { size: fontSize, lines: wrapped, measured, leading, top, bottom };
    }
  }
  throw new Error('Texto demasiado extenso para el espacio visual: acortalo antes de generar');
}
