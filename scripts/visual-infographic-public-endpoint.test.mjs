import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { sha256 } from '../visual-engine/catalog.mjs';

const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../api/cron/generate-blog-post.js', () => ({
  getEnvOrThrow: () => 'bucket-privado',
  getSupabaseAdminClient: () => ({}),
  sendJson: (res, status, body) => res.status(status).json(body),
}));
vi.mock('../api/admin/_infographic-service.js', () => ({ readPublishedInfographic: mocks.read }));
import handler from '../api/admin/_infographic-public.js';

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
  };
}

describe('entrega publica de infografias', () => {
  beforeEach(() => vi.clearAllMocks());
  const query = { id: 'infographic-test', version: '1.0.0', format: 'horizontal' };

  it('entrega solo bytes verificados y no los almacena en cache', async () => {
    const bytes = Buffer.from('archivo verificado');
    mocks.read.mockResolvedValueOnce({ bytes });
    const res = response();
    await handler({ method: 'GET', query }, res);
    expect(res.code).toBe(200);
    expect(res.body).toEqual(bytes);
    expect(res.headers).toMatchObject({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  });

  it('no entrega datos para versiones no publicadas o archivos alterados', async () => {
    mocks.read.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('SHA-256 diferente'));
    const missing = response();
    await handler({ method: 'GET', query }, missing);
    expect(missing.code).toBe(404);
    const failed = response();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try { await handler({ method: 'GET', query }, failed); } finally { log.mockRestore(); }
    expect(failed.code).toBe(503);
    expect(failed.body).toEqual({ error: 'Infografia no disponible' });
  });

  it('convierte solo despues de comprobar la publicacion y conserva la huella de origen', async () => {
    mocks.read.mockResolvedValueOnce(null);
    const blocked = response();
    await handler({ method: 'GET', query: { ...query, delivery: 'instagram' } }, blocked);
    expect(blocked.code).toBe(404);
    const bytes = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#faefdf' } }).png().toBuffer();
    for (const [delivery, encoding] of [['instagram', 'jpeg'], ['blog', 'webp']]) {
      mocks.read.mockResolvedValueOnce({ bytes });
      const res = response();
      await handler({ method: 'GET', query: { ...query, delivery } }, res);
      expect(res.code).toBe(200);
      expect(res.headers['Content-Type']).toBe(`image/${encoding}`);
      expect(res.headers['X-Visual-Source-Sha256']).toBe(sha256(bytes));
      expect((await sharp(res.body).metadata()).format).toBe(encoding);
    }
    const invalid = response();
    await handler({ method: 'GET', query: { ...query, format: 'vertical', delivery: 'blog' } }, invalid);
    expect(invalid.code).toBe(400);
  });
});
