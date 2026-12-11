import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CreditCard,
  Gift,
  House,
  LogOut,
  MapPinned,
  MessageCircle,
  MoreHorizontal,
  Newspaper,
  Palmtree,
  PawPrint,
  Shield,
  ShoppingBag,
} from 'lucide-react';
import { AgendaSection } from './components/AgendaSection';
import { AuthScreens } from './components/AuthScreens';
import { BlogSection } from './components/BlogSection';
import { ChatSection } from './components/ChatSection';
import { ClinicalHistoryLandingSection } from './components/ClinicalHistoryLandingSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { InstallPwaPrompt } from './components/InstallPwaPrompt';
import { NearbyVetsMapSection } from './components/NearbyVetsMapSection';
import { PetFriendlyPlacesSection } from './components/PetFriendlyPlacesSection';
import { PetsSection } from './components/PetsSection';
import { PetPublicProfileSection } from './components/PetPublicProfileSection';
import { PublicLegalPage, PublicFooter, isPublicLegalRoute } from './components/PublicLegalPages';
import { SiteHeader, type SiteHeaderItem } from './components/SiteHeader';
import { appPageTitle, appTabHref, isPermanentHome } from './lib/siteRoutes';
import { buildAnalyticsPage, trackPageView } from './lib/analytics';
import { RemindersLandingSection } from './components/RemindersLandingSection';
import { FoodWeightLandingSection } from './components/FoodWeightLandingSection';
import { AIAssistantLandingSection } from './components/AIAssistantLandingSection';
import { IdentificationLostPetLandingSection } from './components/IdentificationLostPetLandingSection';
import { VeterinaryLandingSection } from './components/VeterinaryLandingSection';
import { PetFriendlyLandingSection } from './components/PetFriendlyLandingSection';
import { AiPetFriendlyHome, type HomeAuthState } from './components/AiPetFriendlyHome';
import {
  OffersSection,
  PaywallCard,
  SubscriptionBanner,
} from './components/SubscriptionComponents';
import { PetGuidesSection } from './components/PetGuidesSection';
import { SocialLandingSection } from './components/SocialLandingSection';
import { AppStateContext, useAppState } from './context/AppStateContext';
import { usePreventive } from './hooks/usePreventive';
import { signOut, useSupabaseSync } from './hooks/useSupabaseSync';
import { hideBannerAd, isNativeAndroidApp, showBannerForNonPremium } from './lib/mobileAds';
import { createGuestUser } from './lib/guestUser';
import {
  activePetCooldownUntil,
  hasFullAccess,
  isPetEditable,
  needsActivePetSelection,
  resolveUserAccessState,
} from './lib/petAccess';
import type {
  AdminUserRow,
  AppTab,
  AppUser,
  ChatMessage,
  ClinicalTimelineEntry,
  Pet,
  PreventiveTask,
  SubscriptionState,
} from './types';

// El panel de administración pesa y solo lo usan los administradores: se descarga únicamente al abrir esa pestaña.
const AdminUsersSection = lazy(() => import('./components/AdminUsersSection').then((module) => ({ default: module.AdminUsersSection })));

const FREE_PET_LIMIT = 1;
const FREE_AI_DAILY_LIMIT = 5;
// Clave en localStorage para recordar a que pestaña ir apenas el usuario tenga
// sesion iniciada, cuando viene de un CTA especifico (ej. "Quiero Premium" en /social).
// Se guarda en localStorage (y no en estado de React) porque el registro puede
// requerir confirmacion por email, lo que implica un reload/redireccion completa.
const POST_SIGNUP_TAB_KEY = 'apf_post_signup_tab';
// Codigo publico de la mascota (public_code) pendiente de abrir en "Mensajes
// recibidos", que llega por query param ?pet_messages=<codigo> desde el link
// del email "¡Alguien encontro a tu mascota!". Se guarda mientras el usuario
// inicia sesion y/o se terminan de cargar sus mascotas desde Supabase.
const PENDING_PET_MESSAGES_CODE_KEY = 'apf_pending_pet_messages_code';
// Id de la mascota que PetsSection debe abrir automaticamente en la vista de
// Identificacion (mensajes recibidos) apenas se renderice con esa mascota
// seleccionada. Ver tambien src/components/PetsSection.tsx.
const OPEN_PET_IDENTIFICATION_KEY = 'apf_open_pet_identificacion';
const VALID_TABS: AppTab[] = ['blog', 'pets', 'clinical', 'agenda', 'map', 'places', 'offers', 'subscription', 'admin'];

// Extrae el codigo publico de una ruta /mascota/{codigo} (pagina de identificacion
// de la mascota, accesible sin login desde el QR del cartel o de la chapita).
// /m/{codigo} es un alias corto de la misma ruta, pensado para que el QR de la
// chapita 3D tenga menos caracteres (y por lo tanto menos modulos/detalle).
function getPetPublicCodeFromPath(normalizedPath: string): string | null {
  const match = normalizedPath.match(/^\/(?:mascota|m)\/([A-Za-z0-9]{4,16})$/);
  return match ? match[1].toUpperCase() : null;
}

// Extrae el codigo de una chapita pre-generada por lote desde una ruta
// /chapita/{codigo} (o su alias corto /t/{codigo}, pensado para el QR fisico).
// A diferencia de /mascota, este codigo puede estar "huerfano" (sin ninguna
// mascota vinculada todavia): ver Admin > Chapitas y PetPublicProfileSection.
function getTagCodeFromPath(normalizedPath: string): string | null {
  const match = normalizedPath.match(/^\/(?:chapita|t)\/([A-Za-z0-9]{4,16})$/);
  return match ? match[1].toUpperCase() : null;
}

