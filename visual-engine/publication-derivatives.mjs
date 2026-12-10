import sharp from 'sharp';
import { sha256 } from './catalog.mjs';

export const DERIVATIVE_VERSION = '1.0.0';
export const IMPORT_BASE64_LIMIT = 4_300_000;

export async function createPublicationDerivative(original, { format, delivery = 'import' }) {
  if (!['horizontal', 'vertical'].includes(format) || !['import', 'blog', 'instagram'].includes(delivery)) {
    throw new Error('Formato o destino de infografia invalido');
  }
  const source = await sharp(original, { limitInputPixels: 40_000_000 }).metadata();
  if (source.format !== 'png' || source.pages > 1 || !source.width || !source.height
    || (format === 'horizontal' ? source.width <= source.height : source.height <= source.width)
    || (delivery === 'blog' && format !== 'horizontal')) {
    throw new Error('El original no corresponde al formato de publicacion');
  }
  let pipeline = sharp(original, { limitInputPixels: 40_000_000 });
  let encoding, transform;
  if (delivery === 'import') {
    encoding = 'png';
    transform = { compressionLevel: 9, adaptiveFiltering: true, lossless: true };
    pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
  } else if (delivery === 'blog') {
    encoding = 'webp';
    transform = { quality: 94, effort: 4, resize: false };
    pipeline = pipeline.toColourspace('srgb').webp({ quality: 94, effort: 4 });
  } else {
    const ratio = source.width / source.height;
    if (format === 'horizontal' ? ratio < 0.8 || ratio > 1.91 : Math.abs(ratio - 9 / 16) > 0.001) {
      throw new Error('Relacion de aspecto incompatible con Instagram');
    }
    encoding = 'jpeg';
    transform = { quality: 94, chromaSubsampling: '4:4:4', maxWidth: format === 'horizontal' ? 1440 : 1080,
      product: format === 'horizontal' ? 'feed' : 'stories', colourspace: 'srgb' };
    pipeline = pipeline.resize({ width: transform.maxWidth, withoutEnlargement: true })
      .flatten({ background: '#FAF7EF' }).toColourspace('srgb')
      .jpeg({ quality: 94, chromaSubsampling: '4:4:4' });
  }
  const bytes = await pipeline.toBuffer();
  const metadata = await sharp(bytes).metadata();
  if (delivery === 'import') {
    if (bytes.toString('base64').length > IMPORT_BASE64_LIMIT) throw new Error('El PNG optimizado sigue superando el limite de importacion');
    const pixels = await Promise.all([original, bytes].map((image) => sharp(image).ensureAlpha().raw().toBuffer()));
    if (!pixels[0].equals(pixels[1])) throw new Error('La optimizacion PNG modifico pixeles del original');
  }
  if (delivery === 'instagram' && bytes.length > 8_000_000) throw new Error('El JPEG supera los 8 MB de Instagram');
  return { bytes, contentType: `image/${encoding}`, extension: encoding === 'jpeg' ? 'jpg' : encoding,
    evidence: { derivativeVersion: DERIVATIVE_VERSION, delivery, format, encoding, transform,
      sourceSha256: sha256(original), sha256: sha256(bytes), byteLength: bytes.length,
      width: metadata.width, height: metadata.height,
      ...(delivery === 'import' ? { pixelIdentical: true, base64Length: bytes.toString('base64').length } : {}) } };
}
