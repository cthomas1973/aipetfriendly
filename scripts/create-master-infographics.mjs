import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { loadOfficialLogo } from '../api/cron/_blog-infographic.js';
import { sha256 } from '../visual-engine/catalog.mjs';
import { registerInfographicProposal } from '../visual-engine/infographic-library.mjs';
import { renderMasterComposition } from '../visual-engine/master-render.mjs';
import { layoutText } from '../visual-engine/typography.mjs';
import { prepareInfographicArtDirection } from '../visual-engine/art-direction.mjs';
import { articles } from '../visual-engine/infographic-batch.mjs';
export { articles } from '../visual-engine/infographic-batch.mjs';

const VERSION = '1.0.1';
const RESOURCE_VERSION = '1.0.0';
const DOG = 'char-dog-canelo-adult-looking-up';
const WALKING = 'char-dog-canelo-adult-walking';
const RESTING = 'char-dog-canelo-adult-resting';
const PERSON = 'char-human-trainer-young-adult';
const HOME = 'scene-living-room-default';
const OFFICE = 'scene-office-default';
const CLICKER = 'obj-clicker-default';
const TREAT = 'obj-treats-default';

function paths(text, x, y, width, size, maxLines, color = '#144D40') {
  const result = layoutText(text, { size, minSize: size, maxWidth: width, maxHeight: size * maxLines * 1.3, maxLines });
  return result.measured.map(({ path: glyph, bounds }, index) =>
    `<path fill="${color}" transform="translate(${x - bounds.x1} ${y - result.top + index * result.leading})" d="${glyph.toPathData(2)}"/>`).join('');
}

async function hero(item, width, height) {
  const square = await renderMasterComposition({ width, height: width,
    assets: [{ id: item.scene, version: RESOURCE_VERSION, left: 0, top: 0, width, height: width }] });
  const background = await sharp(square.bytes).extract({ left: 0, top: 0, width, height }).png().toBuffer();
  const scale = width / 900;
  const p = (n) => Math.round(n * scale);
  const dog = item.dog || DOG;
  const dogBox = dog === DOG
    ? { left: p(125), top: height - p(430), width: p(320), height: p(405) }
    : { left: p(55), top: height - p(315), width: p(410), height: p(290) };
  const assets = [
    { id: dog, version: RESOURCE_VERSION, ...dogBox },
    { id: PERSON, version: RESOURCE_VERSION, left: p(430), top: height - p(510), width: p(400), height: p(490) },
  ];
  if (item.object) assets.push({ id: item.object, version: RESOURCE_VERSION, left: p(730), top: p(28), width: p(130), height: p(130) });
  const overlay = await renderMasterComposition({ width, height, assets });
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${p(28)}" fill="white"/></svg>`);
  const badge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${item.object ? `<circle cx="${p(795)}" cy="${p(93)}" r="${p(69)}" fill="#FAF7EF" stroke="#CDE5D5" stroke-width="${p(3)}"/>` : ''}</svg>`);
  return sharp(background).composite([{ input: badge }, { input: overlay.bytes }, { input: mask, blend: 'dest-in' }]).png().toBuffer();
}

export async function render(item, format, logo) {
  const vertical = format === 'vertical';
  const width = vertical ? 1080 : 1600;
  const height = vertical ? 1920 : 1000;
  const scene = vertical ? { left: 65, top: 360, width: 950, height: 680 } : { left: 865, top: 125, width: 665, height: 485 };
  const scenePng = await hero(item, scene.width, scene.height);
  let art = `<rect width="${width}" height="${height}" fill="#FAF7EF"/><rect x="0" y="0" width="${width}" height="18" fill="#EDBC59"/>`;
  art += paths('GUÍA PRÁCTICA', 70, 65, 660, vertical ? 42 : 38, 1, '#2E7D32');
  art += paths(item.title, 70, vertical ? 155 : 165, vertical ? 940 : 730, vertical ? 76 : 72, 2);
  art += paths(item.subtitle, 70, vertical ? 275 : 345, vertical ? 930 : 710, vertical ? 42 : 38, 2, '#50665E');
  if (vertical) {
    item.steps.forEach(([heading, detail], i) => {
      const y = 1105 + i * 225;
      art += `<rect x="65" y="${y}" width="950" height="195" rx="26" fill="#FFFFFF" stroke="#CDE5D5" stroke-width="3"/><circle cx="128" cy="${y + 60}" r="34" fill="#EDBC59"/>`;
      art += paths(String(i + 1), 117, y + 38, 30, 40, 1);
      art += paths(heading, 190, y + 28, 770, 54, 1);
      art += paths(detail, 190, y + 100, 770, 43, 2, '#50665E');
    });
  } else {
    item.steps.forEach(([heading, detail], i) => {
      const x = 70 + i * 510;
      art += `<rect x="${x}" y="665" width="480" height="240" rx="25" fill="#FFFFFF" stroke="#CDE5D5" stroke-width="3"/><circle cx="${x + 48}" cy="714" r="29" fill="#EDBC59"/>`;
      art += paths(String(i + 1), x + 39, 696, 25, 34, 1);
      art += paths(heading, x + 90, 695, 365, 52, 1);
      art += paths(detail, x + 30, 765, 420, 54, 2, '#50665E');
    });
  }
  const footerY = vertical ? 1825 : 940;
  art += `<line x1="70" y1="${footerY - 18}" x2="${width - 70}" y2="${footerY - 18}" stroke="#CDE5D5" stroke-width="3"/>`;
  art += paths('AiPetFriendly', vertical ? 170 : 135, footerY + 8, 320, vertical ? 38 : 32, 1, '#2E7D32');
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${art}</svg>`);
  const logoImage = await sharp(logo).resize({ width: vertical ? 210 : 160, height: vertical ? 75 : 45, fit: 'inside' }).png().toBuffer();
  return sharp(overlay).composite([{ input: scenePng, left: scene.left, top: scene.top },
    { input: logoImage, left: 70, top: footerY }]).png().toBuffer();
}

