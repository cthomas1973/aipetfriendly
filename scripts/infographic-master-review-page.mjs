import { ART_DIRECTION_CHECKS } from '../visual-engine/art-direction.mjs';

export function infographicMasterReviewHtml() {
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AiPetFriendly · Revisión de infografías</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#FAF7EF;color:#144D40;font:17px/1.5 system-ui,sans-serif}
main{max-width:1450px;margin:auto;padding:24px}a{color:#196B56}article{background:white;border:1px solid #CDE5D5;border-radius:16px;padding:24px;margin:24px 0}
button,select,textarea{font:inherit;padding:10px;border:1px solid #6A927F;border-radius:7px}button{background:#E4EBDD;color:#144D40;cursor:pointer;margin:5px}
select{max-width:100%;width:100%}fieldset{min-width:0}
textarea{display:block;width:100%;min-height:80px}figure{margin:0}.formats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}
figure img{display:block;width:100%;height:auto;border:1px solid #CDE5D5}code{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere}
.status{font-weight:bold}.warning{color:#963d19;overflow-wrap:anywhere}#message{position:sticky;top:0;background:#FFF6DB;z-index:2}#message:empty{display:none}
@media(max-width:800px){main,article{padding:14px}.formats{grid-template-columns:1fr}}
</style><main><h1>Infografías · revisión local</h1>
<p>Dos formatos por versión. Las decisiones son locales: no publican ni modifican artículos o aprobaciones veterinarias.</p>
<details><summary>Preparar instrucciones para una composición nueva</summary>
<p>Completá el plan en JSON. Las reglas generales se agregan automáticamente; se necesita un plan propio para cada formato. No se genera ninguna imagen.</p>
<textarea id="brief" aria-label="Plan editorial y de escena en JSON" spellcheck="false"></textarea>
<button id="prepare">Preparar instrucciones</button><pre id="prompts"></pre></details>
<p><a href="/">Volver a recursos</a></p><div id="message" role="status" aria-live="polite"></div>
<label>Seleccioná una pieza <select id="choice"></select></label> <button id="refresh">Recargar</button>
<div id="content"></div></main><script>
let items=[];const checks=${JSON.stringify(ART_DIRECTION_CHECKS)};const labels={pending:'Pendiente de revisión',approved:'Aprobada',adjustments:'Ajustes solicitados',rejected:'Rechazada'};
const node=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n};
function message(text,error=false){const n=document.getElementById('message');n.textContent=text;n.className=error?'warning':''}
function imageUrl(r,format){return '/infographics/image?'+new URLSearchParams({id:r.id,version:r.version,format})}
function render(){
 const root=document.getElementById('content');root.replaceChildren();
 const r=items.find(x=>x.id+'@'+x.version===document.getElementById('choice').value);
 if(!r){node('p','Todavía no hay infografías registradas en la biblioteca local.',root);return}
 const card=node('article',null,root);node('h2',r.name,card);node('code',r.id+' · v'+r.version,card);
 node('p','Artículo: '+(r.origin?.articleTitle||r.name)+' · ID: '+(r.origin?.articleId||'no indicado'),card);
 node('p','Revisión visual: '+(labels[r.visualApproval]||r.visualApproval)+' · Formatos: horizontal y vertical',card).className='status';
 node('p','Aprobación completa: '+(labels[r.approval]||r.approval)+'. La aprobación exclusivamente visual no habilita publicación ni verifica licencias.',card);
 if(r.reviewOnly)node('p','Propuesta local: no habilita publicación. La revisión visual es independiente de las licencias y de la elegibilidad de sus recursos.',card).className='warning';
 if(r.origin?.intendedUses)node('p','Usos previstos: '+r.origin.intendedUses.join(' · '),card);
 if(r.blockedResources.length)node('p','Recursos no habilitados o modificados: '+r.blockedResources.join(', ')+'. Bloquean la aprobación completa y la publicación; no verifican ni invalidan por sí solos la revisión visual.',card).className='warning';
 const formats=node('div',null,card);formats.className='formats';
 for(const [format,title] of [['horizontal','Horizontal · blog'],['vertical','Vertical · redes']]){
  const fig=node('figure',null,formats);node('h3',title+' · '+r.formats[format].width+' × '+r.formats[format].height,fig);
  const a=node('a','Abrir imagen completa',fig);a.href=imageUrl(r,format);a.target='_blank';a.rel='noopener';
  const img=node('img',null,fig);img.src=a.href;img.alt=title+' de '+r.name;
 }
 const details=node('details',null,card);node('summary','Recursos utilizados e historial',details);
 const ul=node('ul',null,details);for(const resource of r.resources)node('li',resource.role+': '+resource.id+' · v'+resource.version+' · huella '+resource.fingerprint,ul);
 node('pre',r.reviews.length?JSON.stringify(r.reviews,null,2):'Sin decisiones todavía.',details);
 const label=node('label','Observación de la revisión',card);const note=node('textarea',null,label);note.maxLength=2000;
 note.placeholder='Indicá qué aprobás o qué necesita cambiar.';
 const checklist=node('fieldset',null,card);node('legend','Revisión visual humana de ambos formatos',checklist);
 node('p','Verificá cada criterio en las imágenes; no se comprueba automáticamente la anatomía ni la integración.',checklist);
 const inputs={};for(const check of checks){const l=node('label',null,checklist);l.style.display='block';const input=node('input',null,l);input.type='checkbox';inputs[check.id]=input;l.append(' '+check.label)}
 for(const [state,title,scope] of [['approved','Aprobar visualmente H/V','visual'],['approved','Aprobación completa','complete'],['adjustments','Solicitar modificaciones','visual'],['rejected','Rechazar','visual']]){
  const button=node('button',title,card);button.disabled=r.blockedResources.length>0&&scope==='complete';
  button.onclick=async()=>{if(!note.value.trim()){message('Escribí una observación antes de guardar.',true);note.focus();return}
   const artDirectionChecks=Object.fromEntries(checks.map(check=>[check.id,inputs[check.id].checked]));
   if(state==='approved'&&Object.values(artDirectionChecks).some(value=>!value)){message('Revisá y confirmá todos los criterios antes de aprobar.',true);return}
   button.disabled=true;try{const response=await fetch('/infographics/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,version:r.version,state,scope,observation:note.value.trim(),artDirectionChecks,expectedReviewSequence:r.reviews.at(-1)?.sequence||0})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||'No se pudo guardar la revisión.');
    await refresh(r.id+'@'+r.version);message('Decisión guardada para esta versión; no se publicó contenido.');
   }catch(error){message(error.message,true);button.disabled=false}
  };
 }
}
async function refresh(selected){
 try{const response=await fetch('/infographics/catalog',{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'No se pudo cargar la biblioteca.');
  items=data;const choice=document.getElementById('choice');const previous=selected||choice.value;choice.replaceChildren();
  for(const r of items){const option=node('option',r.name+' · v'+r.version+' · visual: '+(labels[r.visualApproval]||r.visualApproval),choice);option.value=r.id+'@'+r.version}
  if(items.some(r=>r.id+'@'+r.version===previous))choice.value=previous;render();
 }catch(error){message(error.message,true)}
}
document.getElementById('brief').value=JSON.stringify({editorialContent:'',action:'',participants:'',relationship:'',gaze:'',handsAndObjects:'',objects:'',identity:'',focus:'',proportions:'',lighting:'',depth:'',variation:'',specificInstructions:'',formats:{horizontal:{framing:'',perspective:'',layout:'',textSpace:'',specificInstructions:''},vertical:{framing:'',perspective:'',layout:'',textSpace:'',specificInstructions:''}}},null,2);
document.getElementById('prepare').onclick=async()=>{try{const brief=JSON.parse(document.getElementById('brief').value);const response=await fetch('/infographics/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(brief)});const result=await response.json();if(!response.ok)throw new Error(result.error);document.getElementById('prompts').textContent='HORIZONTAL\\n'+result.prompts.horizontal+'\\n\\nVERTICAL\\n'+result.prompts.vertical;message('Instrucciones preparadas. No se generaron imágenes.')}catch(error){message(error.message,true)}};
document.getElementById('choice').onchange=render;document.getElementById('refresh').onclick=()=>refresh();refresh();
</script></html>`;
}
