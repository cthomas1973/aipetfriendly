import { describe, it, expect } from 'vitest';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import sharp from 'sharp';
import { loadMasterCatalog, MASTER_DIRECTORY, resolveMasterResource } from './master-catalog.mjs';
import { recordMasterDecision, registerMasterPlan, registerMasterProposal } from './master-review.mjs';
import { sha256 } from './catalog.mjs';
import { createMasterReviewServer } from '../scripts/serve-master-review.mjs';
import { masterReviewHtml } from '../scripts/master-review-page.mjs';
import { renderMasterComposition } from './master-render.mjs';

const puppy = 'char-dog-canelo-puppy';
const adult = 'char-dog-canelo-adult';
const senior = 'char-dog-canelo-senior';
async function fixture(action) {
  const directory = await mkdtemp(path.join(tmpdir(), 'aipf-master-review-'));
  try {
    await mkdir(path.join(directory, 'originals'));
    for (const file of ['inventory.json', 'sources.json', 'standard.json', 'originals/canelo-adult-reference-1.0.0.png', 'originals/canelo-ages-proposal-1.0.0.png']) {
      await writeFile(path.join(directory, file), await readFile(path.join(MASTER_DIRECTORY, file)));
    }
    await action(directory);
  }
  finally { await rm(directory, { recursive: true, force: true }); }
}
const changeFor = (r, state, extra = {}) => ({ resourceId: r.id, version: r.version,
  fingerprint: r.fingerprint, revision: r.revision, type: 'visual', state, note: '', ...extra });
const get = (catalog, id) => catalog.resources.find((r) => r.id === id);
const proposal = () => ({ version: '1.1.0', pose: 'seated', expression: 'curious', perspective: 'front-three-quarter', lighting: 'soft-upper-left',
  crop: { left: 0, top: 0, width: 627, height: 627 }, warnings: ['Propuesta de prueba sintetica, no aprobada'], relations: [],
  source: { origin: 'test-fixture', tool: 'Fixture de pruebas sin IA', model: 'fixture', generatedAt: '2026-12-01',
    generationRecord: 'Registro sintetico', referenceInputs: [], intendedUses: ['Pruebas'], ownerDeclarations: [],
    technicalEvidence: ['Fixture sintetico'], licenseDocument: null, consent: 'Fixture local, sin costo',
    referenceSourceIds: ['source-canelo-adult-1'] } });

