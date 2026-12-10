import { describe, expect, it, vi } from 'vitest';
import { preserveSceneResponse } from './generate-infographic-batch.mjs';

describe('conservacion de respuestas de escenas sin releer el cuerpo HTTP', () => {
  it('conserva una respuesta exitosa y entrega un cuerpo nuevo legible al adaptador sin llamadas', async () => {
    const body = JSON.stringify({ model: 'gpt-image-2.6-sunburst', data: [{ b64_json: 'YWJj' }] });
    const response = new Response(body, { status: 200, headers: { 'x-request-id': 'req_fixture' } });
    const read = vi.spyOn(response, 'text');
    const clone = vi.spyOn(response, 'clone').mockImplementation(() => { throw new Error('No clonar'); });
    const preserved = await preserveSceneResponse(response, 'secreto-de-prueba');
    expect(read).toHaveBeenCalledTimes(1);
    expect(clone).not.toHaveBeenCalled();
    expect(preserved.sanitizedBody).toBe(body);
    expect(preserved.response.status).toBe(200);
    expect(preserved.response.headers.get('x-request-id')).toBe('req_fixture');
    expect(await preserved.response.json()).toEqual(JSON.parse(body));
  });
  it('redacta secretos en el archivo y conserva codigo, parametro, mensaje e identificador', async () => {
    const detail = { error: { code: 'invalid_value', param: 'size', message: 'rechazo con sk-fixture-secret y Bearer token.fixture' } };
    const preserved = await preserveSceneResponse(new Response(JSON.stringify(detail), {
      status: 400, headers: { 'x-request-id': 'req_error_fixture' },
    }), 'sk-fixture-secret');
    expect(preserved.sanitizedBody).not.toContain('sk-fixture-secret');
    expect(preserved.sanitizedBody).not.toContain('token.fixture');
    expect(JSON.parse(preserved.sanitizedBody).error).toMatchObject({ code: 'invalid_value', param: 'size' });
    expect(preserved.response.status).toBe(400);
    expect(preserved.response.headers.get('x-request-id')).toBe('req_error_fixture');
    expect(await preserved.response.json()).toEqual(detail);
  });
});
