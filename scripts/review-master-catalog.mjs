import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { loadMasterCatalog } from '../visual-engine/master-catalog.mjs';
import { layoutText } from '../visual-engine/typography.mjs';
import { sha256 } from '../visual-engine/catalog.mjs';
import { masterReviewHtml } from './master-review-page.mjs';

async function immutable(file, bytes) {
  try { await writeFile(file, bytes, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (sha256(await readFile(file)) !== sha256(bytes)) throw new Error(`El archivo ya existe con otro contenido: ${file}. Elegi otra carpeta.`);
  }
}
function label(value, x, y, size, width, maxLines = 2) {
  const result = layoutText(value, { size, minSize: size, maxWidth: width, maxHeight: 150, maxLines });
  return result.measured.map(({ path, bounds }, i) => `<path transform="translate(${x - bounds.x1} ${y + i * result.leading})" d="${path.toPathData(2)}" fill="#144D40"/>`).join('');
}
export async function reviewMasterCatalog(out) {
  const catalog = await loadMasterCatalog();
  await mkdir(out, { recursive: true });
  for (const source of catalog.sources) await immutable(path.join(out, path.basename(source.file)), await readFile(new URL('../visual-engine/master-catalog/' + source.file, import.meta.url)));
  const derivatives = [];
  for (const current of catalog.resources.filter((r) => r.source)) {
    for (const resource of [current, ...current.previousVersions]) {
      const original = await readFile(new URL('../visual-engine/master-catalog/' + resource.source.file, import.meta.url));
      const bytes = await sharp(original).extract(resource.crop).png().toBuffer();
      const file = `${resource.id}-${resource.version}-${resource.fingerprint.slice(0, 16)}.png`;
      await immutable(path.join(out, file), bytes);
      derivatives.push({ ...resource, previewFile: file, originalFile: path.basename(resource.source.file) });
    }
  }
  const canelo = catalog.resources.filter((r) => r.familyId === 'char-dog-canelo');
  const imageLayers = [];
  let headings = label('Canelo · revisión individual', 42, 60, 39, 1140)
    + label('Adulto de referencia sin regenerar · cada versión tiene su propia decisión', 42, 102, 24, 1140);
  for (let i = 0; i < canelo.length; i++) {
    const resource = canelo[i];
    const derivative = derivatives.find((r) => r.id === resource.id && r.version === resource.version);
    const fitted = await sharp(path.join(out, derivative.previewFile)).resize({ width: 360, height: 480, fit: 'contain', background: '#FAF7EF', withoutEnlargement: true }).png().toBuffer();
    imageLayers.push({ input: fitted, left: 24 + i * 400, top: 180 });
    const labels = { approved: 'Aprobado visualmente', pending: 'Pendiente de revisión', adjustments: 'Requiere ajustes', rejected: 'Rechazado' };
    headings += label(resource.name, 32 + i * 400, 151, 28, 365)
      + label(resource.id + ' · v' + resource.version, 32 + i * 400, 696, 17, 365)
      + label(labels[resource.approval.visual], 32 + i * 400, 733, 23, 365);
  }
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780">${headings}</svg>`);
  const comparison = await sharp({ create: { width: 1200, height: 780, channels: 3, background: '#FAF7EF' } }).composite([...imageLayers, { input: overlay, left: 0, top: 0 }]).png().toBuffer();
  const comparisonFile = `comparacion-canelo-${sha256(comparison).slice(0, 16)}.png`;
  await immutable(path.join(out, comparisonFile), comparison);
  await immutable(path.join(out, comparisonFile.replace('.png', '-390.png')), await sharp(comparison).resize({ width: 390 }).png().toBuffer());
  await writeFile(path.join(out, 'inventory.json'), JSON.stringify({ ...catalog, reviewDerivatives: derivatives }, null, 2));
  await writeFile(path.join(out, 'index.html'), masterReviewHtml(catalog));
  console.log(JSON.stringify({ out, comparisonFile, families: catalog.inventory.families.length, resources: catalog.resources.length,
    generated: catalog.resources.filter((r) => r.source).length,
    visualApproved: catalog.resources.filter((r) => r.source && r.approval.visual === 'approved').length,
    approvedForUse: catalog.approvedResources.length, mode: 'Consulta; usar servidor local para decisiones persistentes' }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('Uso: node scripts\\review-master-catalog.mjs <carpeta de salida>');
  await reviewMasterCatalog(path.resolve(process.argv[2]));
}