describe('decisiones individuales y licencia independiente', () => {
  it('guarda por version sin modificar adulto, hermano, originales o metadatos base', async () => fixture(async (directory) => {
    const files = ['inventory.json', 'sources.json', 'originals/canelo-adult-reference-1.0.0.png', 'originals/canelo-ages-proposal-1.0.0.png'];
    const hashes = await Promise.all(files.map(async (f) => sha256(await readFile(path.join(directory, f)))));
    const before = await loadMasterCatalog({ directory });
    const after = await recordMasterDecision(changeFor(get(before, puppy), 'approved', { note: 'Apruebo esta version de prueba' }), { directory });
    expect(get(after, puppy).approval.visual).toBe('approved');
    expect(get(after, puppy).license.status).toBe('pending-verification');
    expect(after.approvedResources).toHaveLength(0);
    expect(get(after, senior)).toEqual(get(before, senior));
    expect(get(after, adult)).toEqual(get(before, adult));
    expect((await loadMasterCatalog({ directory })).resources).toEqual(after.resources);
    expect(await Promise.all(files.map(async (f) => sha256(await readFile(path.join(directory, f)))))).toEqual(hashes);
  }));
  it('habilita solo cuando ambas revisiones pasan y revoca al rechazar cualquiera', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    await expect(recordMasterDecision(changeFor(get(catalog, puppy), 'verified', { type: 'license' }), { directory })).rejects.toMatchObject({ status: 400 });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'verified', { type: 'license', identifier: 'fixture-only', evidence: 'Condiciones del fixture de pruebas' }), { directory });
    expect(catalog.approvedResources).toEqual([]);
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'approved'), { directory });
    expect(catalog.approvedResources.map((r) => r.id)).toEqual([puppy]);
    expect(get(catalog, senior).license.status).toBe('pending-verification');
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'rejected', { note: 'Rechazo de prueba' }), { directory });
    expect(catalog.approvedResources).toHaveLength(0);
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'approved'), { directory });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'rejected', { type: 'license', note: 'Revocacion de condiciones de prueba' }), { directory });
    expect(get(catalog, puppy).approval.visual).toBe('approved');
    expect(catalog.approvedResources).toEqual([]);
  }));
  it('exige observaciones para ajustes/rechazo, conserva historial y bloquea decisiones obsoletas', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    const original = get(catalog, puppy);
    await expect(recordMasterDecision(changeFor(original, 'adjustments'), { directory })).rejects.toMatchObject({ status: 400 });
    catalog = await recordMasterDecision(changeFor(original, 'adjustments', { note: 'Hocico mas corto' }), { directory });
    await expect(recordMasterDecision(changeFor(original, 'approved'), { directory })).rejects.toMatchObject({ status: 409 });
    await expect(recordMasterDecision(changeFor(get(catalog, puppy), 'approved', { fingerprint: '0'.repeat(64) }), { directory })).rejects.toMatchObject({ status: 409 });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'pending', { note: 'Vuelve a revision' }), { directory });
    expect(get(catalog, puppy).approval.history.map((e) => e.note)).toContain('Hocico mas corto');
    expect(get(catalog, puppy).revision).toBe(2);
    await expect(recordMasterDecision(changeFor(get(catalog, 'char-cat-tabby-adult'), 'approved'), { directory })).rejects.toMatchObject({ status: 409 });
  }));
  it('resuelve escrituras simultaneas sin perder una decision silenciosamente', async () => fixture(async (directory) => {
    const input = changeFor(get(await loadMasterCatalog({ directory }), puppy), 'pending', { note: 'Prueba concurrente' });
    const results = await Promise.allSettled([recordMasterDecision(input, { directory }), recordMasterDecision(input, { directory })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected').reason.status).toBe(409);
    expect(get(await loadMasterCatalog({ directory }), puppy).revision).toBe(1);
  }));
  it('conserva pero no aplica decisiones si cambian los metadatos de esa version', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    await recordMasterDecision(changeFor(get(catalog, puppy), 'approved'), { directory });
    const file = path.join(directory, 'inventory.json');
    const inventory = JSON.parse(await readFile(file, 'utf8'));
    inventory.families[0].variants[0].expectedCharacteristics.push('Cambio de criterio del fixture');
    await writeFile(file, JSON.stringify(inventory));
    catalog = await loadMasterCatalog({ directory });
    expect(get(catalog, puppy).approval.visual).toBe('pending');
    expect(catalog.staleDecisions).toHaveLength(1);
    expect(catalog.approvedResources).toHaveLength(0);
  }));
});

