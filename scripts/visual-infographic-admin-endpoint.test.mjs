import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  register: vi.fn(),
  bind: vi.fn(),
  review: vi.fn(),
  list: vi.fn(),
  schedule: vi.fn(),
  attach: vi.fn(),
  publish: vi.fn(),
  upload: vi.fn(),
  previewAssociated: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('../api/cron/generate-blog-post.js', () => ({
  getEnvOrThrow: (name) => name,
  getSupabaseAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }),
  }),
  sendJson: (_res, status, body) => ({ status, body }),
}));
vi.mock('../api/admin/_infographic-service.js', () => ({
  registerRemoteInfographic: mocks.register,
  bindInfographicResourceOriginal: mocks.bind,
  reviewRemoteInfographic: mocks.review,
  listPublishedInfographics: mocks.list,
  scheduleInfographicSocialPost: mocks.schedule,
  attachBlogInfographic: mocks.attach,
  publishBlogInfographic: mocks.publish,
  uploadInfographicOriginal: mocks.upload,
  previewAssociatedInfographic: mocks.previewAssociated,
}));

import handler from '../api/admin/infographic-catalog.js';

describe('endpoint administrativo del catalogo de infografias', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'admin-real' } }, error: null });
    mocks.maybeSingle.mockResolvedValue({ data: { user_id: 'admin-real' }, error: null });
  });

  it('exige sesion y rol administrador', async () => {
    expect((await handler({ method: 'POST', headers: {}, body: {} }, {})).status).toBe(401);
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await handler({ method: 'POST', headers: { authorization: 'Bearer prueba' }, body: {} }, {})).status).toBe(403);
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it('usa la identidad autenticada en vez de aceptar un actor del cuerpo', async () => {
    const response = await handler({
      method: 'POST', headers: { authorization: 'Bearer prueba' },
      body: { action: 'register', input: { actor: 'otro', id: 'infographic-fixture' } },
    }, {});
    expect(response.status).toBe(200);
    expect(mocks.register).toHaveBeenCalledWith(expect.anything(), 'admin-real',
      { actor: 'otro', id: 'infographic-fixture' });
  });

  it('solo entrega al servicio de carga la identidad autenticada', async () => {
    mocks.upload.mockResolvedValue({ path: 'sha256/fixture' });
    const response = await handler({
      method: 'POST', headers: { authorization: 'Bearer prueba' },
      body: { action: 'upload', input: { actor: 'otro', base64: 'Zg==' } },
    }, {});
    expect(response.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledWith(expect.anything(), 'admin-real', { actor: 'otro', base64: 'Zg==' });
  });

  it('la vista previa asociada exige administrador, usa su identidad y no ejecuta ninguna operacion de escritura', async () => {
    mocks.previewAssociated.mockResolvedValue({ associated: false });
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    const denied = await handler({ method: 'POST', headers: { authorization: 'Bearer prueba' },
      body: { action: 'preview-associated', input: { blogPostId: 'post', format: 'horizontal' } } }, {});
    expect(denied.status).toBe(403);
    expect(mocks.previewAssociated).not.toHaveBeenCalled();
    const response = await handler({ method: 'POST', headers: { authorization: 'Bearer prueba' },
      body: { action: 'preview-associated', input: { actor: 'otro', blogPostId: 'post', format: 'vertical' } } }, {});
    expect(response).toEqual({ status: 200, body: { associated: false } });
    expect(mocks.previewAssociated).toHaveBeenCalledWith(expect.anything(), 'admin-real', { actor: 'otro', blogPostId: 'post', format: 'vertical' });
    for (const write of [mocks.register, mocks.bind, mocks.review, mocks.schedule, mocks.attach, mocks.publish, mocks.upload]) expect(write).not.toHaveBeenCalled();
  });
});
