import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { sha256 } from './catalog.mjs';
import { verifyPrivateStorageImage } from './private-storage-integrity.mjs';

describe('verificacion de bytes privados', () => {
  it('lee y comprueba bytes, formato y dimensiones, rechazando datos incompatibles', async () => {
    const bytes = await sharp({ create: { width: 20, height: 10, channels: 3, background: '#abcdef' } }).png().toBuffer();
    const expected = { path: `sha256/${sha256(bytes)}`, sha256: sha256(bytes), format: 'png', width: 20, height: 10 };
    const client = { rpc: async () => ({ data: bytes.toString('base64'), error: null }) };
    expect(await verifyPrivateStorageImage(client, expected)).toMatchObject({ sha256: expected.sha256, width: 20, height: 10 });
    const altered = { rpc: async () => ({ data: Buffer.from('alterado').toString('base64'), error: null }) };
    await expect(verifyPrivateStorageImage(altered, expected)).rejects.toThrow('SHA-256');
    await expect(verifyPrivateStorageImage(client, { ...expected, width: 10 })).rejects.toThrow('dimensiones');
    await expect(verifyPrivateStorageImage(client, { ...expected, path: 'otra' })).rejects.toThrow('integridad');
  });
});
