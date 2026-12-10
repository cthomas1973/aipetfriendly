import { describe, it, expect } from 'vitest';
import { readFile, readdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import sharp from 'sharp';
import { generateVisual } from './index.mjs';
import { loadCatalog, namespaceSvg, selectResources, sha256, validateCharacters } from './catalog.mjs';
import { STYLE_ID, LOGO_SHA256, EDITORIAL_PALETTE as C } from './brand.mjs';
import { LEARNING_RESOURCES, composeVisual } from './compose.mjs';
import { renderComposition } from './render.mjs';
import { layoutText } from './typography.mjs';
import { validateComposition, validateRequest } from './quality.mjs';
import { blogVisualRequest } from './adapters/blog.mjs';
import { createReviewServer } from '../scripts/serve-infographic-review.mjs';

const request = () => ({
  schemaVersion: 1, title: 'Cómo aprender juntos con tu perro', topic: 'Educación y convivencia',
  intro: 'Práctica, recompensas y paciencia para aprender juntos.',
  content: 'Prepará un espacio cómodo para practicar. Elegí el juguete que más le guste a tu perro. Incorporá la práctica en su rutina cotidiana. Mantené las sesiones cortas y divertidas. Volvé a intentarlo con paciencia más tarde.',
  ideas: ['Prepará un espacio cómodo para practicar.', 'Elegí el juguete que más le guste a tu perro.',
    'Incorporá la práctica en su rutina cotidiana.', 'Mantené las sesiones cortas y divertidas.', 'Volvé a intentarlo con paciencia más tarde.']
    .map((text, i) => ({ id: `idea-${i}`, heading: ['Una base compartida', 'Una recompensa propia', 'Práctica cotidiana', 'Sesiones agradables', 'Paciencia para aprender'][i], text })),
  species: ['dog'], piece: 'infographic', output: { format: 'png', width: 1080, height: 2280 },
  resources: structuredClone(LEARNING_RESOURCES), styleId: STYLE_ID,
  constraints: { preserveText: true, targetDisplayWidth: 390, minBodyTextPx: 15.8, forbiddenTags: [] },
  footer: { label: 'Resumen visual · Leé el artículo completo.', sourceLabel: 'Fuentes: referencia de prueba' },
});
const square = () => {
  const value = request();
  return { ...value, piece: 'social-post', ideas: [value.ideas[1]], output: { format: 'png', width: 1080, height: 1080 } };
};
const characterRequest = () => {
  const value = request();
  for (const [role, id, pose, expression] of [
    ['dog', 'aipf.character.canelo', 'seated', 'attentive'],
    ['rest', 'aipf.character.canelo', 'lying', 'relaxed'],
    ['person', 'aipf.character.vera', 'kneeling', 'encouraging'],
  ]) value.resources.find((r) => r.role === role).character = { id, version: '1.0.0', pose, expression, perspective: 'three-quarter' };
  value.preferredAssets = ['aipf.object.training-pouch', 'aipf.object.training-ball', 'aipf.object.training-notebook'];
  return value;
};

describe('catalogo independiente con revision obligatoria', () => {
  it('conserva siete originales y siete propuestas, sin IDs ni bytes duplicados', async () => {
    const catalog = await loadCatalog();
    expect(catalog.resources).toHaveLength(14);
    expect(new Set(catalog.resources.map((r) => r.sha256)).size).toBe(14);
    expect(catalog.resources.every((r) => r.status === 'pending' && r.source.license && r.viewBox.length === 4)).toBe(true);
    const directory = new URL('./', import.meta.url);
    for (const filename of (await readdir(directory)).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs'))) {
      expect(await readFile(new URL(filename, directory), 'utf8')).not.toMatch(/from ['"].*(?:api\/cron|supabase|src\/)/);
    }
  });
  it('por defecto informa exactamente lo faltante y no incorpora recursos pendientes', async () => {
    const result = await generateVisual(request());
    expect(result.status).toBe('needs-assets');
    expect(result.missing.map((r) => r.role)).toEqual(LEARNING_RESOURCES.map((r) => r.role));
  });
  it('ni siquiera la vista previa permite archivados, especies incompatibles o etiquetas prohibidas', async () => {
    const catalog = await loadCatalog();
    const archived = { ...catalog, resources: catalog.resources.map((r) => ({ ...r, status: 'archived' })) };
    expect(selectResources(request(), archived, { previewPending: true }).missing).toHaveLength(7);
    expect(selectResources({ ...request(), species: ['cat'] }, catalog, { previewPending: true }).missing.map((r) => r.role)).toEqual(['dog', 'rest']);
    const value = request(); value.constraints.forbiddenTags = ['treats'];
    expect(selectResources(value, catalog, { previewPending: true }).missing.map((r) => r.role)).toEqual(['reward']);
  });
  it('usa coincidencias aprobadas con seleccion deterministica', async () => {
    const catalog = await loadCatalog();
    const approved = { ...catalog, resources: catalog.resources.map((r) => ({ ...r, status: 'approved' })) };
    const result = selectResources(request(), approved);
    expect(result.missing).toHaveLength(0);
    expect(result.selected.get('dog').id).toBe('aipf.dog.attentive');
  });
  it('separa IDs internos en instancias sin romper degradados ni recortes', () => {
    const svg = '<svg><defs><clipPath id="clip"/></defs><path clip-path="url(#clip)"/></svg>';
    expect(namespaceSvg(svg, 'one')).toContain('id="one-clip"');
    expect(namespaceSvg(svg, 'two')).toContain('url(#two-clip)');
  });
});

describe('personajes maestros y variantes propuestas', () => {
  it('mantiene identidades versionadas, poses, expresiones, perspectiva y accesorios', async () => {
    const catalog = await loadCatalog();
    expect(catalog.characters).toHaveLength(2);
    const canelo = catalog.characters.find((c) => c.id === 'aipf.character.canelo');
    expect(canelo.status).toBe('pending');
    expect(canelo.variants).toHaveLength(3);
    const { selected, missing } = selectResources(characterRequest(), catalog, { previewPending: true });
    expect(missing).toHaveLength(0);
    expect(selected.get('dog').character).toMatchObject({ id: canelo.id, version: canelo.version, pose: 'seated' });
    expect(selected.get('rest').character).toMatchObject({ id: canelo.id, version: canelo.version, pose: 'lying', expression: 'relaxed' });
    expect(selected.get('person').character.id).toBe('aipf.character.vera');
    expect(selected.get('dog').allowMirror).toBe(false);
  });
  it('reutiliza exactamente la geometria de la cabeza entre sentado y parado', async () => {
    const catalog = await loadCatalog();
    const head = (id) => catalog.resources.find((r) => r.id === id).svg.match(/<g id="character-head"[\s\S]*?<\/g>/)[0].replace(/\s+/g, '');
    expect(head('aipf.dog.canelo.seated')).toBe(head('aipf.dog.canelo.standing'));
  });
  it.each([
    ['pose', 'running'], ['expression', 'surprised'], ['perspective', 'front'], ['accessories', ['red-harness']], ['version', '2.0.0'],
  ])('informa la variante faltante (%s) sin elegir otro perro ni inventar un recurso', async (key, value) => {
    const catalog = await loadCatalog();
    const input = characterRequest();
    input.resources.find((r) => r.role === 'dog').character[key] = value;
    const result = selectResources(input, catalog, { previewPending: true });
    expect(result.selected.has('dog')).toBe(false);
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0].character.id).toBe('aipf.character.canelo');
    expect(result.missing[0].reason).toContain('no sustituir el personaje');
  });
  it('bloquea un maestro pendiente aunque su variante este aprobada, y nunca permite maestros archivados', async () => {
    const catalog = await loadCatalog();
    const approvedAssets = { ...catalog, resources: catalog.resources.map((r) => ({ ...r, status: 'approved' })) };
    expect(selectResources(characterRequest(), approvedAssets).missing.map((r) => r.role)).toEqual(['dog', 'rest', 'person']);
    const archivedMasters = { ...approvedAssets, characters: catalog.characters.map((c) => ({ ...c, status: 'archived' })) };
    expect(selectResources(characterRequest(), archivedMasters, { previewPending: true }).missing.map((r) => r.role)).toEqual(['dog', 'rest', 'person']);
    const approved = { ...approvedAssets, characters: catalog.characters.map((c) => ({ ...c, status: 'approved' })) };
    expect(selectResources(characterRequest(), approved).missing).toHaveLength(0);
  });
  it('no cambia la seleccion anterior por agregar variantes al catalogo', async () => {
    const catalog = await loadCatalog();
    const result = selectResources(request(), catalog, { previewPending: true });
    expect(result.selected.get('dog').id).toBe('aipf.dog.attentive');
    expect(result.selected.get('rest').id).toBe('aipf.dog.resting');
    expect(result.selected.get('person').id).toBe('aipf.person.trainer');
  });
  it('rechaza familias huerfanas, paletas inconsistentes, versiones distintas y mezclas de perro', async () => {
    const catalog = await loadCatalog();
    for (const alter of [
      (c) => { c.resources.find((r) => r.id === 'aipf.dog.canelo.seated').character.id = 'aipf.character.unknown'; },
      (c) => { c.resources.find((r) => r.id === 'aipf.dog.canelo.seated').colors = ['#FF0000']; },
      (c) => { c.resources.find((r) => r.id === 'aipf.dog.canelo.seated').character.version = '2.0.0'; },
      (c) => { c.characters[0].variants.push('aipf.dog.unknown'); },
    ]) {
      const changed = structuredClone(catalog); alter(changed);
      expect(() => validateCharacters(changed.characters, changed.resources)).toThrow('Variante');
    }
    const input = characterRequest();
    input.resources.find((r) => r.role === 'rest').character.id = 'aipf.character.other';
    expect(() => validateRequest(input)).toThrow('mismo personaje');
  });
  it('mantiene textos y estructura, comparte maestros y seis recursos identicos entre formatos', async () => {
    const verticalRequest = characterRequest();
    expect(composeVisual(verticalRequest)).toEqual(composeVisual(request()));
    const socialRequest = { ...structuredClone(verticalRequest), piece: 'social-post', ideas: [verticalRequest.ideas[1]], output: { format: 'png', width: 1080, height: 1080 } };
    socialRequest.resources.find((r) => r.role === 'dog').character.pose = 'standing';
    const vertical = await generateVisual(verticalRequest, { previewPending: true });
    const social = await generateVisual(socialRequest, { previewPending: true });
    expect(vertical.status).toBe('rendered'); expect(social.status).toBe('rendered');
    expect(vertical.characters).toEqual(social.characters);
    expect(vertical.resources.find((r) => r.character?.pose === 'seated').character.id).toBe('aipf.character.canelo');
    expect(social.resources.find((r) => r.character?.pose === 'standing').character.id).toBe('aipf.character.canelo');
    const shared = vertical.resources.filter((r) => r.character?.pose !== 'seated');
    expect(shared).toHaveLength(6);
    expect(shared.every((r) => social.resources.some((s) => s.id === r.id && s.version === r.version && s.sha256 === r.sha256))).toBe(true);
    expect(vertical.quality.mobileBodyPx).toBeGreaterThanOrEqual(15.8);
    expect(social.quality.mobileBodyPx).toBeGreaterThanOrEqual(16);
    const result = await generateVisual(verticalRequest);
    expect(result.status).toBe('needs-assets');
    expect(result.missing.find((r) => r.role === 'dog').character.id).toBe('aipf.character.canelo');
  });
});

describe('tipografia y controles geometricos', () => {
  it('conserva todos los caracteres espanoles y rechaza glifos inexistentes', () => {
    const value = 'á é í ó ú ü ñ ¿? ¡!';
    expect(layoutText(value).lines.join(' ')).toBe(value);
    expect(layoutText(value.normalize('NFD')).lines).toEqual(layoutText(value).lines);
    expect(() => layoutText('\uFFFD')).toThrow('sustitucion');
    expect(() => layoutText('🐕')).toThrow('U+');
  });
  it('rechaza formatos no implementados y contenido que no coincide sin reescribir', () => {
    expect(() => validateRequest({ ...request(), output: { format: 'png', width: 10, height: 10 } })).toThrow('Dimensiones');
    const value = request(); value.ideas[0].text = 'Un consejo inventado';
    expect(() => validateRequest(value)).toThrow('no coincide');
    const role = request(); role.resources[0].tags = [];
    expect(() => validateRequest(role)).toThrow('Rol visual incompatible');
  });
  it('detecta superposiciones, desbordes y cuerpo ilegible', () => {
    const box = { id: 'one', left: 10, right: 80, top: 10, bottom: 60, role: 'body', size: 44 };
    const composition = { width: 1080, height: 2280 };
    expect(() => validateComposition(composition, [box, { ...box, id: 'two' }], [], request())).toThrow('superpuesto');
    expect(() => validateComposition(composition, [{ ...box, left: -1 }], [], request())).toThrow('fuera');
    expect(() => validateComposition(composition, [{ ...box, size: 20 }], [], request())).toThrow('minimo legible');
  });
  it('rechaza contraste insuficiente y textos demasiado extensos', async () => {
    const catalog = await loadCatalog();
    const { selected } = selectResources(request(), catalog, { previewPending: true });
    const composition = composeVisual(request());
    composition.nodes.find((n) => n.kind === 'text').color = C.paper;
    await expect(renderComposition(composition, selected, request())).rejects.toThrow('Contraste');
    const value = request(); value.title = 'W'.repeat(300);
    await expect(generateVisual(value, { previewPending: true })).rejects.toThrow('Texto demasiado extenso');
  });
});

describe('renderizado y reutilizacion real', () => {
  it('produce ambas proporciones con exactamente los mismos IDs, versiones y hashes', async () => {
    const before = request();
    const original = structuredClone(before);
    const vertical = await generateVisual(before, { previewPending: true });
    const social = await generateVisual(square(), { previewPending: true });
    expect(vertical.status).toBe('rendered'); expect(social.status).toBe('rendered');
    const ids = (r) => r.resources.map(({ id, version, sha256 }) => ({ id, version, sha256 }));
    expect(ids(vertical)).toEqual(ids(social));
    expect(ids(vertical)).toHaveLength(7);
    expect(await sharp(vertical.bytes).metadata()).toMatchObject({ width: 1080, height: 2280, format: 'png' });
    expect(await sharp(social.bytes).metadata()).toMatchObject({ width: 1080, height: 1080, format: 'png' });
    expect(vertical.quality.mobileBodyPx).toBeGreaterThanOrEqual(15.8);
    expect(social.quality.mobileBodyPx).toBeGreaterThanOrEqual(16);
    expect(vertical.quality.visualApproval).toBe('pending');
    expect(vertical.quality.warnings).toHaveLength(2);
    expect(vertical.quality.warnings.some((warning) => warning.includes('plantilla de montaje'))).toBe(true);
    expect(before).toEqual(original);
    expect(vertical.svg).not.toContain('<text');
    const internalIds = [...vertical.svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(internalIds).size).toBe(internalIds.length);
  });
  it('preserva el logo oficial pixel a pixel y no depende de red', async () => {
    const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
    expect(sha256(logo)).toBe(LOGO_SHA256);
    const result = await generateVisual(request(), { previewPending: true });
    const expected = await sharp(logo).resize({ width: 132, height: 125, fit: 'inside' }).flatten({ background: '#E8ECDD' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const actual = await sharp(result.bytes).extract({ left: 48, top: 2133, width: expected.info.width, height: expected.info.height }).removeAlpha().raw().toBuffer();
    expect(actual.equals(expected.data)).toBe(true);
  });
  it('exporta SVG/WebP, con huellas reproducibles que cambian al cambiar el contenido', async () => {
    const first = await generateVisual(square(), { previewPending: true });
    const second = await generateVisual(square(), { previewPending: true });
    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.bytes.equals(second.bytes)).toBe(true);
    const value = square(); value.output.format = 'webp';
    const webp = await generateVisual(value, { previewPending: true });
    expect(await sharp(webp.bytes).metadata()).toMatchObject({ width: 1080, height: 1080, format: 'webp' });
    expect(webp.fingerprint).not.toBe(first.fingerprint);
    value.output.format = 'svg';
    const svg = await generateVisual(value, { previewPending: true });
    expect(svg.bytes.toString()).toBe(svg.svg);
    value.title += ' en casa';
    expect((await generateVisual(value, { previewPending: true })).fingerprint).not.toBe(svg.fingerprint);
  });
  it('el adaptador preserva los cinco textos y no muta contenido ni aprobaciones', () => {
    const value = request();
    const article = { title: value.title, content: value.content, sources: [{ id: 'source', url: 'https://example.test', organization: 'Fuente' }], quality: { ready: true }, vet_review: { approved: true } };
    const before = structuredClone(article);
    const selection = { title: value.title, theme: value.topic, intro: value.intro, points: value.ideas.map((idea) => ({ ...idea, anchor: idea.text })) };
    const result = blogVisualRequest(article, selection);
    expect(result.ideas.map((p) => p.text)).toEqual(value.ideas.map((p) => p.text));
    expect(article).toEqual(before);
    expect(() => blogVisualRequest({ ...article, quality: { ready: false } }, selection)).toThrow('validacion editorial');
  });
});

describe('revision local de recursos', () => {
  it('guarda ajustes ligados a la version sin promover el recurso del catalogo', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'aipf-resource-review-'));
    const server = createReviewServer(dir);
    const catalogBefore = await readFile(new URL('./catalog/index.json', import.meta.url));
    try {
      await writeFile(path.join(dir, 'inventory.json'), JSON.stringify({ articles: [], resources: [
        { id: 'asset', kind: 'resource', status: 'review', contentHash: 'svg', imageHash: 'thumbnail' },
      ] }));
      server.listen(0, '127.0.0.1'); await once(server, 'listening');
      const base = `http://127.0.0.1:${server.address().port}`;
      const send = (change) => fetch(base + '/decisions', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'asset', state: 'adjustments', contentHash: 'svg', imageHash: 'thumbnail', ...change }) });
      expect((await send({})).status).toBe(400);
      expect((await send({ note: 'Mejorar la expresion' })).status).toBe(200);
      expect((await (await fetch(base + '/decisions')).json()).asset.note).toBe('Mejorar la expresion');
      expect((await send({ note: 'Ajustar', contentHash: 'old' })).status).toBe(409);
      expect((await send({ state: 'approved' })).status).toBe(200);
      expect((await readFile(new URL('./catalog/index.json', import.meta.url))).equals(catalogBefore)).toBe(true);
    } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); await rm(dir, { recursive: true, force: true }); }
  }, 15000);
});