// Determina si, en la primera carga, el visitante sin sesion debe entrar
// directamente como invitado (en vez de ver la landing o el login primero).
// Esto permite que cualquier persona (o el rastreador de Google para AdSense)
// pueda recorrer toda la app sin loguearse. Se excluyen las rutas publicas que
// ya tienen su propio contenido/flujo (guias, legales, /social, /login, reset
// de password, reclamo de veterinaria).
function shouldAutoStartAsGuest(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const path = window.location.pathname;
  const normalizedPath = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const isRootRoute = normalizedPath === '/';
  const isGuidesRoute = normalizedPath === '/guias' || normalizedPath.startsWith('/guias/');
  const isBlogRoute = normalizedPath === '/blog' || normalizedPath.startsWith('/blog/');
  const isSocialLandingRoute = normalizedPath === '/social';
  const isLoginRoute = normalizedPath === '/login';
  const isHowItWorksRoute = normalizedPath === '/como-funciona';
  const isClinicalHistoryRoute = normalizedPath === '/historial-clinico';
  const isRemindersRoute = normalizedPath === '/recordatorios';
  const isFoodWeightRoute = normalizedPath === '/alimentacion-y-peso';
  const isAIAssistantRoute = normalizedPath === '/consultorio-ia';
  const isIdentificationLostPetRoute = normalizedPath === '/identificacion-y-mascota-perdida';
  const isVeterinariesLandingRoute = normalizedPath === '/veterinarias';
  const isPetFriendlyLandingRoute = normalizedPath === '/pet-friendly';
  const isLegalRoute = isPublicLegalRoute(normalizedPath);
  const isPetPublicRoute = Boolean(getPetPublicCodeFromPath(normalizedPath)) || Boolean(getTagCodeFromPath(normalizedPath));
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const isRecoveryLink = hashParams.get('type') === 'recovery';
  const isResetPasswordRoute = path === '/reset-password' || isRecoveryLink;
  const urlParams = new URLSearchParams(window.location.search);
  const hasPublicVetClaimRoute = Boolean(urlParams.get('vet_claim'));
  const hasPublicPlaceClaimRoute = Boolean(urlParams.get('place_claim'));

  return (
    !isRootRoute
    && !isGuidesRoute
    && !isBlogRoute
    && !isSocialLandingRoute
    && !isLoginRoute
    && !isHowItWorksRoute
    && !isClinicalHistoryRoute
    && !isRemindersRoute
    && !isFoodWeightRoute
    && !isAIAssistantRoute
    && !isIdentificationLostPetRoute
    && !isVeterinariesLandingRoute
    && !isPetFriendlyLandingRoute
    && !isLegalRoute
    && !isPetPublicRoute
    && !isResetPasswordRoute
    && !hasPublicVetClaimRoute
    && !hasPublicPlaceClaimRoute
  );
}

interface GlobalAppState {
  user: AppUser | null;
  loading: boolean;
  pets: Pet[];
  selectedPetId: string | null;
  activeTab: AppTab;
  aiDailyUsage: number;
  clinicalEntries: ClinicalTimelineEntry[];
  preventiveTasks: PreventiveTask[];
  chatMessages: ChatMessage[];
  adminUsers: AdminUserRow[];
  subscription: SubscriptionState;
  setUser: (user: AppUser | null) => void;
  setPets: (pets: Pet[]) => void;
  setSelectedPetId: (petId: string | null) => void;
  setActiveTab: (tab: AppTab) => void;
  setAiDailyUsage: (usage: number) => void;
  setClinicalEntries: (entries: ClinicalTimelineEntry[]) => void;
  setPreventiveTasks: (tasks: PreventiveTask[]) => void;
  setChatMessages: (messages: ChatMessage[]) => void;
  setAdminUsers: (users: AdminUserRow[]) => void;
}

interface ReminderPopupItem {
  id: string;
  title: string;
  dueDate: string;
  petName: string;
  doseTime?: string;
}

// Devuelve el horario especifico (HH:MM) de una tarea preventiva, priorizando el
// horario de turno y luego el primer horario de dosis configurado. Se usa para que
// los recordatorios (push, email, whatsapp) avisen de la PROXIMA dosis puntual y no
// de todas las dosis del dia juntas.
function getTaskTimeString(task: PreventiveTask): string | null {
  if (typeof task.appointmentTime === 'string' && /^\d{2}:\d{2}$/.test(task.appointmentTime)) {
    return task.appointmentTime;
  }
  if (
    Array.isArray(task.scheduleTimes)
    && task.scheduleTimes.length > 0
    && /^\d{2}:\d{2}$/.test(task.scheduleTimes[0])
  ) {
    return task.scheduleTimes[0];
  }
  return null;
}

