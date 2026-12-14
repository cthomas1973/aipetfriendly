// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InfographicPlanPanel } from './InfographicPlanPanel';
import type { InfographicPlan } from '../types';

afterEach(cleanup);
const plan: InfographicPlan = {
  version: 1, status: 'proposed', title: 'Elegí y usá el transportador', subtitle: 'Que tu gato lo sienta seguro.', estimated_generations: 6,
  steps: [1, 2, 3].map((n) => ({ heading: `Paso ${n}`, detail: `Detalle ${n}`, scene: { key: `escena-${n}`, action: `Acción de la escena ${n}`, setting: 'home', needs_person: true,
    objects: [], described_objects: n === 1 ? ['manta'] : [], references: [{ id: 'char-cat-tabby-adult', version: '1.0.0', role: 'gato' }], status: 'to-generate', formats: ['horizontal', 'vertical'] } })),
  elements: { reused: [{ id: 'char-cat-tabby-adult', version: '1.0.0', role: 'gato' }], missing: [] },
};

describe('panel del plan de infografía', () => {
  it('muestra pasos, escenas, elementos reutilizados y el costo en imágenes nuevas', () => {
    render(<InfographicPlanPanel plan={plan} pending />);
    expect(screen.getByRole('region', { name: 'Plan de infografía' })).toBeTruthy();
    expect(screen.getByText(/1\. Paso 1/)).toBeTruthy();
    expect(screen.getByText('Escena: Acción de la escena 2')).toBeTruthy();
    expect(screen.getByText(/Se dibuja en la escena: manta/)).toBeTruthy();
    expect(screen.getByText(/Elementos reutilizados \(1\)/)).toBeTruthy();
    expect(screen.getByText('No faltan elementos base en la biblioteca.')).toBeTruthy();
    expect(screen.getByText(/Haría falta generar 6 imágenes nuevas/)).toBeTruthy();
    expect(screen.getByText(/requiere tu autorización/)).toBeTruthy();
  });

  it('avisa cuando faltan elementos en la biblioteca', () => {
    render(<InfographicPlanPanel plan={{ ...plan, elements: { reused: [], missing: [{ kind: 'character', description: 'Personaje de la especie «rabbit» aprobado en la biblioteca' }] } }} pending />);
    expect(screen.getByRole('alert').textContent).toContain('Faltan en la biblioteca');
    expect(screen.getByRole('alert').textContent).toContain('rabbit');
  });

  it('muestra que el plan falló sin inventar pasos, y que un borrador sin plan no lo tiene', () => {
    const { rerender } = render(<InfographicPlanPanel plan={{ version: 1, status: 'failed', error: 'Plan visual invalido' }} pending />);
    expect(screen.getByRole('alert').textContent).toContain('No se pudo preparar el plan visual');
    expect(screen.queryByText(/Escena:/)).toBeNull();
    rerender(<InfographicPlanPanel pending />);
    expect(screen.getByText(/todavía no tiene un plan visual/)).toBeTruthy();
  });

  it('no aparece en un borrador que no tiene la infografía pendiente ni plan', () => {
    const { container } = render(<InfographicPlanPanel pending={false} />);
    expect(container.innerHTML).toBe('');
  });
});