describe('nuevas propuestas sin perder originales', () => {
  it('importa solo el recurso ajustado y reinicia sus aprobaciones conservando version e historial previos', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    const previous = get(catalog, puppy);
    const original = path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png');
    await expect(registerMasterProposal(puppy, proposal(), original, { directory })).rejects.toMatchObject({ status: 409 });
    catalog = await recordMasterDecision(changeFor(previous, 'adjustments', { note: 'Hacer cachorro real' }), { directory });
    const adultBefore = get(catalog, adult);
    catalog = await registerMasterProposal(puppy, proposal(), original, { directory });
    const current = get(catalog, puppy);
    expect(current.version).toBe('1.1.0'); expect(current.approval.visual).toBe('pending');
    expect(current.license.status).toBe('pending-verification'); expect(current.eligible).toBe(false);
    expect(current.previousVersions).toHaveLength(1);
    expect(current.previousVersions[0].fingerprint).toBe(previous.fingerprint);
    expect(current.previousVersions[0].approval.visual).toBe('adjustments');
    expect(current.previousVersions[0].approval.history.at(-1).note).toBe('Hacer cachorro real');
    expect(catalog.staleDecisions).toEqual([]);
    expect(get(catalog, adult)).toEqual(adultBefore);
    expect(sha256(await readFile(path.join(directory, previous.source.file)))).toBe(previous.source.sha256);
    await expect(recordMasterDecision(changeFor(previous, 'approved'), { directory })).rejects.toMatchObject({ status: 409 });
    await expect(registerMasterProposal(adult, proposal(), original, { directory })).rejects.toMatchObject({ status: 409 });
    const reloaded = get(await loadMasterCatalog({ directory }), puppy);
    expect(reloaded).toEqual(current);
  }));
  it('no acepta estilos incompatibles ni hereda una aprobacion desde los metadatos importados', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'adjustments', { note: 'Nueva propuesta' }), { directory });
    const original = path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png');
    await expect(registerMasterProposal(puppy, { ...proposal(), standard: { id: 'otro', version: '1.0.0' } }, original, { directory })).rejects.toThrow('estilo');
    const result = await registerMasterProposal(puppy, { ...proposal(), status: 'approved', approval: { visual: 'approved', history: [] } }, original, { directory });
    expect(get(result, puppy).approval.visual).toBe('pending');
    expect(result.approvedResources).toHaveLength(0);
  }));
});

