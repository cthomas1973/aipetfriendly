import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { layoutText } from './typography.mjs';
import { LOGO_SHA256, EDITORIAL_PALETTE as C } from './brand.mjs';
import { namespaceSvg, sha256 } from './catalog.mjs';
import { contrastRatio, validateComposition, VisualValidationError } from './quality.mjs';

export async function renderComposition(composition, selected, request) {
  const boxes = [];
  const assetBoxes = [];
  const layers = [];
  const backgrounds = [];
  for (const node of composition.nodes) {
    if (node.kind === 'rect') {
      layers.push(`<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${node.radius || 0}" fill="${node.fill}"/>`);
      backgrounds.push(node);
    } else if (node.kind === 'text') {
      const result = layoutText(node.text, { size: node.size, minSize: node.size, maxWidth: node.width, maxHeight: node.maxLines * (node.size + 6), maxLines: node.maxLines });
      const box = { id: node.id, text: node.text, left: node.x,
        top: node.y + result.top, right: node.x + Math.max(...result.measured.map((m) => m.width)), bottom: node.y + result.bottom,
        size: node.size, role: node.role };
      const background = [...backgrounds].reverse().find((r) => box.left >= r.x && box.right <= r.x + r.width && box.top >= r.y && box.bottom <= r.y + r.height);
      if (contrastRatio(node.color, background?.fill || C.paper) < 4.5) throw new VisualValidationError('contrast', `Contraste insuficiente: ${node.id}`);
      boxes.push(box);
      layers.push(result.measured.map(({ path, bounds }, i) => `<path transform="translate(${node.x - bounds.x1} ${node.y + i * result.leading})" d="${path.toPathData(2)}" fill="${node.color}" stroke="${node.color}" stroke-width="${node.size * .025}" stroke-linejoin="round"/>`).join(''));
    } else if (node.kind === 'asset') {
      const resource = selected.get(node.role);
      if (!resource) throw new Error(`Falta recurso para el rol ${node.role}`);
      if (node.mirror && !resource.allowMirror) throw new Error(`El recurso no admite reflejo: ${resource.id}`);
      const scale = Math.min(node.width / resource.dimensions.width, node.height / resource.dimensions.height);
      const width = resource.dimensions.width * scale;
      const height = resource.dimensions.height * scale;
      const x = node.x + (node.width - width) / 2;
      const y = node.y + (node.height - height) / 2;
      assetBoxes.push({ id: node.id, left: x, top: y, right: x + width, bottom: y + height, overlapGroup: node.overlapGroup });
      const transform = node.mirror ? `translate(${x + width} ${y}) scale(${-scale} ${scale})` : `translate(${x} ${y}) scale(${scale})`;
      layers.push(`<g transform="${transform}">${namespaceSvg(resource.svg, node.id)}</g>`);
    } else throw new Error('Nodo de composicion desconocido');
  }
  const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
  if (sha256(logo) !== LOGO_SHA256) throw new Error('Logo oficial alterado');
  const size = request.piece === 'infographic' ? { width: 132, height: 125, left: 48, top: 2133 } : { width: 97, height: 90, left: 48, top: 980 };
  assetBoxes.push({ id: 'official-logo', left: size.left, top: size.top, right: size.left + size.width, bottom: size.top + size.height, overlapGroup: 'logo' });
  const quality = validateComposition(composition, boxes, assetBoxes, request);
  const logoImage = await sharp(logo).resize({ width: size.width, height: size.height, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${composition.width}" height="${composition.height}" viewBox="0 0 ${composition.width} ${composition.height}">${layers.join('')}<image x="${size.left}" y="${size.top}" width="${size.width}" height="${size.height}" preserveAspectRatio="xMinYMin meet" href="data:image/png;base64,${logoImage.toString('base64')}"/></svg>`;
  let bytes;
  if (request.output.format === 'svg') bytes = Buffer.from(svg);
  else {
    const image = sharp(Buffer.from(svg));
    bytes = request.output.format === 'webp' ? await image.webp({ lossless: true }).toBuffer() : await image.png().toBuffer();
    const metadata = await sharp(bytes).metadata();
    if (metadata.width !== composition.width || metadata.height !== composition.height || metadata.format !== request.output.format) throw new Error('Salida raster distinta a la solicitada');
  }
  return { bytes, svg, quality };
}
