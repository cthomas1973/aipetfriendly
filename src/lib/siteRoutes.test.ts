import { describe, expect, it } from 'vitest';
import { appPageTitle, appTabHref, isPermanentHome } from './siteRoutes';
import type { AppTab } from '../types';

const base = {
  isHomeRoute: true,
  requestedTab: null,
  isResetPasswordRoute: false,
  showAuthGate: false,
  hasPublicVetClaimRoute: false,
  hasPublicPlaceClaimRoute: false,
};

describe('Home permanente', () => {
  it('se muestra en / sin importar la sesion (la funcion ni siquiera la recibe)', () => {
    expect(isPermanentHome(base)).toBe(true);
    expect(isPermanentHome.length).toBe(1);
  });

  it('no se muestra fuera de la raiz', () => {
    expect(isPermanentHome({ ...base, isHomeRoute: false })).toBe(false);
  });

  it.each([
    ['deep link ?tab=', { requestedTab: 'pets' as const }],
    ['recuperacion de contraseña', { isResetPasswordRoute: true }],
    ['registro abierto desde la Home', { showAuthGate: true }],
    ['reclamo de veterinaria', { hasPublicVetClaimRoute: true }],
    ['reclamo de lugar Pet Friendly', { hasPublicPlaceClaimRoute: true }],
  ])('respeta el destino explicito: %s', (_name, override) => {
    expect(isPermanentHome({ ...base, ...override })).toBe(false);
  });

  it('arma los deep links de cada seccion y deja el blog en su ruta publica', () => {
    expect(appTabHref('pets')).toBe('/?tab=pets');
    expect(appTabHref('offers')).toBe('/?tab=offers');
    expect(appTabHref('blog')).toBe('/blog');
  });
});

describe('appPageTitle (titulo de las pantallas de la SPA en /)', () => {
  it('la Home recupera su titulo propio, no el de la pagina anterior', () => {
    expect(appPageTitle('/', null)).toBe('AiPetFriendly - Cuidado inteligente para tu mascota');
  });

  it.each([
    ['pets', 'Mascotas | AiPetFriendly'],
    ['agenda', 'Agenda | AiPetFriendly'],
    ['clinical', 'Consultorio IA | AiPetFriendly'],
    ['map', 'Mapa Vet | AiPetFriendly'],
    ['places', 'Pet Friendly | AiPetFriendly'],
    ['offers', 'Tienda | AiPetFriendly'],
    ['subscription', 'Mi cuenta | AiPetFriendly'],
    ['admin', 'Admin | AiPetFriendly'],
  ] as Array<[AppTab, string]>)('seccion %s', (tab, title) => {
    expect(appPageTitle('/', tab)).toBe(title);
  });

  it('todas las secciones de la app tienen un titulo distinto', () => {
    const tabs: AppTab[] = ['pets', 'clinical', 'agenda', 'map', 'places', 'offers', 'subscription', 'admin'];
    const titles = tabs.map((tab) => appPageTitle('/', tab));
    expect(titles.every(Boolean)).toBe(true);
    expect(new Set(titles).size).toBe(tabs.length);
  });

  it('no pisa el titulo que fija el propio contenido (Blog, Guias, publicas, perfiles)', () => {
    for (const path of ['/blog', '/blog/algun-post', '/guias', '/guias/llamado-confiable-en-perros', '/privacidad', '/como-funciona', '/mascota/ABCD1234']) {
      expect(appPageTitle(path, null)).toBeNull();
    }
    expect(appPageTitle('/', 'blog')).toBeNull();
  });
});
