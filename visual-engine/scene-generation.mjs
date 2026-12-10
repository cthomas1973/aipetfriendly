import { open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { sha256 } from './catalog.mjs';
import { loadMasterCatalog, MASTER_DIRECTORY, resolveMasterResource } from './master-catalog.mjs';
import { registerMasterProposal } from './master-review.mjs';
import { requestInfographicScene } from './art-direction.mjs';

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const versionPattern = /^\d+\.\d+\.\d+$/;

function providerConfig(env) {
  if (!text(env.AI_API_KEY)) throw new Error('Falta AI_API_KEY para el proveedor de imágenes');
  let url;
  try { url = new URL(env.AI_BASE_URL || 'https://api.openai.com/v1'); }
  catch { throw new Error('La URL del proveedor de imágenes es inválida'); }
  if (url.protocol !== 'https:' || url.host !== 'api.openai.com'
    || url.pathname.replace(/\/$/, '') !== '/v1' || url.username || url.password || url.search || url.hash) {
    throw new Error('La generación de escenas requiere la API oficial de OpenAI por HTTPS');
  }
  const model = (env.BLOG_IMAGE_MODEL || env.AI_IMAGE_MODEL || 'gpt-image-2.6-sunburst').trim();
  if (!/^gpt-image-[a-z0-9.-]+$/.test(model)) throw new Error('El modelo configurado no admite referencias de escena GPT Image');
  if (/^gpt-image-1(?:$|[.-])/.test(model)) {
    throw new Error('El modelo configurado fue retirado; configurá BLOG_IMAGE_MODEL o AI_IMAGE_MODEL con un modelo vigente compatible, como gpt-image-2.6-sunburst');
  }
  return { key: env.AI_API_KEY, model };
}

function targetResource(catalog, id, version) {
  const target = catalog.resources.find((resource) => resource.id === id);
  if (!target || target.category !== 'scenario' || !versionPattern.test(version)
    || version.localeCompare(target.version || '0.0.0', 'en', { numeric: true }) <= 0
    || (target.source && target.approval.visual !== 'adjustments')) {
    throw new Error('La escena debe estar planificada o tener ajustes solicitados y una versión nueva');
  }
  return target;
}

function referenceResources(catalog, references) {
  if (!Array.isArray(references) || !references.length || references.length > 16) throw new Error('Se requieren de una a dieciséis referencias elegibles');
  const keys = new Set();
  return references.map((reference) => {
    if (!reference || !text(reference.id) || !versionPattern.test(reference.version) || !text(reference.role)) {
      throw new Error('Referencia de escena incompleta');
    }
    const key = `${reference.id}@${reference.version}`;
    if (keys.has(key)) throw new Error('Referencia de escena duplicada');
    keys.add(key);
    return { ...resolveMasterResource(catalog, reference.id, reference.version), role: reference.role.trim() };
  });
}

async function referenceImage(directory, reference) {
  const bytes = await readFile(path.join(directory, reference.source.file));
  if (sha256(bytes) !== reference.source.sha256) throw new Error('La referencia original fue modificada');
  return sharp(bytes).extract(reference.crop).png().toBuffer();
}

export async function generateMasterScene(input, options = {}) {
  const { directory = MASTER_DIRECTORY, env = process.env, reviewRequest, fetcher = fetch } = options;
  if (!input || !text(input.resourceId) || !text(input.recoveryFile) || !text(input.consent)
    || typeof reviewRequest !== 'function' || typeof fetcher !== 'function') {
    throw new Error('Faltan escena, archivo de recuperación, consentimiento o revisión del plan');
  }
  if (input.brief?.specificInstructions !== undefined && typeof input.brief.specificInstructions !== 'string') {
    throw new Error('Las instrucciones particulares deben ser texto');
  }
  const provider = providerConfig(env);
  const catalog = await loadMasterCatalog({ directory });
  const target = targetResource(catalog, input.resourceId, input.version);
  const references = referenceResources(catalog, input.references);
  const images = await Promise.all(references.map((reference) => referenceImage(directory, reference)));
  const referenceList = references.map((ref, index) => `${index + 1}. ${ref.id}@${ref.version}: ${ref.role}`).join('\n');
  const brief = { ...input.brief, specificInstructions: [
    input.brief?.specificInstructions?.trim(),
    `Imágenes de referencia enviadas en este orden:\n${referenceList}\nConservá la identidad de los personajes; usá las imágenes como referencia, sin reproducir sus fondos como recortes pegados.`,
  ].filter(Boolean).join('\n') };
  const recoveryFile = path.resolve(input.recoveryFile);
  const handle = await open(recoveryFile, 'wx');
  let hasOutput = false;
  let reviewEvidence;
  let reviewedPrompt;
  try {
    const result = await requestInfographicScene(brief, input.format, {
      reviewRequest: async (request) => {
        const review = await reviewRequest(request);
        reviewEvidence = review?.evidence;
        reviewedPrompt = request.prompt;
        return review;
      },
      generateScene: async (request) => {
        const current = await loadMasterCatalog({ directory });
        if (targetResource(current, input.resourceId, input.version).fingerprint !== target.fingerprint
          || referenceResources(current, input.references).some((ref, index) => ref.fingerprint !== references[index].fingerprint)) {
          throw new Error('La escena o sus referencias cambiaron durante la revisión');
        }
        const body = new FormData();
        body.set('model', provider.model);
        body.set('prompt', request.prompt);
        body.set('n', '1');
        body.set('size', input.format === 'horizontal' ? '1536x1024' : '1024x1536');
        body.set('quality', 'low');
        body.set('output_format', 'png');
        images.forEach((bytes, index) => body.append('image[]', new Blob([bytes], { type: 'image/png' }), `referencia-${index + 1}.png`));
        let response;
        try {
          response = await fetcher('https://api.openai.com/v1/images/edits', {
            method: 'POST', headers: { Authorization: `Bearer ${provider.key}` }, body, signal: AbortSignal.timeout(180000),
          });
        } catch (error) {
          throw new Error('No se pudo completar la solicitud al proveedor; podría haber consumido créditos. No se reintentó.', { cause: error });
        }
        if (!response.ok) {
          const sanitize = (value) => value.split(provider.key).join('[redactado]')
            .replace(/(?:sk-|eyJ)[\w.-]+/g, '[redactado]').replace(/[\r\n]+/g, ' ').slice(0, 400);
          let code = '';
          let parameter = '';
          let message = '';
          const requestId = response.headers.get('x-request-id');
          const requestIdentifier = requestId && /^[a-z0-9_.-]{1,160}$/i.test(requestId)
            ? `; solicitud: ${sanitize(requestId)}` : '';
          try {
            const detail = await response.json();
            if (typeof detail?.error?.code === 'string' && /^[a-z0-9_-]{1,80}$/i.test(detail.error.code)) code = ` (${sanitize(detail.error.code)})`;
            if (typeof detail?.error?.param === 'string' && /^[a-z0-9_.[\]-]{1,80}$/i.test(detail.error.param)) parameter = `; parámetro: ${sanitize(detail.error.param)}`;
            if (typeof detail?.error?.message === 'string') {
              const sanitized = sanitize(detail.error.message);
              if (sanitized) message = `; detalle: ${sanitized}`;
            }
          } catch (error) {
            message = error instanceof SyntaxError
              ? '; detalle: respuesta del proveedor no es JSON válido'
              : '; detalle: no se pudo leer la respuesta del proveedor';
          }
          throw new Error(`Proveedor de imagen HTTP ${response.status}${code}${parameter}${message}${requestIdentifier}; no se reintentó`);
        }
        const data = await response.json();
        const encoded = data.data?.[0]?.b64_json;
        if (data.data?.length !== 1 || typeof encoded !== 'string' || encoded.length > 60000000
          || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
          throw new Error('El proveedor no devolvió una imagen válida; no se reintentó');
        }
        const bytes = Buffer.from(encoded, 'base64');
        if (!bytes.length || bytes.toString('base64') !== encoded) throw new Error('La imagen devuelta no es base64 válido');
        hasOutput = true;
        await handle.writeFile(bytes);
        await handle.sync();
        return bytes;
      },
    });
    const metadata = await sharp(result).metadata();
    const expected = input.format === 'horizontal' ? [1536, 1024] : [1024, 1536];
    if (metadata.format !== 'png' || metadata.width !== expected[0] || metadata.height !== expected[1]) {
      throw new Error(`La respuesta no es un PNG con las dimensiones esperadas; se conservó en ${recoveryFile}`);
    }
    const current = await loadMasterCatalog({ directory });
    if (targetResource(current, input.resourceId, input.version).fingerprint !== target.fingerprint
      || referenceResources(current, input.references).some((ref, index) => ref.fingerprint !== references[index].fingerprint)) {
      throw new Error(`La escena o sus referencias cambiaron; se conservó el resultado en ${recoveryFile}`);
    }
    const proposal = {
      version: input.version, pose: 'escena', expression: 'narrativa',
      perspective: brief.formats[input.format].perspective, lighting: brief.lighting,
      crop: { left: 0, top: 0, width: metadata.width, height: metadata.height },
      warnings: ['Escena generada: revisar anatomía, interacción, identidad y licencia antes de usarla.'],
      relations: references.map(({ id, version, role }) => ({ id, version, role })),
      source: {
        origin: 'generated-image', tool: 'OpenAI Images API /images/edits', model: provider.model,
        generatedAt: new Date().toISOString(), generationRecord: reviewedPrompt,
        consent: input.consent.trim(), referenceInputs: references.map(({ id, version }) => `${id}@${version}`),
        referenceSourceIds: [...new Set(references.map((ref) => ref.source.id))],
        intendedUses: ['Escena de infografía sujeta a revisión visual y licencia'],
        ownerDeclarations: [], technicalEvidence: [
          `Plan revisado: ${reviewEvidence.trim()}`,
          ...references.map(({ id, version, fingerprint }) => `${id}@${version}: ${fingerprint}`),
        ], licenseDocument: null,
      },
    };
    try {
      const updated = await registerMasterProposal(input.resourceId, proposal, recoveryFile, { directory });
      return updated.resources.find((resource) => resource.id === input.resourceId);
    } catch (error) {
      throw new Error(`No se pudo registrar la escena; el original se conservó en ${recoveryFile}`, { cause: error });
    }
  } catch (error) {
    if (hasOutput) throw new Error(`La escena no se pudo completar; el resultado recibido se conservó en ${recoveryFile}`, { cause: error });
    throw error;
  } finally {
    await handle.close();
    if (!hasOutput) await unlink(recoveryFile);
  }
}