describe('incorporacion y reutilizacion del catalogo maestro', () => {
  it('compone con versiones elegibles sin duplicar archivos y rechaza recursos pendientes', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    const request = { width: 120, height: 60, assets: [
      { id: adult, version: '1.0.0', left: 0, top: 0, width: 60, height: 60 },
      { id: puppy, version: '1.0.0', left: 60, top: 0, width: 60, height: 60 },
    ] };
    await expect(renderMasterComposition(request, { directory })).rejects.toThrow('no elegible');
    catalog = await recordMasterDecision(changeFor(get(catalog, adult), 'verified', { type: 'license', identifier: 'fixture', evidence: 'Documento de prueba' }), { directory });
    await expect(renderMasterComposition(request, { directory })).rejects.toThrow('no elegible');
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'approved'), { directory });
    await expect(renderMasterComposition(request, { directory })).rejects.toThrow('no elegible');
    await recordMasterDecision(changeFor(get(catalog, puppy), 'verified', { type: 'license', identifier: 'fixture', evidence: 'Documento de prueba' }), { directory });
    const files = await readdir(path.join(directory, 'originals'));
    const original = await readFile(path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png'));
    const rendered = await renderMasterComposition(request, { directory });
    expect(await sharp(rendered.bytes).metadata()).toMatchObject({ width: 120, height: 60, format: 'png' });
    expect(rendered).toMatchObject({ visualApproval: 'pending', license: 'pending-verification', eligible: false });
    expect(await readdir(path.join(directory, 'originals'))).toEqual(files);
    expect(await readFile(path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png'))).toEqual(original);
  }), 120000);
  for (const [format, mime] of [['jpeg', 'image/jpeg'], ['webp', 'image/webp']]) {
    it(`conserva el original ${format} y lo sirve con su tipo correcto`, async () => fixture(async (directory) => {
      let catalog = await loadMasterCatalog({ directory });
      catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'adjustments', { note: 'Prueba de formato' }), { directory });
      const input = await sharp({ create: { width: 640, height: 640, channels: 3, background: '#aabbcc' } })[format]().toBuffer();
      const file = path.join(directory, `fixture.${format}`);
      await writeFile(file, input);
      catalog = await registerMasterProposal(puppy, proposal(), file, { directory });
      const resource = get(catalog, puppy);
      expect(resource.source.format).toBe(format);
      expect(resource.source.sha256).toBe(sha256(input));
      expect(await readFile(path.join(directory, resource.source.file))).toEqual(input);
      expect(resource.eligible).toBe(false);
      const server = createMasterReviewServer({ directory });
      server.listen(0, '127.0.0.1'); await once(server, 'listening');
      try {
        const url = `http://127.0.0.1:${server.address().port}/image?` + new URLSearchParams({
          id: puppy, version: resource.version, fingerprint: resource.fingerprint, original: '1',
        });
        const response = await fetch(url);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe(mime);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(input);
      } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    }), 120000);
  }
  it('registra una familia nueva pendiente y exige revisiones y procedencia independientes', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    const before = catalog.resources;
    const familyId = 'graphic-prueba';
    const id = 'graphic-prueba-default';
    catalog = await registerMasterPlan({ familyId, family: { id: familyId, name: 'Grafico de prueba', category: 'graphic',
      species: 'general', batch: 1, characteristics: ['Fixture'] }, variant: { id, name: 'Grafico', status: 'planned' } }, { directory });
    expect(catalog.resources.filter((r) => r.id !== id)).toEqual(before);
    const file = path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png');
    const input = { ...proposal(), version: '1.0.0', source: { ...proposal().source,
      referenceSourceIds: [], ownerDeclarations: ['Declaracion de prueba'], technicalEvidence: ['Evidencia tecnica de prueba'] } };
    await expect(registerMasterProposal(id, { ...input, source: { ...input.source, model: '' } }, file, { directory })).rejects.toThrow('Procedencia nueva incompleta');
    await expect(registerMasterProposal(id, { ...input, relations: undefined }, file, { directory })).rejects.toMatchObject({ status: 400 });
    catalog = await registerMasterProposal(id, input, file, { directory });
    let resource = get(catalog, id);
    expect(resource.approval.visual).toBe('pending');
    expect(resource.license.status).toBe('pending-verification');
    expect(resource.eligible).toBe(false);
    expect(resource.source.ownerDeclarations).toEqual(['Declaracion de prueba']);
    expect(resource.source.technicalEvidence).toEqual(['Evidencia tecnica de prueba']);
    const imported = path.join(directory, resource.source.file);
    expect(await readFile(imported)).toEqual(await readFile(file));
    expect(resource.source.sha256).toBe(sha256(await readFile(imported)));
    expect(() => resolveMasterResource(catalog, id, '1.0.0')).toThrow('no elegible');
    catalog = await recordMasterDecision(changeFor(resource, 'approved'), { directory });
    resource = get(catalog, id);
    expect(resource.eligible).toBe(false);
    catalog = await recordMasterDecision(changeFor(resource, 'verified', { type: 'license', identifier: 'fixture', evidence: 'Documento de prueba' }), { directory });
    resource = get(catalog, id);
    expect(resource.eligible).toBe(true);
    expect(resolveMasterResource(catalog, id, '1.0.0').fingerprint).toBe(resource.fingerprint);
    expect(() => resolveMasterResource(catalog, id, '2.0.0')).toThrow('no elegible');
    expect(catalog.resources.filter((r) => r.id !== id)).toEqual(before);
    expect(await readFile(imported)).toEqual(await readFile(file));
    await expect(registerMasterPlan({ familyId, variant: { id, name: 'Duplicado', status: 'planned' } }, { directory })).rejects.toMatchObject({ status: 400 });
    const proposalFile = path.join(directory, 'proposals', `${id}-1.0.0.json`);
    const previousRecord = await readFile(proposalFile);
    const previousOriginal = await readFile(imported);
    catalog = await recordMasterDecision(changeFor(resource, 'adjustments', { note: 'Nueva version de prueba' }), { directory });
    catalog = await registerMasterProposal(id, { ...input, version: '1.1.0' }, file, { directory });
    resource = get(catalog, id);
    expect(resource.approval.visual).toBe('pending');
    expect(resource.license.status).toBe('pending-verification');
    expect(resource.eligible).toBe(false);
    expect(resource.previousVersions[0].version).toBe('1.0.0');
    expect(resource.previousVersions[0].license.status).toBe('verified');
    expect(await readFile(proposalFile)).toEqual(previousRecord);
    expect(await readFile(imported)).toEqual(previousOriginal);
    expect(catalog.resources.filter((r) => r.id !== id)).toEqual(before);
  }), 120000);
  it('resuelve relaciones de composiciones por ID y version y bloquea dependencias revocadas', async () => fixture(async (directory) => {
    let catalog = await loadMasterCatalog({ directory });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'approved'), { directory });
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'verified', { type: 'license', identifier: 'fixture', evidence: 'Documento de prueba' }), { directory });
    const familyId = 'comp-prueba';
    const id = 'comp-prueba-default';
    catalog = await registerMasterPlan({ familyId, family: { id: familyId, name: 'Composicion', category: 'composition',
      species: 'general', batch: 1, characteristics: ['Fixture'] }, variant: { id, name: 'Composicion', status: 'planned' } }, { directory });
    const file = path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png');
    const input = { ...proposal(), version: '1.0.0', relations: [{ id: puppy, version: '1.0.0', role: 'personaje' }] };
    await expect(registerMasterProposal(id, { ...input, relations: [{ id: puppy, version: '9.0.0', role: 'personaje' }] }, file, { directory })).rejects.toMatchObject({ status: 400 });
    catalog = await registerMasterProposal(id, input, file, { directory });
    catalog = await recordMasterDecision(changeFor(get(catalog, id), 'verified', { type: 'license', identifier: 'fixture', evidence: 'Documento de prueba' }), { directory });
    expect(get(catalog, id).eligible).toBe(false);
    catalog = await recordMasterDecision(changeFor(get(catalog, id), 'approved'), { directory });
    expect(resolveMasterResource(catalog, id, '1.0.0').relations).toEqual(input.relations);
    catalog = await recordMasterDecision(changeFor(get(catalog, puppy), 'rejected', { note: 'Retirado en prueba' }), { directory });
    expect(get(catalog, id).approval.visual).toBe('approved');
    expect(get(catalog, id).license.status).toBe('verified');
    expect(get(catalog, id).eligible).toBe(false);
    expect(() => resolveMasterResource(catalog, id, '1.0.0')).toThrow('no elegible');
    expect(get(await loadMasterCatalog({ directory }), id).eligible).toBe(false);
  }), 120000);
});

