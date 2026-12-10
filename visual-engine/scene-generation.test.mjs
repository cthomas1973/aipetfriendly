import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { generateMasterScene } from './scene-generation.mjs';
import { loadMasterCatalog, MASTER_DIRECTORY } from './master-catalog.mjs';
import { recordMasterDecision, registerMasterPlan } from './master-review.mjs';

const brief = {
  editorialContent: 'Practicar una espera tranquila.', action: 'La persona indica que espere',
  participants: 'Canelo y su cuidadora', relationship: 'La cuidadora enseña', gaze: 'Canelo mira la señal',
  handsAndObjects: 'Mano abierta sin objetos flotantes', objects: 'Sin objetos', identity: 'Canelo adulto',
  focus: 'La espera', proportions: 'Escala natural', lighting: 'Luz natural', depth: 'Suelo y sombras',
  variation: 'Vista lateral a distancia', specificInstructions: 'Un paso de distancia',
  formats: {
    horizontal: { framing: 'Plano general', perspective: 'Lateral', layout: 'Escena amplia', textSpace: 'Izquierda' },
    vertical: { framing: 'Plano medio', perspective: 'Tres cuartos', layout: 'Escena alta', textSpace: 'Arriba' },
  },
};
const env = { AI_API_KEY: 'test-key' };
const approved = async () => ({ approved: true, evidence: 'Revisión humana de prueba' });

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Red deshabilitada en las pruebas de escenas'); }));
});
afterEach(() => { vi.unstubAllGlobals(); });

async function fixture(action, { sceneReferences = false } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'aipf-scene-'));
  try {
    await mkdir(path.join(directory, 'originals'));
    const files = ['inventory.json', 'sources.json', 'standard.json',
      'originals/canelo-adult-reference-1.0.0.png', 'originals/canelo-ages-proposal-1.0.0.png'];
    if (sceneReferences) {
      await mkdir(path.join(directory, 'proposals'));
      files.push('reviews.json', ...[
        'char-dog-canelo-adult-looking-up', 'char-human-trainer-young-adult', 'scene-living-room-default',
      ].flatMap((id) => [`originals/${id}-1.0.0.png`, `proposals/${id}-1.0.0.json`]));
    }
    for (const file of files) {
      await writeFile(path.join(directory, file), await readFile(path.join(MASTER_DIRECTORY, file)));
    }
    let catalog = await loadMasterCatalog({ directory });
    const ref = catalog.resources.find((r) => r.id === 'char-dog-canelo-adult');
    await recordMasterDecision({ resourceId: ref.id, version: ref.version, fingerprint: ref.fingerprint,
      revision: ref.revision, type: 'license', state: 'verified', note: '',
      identifier: 'fixture', evidence: 'Licencia de prueba' }, { directory });
    await registerMasterPlan({ familyId: 'scene-provider-test', family: {
      id: 'scene-provider-test', name: 'Escena de prueba', category: 'scenario',
      species: 'dog', batch: 5, characteristics: ['Escena de prueba'],
    }, variant: { id: 'scene-provider-test-default', name: 'Escena de prueba', status: 'planned' } }, { directory });
    catalog = await loadMasterCatalog({ directory });
    const input = {
      resourceId: 'scene-provider-test-default', version: '1.0.0', format: 'horizontal', brief,
      references: [{ id: ref.id, version: ref.version, role: 'identidad de Canelo' }],
      recoveryFile: path.join(directory, 'resultado.png'), consent: 'Autorización individual de prueba',
    };
    await action({ directory, input, catalog });
  } finally { await rm(directory, { recursive: true, force: true }); }
}

