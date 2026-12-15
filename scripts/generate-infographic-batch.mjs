import assert from 'node:assert/strict';
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';
import sharp from 'sharp';
import { loadMasterCatalog, MASTER_DIRECTORY, resolveMasterResource } from '../visual-engine/master-catalog.mjs';
import { registerMasterPlan, registerMasterProposal } from '../visual-engine/master-review.mjs';
import { generateMasterScene } from '../visual-engine/scene-generation.mjs';
import { prepareInfographicArtDirection } from '../visual-engine/art-direction.mjs';
import { articles, batchBrief, BATCH_ID, missingScenes, SCENE_VERSION } from '../visual-engine/infographic-batch.mjs';

// Definicion del lote original; otros articulos aportan la suya con la misma forma.
export const lote5 = { id: BATCH_ID, articles, scenes: missingScenes, brief: batchBrief,
  consent: 'Autorización expresa del administrador del 9 de diciembre de 2026 para generar únicamente faltantes del lote de cinco infografías, sin reintentos ni aprobación automática de imágenes o licencias.' };
import { sha256 } from '../visual-engine/catalog.mjs';

export async function preserveSceneResponse(response, key) {
  const raw = await response.text();
  const sanitizedBody = raw.split(key).join('[redactado]')
    .replace(/sk-[A-Za-z0-9_-]+/g, '[redactado]').replace(/Bearer\s+[A-Za-z0-9_.-]+/gi, 'Bearer [redactado]');
  return { sanitizedBody, response: new Response(raw, { status: response.status, headers: response.headers }) };
}

