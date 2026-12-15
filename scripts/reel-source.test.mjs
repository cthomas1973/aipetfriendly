import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { blogReelCaption, blogReelImageUrl, blogReelScriptContent, buildReelBaseImage, parseReelImageChoice } from '../api/cron/_reel-source.js';

const post = { title: 'Título', slug: 'titulo', content: '## Sección\n\nTexto **importante** con [un enlace](https://x.test) para el reel.', meta_description: 'Resumen del artículo.',
  image_url: 'https://cdn.test/portada.png', editorial_metadata: { infographic_url: 'https://www.aipetfriendly.ar/api/infographic?id=a&version=1.0.0&format=horizontal' } };

describe('fuente de imagen del reel de un artículo', () => {
  it('toma la portada o la infografía según la elección, sin reemplazar una por otra', () => {
    expect(blogReelImageUrl(post, 'cover')).toBe(post.image_url);
    expect(blogReelImageUrl(post, 'infographic')).toBe(post.editorial_metadata.infographic_url);
    expect(() => blogReelImageUrl({ ...post, editorial_metadata: { infographic_url: '' } }, 'infographic')).toThrow('no tiene infografía');
    expect(() => blogReelImageUrl({ ...post, editorial_metadata: undefined }, 'infographic')).toThrow('no tiene infografía');
    expect(() => blogReelImageUrl({ ...post, image_url: 'http://inseguro.test/a.png' }, 'cover')).toThrow('portada');
  });

  it('valida la elección y arma el texto del guion y el caption con el enlace al artículo', () => {
    expect(parseReelImageChoice(undefined)).toBe('cover');
    expect(parseReelImageChoice('infographic')).toBe('infographic');
    expect(() => parseReelImageChoice('otra')).toThrow('portada o infografía');
    expect(blogReelScriptContent(post)).toBe('Resumen del artículo. Texto importante con un enlace para el reel.');
    expect(blogReelCaption(post, 'https://www.aipetfriendly.ar')).toBe('📰 Título\n\nResumen del artículo.\n\nLeé la nota completa 👉 https://www.aipetfriendly.ar/blog/titulo\n\n🐾 AiPetFriendly');
  });

  it('la portada se recorta a cuadrado y la infografía se muestra completa sobre el verde de marca', async () => {
    const wide = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#ff0000' } }).png().toBuffer();
    const cover = await buildReelBaseImage('cover', wide);
    expect(await sharp(cover).metadata()).toMatchObject({ width: 1080, height: 1080 });

    // Infografía horizontal de 3:2 con borde azul de 20 px: si se recortara, el borde no estaría completo.
    const infographic = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#0000ff' } })
      .composite([{ input: await sharp({ create: { width: 1760, height: 1160, channels: 3, background: '#ffffff' } }).png().toBuffer(), left: 20, top: 20 }]).png().toBuffer();
    const base = await buildReelBaseImage('infographic', infographic);
    const { data, info } = await sharp(base).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x, y) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
    expect(info).toMatchObject({ width: 1080, height: 1080 });
    expect(pixel(5, 5)).toEqual([0x14, 0x4d, 0x40]); // fondo de marca
    expect(pixel(1075, 1075)).toEqual([0x14, 0x4d, 0x40]);
    // 855x570 centrada horizontalmente (izquierda 112) y desde y=240: las cuatro esquinas del borde están presentes.
    for (const [x, y] of [[113, 241], [966, 241], [113, 808], [966, 808]]) expect(pixel(x, y)).toEqual([0, 0, 255]);
    expect(pixel(540, 525)).toEqual([255, 255, 255]);
    expect(pixel(540, 120)).toEqual([0x14, 0x4d, 0x40]); // espacio del título
  });
});