describe('conexión de escenas con OpenAI', () => {
  it.each(['horizontal', 'vertical'])('envía el multipart %s con Sunburst y las tres referencias', async (format) => fixture(async ({ directory, input, catalog }) => {
    input.format = format;
    input.references = [
      { id: 'char-dog-canelo-adult-looking-up', version: '1.0.0', role: 'identidad de Canelo' },
      { id: 'char-human-trainer-young-adult', version: '1.0.0', role: 'identidad de la cuidadora' },
      { id: 'scene-living-room-default', version: '1.0.0', role: 'referencia del hogar' },
    ];
    const [width, height] = format === 'horizontal' ? [1536, 1024] : [1024, 1536];
    const png = await sharp({ create: { width, height, channels: 3, background: '#abcdef' } }).png().toBuffer();
    let reviewedPrompt;
    const fetcher = vi.fn(async (url, options) => {
      expect(url).toBe('https://api.openai.com/v1/images/edits');
      expect(options.method).toBe('POST');
      expect(options.headers).toEqual({ Authorization: `Bearer ${env.AI_API_KEY}` });
      expect(options.body).toBeInstanceOf(FormData);
      expect([...options.body.keys()]).toEqual([
        'model', 'prompt', 'n', 'size', 'quality', 'output_format',
        'image[]', 'image[]', 'image[]',
      ]);
      expect(options.body.get('model')).toBe('gpt-image-2.6-sunburst');
      expect(options.body.get('prompt')).toBe(reviewedPrompt);
      expect(options.body.get('prompt')).toContain('sombras de contacto');
      expect(options.body.get('prompt')).toContain('Un paso de distancia');
      expect(options.body.get('prompt').length).toBeLessThanOrEqual(32000);
      expect(options.body.get('n')).toBe('1');
      expect(options.body.get('size')).toBe(`${width}x${height}`);
      expect(options.body.get('quality')).toBe('low');
      expect(options.body.get('output_format')).toBe('png');
      expect(options.body.has('input_fidelity')).toBe(false);
      expect(options.body.has('response_format')).toBe(false);
      expect(options.body.has('output_compression')).toBe(false);
      const serialized = new Request(url, { method: options.method, headers: options.headers, body: options.body });
      expect(serialized.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=.+/);
      const multipart = await serialized.formData();
      // Multipart normaliza los saltos de línea de los campos a CRLF.
      expect(multipart.get('prompt')).toBe(reviewedPrompt.replace(/\r?\n/g, '\r\n'));
      expect([...multipart.keys()]).toEqual([...options.body.keys()]);
      const images = options.body.getAll('image[]');
      expect(images).toHaveLength(3);
      for (const [index, image] of images.entries()) {
        const ref = catalog.resources.find((r) => r.id === input.references[index].id);
        const expected = await sharp(await readFile(path.join(directory, ref.source.file))).extract(ref.crop).png().toBuffer();
        expect(options.body.get('prompt')).toContain(`${index + 1}. ${ref.id}@${ref.version}: ${input.references[index].role}`);
        expect(image.name).toBe(`referencia-${index + 1}.png`);
        expect(image.type).toBe('image/png');
        expect(image.size).toBeLessThan(50_000_000);
        expect(Buffer.from(await image.arrayBuffer()).equals(expected)).toBe(true);
        const transmitted = multipart.getAll('image[]')[index];
        expect(transmitted.name).toBe(image.name);
        expect(transmitted.type).toBe('image/png');
        expect(Buffer.from(await transmitted.arrayBuffer()).equals(expected)).toBe(true);
        expect((await sharp(expected).metadata()).format).toBe('png');
      }
      return new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { status: 200 });
    });
    const reviewRequest = async (request) => { reviewedPrompt = request.prompt; return approved(); };
    const configuredEnv = format === 'vertical' ? { ...env, BLOG_IMAGE_MODEL: 'gpt-image-2.6-sunburst' } : env;
    const result = await generateMasterScene(input, { directory, env: configuredEnv, reviewRequest, fetcher });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ version: '1.0.0', eligible: false,
      approval: { visual: 'pending' }, license: { status: 'pending-verification' },
      source: { model: 'gpt-image-2.6-sunburst', generationRecord: reviewedPrompt } });
    expect(fetch).not.toHaveBeenCalled();
    expect(result.relations).toEqual(input.references);
    expect(await readFile(input.recoveryFile)).toEqual(png);
    expect(await readFile(path.join(directory, result.source.file))).toEqual(png);
  }, { sceneReferences: true }), 120000);

  it('rechaza modelos retirados sin llamar al proveedor ni crear archivos', async () => fixture(async ({ directory, input }) => {
    const fetcher = vi.fn();
    for (const model of ['gpt-image-1.5', 'gpt-image-1.5-2025-12-16', 'gpt-image-1', 'gpt-image-1-mini']) {
      for (const variable of ['BLOG_IMAGE_MODEL', 'AI_IMAGE_MODEL']) {
        await expect(generateMasterScene(input, { directory, env: { ...env, [variable]: model },
          reviewRequest: approved, fetcher })).rejects.toThrow('modelo configurado fue retirado');
      }
    }
    expect(fetcher).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    await expect(readFile(input.recoveryFile)).rejects.toMatchObject({ code: 'ENOENT' });
  }), 120000);

  it('no llama al proveedor sin licencia válida o sin revisión favorable', async () => fixture(async ({ directory, input, catalog }) => {
    const fetcher = vi.fn();
    await expect(generateMasterScene(input, { directory, env, reviewRequest: async () => ({ approved: false }), fetcher })).rejects.toThrow('revisión del plan');
    await expect(readFile(input.recoveryFile)).rejects.toMatchObject({ code: 'ENOENT' });
    const ref = catalog.resources.find((r) => r.id === input.references[0].id);
    await recordMasterDecision({ resourceId: ref.id, version: ref.version, fingerprint: ref.fingerprint,
      revision: ref.revision, type: 'license', state: 'rejected', note: 'Retirada de prueba' }, { directory });
    await expect(generateMasterScene(input, { directory, env, reviewRequest: approved, fetcher })).rejects.toThrow('no elegible');
    expect(fetcher).not.toHaveBeenCalled();
  }), 120000);

  it('no reintenta un error del proveedor ni registra una imagen inexistente', async () => fixture(async ({ directory, input }) => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: {
      code: 'invalid_value', param: 'image[0]', message: `Error de prueba ${env.AI_API_KEY}`,
    } }), { status: 400, headers: { 'x-request-id': 'req-test-123' } }));
    let failure;
    try { await generateMasterScene(input, { directory, env, reviewRequest: approved, fetcher }); }
    catch (error) { failure = error; }
    expect(failure?.message).toContain('HTTP 400 (invalid_value); parámetro: image[0]');
    expect(failure?.message).toContain('[redactado]');
    expect(failure?.message).toContain('solicitud: req-test-123');
    expect(failure?.message).not.toContain(env.AI_API_KEY);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(readFile(input.recoveryFile)).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await loadMasterCatalog({ directory })).resources.find((r) => r.id === input.resourceId).status).toBe('planned');
  }), 120000);

  it('conserva HTTP e identificador cuando el error no contiene JSON válido', async () => fixture(async ({ directory, input }) => {
    const fetcher = vi.fn(async () => new Response('respuesta inválida', {
      status: 502, headers: { 'x-request-id': `req-${env.AI_API_KEY}` },
    }));
    await expect(generateMasterScene(input, { directory, env, reviewRequest: approved, fetcher }))
      .rejects.toThrow('HTTP 502; detalle: respuesta del proveedor no es JSON válido; solicitud: req-[redactado]');
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(readFile(input.recoveryFile)).rejects.toMatchObject({ code: 'ENOENT' });
  }), 120000);

  it('conserva el resultado si se revoca una referencia durante la solicitud', async () => fixture(async ({ directory, input, catalog }) => {
    const png = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: '#abcdef' } }).png().toBuffer();
    const ref = catalog.resources.find((r) => r.id === input.references[0].id);
    const fetcher = vi.fn(async () => {
      await recordMasterDecision({ resourceId: ref.id, version: ref.version, fingerprint: ref.fingerprint,
        revision: ref.revision, type: 'license', state: 'rejected', note: 'Retirada de prueba' }, { directory });
      return new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { status: 200 });
    });
    await expect(generateMasterScene(input, { directory, env, reviewRequest: approved, fetcher })).rejects.toThrow('se conservó');
    expect(await readFile(input.recoveryFile)).toEqual(png);
    expect((await loadMasterCatalog({ directory })).resources.find((r) => r.id === input.resourceId).status).toBe('planned');
  }), 120000);

  it('rechaza un destino distinto antes de enviar la credencial', async () => fixture(async ({ directory, input }) => {
    const fetcher = vi.fn();
    await expect(generateMasterScene(input, { directory, env: { ...env, AI_BASE_URL: 'https://example.test/v1' },
      reviewRequest: approved, fetcher })).rejects.toThrow('API oficial');
    await expect(generateMasterScene(input, { directory, env: { ...env, AI_BASE_URL: 'dirección inválida' },
      reviewRequest: approved, fetcher })).rejects.toThrow('URL del proveedor');
    expect(fetcher).not.toHaveBeenCalled();
  }), 120000);
});
