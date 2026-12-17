import { useCallback, useState } from 'react';
import {
  composeInfographic, fetchInfographicProduction, generateInfographicScene, prepareInfographicPlan, previewInfographicComposition,
  previewInfographicScene, reviewInfographicComposition, reviewInfographicScene,
} from '../lib/supabase';
import type { InfographicPreviewFormat, InfographicProductionScene, InfographicProductionState } from '../types';

const FORMAT_LABEL: Record<InfographicPreviewFormat, string> = { horizontal: 'Horizontal (blog)', vertical: 'Vertical (redes)' };
const VISUAL_LABEL: Record<string, string> = { pending: 'Imagen pendiente de revisión', approved: 'Imagen aprobada', adjustments: 'Ajustes pedidos', rejected: 'Imagen rechazada' };
const LICENSE_LABEL: Record<string, string> = { 'pending-verification': 'Licencia pendiente', verified: 'Licencia verificada', rejected: 'Licencia rechazada' };
const REGENERABLE_STALE_MS = 10 * 60 * 1000;

const sceneId = (scene: InfographicProductionScene) => `${scene.id}@${scene.version ?? ''}`;

function canRegenerate(scene: InfographicProductionScene): boolean {
  if (!scene.attempt) return false;
  if (scene.attempt === 'failed') return true;
  if (scene.attempt === 'reserved') return Date.now() - Date.parse(scene.attemptedAt ?? '') > REGENERABLE_STALE_MS;
  return scene.visual === 'adjustments' || scene.visual === 'rejected';
}

