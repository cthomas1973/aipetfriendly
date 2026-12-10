import { readFile } from 'node:fs/promises';
import { loadCatalog, selectResources, sha256 } from './catalog.mjs';
import { composeVisual } from './compose.mjs';
import { renderComposition } from './render.mjs';
import { validateRequest } from './quality.mjs';
import { LEGACY_INFOGRAPHIC_WARNING } from './art-direction.mjs';

export { renderMasterComposition } from './master-render.mjs';

export const ENGINE_VERSION = '0.2.0';

/** @param {import('./contracts').VisualRequest} request
 * @param {import('./contracts').RenderOptions} options
 * @returns {Promise<import('./contracts').VisualResult>}
 */
export async function generateVisual(request, options = {}) {
  validateRequest(request);
  if (Object.keys(options).some((key) => key !== 'previewPending') || (options.previewPending !== undefined && typeof options.previewPending !== 'boolean')) throw new Error('Opciones de render invalidas');
  const catalog = await loadCatalog();
  const { selected, missing } = selectResources(request, catalog, options);
  if (missing.length) return { status: 'needs-assets', missing, warnings: ['No se crean ni se aprueban recursos automaticamente.'] };
  const composition = composeVisual(request);
  const resources = [...new Map([...selected.values()].map(({ svg, ...resource }) => [resource.id, resource])).values()].sort((a, b) => a.id.localeCompare(b.id));
  const characters = catalog.characters.filter((c) => resources.some((r) => r.character?.id === c.id));
  const typographyHash = sha256(await readFile(new URL('./assets/fonts/Baloo2-Bold.ttf', import.meta.url)));
  const fingerprint = sha256(JSON.stringify({ engine: ENGINE_VERSION, request, composition, resources, characters, typographyHash }));
  const result = await renderComposition(composition, selected, request);
  if (resources.some((r) => r.status === 'pending') || characters.some((c) => c.status === 'pending')) result.quality.warnings.push('Vista previa con recursos o personajes pendientes; no apta para publicacion hasta su aprobacion.');
  if (request.piece === 'infographic') result.quality.warnings.push(LEGACY_INFOGRAPHIC_WARNING);
  return { status: 'rendered', ...result, composition, resources, characters, fingerprint };
}
