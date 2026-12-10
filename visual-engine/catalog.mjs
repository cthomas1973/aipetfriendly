import { readFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import { STYLE_ID } from './brand.mjs';

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const catalogUrl = new URL('./catalog/', import.meta.url);
const categories = ['dogs', 'cats', 'people', 'objects', 'care', 'scenarios', 'graphics'];

export async function loadCatalog() {
  const index = JSON.parse(await readFile(new URL('index.json', catalogUrl), 'utf8'));
  const characterIndex = JSON.parse(await readFile(new URL('characters.json', catalogUrl), 'utf8'));
  const resources = [];
  const ids = new Set();
  const hashes = new Set();
  for (const resource of index.resources) {
    if (!/^aipf\.[a-z0-9.-]+$/.test(resource.id) || ids.has(resource.id)) throw new Error('ID de recurso invalido o duplicado');
    ids.add(resource.id);
    if (!categories.includes(resource.category) || resource.styleId !== STYLE_ID || resource.format !== 'svg'
      || !['pending', 'approved', 'archived'].includes(resource.status)
      || !/^\d+\.\d+\.\d+$/.test(resource.version)
      || !['tags', 'themes', 'species', 'variants', 'colors'].every((key) => Array.isArray(resource[key]) && resource[key].length)
      || !resource.source?.creator || !resource.source.origin || !resource.source.license
      || !/^\d{4}-\d{2}-\d{2}$/.test(resource.addedAt)) throw new Error(`Metadatos incompletos: ${resource.id}`);
    if (!/^assets\/[a-z0-9-]+\.svg$/.test(resource.file) || resource.source.licenseFile !== 'LICENSE.txt') throw new Error('Ruta de catalogo no autorizada');
    if (resource.viewBox?.join(' ') !== `0 0 ${resource.dimensions.width} ${resource.dimensions.height}`
      || !resource.anchor?.every(Number.isFinite) || resource.anchor.length !== 2) throw new Error(`Geometria invalida: ${resource.id}`);
    const svg = await readFile(new URL(resource.file, catalogUrl), 'utf8');
    validateSvg(svg, resource);
    const hash = sha256(svg);
    if (hashes.has(hash)) throw new Error('Recurso equivalente: SVG duplicado');
    hashes.add(hash);
    resources.push({ ...resource, sha256: hash, svg });
  }
  if (characterIndex.schemaVersion !== 1) throw new Error('Version de personajes no admitida');
  validateCharacters(characterIndex.characters, resources);
  await readFile(new URL('LICENSE.txt', catalogUrl));
  return { version: index.version, resources, characters: characterIndex.characters };
}

export function validateCharacters(characters, resources) {
  if (!Array.isArray(characters)) throw new Error('Registro de personajes invalido');
  const ids = new Set();
  for (const character of characters) {
    if (!/^aipf\.character\.[a-z0-9-]+$/.test(character.id) || ids.has(character.id)
      || !character.name || !['dog', 'cat', 'human', 'other'].includes(character.species)
      || !/^\d+\.\d+\.\d+$/.test(character.version) || character.styleId !== STYLE_ID
      || !['pending', 'approved', 'archived'].includes(character.status)
      || !character.source?.creator || character.source.origin !== 'original-svg'
      || !character.source.license || character.source.licenseFile !== 'LICENSE.txt'
      || !character.identity?.silhouette || !character.identity.proportions
      || !character.identity.features?.length || !character.identity.palette?.length
      || !character.identity.accessories?.length || !character.identity.lighting
      || !/^#[0-9A-F]{6}$/i.test(character.identity.contour?.color)
      || !(character.identity.contour.width > 0)
      || !Array.isArray(character.variants) || !character.variants.includes(character.masterResourceId)
      || new Set(character.variants).size !== character.variants.length) throw new Error(`Identidad de personaje invalida: ${character.id}`);
    ids.add(character.id);
    for (const id of character.variants) {
      const variant = resources.find((r) => r.id === id);
      if (!variant || variant.character?.id !== character.id || variant.character.version !== character.version
        || !variant.character.pose || !variant.character.expression || !variant.perspective
        || variant.styleId !== character.styleId || variant.lighting !== character.identity.lighting
        || (character.species === 'human' ? variant.category !== 'people' : !variant.species.includes(character.species))
        || !Array.isArray(variant.character.accessories)
        || character.identity.accessories.some((accessory) => !variant.character.accessories.includes(accessory))
        || character.identity.palette.some((color) => !variant.colors.includes(color) || !variant.svg.includes(color))
        || !variant.svg.includes(character.identity.contour.color)) throw new Error(`Variante inconsistente con personaje: ${id}`);
    }
  }
  for (const resource of resources) {
    if (resource.character && !characters.some((c) => c.id === resource.character.id && c.variants.includes(resource.id))) throw new Error(`Variante sin personaje registrado: ${resource.id}`);
  }
}

function validateSvg(svg, resource) {
  const allowed = new Set(['svg', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'g', 'path', 'ellipse', 'circle', 'rect']);
  for (const [, tag] of svg.matchAll(/<\/?([A-Za-z][\w:-]*)\b/g)) {
    if (!allowed.has(tag)) throw new Error(`Elemento SVG no permitido: ${tag}`);
  }
  if (/<!|<\?|(?:href|style)\s*=|\bon[a-z]+\s*=|<text\b/i.test(svg)) throw new Error('SVG con contenido activo, externo o texto incorporado');
  for (const [, ref] of svg.matchAll(/url\(([^)]+)\)/g)) if (!/^#[a-zA-Z][\w-]*$/.test(ref)) throw new Error('Referencia SVG externa');
  const viewBox = svg.match(/\bviewBox="([^"]+)"/)?.[1];
  if (viewBox !== resource.viewBox.join(' ')) throw new Error(`viewBox distinto de metadatos: ${resource.id}`);
}

