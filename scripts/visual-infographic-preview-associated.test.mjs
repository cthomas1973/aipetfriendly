import { describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../visual-engine/private-storage-integrity.mjs', () => ({
  readVerifiedPrivateStorageImage: storage.read,
  verifyPrivateStorageImage: vi.fn(),
}));

import { previewAssociatedInfographic } from '../api/admin/_infographic-service.js';

const BLOG = '3e081ee9-0c40-4ddf-ad26-6bfdc8b1383c';
const file = (format, width, height) => ({ format, path: `sha256/${format}`, sha256: format.padEnd(64, '0'), width, height });

function fakeClient({ metadata, record }) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push(name);
      if (name === 'blog_editorial_revision_token') return { data: { post: { editorial_metadata: metadata }, token: 'x' }, error: null };
      if (name === 'service_get_visual_infographic') return { data: record, error: null };
      return { data: null, error: { message: `rpc inesperada: ${name} ${JSON.stringify(args)}` } };
    },
  };
}

describe('vista previa de la infografía asociada (solo lectura)', () => {
  const association = { id: 'infographic-demo', version: '1.1.0' };
  const record = (files) => ({ id: 'infographic-demo', version: '1.1.0', name: 'Demo', approval: 'approved', origin: { blogPostId: BLOG }, files });

  it('devuelve únicamente la variante pedida y solo usa consultas de lectura', async () => {
    storage.read.mockResolvedValue({ bytes: Buffer.from('imagen-vertical') });
    const client = fakeClient({ metadata: { visual_infographic: association }, record: record([file('horizontal', 1800, 1200), file('vertical', 1080, 1920)]) });
    const result = await previewAssociatedInfographic(client, 'admin', { blogPostId: BLOG, format: 'vertical' });
    expect(result).toMatchObject({ associated: true, id: 'infographic-demo', version: '1.1.0', name: 'Demo', approval: 'approved', format: 'vertical',
      available: { horizontal: true, vertical: true }, width: 1080, height: 1920 });
    expect(Buffer.from(result.image, 'base64').toString()).toBe('imagen-vertical');
    expect(storage.read).toHaveBeenCalledTimes(1);
    expect(storage.read).toHaveBeenCalledWith(client, expect.objectContaining({ path: 'sha256/vertical', format: 'png' }));
    expect(client.calls).toEqual(['blog_editorial_revision_token', 'service_get_visual_infographic']);
  });

  it('informa una variante faltante sin leer ni devolver otra imagen', async () => {
    storage.read.mockClear();
    const client = fakeClient({ metadata: { visual_infographic: association }, record: record([file('horizontal', 1800, 1200)]) });
    const result = await previewAssociatedInfographic(client, 'admin', { blogPostId: BLOG, format: 'vertical' });
    expect(result).toMatchObject({ associated: true, format: 'vertical', image: null, width: null, height: null, available: { horizontal: true, vertical: false } });
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('indica que no hay infografía asociada sin consultar la composición', async () => {
    const client = fakeClient({ metadata: {}, record: null });
    expect(await previewAssociatedInfographic(client, 'admin', { blogPostId: BLOG, format: 'horizontal' })).toEqual({ associated: false });
    expect(client.calls).toEqual(['blog_editorial_revision_token']);
  });

  it('rechaza una composición que pertenece a otro artículo y formatos inválidos', async () => {
    const client = fakeClient({ metadata: { visual_infographic: association }, record: { ...record([file('horizontal', 1800, 1200)]), origin: { blogPostId: 'otro' } } });
    await expect(previewAssociatedInfographic(client, 'admin', { blogPostId: BLOG, format: 'horizontal' })).rejects.toThrow('no corresponde a este articulo');
    await expect(previewAssociatedInfographic(client, 'admin', { blogPostId: BLOG, format: 'cuadrado' })).rejects.toThrow('Formato');
  });
});
