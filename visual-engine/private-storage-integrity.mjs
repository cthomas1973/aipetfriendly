import sharp from 'sharp';
import { sha256 } from './catalog.mjs';

// Solo el servidor puede leer la tabla privada mediante la RPC reservada.
export async function readVerifiedPrivateStorageImage(client, expected) {
  if (!expected || typeof expected.path !== 'string'
    || expected.path !== `sha256/${expected.sha256}`
    || !/^[a-f0-9]{64}$/.test(expected.sha256)
    || !['png', 'jpeg', 'webp'].includes(expected.format)) {
    throw new Error('Datos de integridad incompletos');
  }
  const { data, error } = await client.rpc('service_read_visual_object', { p_path: expected.path });
  if (error) throw new Error(`No se pudo leer el archivo privado: ${error.message}`);
  if (typeof data !== 'string' || !data) throw new Error('Archivo privado no disponible');
  const bytes = Buffer.from(data, 'base64');
  if (sha256(bytes) !== expected.sha256) throw new Error('El SHA-256 del archivo privado no coincide');
  const image = sharp(bytes, { limitInputPixels: 40_000_000 });
  const metadata = await image.metadata();
  if (metadata.format !== expected.format
    || (expected.width !== undefined && metadata.width !== expected.width)
    || (expected.height !== undefined && metadata.height !== expected.height)) {
    throw new Error('El formato o las dimensiones del archivo privado no coinciden');
  }
  await image.stats();
  return { bytes, sha256: expected.sha256, format: metadata.format, width: metadata.width, height: metadata.height };
}

export async function verifyPrivateStorageImage(client, expected) {
  const { bytes: _bytes, ...metadata } = await readVerifiedPrivateStorageImage(client, expected);
  return metadata;
}
