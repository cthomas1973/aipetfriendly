import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), maybeSingle: vi.fn(), post: vi.fn(), insert: vi.fn(), upload: vi.fn(), branding: vi.fn(), hook: vi.fn(), voice: vi.fn(), words: vi.fn(),
  reelVideo: vi.fn(), kenBurns: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('../api/cron/generate-blog-post.js', () => ({
  SITE_URL: 'https://www.aipetfriendly.ar', getEnvOrThrow: (name) => name, sendJson: (_res, status, body) => ({ status, body }),
  uploadSocialDraftMedia: mocks.upload, buildBrandingLayers: mocks.branding,
  getSupabaseAdminClient: () => ({
    from: (table) => table === 'admin_users'
      ? { select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }
      : table === 'blog_posts' ? { select: () => ({ eq: () => ({ maybeSingle: mocks.post }) }) }
        : { insert: (row) => { mocks.insert(row); return { select: () => ({ single: async () => ({ data: { id: 'social-1' }, error: null }) }) }; } },
  }),
}));
vi.mock('../api/cron/generate-blog-social-video.js', () => ({ generateKenBurnsVideoWithBranding: mocks.kenBurns }));
vi.mock('../api/cron/_social-video-audio-captions.js', () => ({
  generateReelHookScript: mocks.hook, generateVoiceOverAudio: mocks.voice, transcribeAudioWithWordTimestamps: mocks.words,
  generateReelVideoWithAudioAndCaptions: mocks.reelVideo,
}));
import handler from '../api/admin/generate-guide-reel.js';

const published = { id: 'post-1', title: 'Cómo elegir un transportador', slug: 'como-elegir-un-transportador', content: 'Texto del artículo.', meta_description: 'Resumen.',
  status: 'published', image_url: 'https://cdn.test/portada.png', editorial_metadata: { infographic_url: 'https://www.aipetfriendly.ar/api/infographic?id=x&version=1.0.0&format=horizontal' } };
const request = (body) => ({ method: 'POST', headers: { authorization: 'Bearer prueba' }, body });

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'admin-real' } }, error: null });
  mocks.maybeSingle.mockResolvedValue({ data: { user_id: 'admin-real' }, error: null });
  mocks.post.mockResolvedValue({ data: published, error: null });
  mocks.upload.mockResolvedValue('https://storage.test/reel.mp4');
  mocks.branding.mockResolvedValue({ bannerLayer: null, logoLayer: null });
  mocks.hook.mockResolvedValue('guion'); mocks.voice.mockResolvedValue(Buffer.from('audio')); mocks.words.mockResolvedValue([]);
  mocks.reelVideo.mockResolvedValue({ buffer: Buffer.from('video'), effectName: 'zoom' });
  const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#abcdef' } }).png().toBuffer();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(png, { status: 200 })));
});

describe('reel de una guía (sin cambios)', () => {
  it('sigue generando el borrador de la guía con su portada y source guide_manual', async () => {
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#abcdef' } }).png().toBuffer();
    vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('guides-feed.json')
      ? new Response(JSON.stringify([{ slug: 'guia', title: 'Guía', summary: 'Resumen de la guía.', coverImageSrc: '/guides/guia.png' }]), { status: 200 })
      : new Response(png, { status: 200 })));
    const response = await handler(request({ slug: 'guia' }), {});
    expect(response).toMatchObject({ status: 200, body: { success: true, socialPostId: 'social-1', hasAudio: true } });
    expect(fetch).toHaveBeenCalledWith('https://www.aipetfriendly.ar/guides/guia.png');
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ media_type: 'video', status: 'draft', source: 'guide_manual',
      caption: expect.stringContaining('/guias/guia') }));
    expect(mocks.insert.mock.calls[0][0]).not.toHaveProperty('source_ref_id');
  });
});

describe('reel de un artículo del blog', () => {
  it('usa la infografía elegida (no la portada), crea un borrador de video vinculado al artículo y no publica', async () => {
    const response = await handler(request({ type: 'blog', postId: 'post-1', image: 'infographic' }), {});
    expect(response).toMatchObject({ status: 200, body: { success: true, socialPostId: 'social-1', hasAudio: true, image: 'infographic' } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(published.editorial_metadata.infographic_url);
    const base = mocks.reelVideo.mock.calls[0][0];
    expect(await sharp(base).metadata()).toMatchObject({ width: 1080, height: 1080 });
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ media_type: 'video', status: 'draft', source: 'blog_manual', source_ref_id: 'post-1',
      caption: expect.stringContaining('/blog/como-elegir-un-transportador') }));
  });

  it('usa la portada cuando se elige portada y cae al video mudo si falla el audio', async () => {
    mocks.hook.mockRejectedValueOnce(new Error('sin audio'));
    mocks.kenBurns.mockResolvedValue({ buffer: Buffer.from('mudo'), effectName: 'zoom' });
    const response = await handler(request({ type: 'blog', postId: 'post-1', image: 'cover' }), {});
    expect(response).toMatchObject({ status: 200, body: { hasAudio: false, image: 'cover' } });
    expect(fetch).toHaveBeenCalledWith(published.image_url);
  });

  it('no reemplaza la infografía por la portada si el artículo no tiene infografía', async () => {
    mocks.post.mockResolvedValue({ data: { ...published, editorial_metadata: { infographic_url: '' } }, error: null });
    const response = await handler(request({ type: 'blog', postId: 'post-1', image: 'infographic' }), {});
    expect(response).toMatchObject({ status: 400, body: { error: expect.stringContaining('no tiene infografía') } });
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('solo admite artículos publicados y exige una elección válida y sesión de administrador', async () => {
    mocks.post.mockResolvedValue({ data: { ...published, status: 'draft' }, error: null });
    expect((await handler(request({ type: 'blog', postId: 'post-1', image: 'cover' }), {})).status).toBe(404);
    expect((await handler(request({ type: 'blog', postId: 'post-1', image: 'otra' }), {})).status).toBe(400);
    expect((await handler(request({ type: 'blog', image: 'cover' }), {})).status).toBe(400);
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await handler(request({ type: 'blog', postId: 'post-1', image: 'cover' }), {})).status).toBe(500);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