export async function createInfographics(snapshotDirectory, outputDirectory) {
  for (const item of articles) prepareInfographicArtDirection(item.artDirection);
  const inventory = JSON.parse(await readFile(path.join(snapshotDirectory, 'inventory.json'), 'utf8'));
  const logo = await loadOfficialLogo();
  await mkdir(outputDirectory, { recursive: true });
  for (const item of articles) {
    const source = inventory.articles.find((entry) => entry.id === item.articleId && entry.title === item.name);
    if (!source) throw new Error(`No se encontró el artículo local ${item.articleId}`);
    const original = JSON.parse(await readFile(path.join(snapshotDirectory, source.original), 'utf8'));
    if (original.id !== item.articleId || original.title !== item.name || original.status !== 'draft') {
      throw new Error(`El artículo local no coincide o no es borrador: ${item.articleId}`);
    }
    const files = {};
    for (const format of ['horizontal', 'vertical']) {
      const file = path.join(outputDirectory, `${item.id}-${VERSION}-${format}.png`);
      try { await stat(file); throw new Error(`La salida ya existe: ${file}`); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      await writeFile(file, await render(item, format, logo), { flag: 'wx' });
      files[format] = file;
    }
    const resources = [item.scene, item.dog || DOG, PERSON, ...(item.object ? [item.object] : [])]
      .map((id) => ({ id, version: RESOURCE_VERSION, role: id === item.scene ? 'escenario' : id === PERSON ? 'cuidadora' : id === item.object ? 'objeto' : 'Canelo adulto' }));
    const record = await registerInfographicProposal({
      id: item.id, version: VERSION, name: item.name, formats: files, resources, artDirection: item.artDirection,
      origin: { type: 'blog-article', articleId: item.articleId, articleTitle: item.name,
        contentSha256: sha256(original.content), snapshot: 'Borrador editorial local' },
    });
    console.log(`${record.id}@${record.version}: horizontal y vertical registrados para ${item.articleId}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!process.argv[2] || !process.argv[3]) throw new Error('Uso: node scripts\\create-master-infographics.mjs <instantanea> <salida>');
  await createInfographics(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
}