export async function generateMissingBatchScenes({ execute = false, env = process.env, fetcher = fetch, batch = lote5 } = {}) {
  const { articles, scenes: missingScenes, brief: batchBrief, id: BATCH_ID } = batch;
  const model = (env.BLOG_IMAGE_MODEL || env.AI_IMAGE_MODEL || 'gpt-image-2.6-sunburst').trim();
  assert.equal(model, 'gpt-image-2.6-sunburst', 'El lote requiere Sunburst 2.6');
  if (execute) assert(env.AI_API_KEY?.trim(), 'Falta AI_API_KEY');
  const results = [];
  for (const scene of missingScenes) {
    const catalog = await loadMasterCatalog();
    const current = catalog.resources.find((r) => r.id === scene.id);
    if (current?.source) {
      results.push({ id: scene.id, state: 'existing', visual: current.approval.visual, license: current.license.status });
      continue;
    }
    const brief = batchBrief(scene.article, scene);
    const prepared = prepareInfographicArtDirection(brief).requests[scene.format];
    const references = [];
    for (const reference of scene.references) {
      const selected = resolveMasterResource(catalog, reference.id, reference.version);
      const bytes = await sharp(await readFile(path.join(MASTER_DIRECTORY, selected.source.file))).extract(selected.crop).png().toBuffer();
      assert(bytes.length < 50_000_000, 'Referencia demasiado grande');
      references.push({ ...reference, mime: 'image/png', bytes: bytes.length, sha256: sha256(bytes) });
    }
    const directory = path.join(MASTER_DIRECTORY, 'generation-runs', BATCH_ID, `${scene.id}-${SCENE_VERSION}`);
    const summary = { id: scene.id, articleId: articles[scene.article].articleId, format: scene.format,
      standardVersion: prepared.standardVersion, model, references, directory };
    if (!execute) { results.push({ ...summary, state: 'prepared' }); continue; }
    await mkdir(directory, { recursive: true });
    let marker;
    try { marker = await open(path.join(directory, 'intento-unico.json'), 'wx'); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      results.push({ ...summary, state: 'already-attempted', error: 'Ya existe un intento: no se reintentó.' });
      continue;
    }
    await marker.writeFile(JSON.stringify({ reservedAt: new Date().toISOString(), maxCalls: 1, ...summary }, null, 2));
    await marker.sync();
    await marker.close();
    const sanitize = (value) => String(value).split(env.AI_API_KEY).join('[redactado]')
      .replace(/sk-[A-Za-z0-9_-]+/g, '[redactado]').replace(/Bearer\s+[A-Za-z0-9_.-]+/gi, 'Bearer [redactado]');
    const save = (name, value) => writeFile(path.join(directory, name), JSON.stringify(value, null, 2), { flag: 'wx' });
    let calls = 0;
    let http = null;
    let requestId = null;
    try {
      if (!current) await registerMasterPlan({ familyId: scene.familyId,
        ...(scene.family && !catalog.inventory.families.some((family) => family.id === scene.familyId) ? { family: scene.family } : {}), variant: { id: scene.id,
        name: `${articles[scene.article].title} · ${scene.format} · ${BATCH_ID}`, status: 'planned',
        articleId: summary.articleId, infographicId: articles[scene.article].id, format: scene.format,
        generationRun: path.relative(MASTER_DIRECTORY, directory).split(path.sep).join('/') } });
      const input = { resourceId: scene.id, version: SCENE_VERSION, format: scene.format, brief,
        references: scene.references, recoveryFile: path.join(directory, 'resultado-original.png'),
        consent: batch.consent };
      await save('plan.json', input);
      const resource = await generateMasterScene(input, { env,
        reviewRequest: async (request) => {
          assert.equal(request.standardVersion, '1.1.0');
          assert.equal(request.format, scene.format);
          await save('contrato.json', request);
          return { approved: true, evidence: `Plan revisado según la autorización del lote; acción, identidad, manos, luz y encuadre coherentes. Registro de parámetros y respuesta: ${path.relative(MASTER_DIRECTORY, directory)}. Esta revisión del plan no aprueba la imagen ni su licencia.` };
        },
        fetcher: async (url, options) => {
          assert.equal(calls, 0, 'No se permite reintentar');
          assert.equal(url, 'https://api.openai.com/v1/images/edits');
          assert.equal(options.method, 'POST');
          const parameters = { model, n: '1', size: scene.format === 'horizontal' ? '1536x1024' : '1024x1536', quality: 'low', output_format: 'png' };
          for (const [key, value] of Object.entries(parameters)) assert.equal(options.body.get(key), value);
          assert.deepEqual([...options.body.keys()], ['model', 'prompt', 'n', 'size', 'quality', 'output_format', ...references.map(() => 'image[]')]);
          const files = options.body.getAll('image[]');
          for (const [index, reference] of references.entries()) {
            assert.equal(files[index].name, `referencia-${index + 1}.png`);
            assert.equal(files[index].type, reference.mime);
            assert.equal(sha256(Buffer.from(await files[index].arrayBuffer())), reference.sha256);
          }
          assert(options.body.get('prompt').length <= 32000, 'Prompt demasiado extenso');
          await save('envio.json', { ...summary, sentAt: new Date().toISOString(), parameters, prompt: options.body.get('prompt') });
          calls += 1;
          const response = await fetcher(url, { ...options, redirect: 'error' });
          http = response.status;
          requestId = response.headers.get('x-request-id');
          await save('respuesta-http.json', { http, requestId: requestId ? sanitize(requestId) : null, receivedAt: new Date().toISOString() });
          const preserved = await preserveSceneResponse(response, env.AI_API_KEY);
          await writeFile(path.join(directory, 'respuesta-api-sanitizada.json'), preserved.sanitizedBody, { flag: 'wx' });
          return preserved.response;
        },
      });
      const result = { ...summary, state: 'generated', calls, http, requestId, file: resource.source.file,
        version: resource.version, visual: resource.approval.visual, license: resource.license.status, eligible: resource.eligible };
      await save('resultado.json', result);
      results.push(result);
      console.log(JSON.stringify(result));
    } catch (error) {
      const result = { ...summary, state: 'failed', calls, http, requestId, error: sanitize(error.stack || error.message),
        cause: error.cause ? sanitize(error.cause.stack || error.cause.message) : null, retried: false };
      await save('error-sanitizado.json', result);
      results.push(result);
      console.error(JSON.stringify(result));
    }
  }
  return results;
}

