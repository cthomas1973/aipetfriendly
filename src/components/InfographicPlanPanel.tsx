import type { InfographicPlan } from '../types';

// Panel de solo lectura del plan visual propuesto para un borrador sin infografía asociada.
export function InfographicPlanPanel({ plan, pending }: { plan?: InfographicPlan; pending: boolean }) {
  if (!pending && !plan) return null;
  return (
    <section aria-label="Plan de infografía" className="rounded-xl border border-amber-200 p-3">
      <h3 className="text-sm font-bold text-slate-900">Plan de infografía</h3>
      {!plan ? (
        <p className="mt-2 text-sm text-slate-600">Este borrador todavía no tiene un plan visual. La infografía definitiva se arma con los elementos aprobados de la biblioteca.</p>
      ) : plan.status !== 'proposed' || !plan.steps ? (
        <p role="alert" className="mt-2 text-sm text-amber-900">No se pudo preparar el plan visual automáticamente{plan.error ? ` (${plan.error})` : ''}. La infografía queda pendiente.</p>
      ) : (
        <div className="mt-2 space-y-3 text-sm text-slate-700">
          <p><span className="font-semibold">{plan.title}</span>{plan.subtitle ? ` · ${plan.subtitle}` : ''}</p>
          <ol className="space-y-2">
            {plan.steps.map((step, index) => (
              <li key={step.scene.key} className="rounded-lg bg-slate-50 p-2">
                <p><span className="font-semibold">{index + 1}. {step.heading}</span> — {step.detail}</p>
                <p className="mt-1 text-xs text-slate-600">Escena: {step.scene.action}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Usa de la biblioteca: {step.scene.references.map((ref) => ref.id).join(', ') || 'nada'}.
                  {step.scene.described_objects?.length ? ` Se dibuja en la escena: ${step.scene.described_objects.join(', ')}.` : ''}
                </p>
              </li>
            ))}
          </ol>
          <p><span className="font-semibold">Elementos reutilizados ({plan.elements?.reused.length ?? 0}):</span> {plan.elements?.reused.map((ref) => ref.id).join(', ') || 'ninguno'}.</p>
          {plan.elements?.missing.length ? (
            <p role="alert" className="text-amber-900"><span className="font-semibold">Faltan en la biblioteca:</span> {plan.elements.missing.map((item) => item.description).join('; ')}.</p>
          ) : <p>No faltan elementos base en la biblioteca.</p>}
          <p className="text-xs text-slate-600">
            Haría falta generar {plan.estimated_generations ?? plan.steps.length * 2} imágenes nuevas (una escena por paso, en horizontal y vertical).
            Cada una consume créditos de imagen y requiere tu autorización, aprobación visual y verificación de licencia antes de componer la infografía.
          </p>
        </div>
      )}
    </section>
  );
}
