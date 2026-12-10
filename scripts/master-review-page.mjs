export function masterReviewHtml(catalog) {
  const data = JSON.stringify(catalog).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AiPetFriendly · Aprobación individual del catálogo</title><style>
*{box-sizing:border-box}body{margin:0;background:#FAF7EF;color:#144D40;font:17px/1.5 system-ui}main{max-width:1380px;margin:auto;padding:24px}
h1,h2{line-height:1.2}article{background:white;border:1px solid #CDE5D5;border-radius:14px;padding:24px;margin:26px 0}
.comparison{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}figure{margin:0}.comparison img{width:100%;height:520px;object-fit:contain}
.history img{max-width:300px;max-height:350px}.history{display:flex;flex-wrap:wrap;gap:24px}
.family-comparison{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.family-comparison img{width:100%;height:380px;object-fit:contain}
a{color:#196B56}button,select,textarea,input{font:inherit;padding:10px;border:1px solid #6A927F;border-radius:7px}button{background:#E4EBDD;color:#144D40;cursor:pointer;margin:5px}
button:disabled{opacity:.5;cursor:not-allowed}label{display:block;margin:10px 0}textarea{width:100%;min-height:90px}input{width:100%}code{overflow-wrap:anywhere;font-size:14px}
.status{font-weight:bold}.warning{color:#814817}.table{overflow:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:left;border-bottom:1px solid #CDE5D5}
#message{position:sticky;top:0;background:#FFF6DB;padding:14px;z-index:2}#message:empty{display:none}.error{color:#922D20}
fieldset{border:1px solid #CDE5D5;border-radius:10px;margin-top:20px}pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:800px){main,article{padding:14px}.comparison,.family-comparison{grid-template-columns:1fr}.comparison img{height:400px}}
</style><main><h1>Revisión individual del catálogo maestro</h1>
<p>Decidí sobre cada recurso y versión por separado. Guardar no publica, no genera imágenes ni consume créditos. No se modifican artículos ni aprobaciones veterinarias.</p>
<p id="mode"></p><p id="counts"></p><div id="message" role="status" aria-live="polite"></div>
<button id="refresh">Recargar catálogo</button> <a href="catalog" id="export">Descargar inventario actual</a> · <a href="/infographics">Revisar infografías locales</a>
<section id="cat-family" aria-label="Familia del gato gris atigrado"></section>
<label>Mostrar <select id="filter"><option value="all">Todos los recursos con imagen</option><option value="pending">Pendiente de revisión</option><option value="approved">Aprobado visualmente</option><option value="adjustments">Requiere ajustes</option><option value="rejected">Rechazado</option><option value="eligible">Habilitado para reutilización</option></select></label>
<div id="resources"></div><h2>Inventario completo</h2><p>Los registros planificados no tienen imagen ni pueden aprobarse. Los siguientes lotes siguen detenidos.</p>
<div class="table"><table><thead><tr><th>Recurso</th><th>Lote</th><th>Versión</th><th>Visual</th><th>Licencia</th><th>Reutilización</th></tr></thead><tbody id="inventory"></tbody></table></div></main>
<script type="application/json" id="snapshot">${data}</script><script>
let catalog=JSON.parse(document.getElementById('snapshot').textContent);let busy=false;
const online=location.protocol==='http:';
const labels={pending:'Pendiente de revisión',approved:'Aprobado',adjustments:'Requiere ajustes',rejected:'Rechazado',planned:'Sin generar'};
const licenses={'pending-verification':'Pendiente de verificar',verified:'Verificada',rejected:'Rechazada'};
const node=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;};
function message(text,error=false){const n=document.getElementById('message');n.textContent=text;n.className=error?'error':'';}
function imageUrl(r,original=false){
 if(!online)return original?r.source.file.split('/').pop():r.id+'-'+r.version+'-'+r.fingerprint.slice(0,16)+'.png';
 return '/image?'+new URLSearchParams({id:r.id,version:r.version,fingerprint:r.fingerprint,...(original?{original:'1'}:{})});
}
function picture(parent,title,r){const figure=node('figure',null,parent);node('figcaption',title,figure);const a=node('a',null,figure);a.href=imageUrl(r);a.target='_blank';a.rel='noopener';const img=node('img',null,a);img.src=a.href;img.alt=title+' · '+r.name;img.loading='lazy';const full=node('a','Abrir original completo',figure);full.href=imageUrl(r,true);full.target='_blank';full.rel='noopener';}
function reference(parent,r){
 const master=catalog.resources.find(x=>x.id===r.masterVariantId&&x.source);
 if(master){picture(parent,'Referencia maestra · '+master.name,master);return;}
 const figure=node('figure',null,parent);node('figcaption','Referencia del estándar artístico',figure);
 const source=catalog.sources.find(s=>s.id===catalog.standard.referenceSourceId);
 const a=node('a',null,figure);a.href=online?'/reference':source.file.split('/').pop();a.target='_blank';a.rel='noopener';
 const img=node('img',null,a);img.src=a.href;img.alt='Referencia aprobada del estándar editorial';
}
function setBusy(value){busy=value;document.querySelectorAll('button').forEach(b=>b.disabled=b.id==='refresh'?false:value||!online);}
async function save(r,type,state,note,extra={}){
 if(busy)return;
 setBusy(true);message('Guardando decisión individual…');
 try{
  const response=await fetch('/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resourceId:r.id,version:r.version,fingerprint:r.fingerprint,revision:r.revision,type,state,note,...extra})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'No se pudo guardar la decisión.');
  catalog=result;render();message('Decisión guardada en el catálogo local para '+r.name+' v'+r.version+'. No se publicó ni generó contenido.');
 }catch(error){message(error.message+' No se aplicó una decisión nueva desde esta vista; recargá para consultar el estado.',true);}
 finally{setBusy(false);}
}
function render(){
 const root=document.getElementById('resources');root.replaceChildren();const filter=document.getElementById('filter').value;
 document.getElementById('mode').textContent=online?'Modo local persistente: las decisiones se guardan por versión, con historial.':'Copia de consulta: para guardar decisiones ejecutá node scripts\\\\serve-master-review.mjs y abrí http://127.0.0.1:4320. No se guardan aprobaciones solo en el navegador.';
 document.getElementById('counts').textContent=catalog.resources.filter(r=>r.source).length+' recursos con imagen · '+catalog.approvedResources.length+' habilitados para reutilización · '+catalog.resources.filter(r=>r.status==='planned').length+' sin generar.';
 const family=document.getElementById('cat-family');family.replaceChildren();
 const cats=catalog.resources.filter(r=>r.familyId==='char-cat-tabby'&&r.source);
 if(cats.length){
  node('h2','Gato gris atigrado · comparación de etapas',family);
  node('p','Referencia maestra: char-cat-tabby-adult. La comparación no aprueba el conjunto: decidí sobre cada imagen en su tarjeta individual.',family);
  const stages=node('div',null,family);stages.className='family-comparison';
  for(const r of cats){
   const stage=node('section',null,stages);picture(stage,r.name,r);
   node('code',r.id+' · v'+r.version,stage);
   node('p','Visual: '+labels[r.approval.visual]+' · Licencia: '+licenses[r.license.status]+' · '+(r.eligible?'Habilitado':'No habilitado para producción'),stage).className='status';
   (r.warnings||[]).forEach(w=>node('p',w,stage).className='warning');
   const lastNote=[...r.approval.history].reverse().find(e=>e.note);if(lastNote)node('p','Última observación: '+lastNote.note,stage);
  }
 }
 if(catalog.staleDecisions.length)message('Hay '+catalog.staleDecisions.length+' decisiones de otra huella; no se aplican. Revisá el historial del catálogo.',true);
 for(const r of catalog.resources.filter(r=>r.source)){
  if(filter!=='all'&&(filter==='eligible'?!r.eligible:r.status!==filter))continue;
  const card=node('article',null,root);card.dataset.resource=r.id;node('h2',r.name,card);node('code',r.id+' · '+r.familyId+' · v'+r.version+' · etapa: '+(r.stage||'no corresponde'),card);
  node('p','Visual: '+labels[r.approval.visual]+' · Licencia: '+licenses[r.license.status]+' · '+(r.eligible?'Habilitado en el catálogo local para reutilizar':'No habilitado para producción'),card).className='status';
  const comparison=node('div',null,card);comparison.className='comparison';picture(comparison,'Propuesta actual',r);reference(comparison,r);
  node('p',r.format.toUpperCase()+' · '+r.dimensions.width+' × '+r.dimensions.height+' · '+(r.source.hasTransparency?'Con transparencia':'Con fondo')+' · Procedencia: '+r.source.origin+' · '+r.source.tool,card);
  node('h3','Características esperadas',card);const list=node('ul',null,card);r.characteristics.forEach(c=>node('li',c,list));
  (r.warnings||[]).forEach(w=>node('p',w,card).className='warning');
  const noteLabel=node('label','Observación del administrador',card);const note=node('textarea',null,noteLabel);note.maxLength=2000;note.placeholder='Indicá los ajustes o el motivo del rechazo. No se generarán imágenes automáticamente.';
  const lastNote=[...r.approval.history].reverse().find(e=>e.note);if(lastNote)node('p','Última observación: '+lastNote.note,card);
  for(const [state,title] of [['approved','Aprobar imagen'],['adjustments','Solicitar ajustes'],['rejected','Rechazar imagen'],['pending','Volver a pendiente']]){
   const button=node('button',title,card);button.dataset.state=state;button.disabled=!online;
   button.onclick=()=>{if(['adjustments','rejected'].includes(state)&&!note.value.trim()){message('Escribí la observación antes de guardar.',true);note.focus();return;}save(r,'visual',state,note.value);};
  }
  const license=node('details',null,card);node('summary','Verificación de licencia independiente',license);
  const fieldset=node('fieldset',null,license);node('legend','No se verifica una licencia al aprobar la imagen',fieldset);
  const stateLabel=node('label','Estado de licencia',fieldset);const select=node('select',null,stateLabel);
  Object.entries(licenses).forEach(([value,title])=>{const option=node('option',title,select);option.value=value;});select.value=r.license.status;
  const idLabel=node('label','Identificador o condiciones de licencia',fieldset);const identifier=node('input',null,idLabel);identifier.maxLength=200;identifier.value=r.license.identifier||'';
  const evidenceLabel=node('label','Evidencia verificable (URL o documento y condiciones de uso)',fieldset);const evidence=node('textarea',null,evidenceLabel);evidence.maxLength=2000;evidence.value=r.license.evidence||'';
  const licenseNoteLabel=node('label','Observación de licencia',fieldset);const licenseNote=node('textarea',null,licenseNoteLabel);licenseNote.maxLength=2000;
  const licenseButton=node('button','Guardar revisión de licencia',fieldset);licenseButton.disabled=!online;licenseButton.onclick=()=>save(r,'license',select.value,licenseNote.value,{identifier:identifier.value,evidence:evidence.value});
  if(r.previousVersions.length){node('h3','Versiones anteriores conservadas',card);const old=node('div',null,card);old.className='history';r.previousVersions.forEach(v=>{const container=node('section',null,old);picture(container,'v'+v.version+' · '+labels[v.approval.visual],{...v,name:r.name});const p=node('pre',null,container);p.textContent=JSON.stringify(v.approval.history,null,2);});}
  else node('p','Sin versiones anteriores de este recurso. Las próximas se mostrarán aquí sin reemplazar el original.',card);
  const history=node('details',null,card);node('summary','Historial visual y de licencia',history);node('pre',JSON.stringify(r.approval.history,null,2),history);
 }
 const table=document.getElementById('inventory');table.replaceChildren();for(const r of catalog.resources){const row=node('tr',null,table);[r.name+' · '+r.id,String(r.batch),r.version||'—',r.source?labels[r.approval.visual]:'Sin generar',licenses[r.license.status],r.eligible?'Habilitado':'Bloqueado'].forEach(text=>node('td',text,row));}
 document.getElementById('export').href=online?'/catalog':'inventory.json';setBusy(busy);
}
document.getElementById('filter').onchange=render;
async function refresh(){if(!online){render();return;}try{const response=await fetch('/catalog',{cache:'no-store'});const result=await response.json();if(!response.ok)throw new Error(result.error||'No se pudo cargar el catálogo.');catalog=result;message('');render();}catch(error){message(error.message,true);setBusy(true);}}
document.getElementById('refresh').onclick=()=>{busy=false;refresh();};render();if(online)refresh();
</script></html>`;
}
