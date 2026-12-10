import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { generateVisual, ENGINE_VERSION } from '../visual-engine/index.mjs';
import { blogVisualRequest } from '../visual-engine/adapters/blog.mjs';
import { loadCatalog, namespaceSvg, sha256 } from '../visual-engine/catalog.mjs';
import { layoutText } from '../visual-engine/typography.mjs';
import { analyzeEditorialInfographic } from '../api/cron/_blog-infographic-editorial.js';
import { reviewHtml } from './serve-infographic-review.mjs';

const TITLE = 'Cómo entrenar a tu perro: claves para una convivencia armoniosa';
function withCharacters(request) {
  const identities = { dog: ['aipf.character.canelo', 'seated', 'attentive'],
    rest: ['aipf.character.canelo', 'lying', 'relaxed'], person: ['aipf.character.vera', 'kneeling', 'encouraging'] };
  return { ...request, preferredAssets: ['aipf.object.training-pouch', 'aipf.object.training-ball', 'aipf.object.training-notebook'],
    resources: request.resources.map((need) => {
      const identity = identities[need.role];
      return identity ? { ...need, character: { id: identity[0], version: '1.0.0', pose: identity[1], expression: identity[2], perspective: 'three-quarter' } } : need;
    }) };
}
async function characterSheet(out, resources) {
  const catalog = await loadCatalog();
  const label = (value, x, y, width, size, maxLines = 1) => {
    const result = layoutText(value, { size, minSize: size, maxWidth: width, maxHeight: 140, maxLines });
    return result.measured.map(({ path, bounds }, i) => `<path transform="translate(${x - bounds.x1} ${y + i * result.leading})" d="${path.toPathData(2)}" fill="#144D40"/>`).join('');
  };
  const placements = [
    ['aipf.dog.canelo.seated', 50, 165, 410, 342, 'Sentado · atento'],
    ['aipf.dog.canelo.standing', 500, 165, 410, 342, 'Parado · atento'],
    ['aipf.dog.canelo.resting', 950, 165, 410, 342, 'Descansando · relajado'],
    ['aipf.person.vera.kneeling', 60, 640, 280, 340, 'Vera · entrenadora'],
    ['aipf.object.training-pouch', 490, 695, 180, 210, 'Recompensas'],
    ['aipf.object.training-ball', 825, 730, 180, 160, 'Juego'],
    ['aipf.object.training-notebook', 1150, 670, 240, 270, 'Rutinas'],
  ];
  let artwork = label('Canelo · propuesta de personaje maestro', 50, 72, 1330, 48)
    + label('Misma identidad, tres poses. Original SVG · versión 1.0.0 · pendiente de aprobación.', 50, 122, 1330, 27);
  for (const [id, x, y, width, height, title] of placements) {
    const resource = catalog.resources.find((r) => r.id === id);
    if (!resource || !resources.some((r) => r.id === id)) throw new Error(`Falta recurso para la lamina: ${id}`);
    const scale = Math.min(width / resource.dimensions.width, height / resource.dimensions.height);
    artwork += `<g transform="translate(${x + (width - resource.dimensions.width * scale) / 2} ${y + (height - resource.dimensions.height * scale) / 2}) scale(${scale})">${namespaceSvg(resource.svg, 'sheet-' + id.replace(/\./g, '-'))}</g>`;
    artwork += label(title, x + 12, y < 600 ? 555 : 1020, width, 27);
  }
  artwork += label('Orejas castañas · franja marfil · ojos avellana · collar verde y medalla ocre', 50, 604, 1330, 29);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1100" viewBox="0 0 1440 1100"><rect width="1440" height="1100" fill="#FAF7EF"/>${artwork}</svg>`);
  await immutable(path.join(out, 'personajes.svg'), svg);
  await immutable(path.join(out, 'personajes.png'), await sharp(svg).png().toBuffer());
}
async function immutable(file, bytes) {
  try { await writeFile(file, bytes, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (sha256(await readFile(file)) !== sha256(bytes)) throw new Error(`La salida ya existe con otro contenido: ${file}. Usa una carpeta nueva.`);
  }
}
export async function renderDemo({ snapshot, baseline, squareBaseline, out, characters = false }) {
  const source = JSON.parse(await readFile(snapshot, 'utf8'));
  const row = source.rows?.find((r) => r.title === TITLE && r.status === 'draft');
  if (!row) throw new Error('No se encontro el borrador exacto en la instantanea local');
  const article = { ...row.editorial_metadata, title: row.title, content: row.content };
  const before = JSON.stringify(row);
  const initial = blogVisualRequest(article, analyzeEditorialInfographic(article));
  const vertical = characters ? withCharacters(initial) : initial;
  const square = { ...structuredClone(vertical), piece: 'social-post', intro: undefined,
    output: { format: 'png', width: 1080, height: 1080 },
    ideas: [structuredClone(vertical.ideas[1])] };
  if (characters) square.resources.find((r) => r.role === 'dog').character.pose = 'standing';
  await mkdir(out, { recursive: true });
  const original = Buffer.from(JSON.stringify(row, null, 2));
  await immutable(path.join(out, 'original.json'), original);
  const previous = await readFile(baseline);
  if ((await sharp(previous).metadata()).width !== 1080) throw new Error('La referencia anterior no tiene el ancho esperado');
  await immutable(path.join(out, 'anterior.png'), previous);
  if (squareBaseline) {
    const previousSquare = await readFile(squareBaseline);
    const metadata = await sharp(previousSquare).metadata();
    if (metadata.width !== 1080 || metadata.height !== 1080) throw new Error('La referencia cuadrada no tiene las dimensiones esperadas');
    await immutable(path.join(out, 'anterior-square.png'), previousSquare);
  }
  const outputs = [];
  for (const [id, request] of [['vertical', vertical], ['square', square]]) {
    const result = await generateVisual(request, { previewPending: true });
    if (result.status !== 'rendered') throw new Error(`Faltan recursos para ${id}: ${JSON.stringify(result.missing)}`);
    const prefix = `${id}-${result.fingerprint.slice(0, 16)}`;
    await immutable(path.join(out, prefix + '.png'), result.bytes);
    await immutable(path.join(out, prefix + '.svg'), Buffer.from(result.svg));
    const mobile = await sharp(result.bytes).resize({ width: 390 }).png().toBuffer();
    await immutable(path.join(out, prefix + '-movil.png'), mobile);
    const evidence = { engine: ENGINE_VERSION, fingerprint: result.fingerprint, request,
      resources: result.resources, characters: result.characters, composition: result.composition, quality: result.quality };
    await immutable(path.join(out, prefix + '.json'), Buffer.from(JSON.stringify(evidence, null, 2)));
    outputs.push({ id, result, prefix });
  }
  const identity = (r) => r.resources.map(({ id, version, sha256 }) => ({ id, version, sha256 }));
  if (characters) {
    const masters = (result) => result.characters.map(({ id, version }) => ({ id, version }));
    if (JSON.stringify(masters(outputs[0].result)) !== JSON.stringify(masters(outputs[1].result))) throw new Error('Las piezas no conservan la identidad y version de sus personajes');
    const shared = identity(outputs[0].result).filter((r) => r.id !== 'aipf.dog.canelo.seated');
    if (shared.length !== 6 || !shared.every((r) => identity(outputs[1].result).some((other) => JSON.stringify(other) === JSON.stringify(r)))) throw new Error('Los recursos compartidos cambiaron entre piezas');
  } else if (JSON.stringify(identity(outputs[0].result)) !== JSON.stringify(identity(outputs[1].result))) throw new Error('Las piezas no reutilizan exactamente los mismos recursos/versiones');
  if (before !== JSON.stringify(row)) throw new Error('Se modifico el borrador original');
  const resourceDir = path.join(out, 'resources');
  await mkdir(resourceDir, { recursive: true });
  const resources = [];
  const used = [...new Map(outputs.flatMap(({ result }) => result.resources).map((r) => [r.id, r])).values()];
  if (characters) await characterSheet(out, used);
  for (const asset of used) {
    const file = asset.id.replace(/\./g, '-');
    const svg = await readFile(new URL(`../visual-engine/catalog/${asset.file}`, import.meta.url));
    await immutable(path.join(resourceDir, file + '.svg'), svg);
    const png = await sharp(svg).resize({ width: 600 }).png().toBuffer();
    await immutable(path.join(resourceDir, file + '.png'), png);
    const characterDefinition = outputs[0].result.characters.find((c) => c.id === asset.character?.id);
    await immutable(path.join(resourceDir, file + '.json'), Buffer.from(JSON.stringify({ ...asset, ...(characterDefinition ? { characterDefinition } : {}) }, null, 2)));
    resources.push({ id: asset.id, kind: 'resource', title: asset.name, theme: `${asset.id} @ ${asset.version}`,
      composition: `${asset.category} · ${asset.styleId}${asset.character ? ` · ${asset.character.id} @ ${asset.character.version} · ${asset.character.pose} / ${asset.character.expression}` : ''}`,
      contentHash: sha256(JSON.stringify({ svg: asset.sha256, metadata: asset, characterDefinition })), imageHash: sha256(png),
      status: 'review', newImage: `resources/${file}.png`, svg: `resources/${file}.svg`,
      evidence: `resources/${file}.json`, warnings: [`Estado de catálogo: ${asset.status}. Procedencia: ${asset.source.origin}. Licencia: ${asset.source.license}.`] });
  }
  const manifest = { engine: ENGINE_VERSION, snapshotHash: sha256(original), characterSheet: characters ? 'personajes.png' : null,
    articles: outputs.map(({ id, result, prefix }) => ({
      id, title: id === 'vertical' ? TITLE : 'Redes · Una recompensa propia',
      theme: id === 'vertical' ? 'Infografía vertical 1080 × 2280' : 'Publicación cuadrada 1080 × 1080',
      composition: result.composition.version, status: 'review', contentHash: result.fingerprint, imageHash: sha256(result.bytes),
      oldImage: id === 'vertical' ? 'anterior.png' : squareBaseline ? 'anterior-square.png' : null,
      newImage: prefix + '.png', mobileImage: prefix + '-movil.png', evidence: prefix + '.json',
      original: 'original.json', svg: prefix + '.svg', warnings: result.quality.warnings,
      resourceIds: result.resources.map((r) => `${r.id} @ ${r.version} · ${r.sha256}`),
    })), resources, retained: [] };
  await writeFile(path.join(out, 'inventory.json'), JSON.stringify(manifest, null, 2));
  await writeFile(path.join(out, 'index.html'), reviewHtml(manifest));
  console.log(JSON.stringify({ out, pieces: manifest.articles.map(({ id, newImage, mobileImage }) => ({ id, newImage, mobileImage })), resources: resources.map((r) => r.id), status: 'review' }, null, 2));
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const snapshot = option('--snapshot'), baseline = option('--baseline'), out = option('--out'), squareBaseline = option('--square-baseline');
  if (!snapshot || !baseline || !out) throw new Error('Uso: node scripts\\render-visual-engine-demo.mjs --snapshot <JSON> --baseline <PNG> --out <carpeta>');
  await renderDemo({ snapshot: path.resolve(snapshot), baseline: path.resolve(baseline), squareBaseline: squareBaseline ? path.resolve(squareBaseline) : undefined, out: path.resolve(out), characters: args.includes('--characters') });
}
