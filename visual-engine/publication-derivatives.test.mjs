import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createPublicationDerivative } from './publication-derivatives.mjs';
import { infographicInstagramBody, infographicInstagramDelivery } from '../supabase/functions/_shared/visualInfographicSocial.mjs';
import { sha256 } from './catalog.mjs';

const png = (width, height) => sharp({ create: { width, height, channels: 3, background: '#faefdf' } }).png().toBuffer();

describe('derivados exclusivos del Visual Engine', () => {
  it('conserva los pixeles y la trazabilidad del PNG de importacion sin alterar la entrada', async () => {
    const source = await png(1800, 1200);
    const hash = sha256(source);
    const derivative = await createPublicationDerivative(source, { format: 'horizontal' });
    expect(derivative.evidence).toMatchObject({ pixelIdentical: true, sourceSha256: hash, width: 1800, height: 1200 });
    expect(derivative.evidence.base64Length).toBeLessThanOrEqual(4_300_000);
    expect(sha256(source)).toBe(hash);
  });

  it('prepara JPEG feed y Stories sin recortar, y WebP horizontal para blog', async () => {
    for (const [format, width, height, resultWidth, resultHeight] of [
      ['horizontal', 1800, 1200, 1440, 960], ['vertical', 1080, 1920, 1080, 1920],
    ]) {
      const source = await png(width, height);
      const jpeg = await createPublicationDerivative(source, { format, delivery: 'instagram' });
      expect(await sharp(jpeg.bytes).metadata()).toMatchObject({ format: 'jpeg', width: resultWidth, height: resultHeight, space: 'srgb' });
      expect(jpeg.bytes.length).toBeLessThanOrEqual(8_000_000);
      if (format === 'horizontal') {
        const blog = await createPublicationDerivative(source, { format, delivery: 'blog' });
        expect(await sharp(blog.bytes).metadata()).toMatchObject({ format: 'webp', width, height });
      }
    }
    await expect(createPublicationDerivative(await png(1080, 1800), { format: 'vertical', delivery: 'instagram' })).rejects.toThrow('Relacion de aspecto');
    await expect(createPublicationDerivative(await png(1080, 1920), { format: 'vertical', delivery: 'blog' })).rejects.toThrow('formato de publicacion');
  });

  it('envia las infografias verticales como STORIES con JPEG y sin caption, sin afectar medios habituales', () => {
    const post = { source: 'visual_infographic',
      media_url: 'https://www.aipetfriendly.ar/api/infographic?id=infographic-test&version=1.0.0&format=vertical' };
    const result = infographicInstagramDelivery(post, { width: 1080, height: 1920 });
    expect(result).toMatchObject({ story: true, mediaUrl: `${post.media_url}&delivery=instagram` });
    const body = infographicInstagramBody({ ...result, caption: 'Texto que la API no admite en Stories', accessToken: 'fixture' });
    expect(Object.fromEntries(body)).toEqual({ image_url: result.mediaUrl, media_type: 'STORIES', access_token: 'fixture' });
    expect(infographicInstagramDelivery({ source: 'blog_auto' }, null)).toBeNull();
    expect(() => infographicInstagramDelivery(post, null)).toThrow('dimensiones verificadas');
    expect(() => infographicInstagramDelivery(post, { width: 1800, height: 1200 })).toThrow('URL');
    const feed = infographicInstagramDelivery({ ...post, media_url: post.media_url.replace('vertical', 'horizontal') }, { width: 1800, height: 1200 });
    expect(feed.story).toBe(false);
    expect(infographicInstagramBody({ ...feed, caption: 'Texto de feed', accessToken: 'fixture' }).get('caption')).toBe('Texto de feed');
  });
});