// Items secundarios del bottom-sheet "Más": Tienda, Mi Cuenta, Admin (si
// corresponde) y Blog. Blog navega a /blog en vez de cambiar de tab, ya que
// es una pagina de contenido publico propia (mismo patron que /guias).
function BottomNavMoreSheet({
  activeTab,
  onChange,
  isAdmin,
  isGuidesRoute,
  isHomeRoute,
  onHome,
  onLogout,
  onClose,
}: {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  isAdmin: boolean;
  isGuidesRoute: boolean;
  isHomeRoute: boolean;
  onHome: () => void;
  onLogout?: () => void;
  onClose: () => void;
}) {
  const items: Array<{ id: string; label: string; icon: typeof Gift; onSelect: () => void; active: boolean }> = [
    { id: 'home', label: 'Inicio', icon: House, onSelect: onHome, active: isHomeRoute },
    { id: 'offers', label: 'Tienda', icon: Gift, onSelect: () => onChange('offers'), active: !isGuidesRoute && activeTab === 'offers' },
  ];

  if (isAdmin) {
    items.push({ id: 'admin', label: 'Admin', icon: Shield, onSelect: () => onChange('admin'), active: !isGuidesRoute && activeTab === 'admin' });
  }

  items.push({ id: 'guias', label: 'Guías', icon: BookOpen, onSelect: () => { window.location.href = '/guias'; }, active: isGuidesRoute });
  items.push({ id: 'subscription', label: 'Mi Cuenta', icon: CreditCard, onSelect: () => onChange('subscription'), active: !isGuidesRoute && activeTab === 'subscription' });
  // Solo para cuentas autenticadas (el invitado ya tiene "Salir" en su aviso).
  if (onLogout) {
    items.push({ id: 'logout', label: 'Cerrar sesión', icon: LogOut, onSelect: onLogout, active: false });
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/30 md:hidden"
      onClick={onClose}
    >
      <div
        className="w-full rounded-t-3xl bg-white p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  item.active
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'text-slate-700 hover:bg-emerald-50'
                }`}
              >
                <item.icon size={18} /> {item.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function BottomNav({
  activeTab,
  onChange,
  isAdmin,
  isGuidesRoute,
  isHomeRoute,
  hasMobileBanner,
  onHome,
  onLogout,
}: {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  isAdmin: boolean;
  isGuidesRoute: boolean;
  isHomeRoute: boolean;
  hasMobileBanner: boolean;
  onHome: () => void;
  onLogout?: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const primaryTabs: Array<{ id: AppTab; label: string; icon: typeof PawPrint }> = [
    { id: 'blog', label: 'Blog', icon: Newspaper },
    { id: 'pets', label: 'Mascotas', icon: PawPrint },
    { id: 'clinical', label: 'Consultorio', icon: MessageCircle },
    { id: 'agenda', label: 'Agenda', icon: CalendarDays },
    { id: 'map', label: 'Mapa Vet', icon: MapPinned },
    { id: 'places', label: 'Pet Friendly', icon: Palmtree },
  ];
  // El boton "Más" se marca como activo cuando la pestaña actual vive dentro
  // del bottom-sheet (Tienda, Mi Cuenta o Admin), para que el usuario no
  // pierda la referencia de donde esta parado.
  const isMoreActive = !isGuidesRoute && ['offers', 'subscription', 'admin'].includes(activeTab);

  return (
    <>
      <nav
        className="fixed left-0 right-0 z-30 border-t border-emerald-100 bg-white/95 px-3 pb-[calc(env(safe-area-inset-bottom)+0.55rem)] pt-2 backdrop-blur md:hidden"
        style={{ bottom: hasMobileBanner ? '52px' : '0px' }}
      >
        <ul className="grid grid-cols-7 gap-1">
          {primaryTabs.map((tab) => (
            <li key={tab.id} className="text-center">
              <button
                type="button"
                onClick={() => onChange(tab.id)}
                className={`w-full rounded-2xl px-1 py-1.5 text-[11px] font-medium transition ${
                  !isGuidesRoute && activeTab === tab.id
                    ? 'text-emerald-700'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span
                  className={`mx-auto mb-1 inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                    !isGuidesRoute && activeTab === tab.id ? 'bg-emerald-100 text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <tab.icon size={18} />
                </span>
                {tab.label}
              </button>
            </li>
          ))}
          <li className="text-center">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={`w-full rounded-2xl px-1 py-1.5 text-[11px] font-medium transition ${
                isMoreActive ? 'text-emerald-700' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <span
                className={`mx-auto mb-1 inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                  isMoreActive ? 'bg-emerald-100 text-emerald-600' : 'text-slate-400'
                }`}
              >
                <MoreHorizontal size={18} />
              </span>
              Más
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <BottomNavMoreSheet
          activeTab={activeTab}
          onChange={onChange}
          isAdmin={isAdmin}
          isGuidesRoute={isGuidesRoute}
          isHomeRoute={isHomeRoute}
          onHome={onHome}
          onLogout={onLogout}
          onClose={() => setMoreOpen(false)}
        />
      )}
    </>
  );
}