// Producción de la infografía del borrador: cada paso que gasta créditos o decide aprobaciones es una acción explícita.
export function InfographicProductionPanel({ blogPostId }: { blogPostId: string }) {
  const [state, setState] = useState<InfographicProductionState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmCredits, setConfirmCredits] = useState(false);
  const [images, setImages] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [declared, setDeclared] = useState<Record<string, boolean>>({});
  const [compositionFormat, setCompositionFormat] = useState<InfographicPreviewFormat>('horizontal');
  const [compositionImages, setCompositionImages] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [compositionNote, setCompositionNote] = useState('');

  const load = useCallback(async () => {
    setState(await fetchInfographicProduction(blogPostId));
  }, [blogPostId]);

  const run = useCallback(async (label: string, action: () => Promise<void>, done?: string) => {
    setBusy(label); setError(null); setMessage(null);
    try { await action(); if (done) setMessage(done); }
    catch (ex) { setError(ex instanceof Error ? ex.message : 'No se pudo completar la acción.'); }
    finally {
      try { await load(); } catch { /* el error principal ya se informó */ }
      setBusy(null);
    }
  }, [load]);

  const openPanel = () => { setOpen(true); void run('Cargando…', async () => undefined); };

  const generateAll = () => run('Generando escenas…', async () => {
    if (!state) return;
    const pending = state.scenes.filter((scene) => !scene.attempt);
    for (const [index, scene] of pending.entries()) {
      setBusy(`Generando escena ${index + 1} de ${pending.length}…`);
      await generateInfographicScene({ blogPostId, sceneKey: scene.key, format: scene.format });
    }
  }, 'Escenas generadas. Revisá cada imagen antes de aprobarla.');

  const regenerate = (scene: InfographicProductionScene) => {
    if (!window.confirm('Se generará una nueva versión de esta escena (1 imagen) y consume créditos de imagen. ¿Continuar?')) return;
    void run('Regenerando escena…', () => generateInfographicScene({ blogPostId, sceneKey: scene.key, format: scene.format, regenerate: true }),
      'Nueva versión generada. Revisala antes de aprobarla.');
  };

  const showScene = (scene: InfographicProductionScene) => run('Cargando imagen…', async () => {
    if (!scene.version) return;
    const preview = await previewInfographicScene({ blogPostId, id: scene.id, version: scene.version });
    setImages((existing) => ({ ...existing, [sceneId(scene)]: preview.image }));
  });

  const reviewVisual = (scene: InfographicProductionScene, decision: 'approved' | 'adjustments' | 'rejected') => {
    if (!scene.version) return;
    const note = (notes[sceneId(scene)] ?? '').trim();
    if (decision !== 'approved' && !note) { setError('Escribí qué hay que ajustar o por qué se rechaza.'); return; }
    void run('Guardando decisión…', () => reviewInfographicScene({ blogPostId, id: scene.id, version: scene.version as string, kind: 'visual', state: decision, note }),
      decision === 'approved' ? 'Imagen aprobada.' : 'Decisión guardada. Podés regenerar esta escena.');
  };

  const verifyLicense = (scene: InfographicProductionScene) => {
    if (!scene.version) return;
    void run('Verificando licencia…', () => reviewInfographicScene({ blogPostId, id: scene.id, version: scene.version as string, kind: 'license', state: 'verified', declaration: declared[sceneId(scene)] === true }),
      'Licencia verificada.');
  };

  const preparePlan = () => run('Preparando el plan visual…', () => prepareInfographicPlan(blogPostId),
    'Plan visual listo. Revisalo y generá las escenas cuando quieras.');

  const compose = () => run('Componiendo infografía…', async () => { await composeInfographic(blogPostId); },
    'Infografía compuesta. Revisala en ambos formatos antes de aprobarla.');

  const pendingList = state?.compositions.filter((item) => item.approval === 'pending') ?? [];
  const approvedList = state?.compositions.filter((item) => item.approval === 'approved') ?? [];
  const pendingComposition = pendingList[pendingList.length - 1];
  const approvedComposition = approvedList[approvedList.length - 1];

  const showComposition = (format: InfographicPreviewFormat) => {
    if (!pendingComposition) return;
    setCompositionFormat(format);
    void run('Cargando imagen…', async () => {
      const preview = await previewInfographicComposition({ blogPostId, id: pendingComposition.id, version: pendingComposition.version, format });
      setCompositionImages((existing) => ({ ...existing, [`${pendingComposition.id}@${pendingComposition.version}:${format}`]: preview.image }));
    });
  };

  const reviewComposition = (decision: 'approved' | 'rejected') => {
    if (!pendingComposition || !state) return;
    const note = compositionNote.trim();
    if (decision === 'rejected' && !note) { setError('Escribí por qué se rechaza la composición.'); return; }
    const artDirectionChecks = Object.fromEntries(state.checks.map((check) => [check.id, checks[check.id] === true]));
    void run('Guardando decisión…', () => reviewInfographicComposition({
      id: pendingComposition.id, version: pendingComposition.version, state: decision,
      evidence: `Revisión completa humana del administrador en Admin, horizontal y vertical.${note ? ` ${note}` : ''}`,
      artDirectionChecks: decision === 'approved' ? artDirectionChecks : undefined,
    }), decision === 'approved' ? 'Composición aprobada. Elegila con «Elegir infografía aprobada» para vincularla al artículo.' : 'Composición rechazada.');
  };

  if (!open) {
    return (
      <section aria-label="Producción de infografía" className="rounded-xl border border-emerald-200 p-3">
        <h3 className="text-sm font-bold text-slate-900">Producir la infografía</h3>
        <p className="mt-1 text-sm text-slate-600">Generá las escenas del plan, aprobalas y componé la infografía desde acá.</p>
        <button type="button" onClick={openPanel} className="mt-2 rounded-lg border border-emerald-300 px-3 py-1.5 text-sm font-semibold text-emerald-800">Abrir producción</button>
      </section>
    );
  }

  const allChecked = state ? state.checks.every((check) => checks[check.id] === true) : false;

  return (
    <section aria-label="Producción de infografía" className="space-y-4 rounded-xl border border-emerald-200 p-3 text-sm text-slate-700">
      <h3 className="text-sm font-bold text-slate-900">Producir la infografía</h3>
      {busy && <p role="status" className="rounded-lg bg-slate-100 p-2 font-medium">{busy}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-emerald-900">{message}</p>}
      {!state ? (!busy && !error && <p>Cargando…</p>) : (<>
        {state.hasPreviousInfographic && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Este borrador tiene la infografía anterior (gráfico genérico). Al vincular una composición aprobada del Visual Engine la reemplaza.</p>
        )}
        {(state.needsPlan || state.canReplacePlan) && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <p className="font-semibold text-slate-900">{state.needsPlan ? '1. Preparar el plan visual' : 'Plan visual'}</p>
            {state.needsPlan
              ? <p>Este borrador todavía no tiene un plan visual{state.planError ? ` válido (${state.planError})` : ''}. El plan define los 3 pasos, sus escenas y los elementos de la biblioteca que se reutilizan. No genera imágenes ni consume créditos de imagen.</p>
              : <p className="text-xs text-slate-600">Si el plan no te convence, podés pedir uno nuevo mientras no se haya generado ninguna escena.</p>}
            <button type="button" disabled={busy !== null} onClick={() => void preparePlan()}
              className={state.needsPlan ? 'rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50' : 'rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-50'}>
              {state.needsPlan ? (state.planError ? 'Volver a preparar el plan' : 'Preparar plan visual') : 'Preparar un plan nuevo'}
            </button>
          </div>
        )}
        {state.plan && (<>
        {state.missingReferences.length > 0 && (
          <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-900">Faltan elementos base aprobados en producción: {state.missingReferences.join(', ')}. No se pueden generar escenas hasta importarlos.</p>
        )}

        {state.pendingImages > 0 && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <p className="font-semibold text-slate-900">1. Generar las escenas</p>
            <p>Se generarán <strong>{state.pendingImages} imágenes</strong> (una por paso y formato). Cada una consume créditos de imagen; se hace una sola llamada por escena y sin reintentos automáticos.</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={confirmCredits} onChange={(event) => setConfirmCredits(event.target.checked)} className="mt-1" />
              <span>Autorizo generar {state.pendingImages} imágenes y entiendo que consumen créditos.</span>
            </label>
            <button type="button" disabled={!confirmCredits || !state.canGenerate || busy !== null} onClick={() => void generateAll()}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50">Generar {state.pendingImages} escenas</button>
          </div>
        )}

        <div className="space-y-3">
          <p className="font-semibold text-slate-900">2. Revisar y aprobar las escenas</p>
          {state.plan.steps.map((step, index) => (
            <div key={step.key} className="rounded-lg border border-slate-200 p-2">
              <p className="font-semibold">{index + 1}. {step.heading} <span className="font-normal text-slate-600">— {step.detail}</span></p>
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                {state.scenes.filter((scene) => scene.step === index).map((scene) => {
                  const key = sceneId(scene);
                  return (
                    <div key={scene.id} className="space-y-2 rounded-lg bg-slate-50 p-2">
                      <p className="font-medium">{FORMAT_LABEL[scene.format]}</p>
                      {!scene.attempt && <p className="text-slate-500">Sin generar.</p>}
                      {scene.attempt === 'reserved' && <p className="text-amber-800">Generación en curso o interrumpida. No se repite sola.</p>}
                      {scene.attempt === 'failed' && <p role="alert" className="text-red-800">No se generó: {scene.error ?? 'error desconocido'}</p>}
                      {scene.attempt === 'registered' && (<>
                        <p className="text-xs">v{scene.version} · {VISUAL_LABEL[scene.visual ?? 'pending']} · {LICENSE_LABEL[scene.license ?? 'pending-verification']}</p>
                        {images[key]
                          ? <img src={images[key]} alt={`${step.heading} · ${FORMAT_LABEL[scene.format]}`} className="h-auto w-full rounded-lg" />
                          : <button type="button" disabled={busy !== null} onClick={() => void showScene(scene)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold">Ver imagen</button>}
                        {scene.visual === 'pending' && (
                          <div className="space-y-1">
                            <textarea value={notes[key] ?? ''} onChange={(event) => setNotes((existing) => ({ ...existing, [key]: event.target.value }))}
                              placeholder="Obligatorio solo para pedir ajustes o rechazar" rows={2} className="w-full rounded-lg border border-slate-300 p-1 text-xs" />
                            <div className="flex flex-wrap gap-2">
                              <button type="button" disabled={busy !== null || !images[key]} onClick={() => reviewVisual(scene, 'approved')} className="rounded-lg bg-emerald-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Aprobar imagen</button>
                              <button type="button" disabled={busy !== null} onClick={() => reviewVisual(scene, 'adjustments')} className="rounded-lg border border-amber-400 px-2 py-1 text-xs font-semibold text-amber-900">Pedir ajustes</button>
                              <button type="button" disabled={busy !== null} onClick={() => reviewVisual(scene, 'rejected')} className="rounded-lg border border-red-300 px-2 py-1 text-xs font-semibold text-red-800">Rechazar</button>
                            </div>
                            {!images[key] && <p className="text-xs text-slate-500">Mirá la imagen antes de aprobarla.</p>}
                          </div>
                        )}
                        {scene.visual === 'approved' && scene.license === 'pending-verification' && (
                          <div className="space-y-1">
                            <label className="flex items-start gap-2 text-xs">
                              <input type="checkbox" checked={declared[key] === true} onChange={(event) => setDeclared((existing) => ({ ...existing, [key]: event.target.checked }))} className="mt-0.5" />
                              <span>Declaro que la cuenta de OpenAI con la que se genera es mía o de AiPetFriendly, acepté sus condiciones y puedo usar esta imagen comercialmente en web, blog y redes.</span>
                            </label>
                            <button type="button" disabled={busy !== null || declared[key] !== true} onClick={() => verifyLicense(scene)} className="rounded-lg bg-emerald-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Verificar licencia</button>
                          </div>
                        )}
                      </>)}
                      {canRegenerate(scene) && (
                        <button type="button" disabled={busy !== null} onClick={() => regenerate(scene)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold">Regenerar (consume 1 imagen)</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <p className="font-semibold text-slate-900">3. Componer la infografía</p>
          {!state.canCompose && <p>Se habilita cuando las {state.scenes.length} escenas tienen la imagen aprobada y la licencia verificada.</p>}
          <button type="button" disabled={!state.canCompose || busy !== null || Boolean(pendingComposition)} onClick={() => void compose()}
            className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50">{state.compositions.length ? 'Componer una nueva versión' : 'Componer infografía'}</button>
          {pendingComposition && <p className="text-xs text-slate-600">Hay una composición pendiente de revisión: aprobala o rechazala antes de componer otra.</p>}
        </div>

        {pendingComposition && (
          <div className="space-y-2 rounded-lg border border-emerald-200 p-3">
            <p className="font-semibold text-slate-900">4. Revisar y aprobar la composición ({pendingComposition.version})</p>
            <div className="flex gap-2">
              {(['horizontal', 'vertical'] as InfographicPreviewFormat[]).map((format) => (
                <button key={format} type="button" disabled={busy !== null} onClick={() => showComposition(format)}
                  className={`rounded-lg border px-2 py-1 text-xs font-semibold ${compositionFormat === format ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300'}`}>{FORMAT_LABEL[format]}</button>
              ))}
            </div>
            {compositionImages[`${pendingComposition.id}@${pendingComposition.version}:${compositionFormat}`]
              ? <img src={compositionImages[`${pendingComposition.id}@${pendingComposition.version}:${compositionFormat}`]} alt={`Composición ${FORMAT_LABEL[compositionFormat]}`} className="h-auto max-h-[80vh] w-full rounded-lg object-contain" />
              : <p className="text-xs text-slate-500">Elegí un formato para ver la imagen completa. Revisá los dos antes de aprobar.</p>}
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold">Criterios revisados en ambos formatos</legend>
              {state.checks.map((check) => (
                <label key={check.id} className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={checks[check.id] === true} onChange={(event) => setChecks((existing) => ({ ...existing, [check.id]: event.target.checked }))} className="mt-0.5" />
                  <span>{check.label}</span>
                </label>
              ))}
            </fieldset>
            <textarea value={compositionNote} onChange={(event) => setCompositionNote(event.target.value)} rows={2}
              placeholder="Observación (obligatoria solo para rechazar)" className="w-full rounded-lg border border-slate-300 p-1 text-xs" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy !== null || !allChecked} onClick={() => reviewComposition('approved')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Aprobar composición</button>
              <button type="button" disabled={busy !== null} onClick={() => reviewComposition('rejected')} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-800">Rechazar</button>
            </div>
          </div>
        )}

        {approvedComposition && !pendingComposition && (
          <p role="status" className="rounded-lg bg-emerald-50 p-2 text-emerald-900">La composición {approvedComposition.version} está aprobada. Para vincularla al artículo usá «Elegir infografía aprobada» más abajo.</p>
        )}
        </>)}
      </>)}
    </section>
  );
}
