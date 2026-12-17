// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InfographicProductionScene, InfographicProductionState } from '../types';

const api = vi.hoisted(() => ({
  fetchInfographicProduction: vi.fn(), generateInfographicScene: vi.fn(), previewInfographicScene: vi.fn(),
  reviewInfographicScene: vi.fn(), composeInfographic: vi.fn(), previewInfographicComposition: vi.fn(), reviewInfographicComposition: vi.fn(),
  prepareInfographicPlan: vi.fn(),
}));
vi.mock('../lib/supabase', () => api);
import { InfographicProductionPanel } from './InfographicProductionPanel';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const scene = (step: number, format: 'horizontal' | 'vertical', overrides: Partial<InfographicProductionScene> = {}): InfographicProductionScene => ({
  id: `scene-paso-${step}-${format}`, key: `paso-${step}`, format, step, version: null, attempt: null, attemptedAt: null, error: null,
  visual: null, license: null, eligible: false, hasOriginal: false, ...overrides,
});
const state = (scenes: InfographicProductionScene[], extra: Partial<InfographicProductionState> = {}): InfographicProductionState => ({
  blogPostId: 'post-1', needsPlan: false, planError: null, hasPreviousInfographic: false, canReplacePlan: false,
  plan: { title: 'Título', subtitle: null, steps: [0, 1, 2].map((n) => ({ key: `paso-${n}`, heading: `Paso ${n + 1}`, detail: 'Detalle', action: 'Acción' })) },
  scenes, missingReferences: [], pendingImages: scenes.filter((item) => !item.attempt).length, canGenerate: true, canCompose: false, compositions: [],
  checks: [{ id: 'scene', label: 'La escena se entiende.' }], ...extra,
});
const all = (overrides: Partial<InfographicProductionScene> = {}) => [0, 1, 2].flatMap((n) => (['horizontal', 'vertical'] as const).map((format) => scene(n, format, overrides)));

describe('panel de producción de infografía', () => {
  it('ofrece preparar el plan a un borrador sin plan, avisa de la infografía anterior y no genera imágenes', async () => {
    const withoutPlan = { ...state([]), plan: null, needsPlan: true, planError: 'Plan visual invalido: paso 2', hasPreviousInfographic: true };
    api.fetchInfographicProduction.mockResolvedValueOnce(withoutPlan).mockResolvedValue(state(all()));
    api.prepareInfographicPlan.mockResolvedValue(undefined);
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    expect(await screen.findByText(/infografía anterior/)).toBeTruthy();
    expect(screen.getByText((_, element) => element?.tagName === 'P' && /No genera imágenes ni consume créditos de imagen/.test(element.textContent ?? ''))).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Generar \d+ escenas/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a preparar el plan' }));
    await waitFor(() => expect(api.prepareInfographicPlan).toHaveBeenCalledWith('post-1'));
    expect(await screen.findByRole('button', { name: 'Generar 6 escenas' })).toBeTruthy();
    expect(api.generateInfographicScene).not.toHaveBeenCalled();
  });

  it('no genera hasta que el administrador confirma el gasto y lo hace una escena por vez sin reintentar', async () => {
    api.fetchInfographicProduction.mockResolvedValue(state(all()));
    api.generateInfographicScene.mockResolvedValue(undefined);
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    const generate = await screen.findByRole('button', { name: 'Generar 6 escenas' });
    expect((generate as HTMLButtonElement).disabled).toBe(true);
    expect(api.generateInfographicScene).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizo generar 6 imágenes/ }));
    fireEvent.click(generate);
    await waitFor(() => expect(api.generateInfographicScene).toHaveBeenCalledTimes(6));
    expect(api.generateInfographicScene.mock.calls[0][0]).toEqual({ blogPostId: 'post-1', sceneKey: 'paso-0', format: 'horizontal' });
  });

  it('frena al primer error de generación sin seguir gastando créditos', async () => {
    api.fetchInfographicProduction.mockResolvedValue(state(all()));
    api.generateInfographicScene.mockRejectedValueOnce(new Error('HTTP 500')).mockResolvedValue(undefined);
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Autorizo generar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Generar 6 escenas' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(api.generateInfographicScene).toHaveBeenCalledTimes(1);
  });

  it('exige ver la imagen antes de aprobarla y separa la licencia de la aprobación visual', async () => {
    const generated = all({ version: '1.0.0', attempt: 'registered', visual: 'pending', license: 'pending-verification' });
    api.fetchInfographicProduction.mockResolvedValue(state(generated));
    api.previewInfographicScene.mockResolvedValue({ image: 'data:image/webp;base64,AA==', width: 10, height: 10 });
    api.reviewInfographicScene.mockResolvedValue(undefined);
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    const approve = (await screen.findAllByRole('button', { name: 'Aprobar imagen' }))[0] as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Verificar licencia' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver imagen' })[0]);
    await waitFor(() => expect((screen.getAllByRole('button', { name: 'Aprobar imagen' })[0] as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getAllByRole('button', { name: 'Aprobar imagen' })[0]);
    await waitFor(() => expect(api.reviewInfographicScene).toHaveBeenCalledWith(expect.objectContaining({ kind: 'visual', state: 'approved' })));
  });

  it('pide una observación para ajustes y no compone hasta que todas las escenas sean elegibles', async () => {
    api.fetchInfographicProduction.mockResolvedValue(state(all({ version: '1.0.0', attempt: 'registered', visual: 'pending', license: 'pending-verification' })));
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Pedir ajustes' }))[0]);
    expect(await screen.findByText(/Escribí qué hay que ajustar/)).toBeTruthy();
    expect(api.reviewInfographicScene).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Componer infografía' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('exige todos los criterios para aprobar la composición', async () => {
    const ready = all({ version: '1.0.0', attempt: 'registered', visual: 'approved', license: 'verified', eligible: true });
    api.fetchInfographicProduction.mockResolvedValue(state(ready, { canCompose: true,
      compositions: [{ id: 'infographic-x', version: '1.0.0', name: 'X', approval: 'pending', eligible: true }] }));
    api.reviewInfographicComposition.mockResolvedValue(undefined);
    render(<InfographicProductionPanel blogPostId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir producción' }));
    const approve = await screen.findByRole('button', { name: 'Aprobar composición' }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'La escena se entiende.' }));
    await waitFor(() => expect(approve.disabled).toBe(false));
    fireEvent.click(approve);
    await waitFor(() => expect(api.reviewInfographicComposition).toHaveBeenCalledWith(expect.objectContaining({
      id: 'infographic-x', version: '1.0.0', state: 'approved', artDirectionChecks: { scene: true } })));
  });
});