describe('panel local individual', () => {
  it('muestra referencia, estados separados, observaciones y versiones sin controles de lote', async () => {
    const html = masterReviewHtml(await loadMasterCatalog());
    expect(html).toContain('Solicitar ajustes'); expect(html).toContain('Verificación de licencia independiente');
    expect(html).toContain('Versiones anteriores conservadas'); expect(html).toContain('Referencia maestra');
    expect(html).toContain('No se guardan aprobaciones solo en el navegador');
    expect(html).not.toContain('localStorage');
  });
  it('persiste decisiones, valida origen/json/version y sirve referencias e imagenes anteriores', async () => fixture(async (directory) => {
    const server = createMasterReviewServer({ directory });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (body, origin = base) => fetch(base + '/decision', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    try {
      expect((await fetch(base)).status).toBe(200);
      let catalog = await (await fetch(base + '/catalog')).json();
      const old = get(catalog, puppy);
      expect((await post(changeFor(old, 'approved'), 'https://other.example')).status).toBe(403);
      expect((await post('{')).status).toBe(400);
      const saved = await post(changeFor(old, 'adjustments', { note: 'Cambio individual' }));
      expect(saved.status).toBe(200); catalog = await saved.json();
      expect(get(catalog, puppy).approval.visual).toBe('adjustments');
      expect((await post(changeFor(old, 'approved'))).status).toBe(409);
      const url = '/image?' + new URLSearchParams({ id: old.id, version: old.version, fingerprint: old.fingerprint });
      expect((await fetch(base + url)).headers.get('content-type')).toBe('image/png');
      expect((await fetch(base + '/reference')).status).toBe(200);
      expect((await fetch(base + '/image?id=..')).status).toBe(404);
      await registerMasterProposal(puppy, proposal(), path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png'), { directory });
      expect((await fetch(base + url)).status).toBe(200);
      expect(get(await (await fetch(base + '/catalog')).json(), puppy).previousVersions).toHaveLength(1);
    } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
  }), 15000);
});
