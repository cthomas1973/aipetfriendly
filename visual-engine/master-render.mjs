import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { sha256 } from './catalog.mjs';
import { loadMasterCatalog, MASTER_DIRECTORY, resolveMasterResource } from './master-catalog.mjs';

export async function renderMasterComposition({ width, height, assets }, { directory = MASTER_DIRECTORY } = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 4096 || height > 4096
    || !Array.isArray(assets) || !assets.length || assets.length > 50) throw new Error('Composicion invalida');
  const catalog = await loadMasterCatalog({ directory });
  const originals = new Map();
  const layers = [];
  for (const asset of assets) {
    if (!asset || typeof asset.id !== 'string' || typeof asset.version !== 'string'
      || !['left', 'top', 'width', 'height'].every((key) => Number.isInteger(asset[key]))
      || asset.left < 0 || asset.top < 0 || asset.width < 1 || asset.height < 1
      || asset.left + asset.width > width || asset.top + asset.height > height) throw new Error('Posicion o recurso invalido');
    const resource = resolveMasterResource(catalog, asset.id, asset.version);
    if (!originals.has(resource.source.file)) {
      const bytes = await readFile(path.join(directory, resource.source.file));
      if (sha256(bytes) !== resource.source.sha256) throw new Error('Original modificado durante la composicion');
      originals.set(resource.source.file, bytes);
    }
    const input = await sharp(originals.get(resource.source.file)).extract(resource.crop)
      .resize(asset.width, asset.height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    layers.push({ input, left: asset.left, top: asset.top });
  }
  const bytes = await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers).png().toBuffer();
  return { bytes, visualApproval: 'pending', license: 'pending-verification', eligible: false };
}
