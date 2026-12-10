import { describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import sharp from 'sharp';
import { loadMasterCatalog, MASTER_DIRECTORY } from './master-catalog.mjs';
import { recordMasterDecision } from './master-review.mjs';
import { readInfographic, registerInfographicProposal, reviewInfographic } from './infographic-library.mjs';
import { sha256 } from './catalog.mjs';
import { createMasterReviewServer } from '../scripts/serve-master-review.mjs';
import { ART_DIRECTION_CHECKS, prepareInfographicArtDirection, requestInfographicScene } from './art-direction.mjs';
import { createInfographics } from '../scripts/create-master-infographics.mjs';

const adult = 'char-dog-canelo-adult';
const puppy = 'char-dog-canelo-puppy';
const senior = 'char-dog-canelo-senior';
const brief = {
  editorialContent: 'Un mensaje compartido.', action: 'Entrenamiento', participants: 'Persona y perro',
  relationship: 'La persona enseña', gaze: 'Canelo mira el premio', handsAndObjects: 'La mano sostiene el premio',
  objects: 'Premio', identity: 'Canelo adulto', focus: 'La interacción', proportions: 'Premio pequeño y escala natural',
  lighting: 'Luz desde la ventana', depth: 'Suelo y sombras de contacto', variation: 'Vista distinta de escenas anteriores',
  specificInstructions: 'Mantener la calma en el hogar',
  formats: {
    horizontal: { framing: 'Plano general', perspective: 'Lateral', layout: 'Texto a la izquierda', textSpace: 'Margen izquierdo' },
    vertical: { framing: 'Plano medio', perspective: 'Tres cuartos', layout: 'Texto abajo', textSpace: 'Margen inferior' },
  },
};
const checked = Object.fromEntries(ART_DIRECTION_CHECKS.map(({ id }) => [id, true]));

async function fixture(action) {
  const directory = await mkdtemp(path.join(tmpdir(), 'aipf-infographic-'));
  try {
    await mkdir(path.join(directory, 'originals'));
    for (const file of ['inventory.json', 'sources.json', 'standard.json',
      'originals/canelo-adult-reference-1.0.0.png', 'originals/canelo-ages-proposal-1.0.0.png']) {
      await writeFile(path.join(directory, file), await readFile(path.join(MASTER_DIRECTORY, file)));
    }
    const formats = {};
    for (const [format, width, height] of [['horizontal', 20, 10], ['vertical', 10, 20]]) {
      formats[format] = path.join(directory, `${format}-input.png`);
      await writeFile(formats[format], await sharp({ create: { width, height, channels: 3, background: '#abcdef' } }).png().toBuffer());
    }
    await action(directory, formats);
  } finally { await rm(directory, { recursive: true, force: true }); }
}

async function decision(directory, id, type, state) {
  const resource = (await loadMasterCatalog({ directory })).resources.find((item) => item.id === id);
  await recordMasterDecision({ resourceId: id, version: resource.version, fingerprint: resource.fingerprint,
    revision: resource.revision, type, state, note: 'Prueba',
    ...(type === 'license' && state === 'verified' ? { identifier: 'fixture', evidence: 'Evidencia de prueba' } : {}) }, { directory });
}

const input = (formats, resources = [adult], version = '1.0.0') => ({
  id: 'infographic-fixture', version, name: 'Infografia de prueba', formats,
  artDirection: brief,
  resources: resources.map((id) => ({ id, version: '1.0.0', role: 'personaje' })),
});

describe('biblioteca local de infografias terminadas', () => {
  it('conserva ambos formatos bajo una version y exige una revision propia', async () => fixture(async (directory, formats) => {
    await decision(directory, adult, 'visual', 'approved');
    await decision(directory, adult, 'license', 'verified');
    const original = await readFile(path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png'));
    const record = await registerInfographicProposal(input(formats), { directory });
    expect(record.formats.horizontal).toMatchObject({ width: 20, height: 10 });
    expect(record.formats.vertical).toMatchObject({ width: 10, height: 20 });
    expect(record.resources[0]).toMatchObject({ id: adult, version: '1.0.0' });
    expect(record.artDirection.prompts).toEqual(prepareInfographicArtDirection(brief).prompts);
    expect((await readInfographic(record.id, record.version, { directory })).approval).toBe('pending');
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revision visual' }, { directory })).rejects.toThrow('todos los criterios');
    await reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revision visual', artDirectionChecks: checked }, { directory });
    expect((await readInfographic(record.id, record.version, { directory })).approval).toBe('approved');
    await reviewInfographic({ id: record.id, version: record.version, state: 'rejected', observation: 'Ajustar' }, { directory });
    expect((await readInfographic(record.id, record.version, { directory })).approval).toBe('rejected');
    await reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Aprobada', artDirectionChecks: checked }, { directory });
    await expect(registerInfographicProposal(input(formats), { directory })).rejects.toThrow();
    const second = await registerInfographicProposal(input(formats, [adult], '1.1.0'), { directory });
    expect((await readInfographic(second.id, second.version, { directory })).approval).toBe('pending');
    expect((await readInfographic(record.id, record.version, { directory })).approval).toBe('approved');
    expect((await readFile(path.join(directory, 'originals', 'canelo-adult-reference-1.0.0.png'))).equals(original)).toBe(true);
  }), 120000);

  it('bloquea recursos con cualquiera de los requisitos pendientes y versiones distintas', async () => fixture(async (directory, formats) => {
    await decision(directory, puppy, 'visual', 'approved');
    await decision(directory, senior, 'license', 'verified');
    await expect(registerInfographicProposal(input(formats, [puppy]), { directory })).rejects.toThrow('no elegible');
    await expect(registerInfographicProposal(input(formats, [senior]), { directory })).rejects.toThrow('no elegible');
    await decision(directory, adult, 'visual', 'approved');
    await decision(directory, adult, 'license', 'verified');
    const invalid = input(formats);
    invalid.resources[0].version = '2.0.0';
    await expect(registerInfographicProposal(invalid, { directory })).rejects.toThrow('no elegible');
  }), 120000);

  it('detecta cambios en los bytes y en los metadatos de la composicion', async () => fixture(async (directory, formats) => {
    await decision(directory, adult, 'visual', 'approved');
    await decision(directory, adult, 'license', 'verified');
    const record = await registerInfographicProposal(input(formats), { directory });
    const base = path.join(directory, 'infographics', record.id, record.version);
    const file = path.join(base, 'horizontal.png');
    const original = await readFile(file);
    await writeFile(file, Buffer.from('imagen alterada'));
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revision', artDirectionChecks: checked }, { directory })).rejects.toThrow();
    await writeFile(file, original);
    const manifest = path.join(base, 'manifest.json');
    const changed = JSON.parse(await readFile(manifest, 'utf8'));
    changed.name = 'Modificada';
    changed.formats.horizontal.sha256 = sha256(original);
    await writeFile(manifest, JSON.stringify(changed));
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revision', artDirectionChecks: checked }, { directory })).rejects.toThrow('version nueva');
  }), 120000);

  it('separa la aprobacion visual de ambos PNG de la licencia y la aprobacion completa', async () => fixture(async (directory, formats) => {
    await expect(registerInfographicProposal(input(formats), { directory })).rejects.toThrow('no elegible');
    const record = await registerInfographicProposal({ ...input(formats), reviewOnly: true }, { directory });
    expect(record.reviewOnly).toBe(true);
    await reviewInfographic({ id: record.id, version: record.version, state: 'adjustments', observation: 'Revisar interacción' }, { directory });
    const catalogBefore = await loadMasterCatalog({ directory });
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', scope: 'visual',
      observation: 'Revisión visual sin criterios' }, { directory })).rejects.toThrow('todos los criterios');
    const event = await reviewInfographic({ id: record.id, version: record.version, state: 'approved', scope: 'visual',
      observation: 'Aprobación visual humana de ambos formatos; licencia pendiente', artDirectionChecks: checked,
      expectedReviewSequence: 1 }, { directory });
    expect(event).toMatchObject({ scope: 'visual', state: 'approved', formats: record.formats });
    expect((await readInfographic(record.id, record.version, { directory }))).toMatchObject({
      visualApproval: 'approved', approval: 'pending', reviewOnly: true,
    });
    expect(await loadMasterCatalog({ directory })).toEqual(catalogBefore);
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revisión', artDirectionChecks: checked }, { directory })).rejects.toThrow('no elegible');
    await decision(directory, adult, 'visual', 'approved');
    await expect(reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revisión', artDirectionChecks: checked }, { directory })).rejects.toThrow('no elegible');
    await decision(directory, adult, 'license', 'verified');
    await reviewInfographic({ id: record.id, version: record.version, state: 'approved', observation: 'Revisión completa', artDirectionChecks: checked }, { directory });
    expect((await readInfographic(record.id, record.version, { directory })).approval).toBe('approved');
    const missing = input(formats, [adult], '1.1.0');
    missing.resources[0].version = '9.0.0';
    await expect(registerInfographicProposal({ ...missing, reviewOnly: true }, { directory })).rejects.toThrow('generada y no rechazada');
    await decision(directory, adult, 'visual', 'rejected');
    await expect(registerInfographicProposal({ ...input(formats, [adult], '1.1.0'), reviewOnly: true }, { directory })).rejects.toThrow('generada y no rechazada');
  }), 120000);

  it('muestra formatos y guarda ajustes sin aceptar revisiones obsoletas', async () => fixture(async (directory, formats) => {
    await decision(directory, adult, 'visual', 'approved');
    await decision(directory, adult, 'license', 'verified');
    await registerInfographicProposal(input(formats), { directory });
    const server = createMasterReviewServer({ directory });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      expect((await fetch(`${base}/infographics`)).status).toBe(200);
      const prepared = await fetch(`${base}/infographics/prepare`, { method: 'POST',
        headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(brief) });
      expect(prepared.status).toBe(200);
      expect((await prepared.json()).prompts).toEqual(prepareInfographicArtDirection(brief).prompts);
      const badPreparation = await fetch(`${base}/infographics/prepare`, { method: 'POST',
        headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      expect(badPreparation.status).toBe(400);
      const records = await (await fetch(`${base}/infographics/catalog`)).json();
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ id: 'infographic-fixture', approval: 'pending', blockedResources: [] });
      for (const format of ['horizontal', 'vertical']) {
        const response = await fetch(`${base}/infographics/image?id=infographic-fixture&version=1.0.0&format=${format}`);
        expect(response.status).toBe(200);
        expect(sha256(Buffer.from(await response.arrayBuffer()))).toBe(records[0].formats[format].sha256);
      }
      const change = { id: 'infographic-fixture', version: '1.0.0', state: 'adjustments', observation: 'Ajustar título', expectedReviewSequence: 0 };
      const post = () => fetch(`${base}/infographics/decision`, { method: 'POST',
        headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
      expect((await post()).status).toBe(200);
      expect((await readInfographic(change.id, change.version, { directory })).approval).toBe('adjustments');
      expect((await post()).status).toBe(409);
      const incomplete = await fetch(`${base}/infographics/decision`, { method: 'POST',
        headers: { Origin: base, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...change, state: 'approved', expectedReviewSequence: 1 }) });
      expect(incomplete.status).toBe(400);
      expect((await readInfographic(change.id, change.version, { directory })).approval).toBe('adjustments');
      const forbidden = await fetch(`${base}/infographics/decision`, { method: 'POST',
        headers: { Origin: 'http://example.test', 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
      expect(forbidden.status).toBe(403);
    } finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  }), 120000);
});

describe('dirección de arte de infografías', () => {
  it('entrega el estándar y el plan de cada formato al proveedor simulado tras revisar la solicitud', async () => {
    const reviewRequest = vi.fn(async () => ({ approved: true, evidence: 'Plan revisado sin contradicciones' }));
    const generateScene = vi.fn(async (request) => ({ receivedFormat: request.format }));
    for (const format of ['horizontal', 'vertical']) {
      const result = await requestInfographicScene(brief, format, { reviewRequest, generateScene });
      expect(result.receivedFormat).toBe(format);
      const request = generateScene.mock.lastCall[0];
      expect(request).toBe(reviewRequest.mock.lastCall[0]);
      expect(request).toMatchObject({ piece: 'infographic', format, conflictPolicy: 'stop-and-correct', scene: {
        action: brief.action, participants: brief.participants, relationship: brief.relationship,
        gaze: brief.gaze, handsAndObjects: brief.handsAndObjects, proportions: brief.proportions,
        lighting: brief.lighting, depth: brief.depth, variation: brief.variation,
        perspective: brief.formats[format].perspective, framing: brief.formats[format].framing,
        specificInstructions: brief.specificInstructions,
      } });
      expect(request.prompt).toContain('sombras de contacto');
      expect(request.prompt).toContain('estándar general es obligatorio');
      expect(request.rules).toContainEqual(expect.stringContaining('escena completa'));
    }
    expect(generateScene).toHaveBeenCalledTimes(2);
  });
  it('no envía solicitudes sin revisión favorable o con campos de escena faltantes', async () => {
    const generateScene = vi.fn();
    const reviewRequest = vi.fn(async () => ({ approved: false, evidence: 'Contradicción con el estándar' }));
    await expect(requestInfographicScene({ ...brief, specificInstructions: 'Dejar el premio flotando' }, 'horizontal',
      { reviewRequest, generateScene })).rejects.toThrow('resolución de contradicciones');
    await expect(requestInfographicScene({ ...brief, gaze: '' }, 'vertical',
      { reviewRequest, generateScene })).rejects.toThrow('plan editorial');
    await expect(requestInfographicScene(brief, 'cuadrado', { reviewRequest, generateScene })).rejects.toThrow('formato');
    expect(generateScene).not.toHaveBeenCalled();
  });
  it('informa si el proveedor no devuelve un resultado', async () => {
    await expect(requestInfographicScene(brief, 'horizontal', {
      reviewRequest: async () => ({ approved: true, evidence: 'Revisión realizada' }),
      generateScene: async () => undefined,
    })).rejects.toThrow('no devolvió un resultado');
  });
  it('detiene la plantilla anterior antes de escribir archivos si no tiene plan', async () => {
    await expect(createInfographics('instantanea-inexistente', 'salida-inexistente')).rejects.toThrow('plan editorial');
  });
  it('prepara instrucciones compartidas y encuadres propios para ambos formatos', () => {
    const result = prepareInfographicArtDirection(brief);
    for (const prompt of Object.values(result.prompts)) {
      expect(prompt).toContain('sombras de contacto');
      expect(prompt).toContain('sin elementos flotantes');
      expect(prompt).toContain(brief.editorialContent);
    }
    expect(result.prompts.horizontal).toContain('Plano general');
    expect(result.prompts.vertical).toContain('Plano medio');
    expect(() => prepareInfographicArtDirection({ ...brief, formats: { horizontal: brief.formats.horizontal, vertical: brief.formats.horizontal } })).toThrow('propio');
    expect(() => prepareInfographicArtDirection({ ...brief, action: '' })).toThrow('plan editorial');
  });
});
