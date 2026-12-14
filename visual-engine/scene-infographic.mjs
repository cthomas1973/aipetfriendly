import sharp from 'sharp';
import { layoutText } from './typography.mjs';
import { EDITORIAL_PALETTE as color, LOGO_SHA256 } from './brand.mjs';
import { sha256 } from './catalog.mjs';

export async function renderSceneInfographic(item, format, { scenes, logo }) {
  if (item.layout === 'steps-with-scenes') return renderStepScenes(item, format, { scenes, logo });
  if (!['horizontal', 'vertical'].includes(format) || !scenes?.length || sha256(logo) !== LOGO_SHA256) {
    throw new Error('Faltan escenas completas, formato o logo oficial');
  }
  const vertical = format === 'vertical';
  const width = vertical ? 1080 : 1800;
  const height = vertical ? 1920 : 1200;
  const comparison = !vertical && scenes.length === 2;
  if (scenes.length !== (comparison ? 2 : 1)) throw new Error('Cantidad de escenas incompatible con el encuadre');
  let drawing = '';
  const textBlocks = [];
  function text(value, x, y, maxWidth, size, maxLines = 1, fill = color.ink, role = 'body', bottomLimit) {
    const layout = layoutText(value, { size, minSize: size, maxWidth, maxHeight: size * maxLines * 1.3, maxLines });
    if (bottomLimit !== undefined) y = Math.min(y, bottomLimit - (layout.bottom - layout.top));
    const bottom = y + layout.bottom - layout.top;
    if (x < 0 || y < 0 || x + maxWidth > width || bottom > height) throw new Error('Texto fuera del lienzo');
    textBlocks.push({ text: value, role, x, y, width: maxWidth, bottom, size, mobilePxAt390: size * 390 / width });
    drawing += layout.measured.map(({ path: glyph, bounds }, index) =>
      `<path fill="${fill}" transform="translate(${x - bounds.x1} ${y - layout.top + index * layout.leading})" d="${glyph.toPathData(2)}"/>`).join('');
  }
  const imageBoxes = vertical ? [{ left: 60, top: 0, width: 960, height: 1440 }]
    : comparison ? [{ left: 65, top: 400, width: 810, height: 400 }, { left: 925, top: 400, width: 810, height: 400 }]
      : [{ left: item.id.includes('marcador') || item.id.includes('positivo') ? 60 : 920, top: 55, width: 820, height: 740 }];
  const layers = [];
  for (const [index, bytes] of scenes.entries()) {
    const box = imageBoxes[index];
    const metadata = await sharp(bytes).metadata();
    if (metadata.format !== 'png') throw new Error('La escena debe ser PNG');
    const input = await sharp(bytes).resize({ width: box.width, height: box.height, fit: 'contain', background: color.paper }).png().toBuffer();
    layers.push({ input, left: box.left, top: box.top });
  }
  const titleX = vertical ? 75 : comparison ? 65 : imageBoxes[0].left === 60 ? 950 : 65;
  const titleWidth = vertical ? 930 : comparison ? 1670 : 785;
  text('GUÍA PRÁCTICA', titleX, vertical ? 45 : 35, titleWidth, vertical ? 34 : 40, 1, color.green, 'label');
  text(item.title, titleX, vertical ? 110 : 125, titleWidth, vertical ? 80 : 100, comparison ? 1 : 2, color.ink, 'title');
  text(item.subtitle, titleX, vertical ? 300 : comparison ? 245 : 410, titleWidth, vertical ? 44 : 66, comparison ? 1 : 2, color.gray, 'subtitle');
  if (comparison) {
    text('Empezá cerca', 95, 335, 730, 65);
    text('Sumá un paso', 955, 335, 730, 65);
    drawing += `<path d="M870 600h50m-20-20 20 20-20 20" fill="none" stroke="${color.green}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  for (const [index, [heading, detail]] of item.steps.entries()) {
    const x = vertical ? 65 : 60 + index * 570;
    const y = vertical ? 1450 + index * 135 : 830;
    const w = vertical ? 950 : 540;
    const h = vertical ? 118 : 275;
    drawing += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="${color.white}" stroke="${color.mint}" stroke-width="3"/>`;
    drawing += `<circle cx="${x + (vertical ? 48 : 490)}" cy="${y + (vertical ? 58 : 2)}" r="${vertical ? 28 : 30}" fill="${color.gold}"/>`;
    text(String(index + 1), x + (vertical ? 37 : 479), y + (vertical ? 38 : -19), 35, 44, 1, color.ink, 'number');
    text(heading, x + (vertical ? 95 : 30), y + (vertical ? 17 : 38), vertical ? 820 : 480, vertical ? 50 : 66,
      vertical ? 1 : 2, color.ink, 'heading', y + (vertical ? 70 : 130));
    text(detail, x + (vertical ? 95 : 20), y + (vertical ? 76 : 135), vertical ? 820 : 500, vertical ? 40 : 65, vertical ? 1 : 2, color.gray);
  }
  const footer = vertical ? 1855 : 1135;
  drawing += `<line x1="65" y1="${footer - 14}" x2="${width - 65}" y2="${footer - 14}" stroke="${color.mint}" stroke-width="3"/>`;
  const logoImage = await sharp(logo).resize({ width: vertical ? 280 : 320, height: vertical ? 48 : 55, fit: 'inside' }).png().toBuffer();
  text('Aprendemos juntos', vertical ? 540 : 1250, footer + 8, vertical ? 470 : 480, vertical ? 34 : 38, 1, color.green, 'footer');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${drawing}</svg>`;
  const bytes = await sharp({ create: { width, height, channels: 3, background: color.paper } })
    .composite([...layers, { input: Buffer.from(svg) }, { input: logoImage, left: 65, top: footer }]).png().toBuffer();
  return { bytes, width, height, evidence: { renderer: 'integrated-scenes-v1', textBlocks, imageBoxes,
    minBodyPxAt390: Math.min(...textBlocks.filter((block) => ['body', 'heading'].includes(block.role)).map((block) => block.mobilePxAt390)),
    imageTreatment: 'contain: escenas completas, sin recortes ni deformacion; vertical con encuadre propio' } };
}

// Diseño de «un paso por escena»: cada paso del resumen va con su propia escena completa (sin recortes ni deformación).
// La cantidad de pasos y escenas la define el artículo (3 a 4); horizontal en columnas, vertical en filas.
async function renderStepScenes(item, format, { scenes, logo }) {
  const count = item.steps?.length;
  if (!['horizontal', 'vertical'].includes(format) || !Number.isInteger(count) || count < 3 || count > 4
    || scenes?.length !== count || sha256(logo) !== LOGO_SHA256) {
    throw new Error('Faltan escenas completas (una por paso), formato o logo oficial');
  }
  const vertical = format === 'vertical';
  const width = vertical ? 1080 : 1800;
  const height = vertical ? 1920 : 1200;
  let drawing = '';
  const textBlocks = [];
  function text(value, x, y, maxWidth, size, maxLines = 1, fill = color.ink, role = 'body', bottomLimit) {
    const layout = layoutText(value, { size, minSize: size, maxWidth, maxHeight: size * maxLines * 1.3, maxLines });
    if (bottomLimit !== undefined) y = Math.min(y, bottomLimit - (layout.bottom - layout.top));
    const bottom = y + layout.bottom - layout.top;
    if (x < 0 || y < 0 || x + maxWidth > width || bottom > height) throw new Error('Texto fuera del lienzo');
    textBlocks.push({ text: value, role, x, y, width: maxWidth, bottom, size, mobilePxAt390: size * 390 / width });
    drawing += layout.measured.map(({ path: glyph, bounds }, index) =>
      `<path fill="${fill}" transform="translate(${x - bounds.x1} ${y - layout.top + index * layout.leading})" d="${glyph.toPathData(2)}"/>`).join('');
  }
  const gap = 30;
  const columnWidth = Math.floor((width - 120 - gap * (count - 1)) / count);
  const rowHeight = vertical ? Math.floor((1810 - 370) / count) : 0;
  const imageBoxes = scenes.map((_, index) => vertical
    ? { left: 60, top: 370 + index * rowHeight, width: 320, height: rowHeight - 20 }
    : { left: 60 + index * (columnWidth + gap), top: 300, width: columnWidth, height: Math.floor(columnWidth * 2 / 3) });
  const layers = [];
  for (const [index, bytes] of scenes.entries()) {
    const box = imageBoxes[index];
    const metadata = await sharp(bytes).metadata();
    if (metadata.format !== 'png') throw new Error('La escena debe ser PNG');
    const input = await sharp(bytes).resize({ width: box.width, height: box.height, fit: 'contain', background: color.paper }).png().toBuffer();
    layers.push({ input, left: box.left, top: box.top });
  }
  text('GUÍA PRÁCTICA', vertical ? 75 : 65, vertical ? 45 : 35, vertical ? 930 : 1670, vertical ? 34 : 40, 1, color.green, 'label');
  text(item.title, vertical ? 75 : 65, vertical ? 110 : 100, vertical ? 930 : 1670, vertical ? 80 : 90, vertical ? 2 : 1, color.ink, 'title');
  text(item.subtitle, vertical ? 75 : 65, vertical ? 300 : 215, vertical ? 930 : 1670, vertical ? 44 : 56, 1, color.gray, 'subtitle');
  for (const [index, [heading, detail]] of item.steps.entries()) {
    const box = imageBoxes[index];
    if (vertical) {
      const x = 400;
      const w = width - 60 - x;
      drawing += `<rect x="${x}" y="${box.top}" width="${w}" height="${box.height}" rx="24" fill="${color.white}" stroke="${color.mint}" stroke-width="3"/>`;
      drawing += `<circle cx="${x + 48}" cy="${box.top + 58}" r="28" fill="${color.gold}"/>`;
      text(String(index + 1), x + 37, box.top + 38, 35, 44, 1, color.ink, 'number');
      text(heading, x + 95, box.top + 24, w - 115, 60, 2, color.ink, 'heading');
      text(detail, x + 30, box.top + 215, w - 60, 52, 3, color.gray);
    } else {
      const top = box.top + box.height + 30;
      const h = 1090 - top;
      drawing += `<rect x="${box.left}" y="${top}" width="${columnWidth}" height="${h}" rx="24" fill="${color.white}" stroke="${color.mint}" stroke-width="3"/>`;
      drawing += `<circle cx="${box.left + 50}" cy="${top + 58}" r="30" fill="${color.gold}"/>`;
      text(String(index + 1), box.left + 39, top + 37, 35, 44, 1, color.ink, 'number');
      text(heading, box.left + 100, top + 22, columnWidth - 120, 66, 2, color.ink, 'heading');
      text(detail, box.left + 30, top + 175, columnWidth - 60, 65, 2, color.gray);
    }
  }
  const footer = vertical ? 1855 : 1135;
  drawing += `<line x1="65" y1="${footer - 14}" x2="${width - 65}" y2="${footer - 14}" stroke="${color.mint}" stroke-width="3"/>`;
  const logoImage = await sharp(logo).resize({ width: vertical ? 280 : 320, height: vertical ? 48 : 55, fit: 'inside' }).png().toBuffer();
  text(item.footer || 'Aprendemos juntos', vertical ? 540 : 1250, footer + 8, vertical ? 470 : 480, vertical ? 34 : 38, 1, color.green, 'footer');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${drawing}</svg>`;
  const bytes = await sharp({ create: { width, height, channels: 3, background: color.paper } })
    .composite([...layers, { input: Buffer.from(svg) }, { input: logoImage, left: 65, top: footer }]).png().toBuffer();
  return { bytes, width, height, evidence: { renderer: 'integrated-scenes-steps-v1', textBlocks, imageBoxes,
    minBodyPxAt390: Math.min(...textBlocks.filter((block) => ['body', 'heading'].includes(block.role)).map((block) => block.mobilePxAt390)),
    imageTreatment: 'contain: una escena completa por paso, sin recortes ni deformacion; vertical con encuadre propio' } };
}