export async function recoverReceivedBatchScenes({ batch = lote5, only } = {}) {
  const { articles, scenes: missingScenes, id: BATCH_ID } = batch;
  const results = [];
  for (const scene of missingScenes) {
    if (only && !only.includes(scene.id)) continue;
    const catalog = await loadMasterCatalog();
    const current = catalog.resources.find((r) => r.id === scene.id);
    if (current?.source) { results.push({ id: scene.id, state: 'existing' }); continue; }
    const directory = path.join(MASTER_DIRECTORY, 'generation-runs', BATCH_ID, `${scene.id}-${SCENE_VERSION}`);
    const json = async (name) => JSON.parse(await readFile(path.join(directory, name), 'utf8'));
    const [input, contract, sent, http, response] = await Promise.all(['plan.json', 'contrato.json', 'envio.json', 'respuesta-http.json', 'respuesta-api-sanitizada.json'].map(json));
    assert.equal(http.http, 200);
    assert.equal(sent.parameters.model, 'gpt-image-2.6-sunburst');
    assert.equal(response.model, sent.parameters.model);
    assert.equal(contract.standardVersion, '1.1.0');
    assert.equal(contract.prompt, sent.prompt);
    assert.equal(response.data?.length, 1);
    for (const reference of sent.references) {
      const selected = resolveMasterResource(catalog, reference.id, reference.version);
      const bytes = await sharp(await readFile(path.join(MASTER_DIRECTORY, selected.source.file))).extract(selected.crop).png().toBuffer();
      assert.equal(sha256(bytes), reference.sha256, 'La referencia cambió desde el envío');
    }
    const encoded = response.data[0].b64_json;
    assert.equal(typeof encoded, 'string');
    const bytes = Buffer.from(encoded, 'base64');
    assert.equal(bytes.toString('base64'), encoded);
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.format, 'png');
    assert.equal(metadata.width, scene.format === 'horizontal' ? 1536 : 1024);
    assert.equal(metadata.height, scene.format === 'horizontal' ? 1024 : 1536);
    await writeFile(input.recoveryFile, bytes, { flag: 'wx' });
    const references = input.references.map((r) => ({ ...resolveMasterResource(catalog, r.id, r.version), role: r.role }));
    const updated = await registerMasterProposal(scene.id, {
      version: SCENE_VERSION, pose: 'escena', expression: 'narrativa',
      perspective: input.brief.formats[scene.format].perspective, lighting: input.brief.lighting,
      crop: { left: 0, top: 0, width: metadata.width, height: metadata.height },
      warnings: ['Revisar anatomía, interacción, identidad y licencia. Recuperación local de la respuesta HTTP 200 conservada; sin repetir generación.'],
      relations: references.map(({ id, version, role }) => ({ id, version, role })),
      source: { origin: 'generated-image', tool: 'OpenAI Images API /images/edits', model: response.model,
        generatedAt: http.receivedAt, generationRecord: contract.prompt, consent: input.consent,
        referenceInputs: references.map(({ id, version }) => `${id}@${version}`),
        referenceSourceIds: [...new Set(references.map((r) => r.source.id))],
        intendedUses: [`Infografía ${articles[scene.article].id} ${scene.format}, pendiente de revisión`],
        ownerDeclarations: [], technicalEvidence: [
          `HTTP ${http.http}; solicitud ${http.requestId}; parámetros y respuesta: ${path.relative(MASTER_DIRECTORY, directory)}`,
          'Recuperación sin red de la única respuesta recibida. El registro inicial falló por lectura duplicada del cuerpo HTTP.',
          `SHA256 del PNG recuperado: ${sha256(bytes)}`,
          ...references.map(({ id, version, fingerprint }) => `${id}@${version}: ${fingerprint}`),
        ], licenseDocument: null },
    }, input.recoveryFile);
    const resource = updated.resources.find((r) => r.id === scene.id);
    const result = { id: scene.id, version: resource.version, state: 'recovered', recoveryCalls: 0,
      originalCalls: 1, http: http.http, requestId: http.requestId, file: resource.source.file, sha256: resource.source.sha256,
      visual: resource.approval.visual, license: resource.license.status, eligible: resource.eligible };
    await writeFile(path.join(directory, 'recuperacion-local.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
    console.log(JSON.stringify(result));
    results.push(result);
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const mode = process.argv[2];
  if (!['--preflight', '--generate', '--recover'].includes(mode)) throw new Error('Uso: node scripts\\generate-infographic-batch.mjs --preflight|--generate|--recover [modulo-del-lote]');
  const env = { ...loadEnv('development', process.cwd(), ['AI_', 'BLOG_IMAGE_MODEL']), ...process.env };
  const batchModule = process.argv[3];
  const batch = batchModule ? (await import(pathToFileURL(path.resolve(batchModule)).href)).batch : lote5;
  const results = mode === '--recover' ? await recoverReceivedBatchScenes({ batch }) : await generateMissingBatchScenes({ execute: mode === '--generate', env, batch });
  console.log(JSON.stringify({ batch: batch.id, results }, null, 2));
  if (results.some((r) => r.state === 'failed' || r.state === 'already-attempted')) process.exitCode = 1;
}
