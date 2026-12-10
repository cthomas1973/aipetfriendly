import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadEnv } from 'vite';
import { generateMasterScene } from '../visual-engine/scene-generation.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error('Uso: node scripts\\generate-master-scene.mjs <plan.json>');
  const input = JSON.parse(await readFile(path.resolve(file), 'utf8'));
  const env = { ...loadEnv('development', process.cwd(), ['AI_', 'BLOG_IMAGE_MODEL']), ...process.env };
  const result = await generateMasterScene(input, { env, reviewRequest: async (request) => {
    console.log(`\nSolicitud ${request.format}:\n${request.prompt}\n`);
    const terminal = createInterface({ input: stdin, output: stdout });
    try {
      const answer = await terminal.question('Revisá el plan y sus referencias. Para autorizar una sola generación escribí APROBAR: ');
      return { approved: answer.trim() === 'APROBAR',
        evidence: 'El administrador revisó el plan y autorizó una generación individual.' };
    } finally { terminal.close(); }
  } });
  console.log(JSON.stringify({ id: result.id, version: result.version, sha256: result.source.sha256,
    visual: result.approval.visual, license: result.license.status, eligible: result.eligible }, null, 2));
}
