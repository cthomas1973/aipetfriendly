// Genera las escenas de la infografia de un borrador a partir de su plan visual.
// Uso: node scripts/generate-from-plan.mjs <--preflight|--generate> <plan.json> <articleId> <batchId> "<nombre del articulo>"
// --preflight no llama a OpenAI. --generate hace UNA llamada por escena (sin reintentos) y consume creditos.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadEnv } from 'vite';
import { generateMissingBatchScenes, recoverReceivedBatchScenes } from './generate-infographic-batch.mjs';
import { planToBatch } from '../visual-engine/plan-to-batch.mjs';

const [mode, planFile, articleId, batchId, articleName] = process.argv.slice(2);
if (!['--preflight', '--generate', '--recover'].includes(mode) || !planFile || !articleId || !batchId || !articleName) {
  throw new Error('Uso: node scripts/generate-from-plan.mjs <--preflight|--generate|--recover> <plan.json> <articleId> <batchId> "<articulo>"');
}
const plan = JSON.parse(readFileSync(path.resolve(planFile), 'utf8'));
const batch = planToBatch(plan, { articleId, articleName, batchId,
  consent: `Autorización expresa del administrador del ${new Date().toISOString().slice(0, 10)} para generar las escenas del plan visual del artículo «${articleName}» (una llamada por escena, horizontal y vertical) con gpt-image-2.6-sunburst, sin reintentos ni aprobación automática de imágenes o licencias.` });
const env = { ...loadEnv('development', process.cwd(), ['AI_', 'BLOG_IMAGE_MODEL']), ...process.env };
const results = mode === '--recover'
  ? await recoverReceivedBatchScenes({ batch })
  : await generateMissingBatchScenes({ execute: mode === '--generate', env, batch });
console.log(JSON.stringify({ batch: batch.id, results: results.map(({ id, state, format, calls, http, error }) => ({ id, state, format, calls, http, error })) }, null, 2));
if (results.some((result) => result.state === 'failed' || result.state === 'already-attempted')) process.exitCode = 1;
