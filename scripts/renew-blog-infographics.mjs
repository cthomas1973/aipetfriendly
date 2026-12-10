import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { INFOGRAPHIC_VERSION, infographicContentHash, renderEditorialInfographic } from '../api/cron/_blog-infographic.js';
import { selectEditorialTheme } from '../api/cron/_blog-infographic-editorial.js';
import { reviewHtml } from './serve-infographic-review.mjs';

const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
async function exists(file) {
  try { await access(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
async function immutable(file, bytes) {
  if (await exists(file)) {
    if (hash(await readFile(file)) !== hash(bytes)) throw new Error(`El original local cambio; usa otra carpeta de salida: ${file}`);
  } else await writeFile(file, bytes, { flag: 'wx' });
}
async function downloadImage(url, file) {
  if (await exists(file)) return;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !['apejkczbthvbxoksmlye.supabase.co', 'www.aipetfriendly.ar', 'aipetfriendly.ar'].includes(parsed.hostname)) throw new Error('Origen de imagen no autorizado para descarga local');
  const response = await fetch(url, { signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!response.ok) throw new Error(`Descarga de imagen: HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > 20 * 1024 * 1024) throw new Error('Imagen demasiado grande');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 20 * 1024 * 1024) throw new Error('Imagen demasiado grande');
    chunks.push(chunk);
  }
  const image = Buffer.concat(chunks);
  await sharp(image).metadata();
  await immutable(file, image);
}
export async function renewBatch({ snapshot, retained, out, batchSize = 2 }) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 2) throw new Error('El lote debe contener uno o dos articulos');
  const sourceBytes = await readFile(snapshot);
  const rows = JSON.parse(sourceBytes).rows;
  if (!Array.isArray(rows) || rows.some((r) => r.status !== 'draft')) throw new Error('La instantanea debe contener solo borradores');
  await mkdir(out, { recursive: true });
  await immutable(path.join(out, 'drafts-original.json'), sourceBytes);
  const retainedBytes = retained ? await readFile(retained) : null;
  if (retainedBytes) await immutable(path.join(out, 'retained-original.json'), retainedBytes);
  const retainedRows = retainedBytes ? JSON.parse(retainedBytes).rows.filter((r) => r.stage === 'retained') : [];
  const manifestPath = path.join(out, 'inventory.json');
  const previous = await exists(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : { articles: [] };
  const manifest = { renderer: INFOGRAPHIC_VERSION, createdAt: new Date().toISOString(), snapshotHash: hash(sourceBytes),
    articles: [], retained: retainedRows.map((r) => ({ id: r.id, title: r.payload.title, stage: r.stage,
      theme: selectEditorialTheme(r.payload).theme, status: 'pending', warnings: [
        'Corrida retenida: no es un articulo guardado. Se conserva sin reactivar ni modificar su aprobacion.',
        `Bloqueos originales: ${(r.payload.quality?.failed || []).join(', ') || 'consultar payload original'}`,
      ] })) };
  let processed = 0;
  for (const row of rows) {
    if (!/^[a-f0-9-]{36}$/.test(row.id)) throw new Error('ID de borrador invalido');
    const article = { ...row.editorial_metadata, title: row.title, content: row.content };
    const contentHash = infographicContentHash(article);
    const old = previous.articles.find((r) => r.id === row.id && r.contentHash === contentHash);
    const folder = path.join(out, row.id);
    await mkdir(folder, { recursive: true });
    const originalBytes = Buffer.from(JSON.stringify(row, null, 2));
    await immutable(path.join(folder, 'original.json'), originalBytes);
    const item = { id: row.id, title: row.title, theme: selectEditorialTheme(article).theme, contentHash,
      originalHash: hash(originalBytes), original: `${row.id}/original.json`, sources: article.sources,
      oldUrl: article.infographic_url, coverUrl: row.image_url, status: 'pending', warnings: [] };
    const failed = article.quality?.failed || [];
    if (failed.length) item.warnings.push(`El registro original conserva advertencias editoriales: ${failed.join(', ')}. Esta renovacion no las resuelve ni aprueba el articulo.`);
    if (old?.status === 'review' && old.newImage && await exists(path.join(out, old.newImage))) {
      if (hash(await readFile(path.join(out, old.newImage))) !== old.imageHash) throw new Error(`PNG validado alterado: ${row.id}`);
      manifest.articles.push(old);
      continue;
    }
    if (processed >= batchSize) { manifest.articles.push(item); continue; }
    processed++;
    try {
      for (const [url, filename, field] of [[article.infographic_url, 'anterior.png', 'oldImage'], [row.image_url, 'portada.png', 'coverImage']]) {
        if (!url) { item.warnings.push(`Falta ${filename} en el registro original.`); continue; }
        try {
          await downloadImage(url, path.join(folder, filename));
          item[field] = `${row.id}/${filename}`;
        } catch (error) { item.warnings.push(`${filename}: ${error.message}`); }
      }
      const result = await renderEditorialInfographic(article);
      item.warnings.push(...result.plan.warnings);
      const metadata = await sharp(result.png).metadata();
      if (metadata.width !== 1080 || metadata.height !== 2280 || metadata.format !== 'png') throw new Error('Dimensiones o formato inesperados');
      const prefix = `nueva-${contentHash.slice(0, 20)}`;
      await immutable(path.join(folder, prefix + '.png'), result.png);
      const mobile = await sharp(result.png).resize({ width: 390 }).png().toBuffer();
      await immutable(path.join(folder, prefix + '-movil.png'), mobile);
      await immutable(path.join(folder, prefix + '-evidence.json'), Buffer.from(JSON.stringify({
        renderer: INFOGRAPHIC_VERSION, originalHash: item.originalHash, plan: result.plan,
        bounds: result.bounds, dimensions: result.dimensions, mobileBodyPx: result.mobileBodyPx,
      }, null, 2)));
      Object.assign(item, { status: 'review', newImage: `${row.id}/${prefix}.png`,
        mobileImage: `${row.id}/${prefix}-movil.png`, evidence: `${row.id}/${prefix}-evidence.json`,
        composition: result.plan.composition, imageHash: hash(result.png), mobileBodyPx: result.mobileBodyPx });
    } catch (error) {
      item.status = 'error';
      item.warnings.push(error.message);
    }
    manifest.articles.push(item);
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  await writeFile(path.join(out, 'index.html'), reviewHtml(manifest));
  const summary = { processed, total: rows.length, review: manifest.articles.filter((r) => r.status === 'review').length,
    pending: manifest.articles.filter((r) => r.status === 'pending').length, errors: manifest.articles.filter((r) => r.status === 'error').length,
    retained: retainedRows.length };
  console.log(JSON.stringify(summary));
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const snapshot = option('--snapshot');
  const out = option('--out');
  if (!snapshot || !out) throw new Error('Uso: node scripts\\renew-blog-infographics.mjs --snapshot <JSON> --retained <JSON> --out <carpeta> [--batch-size 2]');
  await renewBatch({ snapshot: path.resolve(snapshot), retained: option('--retained'), out: path.resolve(out), batchSize: Number(option('--batch-size') || 2) });
}