export function selectResources(request, catalog, { previewPending = false } = {}) {
  const selected = new Map();
  const missing = [];
  const allowed = (status) => status === 'approved' || (previewPending && status === 'pending');
  for (const need of request.resources) {
    const candidates = catalog.resources.filter((asset) => {
      const character = asset.character && catalog.characters.find((c) => c.id === asset.character.id);
      const identityMatches = need.character
        ? asset.character?.id === need.character.id && asset.character.version === need.character.version
          && ['pose', 'expression'].every((key) => !need.character[key] || need.character[key] === asset.character[key])
          && (!need.character.perspective || need.character.perspective === asset.perspective)
          && (!need.character.accessories || need.character.accessories.every((a) => asset.character.accessories.includes(a)))
        : !asset.character || request.preferredAssets?.includes(asset.id);
      return allowed(asset.status) && (!asset.character || (character && allowed(character.status))) && identityMatches
      && asset.styleId === request.styleId
      && request.species.every((species) => asset.species.includes(species))
      && !asset.tags.some((tag) => request.constraints.forbiddenTags.includes(tag))
      && need.tags.every((tag) => asset.tags.includes(tag));
    });
    candidates.sort((a, b) => Number(request.preferredAssets?.includes(b.id) || false) - Number(request.preferredAssets?.includes(a.id) || false) || a.id.localeCompare(b.id));
    if (!candidates.length) missing.push({ ...need, reason: need.character
      ? `Falta variante compatible de ${need.character.id} @ ${need.character.version}: pose ${need.character.pose || 'cualquiera'}, expresion ${need.character.expression || 'cualquiera'}, perspectiva ${need.character.perspective || 'cualquiera'}. Proponer variante para revision; no sustituir el personaje.`
      : 'No hay recurso aprobado compatible; revisar variantes/combinaciones antes de proponer uno nuevo.' });
    else selected.set(need.role, candidates[0]);
  }
  return { selected, missing };
}

export function namespaceSvg(svg, prefix) {
  return svg.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '')
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}-${id})`);
}
