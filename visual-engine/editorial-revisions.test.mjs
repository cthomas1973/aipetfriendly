import { describe, expect, it } from 'vitest';
import { prepareEditorialRevision } from './editorial-revisions.mjs';

const marker = () => ({
  id: 'f76b5b42-df8d-4b4d-9129-68c6f99fdc2d', title: 'Cómo introducir un marcador en el entrenamiento de tu perro',
  meta_description: 'Una señal clara para acompañar el aprendizaje.',
  content: `Asegurate de elegir una señal. Si notas que se distrae, hacé una pausa.

Al comenzar a entrenar, es útil tener a mano algunas golosinas que tu perro adore. Cuando uses el marcador, asegúrate de que la recompensa siga inmediatamente después. Por ejemplo, si estás enseñando a tu perro a sentarse, cuando lo haga, decile "¡bien!" y dale una golosina. Esto refuerza la conexión entre el comportamiento y la recompensa.

Cuando levante su pata, decile "¡bien!" y ofrécele una golosina. Con el tiempo, tu perro comenzará a ofrecer la pata al escuchar el marcador, buscando la recompensa.`,
  editorial_metadata: { vet_review: { approved: true }, factual_review_done: true,
    validation_snapshot: { ready: true }, visual_infographic: { id: 'version-anterior' }, quality: { ready: true } },
});

describe('correcciones acotadas de los articulos del lote', () => {
  it('corrige marcador frente a orden, incorpora asociacion inicial y no transfiere aprobaciones', () => {
    const original = marker();
    const before = JSON.stringify(original);
    const proposed = prepareEditorialRevision(original);
    expect(proposed.content).toContain('Antes de pedirle una conducta, asociá el marcador con un premio');
    expect(proposed.content).toContain('El marcador no es la orden de dar la pata');
    expect(proposed.content).not.toContain('ofrecer la pata al escuchar el marcador');
    expect(proposed.content).toContain('ofrecele una golosina');
    expect(proposed.vet_review).toBeUndefined();
    expect(proposed.validation_snapshot).toBeUndefined();
    expect(proposed.visual_infographic).toBeUndefined();
    expect(proposed.quality.ready).toBe(false);
    expect(proposed.factual_review_done).toBe(false);
    expect(JSON.stringify(original)).toBe(before);
  });

  it('se detiene ante un articulo distinto o una instantanea que ya no coincide', () => {
    expect(() => prepareEditorialRevision({ ...marker(), id: 'otro-articulo' })).toThrow('ajeno');
    const changed = marker();
    changed.content = changed.content.replace('Si notas que', 'Si notás que');
    expect(() => prepareEditorialRevision(changed)).toThrow('borrador cambio');
  });
});
