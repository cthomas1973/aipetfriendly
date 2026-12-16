// Genera un refresh token de YouTube (permiso solo para subir videos) y lo guarda como secret de Supabase.
// Uso (en tu terminal, es interactivo): node scripts/youtube-authorize.mjs
// Necesita un cliente OAuth de tipo "Aplicacion de escritorio" del proyecto de Google Cloud de la app publicada.
// No imprime ni registra el client_secret ni los tokens.
import crypto from 'node:crypto';
import http from 'node:http';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECT_REF = 'apejkczbthvbxoksmlye';
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (text) => { if (text.includes(question)) rl.output.write(text); };
    }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

// Opcional: node scripts/youtube-authorize.mjs <client_secret_....json> (archivo descargado desde Google Cloud).
let clientId;
let clientSecret;
if (process.argv[2]) {
  const file = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  ({ client_id: clientId, client_secret: clientSecret } = file.installed ?? file.web ?? {});
} else {
  clientId = await ask('Client ID: ');
  clientSecret = await ask('Client secret (no se muestra): ', { hidden: true });
}
if (!clientId || !clientSecret) throw new Error('Faltan el client ID o el client secret');
console.log(`Client secret recibido (${clientSecret.length} caracteres; Google suele emitir 35).`);

const verifier = crypto.randomBytes(48).toString('base64url');
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
const state = crypto.randomBytes(16).toString('hex');

let redirect = '';
const code = await new Promise((resolve, reject) => {
  let finished = false;
  let pasteInterface;
  const finish = (url) => {
    if (finished) return false;
    const error = url.searchParams.get('error');
    const received = url.searchParams.get('code');
    if (error || !received || url.searchParams.get('state') !== state) { return false; }
    finished = true;
    server.close();
    pasteInterface?.close();
    resolve(received);
    return true;
  };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname !== '/') { response.writeHead(404).end(); return; }
    const ok = finish(url);
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<p>${ok ? 'Listo, ya podés volver a la terminal.' : 'No se pudo autorizar. Volvé a la terminal.'}</p>`);
    if (!ok && url.searchParams.get('error') && !finished) { finished = true; server.close(); pasteInterface?.close(); reject(new Error(`Autorización rechazada: ${url.searchParams.get('error')}`)); }
  });
  server.listen(0, '127.0.0.1', () => {
    redirect = `http://127.0.0.1:${server.address().port}`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256',
    }).toString();
    console.log('\nAbrí este enlace con la cuenta dueña del canal de YouTube:\n');
    console.log(authUrl.toString());
    try { execFileSync('cmd.exe', ['/c', 'start', '', authUrl.toString().replace(/&/g, '^&')], { stdio: 'ignore' }); } catch { /* se abre a mano */ }
    console.log('\nSi después de aceptar la página final no carga, copiá la URL completa de la barra de direcciones (empieza con http://127.0.0.1) y pegala acá:');
    pasteInterface = readline.createInterface({ input: process.stdin });
    pasteInterface.on('line', (line) => {
      try { if (!finish(new URL(line.trim()))) console.log('Esa URL no tiene un código válido; probá de nuevo.'); }
      catch { console.log('Eso no parece una URL; pegá la dirección completa.'); }
    });
  });
  server.on('error', reject);
  setTimeout(() => { if (!finished) { server.close(); pasteInterface?.close(); reject(new Error('Tiempo agotado esperando la autorización (10 min)')); } }, 600_000).unref();
});

const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier,
    grant_type: 'authorization_code', redirect_uri: redirect }),
});
const tokens = await tokenResponse.json().catch(() => ({}));
if (!tokenResponse.ok || !tokens.refresh_token) {
  throw new Error(`Google no entregó un refresh token (${tokens.error_description || tokens.error || `HTTP ${tokenResponse.status}`})`);
}
if (!String(tokens.scope || '').includes('youtube.upload')) throw new Error('Falta el permiso youtube.upload');

// Comprobar que el token sirve para renovar acceso antes de guardarlo.
const check = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: tokens.refresh_token, grant_type: 'refresh_token' }),
});
if (!check.ok) throw new Error('El refresh token nuevo no pudo renovar el acceso; no se guardó nada');

const directory = mkdtempSync(path.join(os.tmpdir(), 'youtube-secrets-'));
const envFile = path.join(directory, 'youtube.env');
try {
  writeFileSync(envFile, `YOUTUBE_CLIENT_ID=${clientId}\nYOUTUBE_CLIENT_SECRET=${clientSecret}\nYOUTUBE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
  execFileSync('cmd.exe', ['/c', 'npx', '--yes', 'supabase', 'secrets', 'set', '--env-file', envFile, '--project-ref', PROJECT_REF, '--yes'],
    { stdio: ['ignore', 'ignore', 'inherit'] });
} finally { rmSync(directory, { recursive: true, force: true }); }
console.log('\nListo: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET y YOUTUBE_REFRESH_TOKEN actualizados en Supabase.');
