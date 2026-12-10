import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerMasterProposal } from '../visual-engine/master-review.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [id, metadata, original] = process.argv.slice(2);
  if (!id || !metadata || !original) throw new Error('Uso: node scripts\\import-master-proposal.mjs <ID> <metadatos.json> <original.png|jpg|webp>');
  const catalog = await registerMasterProposal(id, JSON.parse(await readFile(path.resolve(metadata), 'utf8')), path.resolve(original));
  const resource = catalog.resources.find((r) => r.id === id);
  console.log(JSON.stringify({ id: resource.id, version: resource.version, state: resource.status,
    previousVersions: resource.previousVersions.length, message: 'Propuesta importada pendiente; sin generar ni publicar imagenes.' }, null, 2));
}
