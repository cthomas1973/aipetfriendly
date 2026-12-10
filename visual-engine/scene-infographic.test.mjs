import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { articles } from './infographic-batch.mjs';
import { renderSceneInfographic } from './scene-infographic.mjs';

describe('composicion local de escenas completas', () => {
  it('conserva los textos españoles, el contenido de cada escena y un cuerpo legible a 390 px', async () => {
    const scene = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#ecdfc8' } }).png().toBuffer();
    const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
    for (const [index, item] of articles.entries()) {
      for (const format of ['horizontal', 'vertical']) {
        const result = await renderSceneInfographic(item, format, { scenes: index === 2 && format === 'horizontal' ? [scene, scene] : [scene], logo });
        const metadata = await sharp(result.bytes).metadata();
        expect(metadata).toMatchObject({ format: 'png', width: result.width, height: result.height });
        const body = result.evidence.textBlocks.filter((block) => block.role === 'body');
        expect(body.map((block) => block.text)).toEqual(expect.arrayContaining(item.steps.map((step) => step[1])));
        expect(result.evidence.minBodyPxAt390).toBeGreaterThanOrEqual(14);
        for (const block of result.evidence.textBlocks) expect(block.bottom).toBeLessThanOrEqual(result.height);
        expect(result.evidence.imageBoxes).toHaveLength(index === 2 && format === 'horizontal' ? 2 : 1);
      }
    }
    await expect(renderSceneInfographic(articles[0], 'vertical', { scenes: [scene], logo: scene })).rejects.toThrow('logo oficial');
  }, 120000);

  it('limita la correccion de Quedarse a titulo y encabezado del primer paso, sin reducir la letra', async () => {
    const scene = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#ecdfc8' } }).png().toBuffer();
    const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
    const corrected = articles[2];
    const previous = { ...corrected, title: 'Aprender a quedarse',
      steps: [['Pedí «acostate»', corrected.steps[0][1]], ...corrected.steps.slice(1)] };
    for (const format of ['horizontal', 'vertical']) {
      const options = { scenes: format === 'horizontal' ? [scene, scene] : [scene], logo };
      const before = await renderSceneInfographic(previous, format, options);
      const after = await renderSceneInfographic(corrected, format, options);
      const heading = after.evidence.textBlocks.find((block) => block.role === 'heading');
      const oldHeading = before.evidence.textBlocks.find((block) => block.role === 'heading');
      const detail = after.evidence.textBlocks.find((block) => block.text === corrected.steps[0][1]);
      expect(after.evidence.textBlocks.find((block) => block.role === 'title').text).toBe('Aprender a quedarse quieto');
      expect(heading.text).toBe('Pedile que se acueste');
      expect(heading.size).toBe(oldHeading.size);
      expect(heading.mobilePxAt390).toBeGreaterThanOrEqual(14);
      expect(heading.bottom).toBeLessThanOrEqual(detail.y - 4);
      const regions = [before, after].flatMap((image) => [
        image.evidence.textBlocks.find((block) => block.role === 'title'),
        image.evidence.textBlocks.find((block) => block.role === 'heading'),
      ]);
      const mask = Buffer.from(`<svg width="${after.width}" height="${after.height}">${regions.map((block) =>
        `<rect x="${block.x - 1}" y="${Math.floor(block.y) - 1}" width="${block.width + 2}" height="${Math.ceil(block.bottom) - Math.floor(block.y) + 2}" fill="white"/>`).join('')}</svg>`);
      const unchanged = await Promise.all([before, after].map((image) => sharp(image.bytes).composite([{ input: mask }]).raw().toBuffer()));
      expect(unchanged[0].equals(unchanged[1])).toBe(true);
    }
  }, 120000);
});