function AppContent() {
  const {
    user,
    loading,
    activeTab,
    pets,
    clinicalEntries,
    preventiveTasks,
    chatMessages,
    subscription,
    setActiveTab,
    setSelectedPetId,
    setUser,
  } = useAppState();
  const [showLogo, setShowLogo] = useState(true);
  const [switchingUser, setSwitchingUser] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [popupQueue, setPopupQueue] = useState<ReminderPopupItem[]>([]);
  const [popupPostponeId, setPopupPostponeId] = useState<string | null>(null);
  // La ruta se lee de window.location en cada render; este contador fuerza el
  // re-render cuando se navega dentro de la app (pushState) o con atras/adelante.
  const [, setRouteVersion] = useState(0);
  useEffect(() => {
    const onPopState = () => setRouteVersion((version) => version + 1);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  // Navegacion interna sin recargar: conserva el estado en memoria (p. ej. el
  // modo visitante). Sin History API (entornos acotados) cae a navegacion normal.
  const navigateInApp = (url: string, replace = false) => {
    if (typeof window.history?.pushState !== 'function') {
      window.location.href = url;
      return;
    }
    if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
    setRouteVersion((version) => version + 1);
  };
  useEffect(() => {
    setPopupQueue([]);
    setPopupPostponeId(null);
  }, [user?.id]);
  const { toggleTask, postponeTask, discardTaskReminder } = usePreventive();
  const currentPath = window.location.pathname;
  const normalizedPath = currentPath.length > 1 ? currentPath.replace(/\/+$/, '') : currentPath;
  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get('tab');
  const requestedTab = tabParam && VALID_TABS.includes(tabParam as AppTab) ? (tabParam as AppTab) : null;
  const hasPublicVetClaimRoute = Boolean(urlParams.get('vet_claim'));
  const hasPublicPlaceClaimRoute = Boolean(urlParams.get('place_claim'));
  const isGuidesRoute = normalizedPath === '/guias' || normalizedPath.startsWith('/guias/');
  const guideSlug = isGuidesRoute ? normalizedPath.replace(/^\/guias\/?/, '') || undefined : undefined;
  const isBlogRoute = normalizedPath === '/blog' || normalizedPath.startsWith('/blog/');
  const blogSlug = isBlogRoute ? normalizedPath.replace(/^\/blog\/?/, '') || undefined : undefined;
  const isSocialLandingRoute = normalizedPath === '/social';
  const isLegalRoute = isPublicLegalRoute(normalizedPath);
  const isLoginRoute = normalizedPath === '/login';
  const isHowItWorksRoute = normalizedPath === '/como-funciona';
  const isClinicalHistoryRoute = normalizedPath === '/historial-clinico';
  const isRemindersRoute = normalizedPath === '/recordatorios';
  const isFoodWeightRoute = normalizedPath === '/alimentacion-y-peso';
  const isAIAssistantRoute = normalizedPath === '/consultorio-ia';
  const isIdentificationLostPetRoute = normalizedPath === '/identificacion-y-mascota-perdida';
  const isVeterinariesLandingRoute = normalizedPath === '/veterinarias';
  const isPetFriendlyLandingRoute = normalizedPath === '/pet-friendly';
  const petPublicCode = getPetPublicCodeFromPath(normalizedPath);
  const tagCode = getTagCodeFromPath(normalizedPath);
  const isPetPublicRoute = Boolean(petPublicCode) || Boolean(tagCode);
  const publicProfileCode = petPublicCode || tagCode;

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const isRecoveryLink = hashParams.get('type') === 'recovery';
  const isResetPasswordRoute = currentPath === '/reset-password' || isRecoveryLink;
  const isHomeRoute = normalizedPath === '/';
  // La Home es la entrada permanente: se muestra en / para cualquier usuario
  // (autenticado, invitado o sin sesion). La sesion solo cambia lo que ocurre
  // al navegar a cada seccion, no si se ve la Home. Los destinos explicitos
  // (?tab=, reclamos publicos, recuperacion de contrasena) tienen prioridad.
  const isLandingRoute = isPermanentHome({
    isHomeRoute,
    requestedTab,
    isResetPasswordRoute,
    showAuthGate,
    hasPublicVetClaimRoute,
    hasPublicPlaceClaimRoute,
  });
  const isTabHomeRoute = isHomeRoute && Boolean(requestedTab);
  const hasMobileBanner = Boolean(user && !user.isGuest && !subscription.isPremiumUser && isNativeAndroidApp());
  // La barra de tabs de la app se muestra tambien en /guias, /blog, las paginas
  // legales y la landing (con o sin login) para que se pueda navegar directo a
  // otras secciones sin volver antes al inicio. /social queda afuera a proposito
  // (es un embudo de conversion, sin distracciones de navegacion).
  const showAppNav = !isResetPasswordRoute && !isLandingRoute && !isSocialLandingRoute && !(isLoginRoute && !user) && !isPetPublicRoute;

  // Sincronizar con Supabase. `authChecked` indica que ya se comprobo si hay
  // una sesion que restaurar (la Home se muestra de todos modos).
  const { syncError, authChecked = true } = useSupabaseSync();

  // Medicion de paginas vistas (GTM/GA4): una vez por carga inicial y una por
  // cada cambio real de pagina o seccion. En /?tab= la seccion visible es
  // activeTab (cambia tambien sin tocar la URL); hasta que haya sesion se usa
  // la pestaña pedida. El retardo descarta renders intermedios (p. ej. atras/
  // adelante, donde activeTab se alinea con la URL un render despues).
  // El titulo de la pantalla se fija antes de emitir el evento: la Home y las
  // secciones no tienen titulo propio y conservarian el de la pagina anterior.
  const analyticsTab = isTabHomeRoute ? (user ? activeTab : requestedTab) : null;
  const lastTrackedPageRef = useRef<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const screenTitle = appPageTitle(normalizedPath, analyticsTab);
      if (screenTitle && typeof document !== 'undefined') {
        document.title = screenTitle;
      }
      const page = buildAnalyticsPage({
        pathname: normalizedPath,
        tab: analyticsTab,
        origin: window.location.origin ?? '',
        title: typeof document === 'undefined' ? '' : document.title,
      });
      if (lastTrackedPageRef.current === page.path) {
        return;
      }
      lastTrackedPageRef.current = page.path;
      trackPageView(page);
    }, 50);
    return () => clearTimeout(timer);
  }, [normalizedPath, analyticsTab]);

  useEffect(() => {
    if (!requestedTab) {
      return;
    }

    if (!user) {
      if (requestedTab === 'blog') {
        window.location.href = '/blog';
        return;
      }
      // No crear un invitado mientras se restaura una sesion real: se
      // reemplazaria brevemente la cuenta del usuario por un visitante.
      if (!authChecked) {
        return;
      }
      setUser(createGuestUser());
    }

    setActiveTab(requestedTab);
  }, [requestedTab, user, authChecked, setActiveTab, setUser]);

  // Desde paginas de contenido publico (/guias, /blog, legales, landings) hay
  // que cambiar de pagina: se navega con el deep link ?tab=, que funciona con
  // y sin sesion (sin sesion crea el modo invitado al cargar y aplica el tab;
  // POST_SIGNUP_TAB_KEY queda solo para los CTA de registro). Desde la Home o
  // la app se navega sin recargar, dejando la URL ?tab= para que la Home
  // permanente no tape la seccion elegida y atras/adelante funcionen.
  const handleTabChange = (tab: AppTab) => {
    if (isGuidesRoute || isBlogRoute || isLegalRoute || isHowItWorksRoute || isClinicalHistoryRoute || isRemindersRoute || isFoodWeightRoute || isAIAssistantRoute || isIdentificationLostPetRoute || isVeterinariesLandingRoute || isPetFriendlyLandingRoute) {
      window.location.href = appTabHref(tab);
      return;
    }
    // Blog ya es una pagina publica con ruta propia.
    if (tab === 'blog') {
      window.location.href = '/blog';
      return;
    }
    // Sin sesion, las pestañas ya son funcionales en modo invitado: se entra
    // como visitante directo a la seccion (sin gate de registro). Con sesion
    // se usa siempre la cuenta autenticada; nunca se crea un invitado.
    if (!user) {
      setUser(createGuestUser());
    }
    navigateInApp(appTabHref(tab));
    setActiveTab(tab);
  };

  // Vuelve a la Home permanente sin recargar (conserva sesion o modo visitante).
  const goHome = () => {
    setShowAuthGate(false);
    navigateInApp('/');
    window.scrollTo?.({ top: 0 });
  };

  // Cierre de sesion de una cuenta autenticada: logout de Supabase, limpieza
  // del estado en memoria y de las pistas de navegacion de la sesion, y
  // recarga completa en la Home (sin restos de la cuenta anterior).
  const handleSignOut = async () => {
    if (switchingUser) {
      return;
    }
    setSwitchingUser(true);
    try {
      await signOut();
      setUser(null);
      window.localStorage.removeItem(POST_SIGNUP_TAB_KEY);
      window.localStorage.removeItem(PENDING_PET_MESSAGES_CODE_KEY);
      window.localStorage.removeItem(OPEN_PET_IDENTIFICATION_KEY);
      window.location.href = '/';
    } catch (err) {
      console.error('No se pudo cerrar la sesion:', err);
      setSwitchingUser(false);
    }
  };

  // Barra de navegacion unica del sitio (mismo estilo que la home). La marca y
  // el item Inicio siempre vuelven a la Home; en mobile la navegacion sigue
  // siendo la barra inferior (BottomNav), por eso la hamburguesa queda apagada.
  const tabIsActive = (tab: AppTab) => !isGuidesRoute && !isBlogRoute && activeTab === tab;
  const headerItems: SiteHeaderItem[] = [
    { key: 'inicio', label: 'Inicio', icon: House, active: isHomeRoute && !requestedTab, onSelect: () => goHome() },
    { key: 'pets', label: 'Mascotas', icon: PawPrint, active: tabIsActive('pets'), onSelect: () => handleTabChange('pets') },
    { key: 'agenda', label: 'Agenda', icon: CalendarDays, active: tabIsActive('agenda'), onSelect: () => handleTabChange('agenda') },
    { key: 'clinical', label: 'Consultorio IA', icon: MessageCircle, active: tabIsActive('clinical'), onSelect: () => handleTabChange('clinical') },
    { key: 'map', label: 'Mapa Vet', icon: MapPinned, active: tabIsActive('map'), onSelect: () => handleTabChange('map') },
    { key: 'places', label: 'Pet Friendly', icon: Palmtree, active: tabIsActive('places'), onSelect: () => handleTabChange('places') },
    { key: 'offers', label: 'Tienda', icon: ShoppingBag, active: tabIsActive('offers'), onSelect: () => handleTabChange('offers') },
    { key: 'blog', label: 'Blog', icon: Newspaper, active: isBlogRoute || tabIsActive('blog'), onSelect: () => handleTabChange('blog') },
    { key: 'guias', label: 'Guías', icon: BookOpen, active: isGuidesRoute, onSelect: () => { window.location.href = '/guias'; } },
    ...(user?.isAdmin ? [{ key: 'admin', label: 'Admin', icon: Shield, active: tabIsActive('admin'), onSelect: () => handleTabChange('admin') }] : []),
  ];
  const headerAuth = !user && !authChecked ? (
    <span className="apf-auth-placeholder" aria-hidden="true" />
  ) : user && !user.isGuest ? (
    <>
      <button className="apf-btn apf-btn-outline" onClick={() => handleTabChange('subscription')}>
        <CreditCard /> Mi Cuenta
      </button>
      <button className="apf-btn apf-btn-primary" onClick={() => { void handleSignOut(); }}>
        <LogOut /> Cerrar sesión
      </button>
    </>
  ) : (
    <>
      <button
        className="apf-btn apf-btn-outline"
        onClick={() => {
          if (user?.isGuest && !confirmLeaveGuestMode()) return;
          window.location.href = '/login';
        }}
      >
        Ingresar
      </button>
      <button className="apf-btn apf-btn-primary" onClick={() => handleTabChange('subscription')}>Crear cuenta gratis</button>
    </>
  );
  // El pie unificado se agrega solo donde el contenido no trae ya su propio
  // PublicFooter (blog, guias, legales y landings publicas lo incluyen).
  const showSiteFooter = showAppNav && !isResetPasswordRoute && !isGuidesRoute && !isBlogRoute && !isLegalRoute
    && !isHowItWorksRoute && !isClinicalHistoryRoute && !isRemindersRoute && !isFoodWeightRoute
    && !isAIAssistantRoute && !isIdentificationLostPetRoute && !isVeterinariesLandingRoute && !isPetFriendlyLandingRoute;

  // Una cuenta autenticada que termina en /login (login exitoso) o en el
  // formulario de registro abierto desde la Home vuelve a la Home: la entrada
  // permanente del sitio, nunca el Blog.
  useEffect(() => {
    if (!user || user.isGuest) {
      return;
    }
    if (showAuthGate) {
      setShowAuthGate(false);
    }
    if (isLoginRoute) {
      navigateInApp('/', true);
    }
  }, [user, showAuthGate, isLoginRoute]);

  // Si el usuario llego desde un CTA especifico (ej. "Quiero Premium" en /social)
  // y recien ahora tiene sesion iniciada (pudo requerir confirmacion por email,
  // con reload de por medio), lo llevamos directo a la pestaña pedida una sola vez.
  useEffect(() => {
    if (!user) {
      return;
    }

    const pendingTab = window.localStorage.getItem(POST_SIGNUP_TAB_KEY);
    if (pendingTab) {
      window.localStorage.removeItem(POST_SIGNUP_TAB_KEY);
      setActiveTab(pendingTab as AppTab);
      // La Home permanente solo cede ante un destino explicito en la URL.
      if (VALID_TABS.includes(pendingTab as AppTab)) {
        navigateInApp(appTabHref(pendingTab as AppTab), true);
      }
    }
  }, [user, setActiveTab]);

  // Si el link trae ?pet_messages=<codigo> (boton "Ver mensajes en AiPetFriendly"
  // del email de mascota encontrada), guardamos el codigo mientras se carga la
  // sesion/las mascotas y limpiamos el query param para no repetir el flujo.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const petMessagesCode = params.get('pet_messages');
    if (!petMessagesCode) {
      return;
    }

    window.localStorage.setItem(PENDING_PET_MESSAGES_CODE_KEY, petMessagesCode.trim().toUpperCase());
    params.delete('pet_messages');
    const remainingSearch = params.toString();
    const cleanedUrl = `${window.location.pathname}${remainingSearch ? `?${remainingSearch}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', cleanedUrl);
  }, []);

  // Apenas haya sesion (no invitado) y las mascotas esten cargadas, resolvemos
  // el codigo pendiente a una mascota propia y le pedimos a PetsSection que
  // abra directamente la vista de "Mensajes recibidos" de esa mascota.
  useEffect(() => {
    if (!user || user.isGuest) {
      return;
    }

    const pendingCode = window.localStorage.getItem(PENDING_PET_MESSAGES_CODE_KEY);
    if (!pendingCode) {
      return;
    }

    if (pets.length === 0) {
      // Todavia no se cargaron las mascotas del usuario; esperamos al proximo render.
      return;
    }

    window.localStorage.removeItem(PENDING_PET_MESSAGES_CODE_KEY);
    const matchedPet = pets.find((p) => p.publicCode?.toUpperCase() === pendingCode);
    if (matchedPet) {
      setSelectedPetId(matchedPet.id);
      setActiveTab('pets');
      window.localStorage.setItem(OPEN_PET_IDENTIFICATION_KEY, matchedPet.id);
      // Salir de la Home permanente hacia la seccion Mascotas.
      navigateInApp(appTabHref('pets'), true);
    }
  }, [user, pets, setSelectedPetId, setActiveTab]);

  // Las mascotas/historial/agenda/chat de un invitado viven solo en memoria
  // (no se persisten en ningun lado): salir o loguearse con otra cuenta las
  // pierde para siempre sin aviso. Si ya cargo algo, se confirma antes.
  const hasUnsavedGuestData = Boolean(
    user?.isGuest && (pets.length > 0 || clinicalEntries.length > 0 || preventiveTasks.length > 0 || chatMessages.length > 0),
  );

  const confirmLeaveGuestMode = () => {
    if (!hasUnsavedGuestData) {
      return true;
    }
    return window.confirm(
      'Tenes datos cargados como invitado (mascotas, historial, agenda o chat) que todavia no se guardaron. Si continuas, se van a perder. ¿Queres continuar de todos modos?',
    );
  };

  // Salir del modo visitante (no es un cierre de sesion autenticada): se
  // descarta el visitante en memoria y se vuelve a la Home permanente.
  const onSignOutGuest = () => {
    if (!confirmLeaveGuestMode()) {
      return;
    }
    setUser(null);
    setShowAuthGate(false);
    navigateInApp('/');
  };

  const onLogoGoToLogin = async () => {
    if (switchingUser) {
      return;
    }

    // En paginas de contenido publico (/guias, /blog, legales) el logo debe
    // llevar siempre al inicio, no disparar el cambio/cierre de usuario.
    if (isGuidesRoute || isBlogRoute || isLegalRoute) {
      window.location.href = '/';
      return;
    }

    if (user?.isGuest) {
      onSignOutGuest();
      return;
    }

    if (user) {
      // Cuenta autenticada: cierra la sesion y vuelve a la Home.
      await handleSignOut();
      return;
    }

    window.location.href = '/';
  };

  useEffect(() => {
    if (!user || user.isGuest || preventiveTasks.length === 0) {
      return;
    }

    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    const notifiedRaw = window.localStorage.getItem(`apf_popup_notified_${todayKey}`);
    const notifiedSet = new Set<string>(notifiedRaw ? JSON.parse(notifiedRaw) as string[] : []);

    const dueItems: ReminderPopupItem[] = preventiveTasks
      .filter((task) => {
        if (task.completed) return false;
        const normalizedChannels = Array.isArray(task.notificationChannels)
          ? task.notificationChannels.map((channel) => String(channel).trim().toLowerCase())
          : [];
        const hasPushChannel = normalizedChannels.length === 0
          ? true
          : normalizedChannels.includes('push');
        if (!hasPushChannel) return false;
        if (task.remindersEnabled === false) return false;

        // Si la tarea tiene un horario puntual (turno o dosis de medicacion),
        // solo se considera "vencida" a partir de ese horario del dia (para poder
        // avisar de la proxima dosis puntual y no de todas las del dia a la vez).
        // Si no tiene horario especifico, se mantiene el comportamiento anterior
        // (vence al final del dia indicado).
        const taskTime = getTaskTimeString(task);
        const dueDate = new Date(`${task.dueDate}T${taskTime ?? '23:59'}:00`);
        return dueDate.getTime() <= today.getTime();
      })
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .filter((task) => !notifiedSet.has(task.id))
      .slice(0, 3)
      .map((task) => ({
        id: task.id,
        title: task.title,
        dueDate: task.dueDate,
        petName: pets.find((pet) => pet.id === task.petId)?.name ?? 'Mascota',
        doseTime: getTaskTimeString(task) ?? undefined,
      }));

    if (dueItems.length > 0) {
      setPopupQueue(dueItems);
      const nextNotified = new Set([...notifiedSet, ...dueItems.map((item) => item.id)]);
      window.localStorage.setItem(`apf_popup_notified_${todayKey}`, JSON.stringify(Array.from(nextNotified)));
    }
  }, [pets, preventiveTasks, user]);

  const closeReminderPopup = (id: string) => {
    setPopupQueue((current) => current.filter((item) => item.id !== id));
    setPopupPostponeId((current) => (current === id ? null : current));
  };

  const handlePopupDone = async (id: string) => {
    try {
      await toggleTask(id);
    } catch (error) {
      console.error('No se pudo marcar recordatorio como realizado:', error);
    } finally {
      closeReminderPopup(id);
    }
  };

  const handlePopupDiscard = async (id: string) => {
    const confirmed = window.confirm('Estas seguro? Esta accion eliminara la tarea y su notificacion.');
    if (!confirmed) {
      return;
    }

    try {
      await discardTaskReminder(id);
      closeReminderPopup(id);
    } catch (error) {
      console.error('No se pudo descartar recordatorio:', error);
    }
  };

  const handlePopupPostpone = async (id: string, minutes: number) => {
    try {
      await postponeTask(id, minutes);
    } catch (error) {
      console.error('No se pudo posponer recordatorio:', error);
    } finally {
      closeReminderPopup(id);
    }
  };

  const renderTabContent = () => {
    if (isResetPasswordRoute) {
      return <AuthScreens initialMode="reset-password" />;
    }

    if (isPetPublicRoute && publicProfileCode) {
      return <PetPublicProfileSection code={publicProfileCode} />;
    }

    if (isGuidesRoute) {
      return <PetGuidesSection slug={guideSlug} />;
    }

    if (isBlogRoute) {
      return <BlogSection slug={blogSlug} />;
    }

    if (isLegalRoute) {
      return <PublicLegalPage route={normalizedPath} />;
    }

    if (isHowItWorksRoute && !showAuthGate) {
      return (
        <HowItWorksSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isClinicalHistoryRoute && !showAuthGate) {
      return (
        <ClinicalHistoryLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isRemindersRoute && !showAuthGate) {
      return (
        <RemindersLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isFoodWeightRoute && !showAuthGate) {
      return (
        <FoodWeightLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isAIAssistantRoute && !showAuthGate) {
      return (
        <AIAssistantLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isIdentificationLostPetRoute && !showAuthGate) {
      return (
        <IdentificationLostPetLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isVeterinariesLandingRoute && !showAuthGate) {
      return (
        <VeterinaryLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isPetFriendlyLandingRoute && !showAuthGate) {
      return (
        <PetFriendlyLandingSection
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isSocialLandingRoute && !user && !showAuthGate) {
      return (
        <SocialLandingSection
          onSelectFree={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
          onSelectPremium={() => {
            setAuthInitialMode('register');
            window.localStorage.setItem(POST_SIGNUP_TAB_KEY, 'subscription');
            setShowAuthGate(true);
          }}
        />
      );
    }

    if (isLoginRoute && !user) {
      return <AuthScreens initialMode="login" />;
    }

    if (isLandingRoute) {
      const homeAuthState: HomeAuthState = user
        ? (user.isGuest ? 'guest' : 'user')
        : (authChecked ? 'anonymous' : 'checking');
      return (
        <AiPetFriendlyHome
          authState={homeAuthState}
          onRegister={() => {
            setAuthInitialMode('register');
            setShowAuthGate(true);
          }}
          onLogin={() => {
            if (user?.isGuest && !confirmLeaveGuestMode()) return;
            window.location.href = '/login';
          }}
          onGuest={() => handleTabChange('pets')}
          onOpenAccount={() => handleTabChange('subscription')}
          onLogout={() => { void handleSignOut(); }}
          onLeaveGuest={onSignOutGuest}
          onNavigate={(destination) => {
            switch (destination) {
              case 'pets':
                handleTabChange('pets');
                break;
              case 'agenda':
                handleTabChange('agenda');
                break;
              case 'assistant':
                handleTabChange('clinical');
                break;
              case 'veterinaries':
                handleTabChange('map');
                break;
              case 'pet-friendly':
                handleTabChange('places');
                break;
              case 'store':
                handleTabChange('offers');
                break;
              case 'qr':
                window.location.href = '/identificacion-y-mascota-perdida';
                break;
              case 'blog':
                window.location.href = '/blog';
                break;
              case 'guides':
                window.location.href = '/guias';
                break;
              case 'how-it-works':
                window.location.href = '/como-funciona';
                break;
              case 'about':
                window.location.href = '/sobre-nosotros';
                break;
              case 'contact':
                window.location.href = '/contacto';
                break;
              default:
                break;
            }
          }}
        />
      );
    }

    if (!user && hasPublicVetClaimRoute) {
      return <NearbyVetsMapSection />;
    }

    if (!user && hasPublicPlaceClaimRoute) {
      return <PetFriendlyPlacesSection />;
    }

    // Deep link ?tab= con sesion todavia restaurandose: se espera en lugar de
    // mostrar el login o crear un visitante sobre una cuenta real.
    if (!user && isTabHomeRoute && !authChecked) {
      return (
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Cargando tu sesión...</p>
        </div>
      );
    }

    if (!user) {
      return <AuthScreens initialMode={authInitialMode} />;
    }

    if (isTabHomeRoute && requestedTab === 'admin' && !user.isAdmin) {
      return (
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">No tienes acceso a la vista de administración.</p>
        </div>
      );
    }

    if (activeTab === 'blog') {
      return <BlogSection />;
    }

    if (activeTab === 'pets') {
      return <PetsSection />;
    }

    if (activeTab === 'clinical') {
      return <ChatSection />;
    }

    if (activeTab === 'agenda') {
      return <AgendaSection />;
    }

    if (activeTab === 'map') {
      return <NearbyVetsMapSection />;
    }

    if (activeTab === 'places') {
      return <PetFriendlyPlacesSection />;
    }

    if (activeTab === 'offers') {
      return <OffersSection />;
    }

    if (activeTab === 'admin') {
      if (!user.isAdmin) {
        return (
          <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">No tienes acceso a la vista de administración.</p>
          </div>
        );
      }
      return (
        <Suspense fallback={<p role="status" className="rounded-2xl bg-white p-4 text-sm text-slate-500">Cargando administración…</p>}>
          <AdminUsersSection />
        </Suspense>
      );
    }

    return <PaywallCard />;
  };

  return (
    <div className={`min-h-screen bg-[#EAF7F1] ${hasMobileBanner ? 'pb-40' : 'pb-24'} md:pb-10`}>
      <main className={`mx-auto w-full max-w-md px-4 pt-5 md:px-6 md:pt-8 ${isLandingRoute ? 'md:max-w-[1280px]' : 'md:max-w-5xl'}`}>
        {!isLandingRoute && !showAppNav && (
          <div className="mb-3 text-center md:mb-5">
          <button
            type="button"
            onClick={onLogoGoToLogin}
            disabled={switchingUser}
            title={user ? 'Cambiar usuario' : 'Ir al login'}
            className="inline-flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-70"
          >
            {showLogo ? (
              <img
                src="/logo-aipetfriendly.png"
                alt="AiPetFriendly"
                className="mx-auto h-16 w-auto md:h-20"
                onError={() => setShowLogo(false)}
              />
            ) : (
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
                <PawPrint size={26} />
              </div>
            )}
          </button>
          </div>
        )}

        {!isResetPasswordRoute && showAppNav && (
          <SiteHeader items={headerItems} auth={headerAuth} mobileMenu={false} onHome={goHome} />
        )}

        {user && !user.isGuest && !isResetPasswordRoute && !isLandingRoute && <SubscriptionBanner />}

        {user?.isGuest && !isResetPasswordRoute && !isLandingRoute && (
          <div className="mb-5 rounded-2xl bg-gradient-to-r from-blue-500 to-blue-600 p-4 shadow-md text-white">
            <p className="mb-3 text-sm font-semibold">
              Modo visitante · Lo que cargues no se guardará a menos que te registres (gratis, solo con tu email).
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('subscription')}
                className="w-full rounded-full bg-white font-bold text-blue-600 py-2 hover:bg-gray-100 transition"
              >
                ✨ Crear cuenta gratis
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmLeaveGuestMode()) {
                      return;
                    }
                    window.location.href = '/login';
                  }}
                  className="flex-1 rounded-full border-2 border-white font-semibold py-2 hover:bg-white/20 transition"
                >
                  Ya estoy registrado
                </button>
                <button
                  type="button"
                  onClick={onSignOutGuest}
                  className="flex-1 rounded-full border-2 border-white/60 text-white/90 font-semibold py-2 hover:bg-white/20 transition"
                >
                  Salir
                </button>
              </div>
            </div>
          </div>
        )}

        <section className="mt-4 md:mt-5">
          {syncError && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{syncError}</p>}
          {loading ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Cargando estado de usuario...</p>
            </div>
          ) : (
            renderTabContent()
          )}
        </section>

        {showSiteFooter && !loading && <PublicFooter />}
      </main>

      {!isResetPasswordRoute && showAppNav && (
        <BottomNav
          activeTab={activeTab}
          onChange={handleTabChange}
          isAdmin={Boolean(user?.isAdmin)}
          isGuidesRoute={isGuidesRoute}
          isHomeRoute={isHomeRoute}
          hasMobileBanner={hasMobileBanner}
          onHome={goHome}
          onLogout={user && !user.isGuest ? () => { void handleSignOut(); } : undefined}
        />
      )}

      {!isResetPasswordRoute && (
        <InstallPwaPrompt liftedForNav={showAppNav} />
      )}

      {popupQueue.length > 0 && !isResetPasswordRoute && (
        <div className="pointer-events-none fixed right-3 top-3 z-50 flex w-[min(24rem,calc(100%-1.5rem))] flex-col gap-2 md:right-6 md:top-6">
          {popupQueue.map((item) => (
            <div key={item.id} className="pointer-events-auto rounded-2xl border border-emerald-200 bg-white p-3 shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Recordatorio</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {item.petName} · vence {new Date(item.dueDate).toLocaleDateString()}
                    {item.doseTime ? ` a las ${item.doseTime}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => closeReminderPopup(item.id)}
                  className="rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                >
                  Cerrar
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('agenda');
                  closeReminderPopup(item.id);
                }}
                className="mt-2 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Ver agenda
              </button>
              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void handlePopupDone(item.id);
                  }}
                  className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                >
                  Realizado
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handlePopupDiscard(item.id);
                  }}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  onClick={() => setPopupPostponeId((current) => (current === item.id ? null : item.id))}
                  className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                >
                  Posponer
                </button>
              </div>
              {popupPostponeId === item.id && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {[5, 10, 15, 30].map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      onClick={() => {
                        void handlePopupPostpone(item.id, minutes);
                      }}
                      className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                    >
                      {minutes} min
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MobileAdsGate() {
  const { subscription, user } = useAppState();

  useEffect(() => {
    if (!isNativeAndroidApp()) return;

    const shouldShowAds = Boolean(user && !user.isGuest && !subscription.isPremiumUser);

    if (shouldShowAds) {
      void showBannerForNonPremium();
    } else {
      void hideBannerAd();
    }

    return () => {
      void hideBannerAd();
    };
  }, [subscription.isPremiumUser, user]);

  return null;
}

export default function App() {
  const [user, setCurrentUser] = useState<AppUser | null>(() => (shouldAutoStartAsGuest() ? createGuestUser() : null));
  const [loading] = useState<boolean>(false);
  const [pets, setPets] = useState<Pet[]>([]);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('blog');
  const [aiDailyUsage, setAiDailyUsage] = useState<number>(0);
  const [clinicalEntries, setClinicalEntries] = useState<ClinicalTimelineEntry[]>([]);
  const [preventiveTasks, setPreventiveTasks] = useState<PreventiveTask[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const identityRef = useRef(user?.id ?? null);
  const setUser = useCallback((nextUser: AppUser | null) => {
    const nextIdentity = nextUser?.id ?? null;
    if (identityRef.current !== nextIdentity) {
      setPets([]);
      setSelectedPetId(null);
      setClinicalEntries([]);
      setPreventiveTasks([]);
      setChatMessages([]);
      setAdminUsers([]);
      setAiDailyUsage(0);
      identityRef.current = nextIdentity;
    }
    setCurrentUser(nextUser);
  }, []);

  const subscriptionState: SubscriptionState = useMemo(() => {
    const isSubscribed = Boolean(user?.subscription?.isActive);
    // Estado de acceso efectivo centralizado (premium | grace |
    // canceled_pending conservan acceso completo). No recalcular en
    // componentes: consumir siempre subscription.accessState / isPremiumUser.
    const accessState = resolveUserAccessState(user);
    const isPremiumUser = Boolean(user) && !user?.isGuest && hasFullAccess(accessState);
    const activePetSupport = Boolean(user?.activePetSupport);
    const activePetId = user?.activePetId ?? null;
    const activePetChangedAt = user?.activePetChangedAt ?? null;
    const petCount = pets.length;

    return {
      isPremiumUser,
      accessState,
      isSubscribed,
      canAddPet: isPremiumUser || pets.length < FREE_PET_LIMIT,
      canUseAI: isPremiumUser || aiDailyUsage < FREE_AI_DAILY_LIMIT,
      freePetLimit: FREE_PET_LIMIT,
      freeAiDailyLimit: FREE_AI_DAILY_LIMIT,
      activePetId,
      activePetChangedAt,
      activePetSupport,
      needsActivePetSelection: needsActivePetSelection({ accessState, activePetSupport, activePetId, petCount }),
      activePetCooldownUntil: activePetCooldownUntil(activePetChangedAt),
      isPetEditable: (petId: string) =>
        isPetEditable({ accessState, activePetSupport, activePetId, petId, petCount }),
    };
  }, [aiDailyUsage, pets.length, user]);

  const contextValue: GlobalAppState = {
      user,
      loading,
      pets,
      selectedPetId,
      activeTab,
      aiDailyUsage,
      clinicalEntries,
      preventiveTasks,
      chatMessages,
      adminUsers,
      subscription: subscriptionState,
      setUser,
      setPets,
      setSelectedPetId,
      setActiveTab,
      setAiDailyUsage,
      setClinicalEntries,
      setPreventiveTasks,
      setChatMessages,
      setAdminUsers,
    };

  return (
    <AppStateContext.Provider value={contextValue}>
      <MobileAdsGate />
      <AppContent />
    </AppStateContext.Provider>
  );
}
