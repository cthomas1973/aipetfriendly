import { afterEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { INFOGRAPHIC_VERSION, infographicContentHash, layoutInfographicText, renderVisualInfographic } from '../api/cron/_blog-infographic.js';
import { ensureGenerationAsset } from '../api/cron/_blog-editorial-pipeline.js';
import { SPANISH_PROOF } from './render-infographic-proof.mjs';

afterEach(() => vi.restoreAllMocks());

describe('texto de infografias independiente de fuentes del sistema', () => {
  it('cubre cada caracter espanol y normaliza acentos combinados', () => {
    const text = 'á é í ó ú ü ñ ¿? ¡!';
    const result = layoutInfographicText(text);
    expect(result.lines.join(' ')).toBe(text);
    expect(layoutInfographicText(text.normalize('NFD')).lines).toEqual(result.lines);
    expect(result.measured.every(({ path }) => path.commands.length > 0)).toBe(true);
    expect(() => layoutInfographicText('Texto \uFFFD')).toThrow('sustitucion');
    expect(() => layoutInfographicText('Texto \u{1F9AC}')).toThrow('U+1F9AC');
  });
  it('ajusta por ancho real y falla en vez de desbordar o reducir hasta ilegible', () => {
    const result = layoutInfographicText('Prepará un espacio cómodo y seguro.', {
      size: 38, maxWidth: 260, maxHeight: 140, minSize: 24,
    });
    expect(result.measured.every((line) => line.width <= 260)).toBe(true);
    expect(result.bottom - result.top).toBeLessThanOrEqual(140);
    expect(result.size).toBeGreaterThanOrEqual(24);
    expect(() => layoutInfographicText('WWWWWWWWWWWWWWWWWWWW', {
      maxWidth: 100, maxHeight: 30,
    })).toThrow('Texto demasiado extenso');
  });
  it('cambia la clave de Storage respecto del renderizador defectuoso v2.3', async () => {
    const oldHash = crypto.createHash('sha256').update(JSON.stringify({
      title: SPANISH_PROOF.title, content: SPANISH_PROOF.content,
      sources: undefined, plan: SPANISH_PROOF.visual_plan, version: 'visual-editorial-v2.3',
    })).digest('hex');
    const newHash = infographicContentHash(SPANISH_PROOF);
    expect(INFOGRAPHIC_VERSION).not.toBe('visual-editorial-v2.3');
    expect(newHash).not.toBe(oldHash);
    const oldKey = `generation/run/infographic-${oldHash.slice(0, 20)}.png`;
    const generate = vi.fn(() => renderVisualInfographic(SPANISH_PROOF));
    const bucket = {
      download: vi.fn(async (key) => key === oldKey
        ? { data: new Blob(['defectuoso']) } : { error: { message: 'not found' } }),
      upload: vi.fn(async () => ({ error: null })),
      getPublicUrl: (key) => ({ data: { publicUrl: `https://example.test/${key}` } }),
    };
    const url = await ensureGenerationAsset({ storage: { from: () => bucket } }, 'run', `infographic-${newHash.slice(0, 20)}`, generate);
    expect(url).not.toContain(oldHash.slice(0, 20));
    expect(generate).toHaveBeenCalledOnce();
    expect(bucket.upload).toHaveBeenCalledOnce();
  });
  it('produce exactamente los mismos pixeles sin ninguna fuente instalada', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'aipf-font-test-'));
    try {
      const config = path.join(directory, 'fonts.conf');
      writeFileSync(config, '<?xml version="1.0"?><fontconfig></fontconfig>');
      const script = [
        "import { SPANISH_PROOF } from './scripts/render-infographic-proof.mjs';",
        "import { renderVisualInfographic } from './api/cron/_blog-infographic.js';",
        'process.stdout.write(await renderVisualInfographic(SPANISH_PROOF));',
      ].join('\n');
      const child = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: process.cwd(), env: { ...process.env, FONTCONFIG_FILE: config, FONTCONFIG_PATH: directory },
        maxBuffer: 4 * 1024 * 1024, timeout: 30000,
      });
      const regular = await renderVisualInfographic(SPANISH_PROOF);
      expect(await sharp(child).metadata()).toMatchObject({ format: 'png', width: 1080, height: 2280 });
      expect((await sharp(child).raw().toBuffer()).equals(await sharp(regular).raw().toBuffer())).toBe(true);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
});
