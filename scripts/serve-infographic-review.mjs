import http from 'node:http';
import path from 'node:path';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';

export function reviewHtml(manifest) {
  const data = JSON.stringify(manifest).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AiPetFriendly · Renovación de infografías</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#faf7ef;color:#144d40;font:17px/1.5 system-ui,sans-serif}
header,main{max-width:1420px;margin:auto;padding:24px}header{border-bottom:4px solid #edbc59}h1{margin:0}
article{background:white;border:1px solid #cde5d5;border-radius:16px;padding:24px;margin:24px 0}
.comparison{display:grid;grid-template-columns:1fr 1fr;gap:24px}.comparison img{display:block;width:100%;height:auto}
.resource .comparison{grid-template-columns:1fr;max-width:440px}
.mobile .new img{width:390px;max-width:none}.mobile .new{overflow:auto}.status{font-weight:bold}
button,select{font:inherit;padding:10px 14px;margin:4px;border:1px solid #2e7d32;border-radius:8px;background:#e4ebdd;color:#144d40;cursor:pointer}
button:disabled{opacity:.5}a{color:#196b56}li{margin:8px 0}.warning{color:#844100}summary{cursor:pointer}
pre{white-space:pre-wrap;max-height:420px;overflow:auto}#error{background:#ffe5dd;color:#8b2200;padding:16px}#error:empty{display:none}
@media(max-width:800px){.comparison{grid-template-columns:1fr}header,main,article{padding:14px}}
</style><header><h1>Revisión de infografías</h1>
<p>Copias locales. Ningún botón publica, sube imágenes ni cambia aprobaciones veterinarias.</p>
<p id="counts"></p><p id="catalog-note"></p><p id="character-sheet"></p><button id="export">Exportar decisiones</button></header>
<main><div role="alert" id="error"></div><label>Mostrar <select id="filter"><option value="all">Todas las piezas y recursos</option><option value="review">Revisión pendiente</option><option value="approved">Aprobadas</option><option value="rejected">Rechazadas</option><option value="adjustments">Ajustes solicitados</option><option value="error">Error de generación</option><option value="pending">Pendiente de renovación</option></select></label>
<div id="articles"></div><details><summary id="retained-title"></summary><p>No se reactivaron estas corridas ni se modificó su trabajo. Copia completa en retained-original.json.</p><ul id="retained"></ul></details></main>
<script type="application/json" id="inventory">${data}</script><script>
const inventory=JSON.parse(document.getElementById('inventory').textContent);
if(inventory.characterSheet){const sheet=document.createElement('a');sheet.textContent='Ver personajes y variantes en tamaño completo';sheet.href=inventory.characterSheet;sheet.target='_blank';sheet.rel='noopener';document.getElementById('character-sheet').append(sheet);}
const labels={pending:'Pendiente de renovación',review:'Revisión pendiente',approved:'Aprobada',rejected:'Rechazada',adjustments:'Ajustes solicitados',error:'Error de generación'};
const key='aipf-infographic-review:'+inventory.snapshotHash;
let decisions={};
const alertError=e=>{document.getElementById('error').textContent=e.message;};
function element(tag,text,parent){const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;}
function link(parent,label,href){const a=element('a',label,parent);a.href=href;a.target='_blank';a.rel='noopener';return a;}
function localDecision(item){const d=decisions[item.id];return d?.contentHash===item.contentHash&&d?.imageHash===item.imageHash?d:null;}
function state(item){return localDecision(item)?.state||item.status;}
async function save(item,value,note=''){
  if(note.length>1000)throw new Error('El detalle de ajustes debe tener como máximo 1000 caracteres.');
  const decision={state:value,contentHash:item.contentHash,imageHash:item.imageHash,at:new Date().toISOString(),...(note?{note}:{})};
  const next={...decisions,[item.id]:decision};
  if(location.protocol==='http:'){
    const response=await fetch('/decisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id,...decision})});
    if(!response.ok)throw new Error('No se pudo guardar la decisión: HTTP '+response.status);
  }else{localStorage.setItem(key,JSON.stringify(next));}
  decisions=next;render();
}
function render(){
  const root=document.getElementById('articles');root.replaceChildren();
  const filter=document.getElementById('filter').value;
  const items=[...inventory.articles,...(inventory.resources||[])];
  const counts=items.reduce((a,item)=>(a[state(item)]=(a[state(item)]||0)+1,a),{});
  document.getElementById('counts').textContent=inventory.articles.length+' piezas · '+(inventory.resources||[]).length+' recursos · '+Object.entries(counts).map(([k,v])=>v+' '+labels[k]).join(' · ');
  document.getElementById('catalog-note').textContent=inventory.resources?.length?'Las decisiones son locales y no promueven recursos al catálogo aprobado. La aprobación de una pieza no aprueba sus recursos.':'';
  for(const item of items){
    if(filter!=='all'&&state(item)!==filter)continue;
    const card=element('article',null,root);if(item.kind==='resource')card.className='resource';element('h2',item.title,card);
    element('p',item.theme+' · Composición: '+(item.composition||'pendiente'),card);
    element('p',labels[state(item)],card).className='status';
    for(const warning of item.warnings)element('p',warning,card).className='warning';
    const grid=element('div',null,card);grid.className='comparison';
    const images=item.kind==='resource'?[['Recurso propuesto',item.newImage,'new']]:[['Anterior',item.oldImage,'old'],['Nueva',item.newImage,'new']];
    for(const [name,src,cls] of images){
      const col=element('section',null,grid);col.className=cls;element('h3',name,col);
      if(src){link(col,'Abrir completa',src);const img=element('img',null,col);img.src=src;img.alt=name+' · '+item.title;img.loading='lazy';}
      else element('p',name==='Anterior'?'Sin copia de imagen anterior; consultá las advertencias.':'Todavía no generada.',col);
    }
    if(item.newImage){
      const mode=element('button','Alternar vista móvil (390 px)',card);mode.onclick=()=>grid.classList.toggle('mobile');
      if(item.mobileImage)link(card,' Abrir PNG móvil ',item.mobileImage);
      if(item.evidence)link(card,' Metadatos y respaldo ',item.evidence);
      const approve=element('button',item.kind==='resource'?'Aprobar recurso localmente':'Aprobar esta infografía',card);
      const reject=element('button',item.kind==='resource'?'Rechazar recurso':'Rechazar esta infografía',card);
      if(item.kind==='resource'){
        const note=element('textarea',null,card);note.placeholder='Detalle de los ajustes solicitados';note.setAttribute('aria-label','Ajustes para '+item.title);
        const adjust=element('button','Solicitar ajustes',card);
        adjust.onclick=()=>{if(!note.value.trim()){alertError(new Error('Describí el ajuste solicitado.'));return;}save(item,'adjustments',note.value.trim()).catch(alertError);};
        const previous=localDecision(item);if(previous?.note)element('p','Ajustes: '+previous.note,card);
      }
      const reset=element('button','Volver a revisión',card);
      approve.onclick=()=>save(item,'approved').catch(alertError);reject.onclick=()=>save(item,'rejected').catch(alertError);
      reset.onclick=()=>save(item,'review').catch(alertError);
    }
    const detail=element('details',null,card);element('summary','Fuentes y datos originales',detail);
    if(item.original)link(detail,'Descargar registro completo original',item.original);
    if(item.svg)link(detail,'Abrir SVG editable',item.svg);
    if(item.resourceIds)element('pre',item.resourceIds.join('\\n'),detail);
    for(const source of item.sources||[]){if(/^https:\\/\\//.test(source.url))link(element('p',null,detail),source.title||source.url,source.url);}
  }
}
document.getElementById('filter').onchange=render;
document.getElementById('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({snapshotHash:inventory.snapshotHash,decisions},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='decisiones-infografias.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
document.getElementById('retained-title').textContent=(inventory.retained||[]).length+' corridas retenidas (no son borradores guardados)';
for(const run of inventory.retained||[])element('li',run.title+' · '+run.warnings.join(' '),document.getElementById('retained'));
(async()=>{try{
  if(location.protocol==='http:'){const response=await fetch('/decisions');if(!response.ok)throw new Error('No se pudieron leer las decisiones');decisions=await response.json();}
  else decisions=JSON.parse(localStorage.getItem(key)||'{}');
  render();
}catch(error){alertError(error);}})();
</script></html>`;
}

export function createReviewServer(directory) {
  const root = path.resolve(directory);
  let queue = Promise.resolve();
  return http.createServer(async (req, res) => {
    try {
      const host = req.headers.host;
      if (!host || !/^127\.0\.0\.1:\d+$/.test(host)) { res.writeHead(403).end(); return; }
      const url = new URL(req.url, `http://${host}`);
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) { res.writeHead(403).end(); return; }
      const decisionsPath = path.join(root, 'decisions.json');
      async function readDecisions() {
        try { return JSON.parse(await readFile(decisionsPath, 'utf8')); }
        catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
      }
      if (url.pathname === '/decisions' && req.method === 'POST') {
        if (origin !== `http://${host}` || !req.headers['content-type']?.startsWith('application/json')) { res.writeHead(403).end(); return; }
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 4096) { res.writeHead(413).end(); return; } }
        const change = JSON.parse(body);
        const inventory = JSON.parse(await readFile(path.join(root, 'inventory.json'), 'utf8'));
        const item = [...inventory.articles, ...(inventory.resources || [])].find((a) => a.id === change.id && a.status === 'review');
        const states = item?.kind === 'resource' ? ['approved', 'rejected', 'review', 'adjustments'] : ['approved', 'rejected', 'review'];
        if (!item || item.contentHash !== change.contentHash || item.imageHash !== change.imageHash || !states.includes(change.state)) { res.writeHead(409).end('Version o estado invalido'); return; }
        if (change.state === 'adjustments' && (typeof change.note !== 'string' || !change.note.trim() || change.note.length > 1000)) { res.writeHead(400).end('Describi los ajustes en hasta 1000 caracteres'); return; }
        const update = queue.then(async () => {
          const decisions = await readDecisions();
          decisions[item.id] = { state: change.state, contentHash: item.contentHash, imageHash: item.imageHash, at: new Date().toISOString(),
            ...(change.state === 'adjustments' ? { note: change.note.trim() } : {}) };
          const temporary = decisionsPath + '.' + crypto.randomUUID() + '.tmp';
          await writeFile(temporary, JSON.stringify(decisions, null, 2));
          await rename(temporary, decisionsPath);
        });
        queue = update.catch((error) => console.error('Error al guardar decision:', error.message));
        await update;
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"saved":true}');
        return;
      }
      if (req.method !== 'GET') { res.writeHead(405).end(); return; }
      if (url.pathname === '/decisions') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(await readDecisions()));
        return;
      }
      const relative = decodeURIComponent(url.pathname).slice(1) || 'index.html';
      const file = path.resolve(root, relative);
      if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      const bytes = await readFile(file);
      const mime = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)];
      if (!mime) { res.writeHead(403).end(); return; }
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(bytes);
    } catch (error) {
      console.error('Revision local:', error.message);
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No se pudo completar la operacion local.');
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('Indica la carpeta con inventory.json');
  const port = Number(process.argv[3] || 4319);
  const server = createReviewServer(process.argv[2]);
  server.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Revision local: http://127.0.0.1:${port}`));
}
