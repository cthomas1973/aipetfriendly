import type { AppTab } from '../types';

export interface HomeRouteInput {
  /** pathname normalizado === '/' */
  isHomeRoute: boolean;
  /** tab pedido explicitamente por ?tab= (deep link) */
  requestedTab: AppTab | null;
  isResetPasswordRoute: boolean;
  /** el usuario abrio el formulario de registro desde la Home */
  showAuthGate: boolean;
  hasPublicVetClaimRoute: boolean;
  hasPublicPlaceClaimRoute: boolean;
}

/**
 * La Home es la entrada permanente del sitio: se muestra en `/` para cualquier
 * visitante, invitado o usuario autenticado. La sesion NO interviene; solo
 * cambian las rutas con un destino explicito (?tab=, reclamos publicos,
 * recuperacion de contrasena o el formulario de registro abierto).
 */
export function isPermanentHome({
  isHomeRoute,
  requestedTab,
  isResetPasswordRoute,
  showAuthGate,
  hasPublicVetClaimRoute,
  hasPublicPlaceClaimRoute,
}: HomeRouteInput): boolean {
  return isHomeRoute
    && !requestedTab
    && !isResetPasswordRoute
    && !showAuthGate
    && !hasPublicVetClaimRoute
    && !hasPublicPlaceClaimRoute;
}

/** Ruta interna (deep link) para abrir una seccion de la app desde cualquier pagina. */
export function appTabHref(tab: AppTab): string {
  return tab === 'blog' ? '/blog' : `/?tab=${tab}`;
}

// Mismo titulo que PUBLIC_PAGES_META['/'] (shared/seoMeta.mjs) e index.html.
const HOME_TITLE = 'AiPetFriendly - Cuidado inteligente para tu mascota';

const TAB_TITLES: Record<Exclude<AppTab, 'blog'>, string> = {
  pets: 'Mascotas | AiPetFriendly',
  agenda: 'Agenda | AiPetFriendly',
  clinical: 'Consultorio IA | AiPetFriendly',
  map: 'Mapa Vet | AiPetFriendly',
  places: 'Pet Friendly | AiPetFriendly',
  offers: 'Tienda | AiPetFriendly',
  subscription: 'Mi cuenta | AiPetFriendly',
  admin: 'Admin | AiPetFriendly',
};

/**
 * Titulo de las pantallas que la SPA renderiza en `/` (Home y secciones con
 * ?tab=) y que no definen su propio titulo; sin esto conservan el de la ultima
 * pagina que lo cambio (p. ej. el Blog). Devuelve null cuando el titulo lo fija
 * el propio contenido (Blog, Guias, paginas publicas, perfiles de mascota).
 */
export function appPageTitle(pathname: string, tab: AppTab | null): string | null {
  if (pathname !== '/') {
    return null;
  }
  if (!tab) {
    return HOME_TITLE;
  }
  return tab === 'blog' ? null : TAB_TITLES[tab];
}
