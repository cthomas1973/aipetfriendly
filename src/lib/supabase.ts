import { createClient, type AuthChangeEvent, type Session } from '@supabase/supabase-js';
import { isBlogPostPubliclyAvailable } from '../../shared/seoMeta.mjs';
import { resolveAccessState } from '../../supabase/functions/_shared/premiumAccess.mjs';
import { validateAffiliateLink } from './affiliateLink';
import { Capacitor } from '@capacitor/core';
import { isShopResearchRecord, publicShopResearch } from '../../supabase/functions/_shared/shopResearchRecord.mjs';
import type {
  AdminAiAuditEntry,
  InfographicSocialRequest,
  AdminAiDashboardMetrics,
  AiUsageSettings,
  AdminUserRow,
  AdminPetTagRequestRow,
  AdminPetTagCodeRow,
  AdminPetTagCodeBatchRow,
  PetTagCodeStatus,
  BillingPricingSettings,
  BlogPost,
  BlogGenerationRun,
  BlogGenerationRunDetail,
  BlogCandidatePoolRow,
  Cotutor,
  CotutorFormData,
  DiscountCode,
  DiscountCodeValidation,
  InboundEmailReply,
  InboundEmailRow,
  NewsCampaign,
  Pet,
  PetType,
  PetLifeStage,
  PetSizeCategory,
  PetAiUsageRow,
  PetWeightLog,
  PetSightingMessage,
  PetTagRequest,
  PetTagRequestStatus,
  PetFriendlyPlace,
  PetFriendlyPlaceCategory,
  PetFriendlyPlaceClaimLanding,
  PetFriendlyPlaceIncubatorItem,
  PetFriendlyPlaceReview,
  ClinicalTimelineEntry,
  ClinicalPdfQuota,
  ClinicalPdfEmailRequest,
  ClinicalPdfSendStatus,
  ShopPriceHistory,
  ShopProduct,
  ShopRadarDashboard,
  ShopResearchRecord,
  ShopDimension,
  ShopDimensionRecord,
  PreventiveTask,
  ChatMessage,
  AppUser,
  SubscriptionPlan,
  SocialPost,
  SocialPostMediaType,
  SocialPostPlatform,
  PublishedInfographic,
  BlogInfographicCandidate,
  AssociatedInfographicPreview,
  InfographicPreviewFormat,
  InfographicProductionImage,
  InfographicProductionState,
  UserAccessLevel,
  VeterinaryClaimLanding,
  VeterinaryClaimPreview,
  VeterinaryIncubatorItem,
  VeterinaryProfile,
} from '../types';

interface PetAssistantRequest {
  petId: string;
  question: string;
  mode?: 'shopping';
  shoppingProductIds?: string[];
  recentMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** Imagen adjunta (data URL base64, ej. "data:image/jpeg;base64,...") para que la IA la analice. */
  imageBase64?: string | null;
  guestContext?: {
    pet: {
      id: string;
      name: string;
      species: string;
      breed: string;
      sex: string;
      ageYears: number;
      ageMonths: number;
      weightKg: number;
      notes: string | null;
    };
    clinicalEntries: Array<{
      eventDate: string;
      category: string;
      title: string;
      description: string;
    }>;
    preventiveTasks: Array<{
      dueDate: string;
      category: string;
      title: string;
      completed: boolean;
      notes: string | null;
    }>;
  };
}

interface PetAssistantResponse {
  answer: string;
  model?: string;
  suggestedProduct?: {
    title: string;
    thumbnail: string | null;
    price: number | null;
    link: string | null;
  } | null;
  /** Productos verificados por el filtro del servidor en modo shopping (solo id y titulo). */
  shoppingProducts?: Array<{ id: string; title: string }> | null;
  usage?: {
    tier: 'guest' | 'free' | 'premium';
    limit: number;
    used: number;
    remaining: number;
  };
  /** URL publica de la imagen ya subida a Storage (solo si habia usuario autenticado). */
  imageUrl?: string | null;
  /** true si la respuesta indica que la mascota debe ser llevada a una veterinaria (no solo el descargo de rutina). */
  recommendVetVisit?: boolean;
}

type MercadoPagoPlanCode = 'monthly' | 'annual';

interface MercadoPagoInitPointResponse {
  initPoint: string;
  mode: 'recurring' | 'one_time';
  planCode: string;
}

interface CheckoutContext {
  countryCode?: string;
  discountCode?: string;
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Cliente mock para desarrollo sin Supabase
const mockClient = {
  auth: {
    getUser: async () => ({ data: { user: null }, error: null }),
    signUp: async () => ({ data: null, error: new Error('Mock mode: Supabase no configurado') }),
    signInWithPassword: async () => ({ data: null, error: new Error('Mock mode: Supabase no configurado') }),
    signOut: async () => ({ error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
  from: () => ({
    select: () => ({
      eq: () => ({
        single: async () => ({ data: null, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
      }),
      order: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }),
    }),
    insert: () => ({ select: async () => ({ data: null, error: null }) }),
    update: () => ({ eq: async () => ({ error: null }) }),
    delete: () => ({ eq: async () => ({ error: null }) }),
  }),
  rpc: async () => ({ data: [], error: null }),
  functions: {
    invoke: async () => ({
      data: null,
      error: new Error('Mock mode: Supabase Functions no configuradas'),
    }),
  },
};

// Usar cliente real si hay variables, sino mock
export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : (mockClient as any);

export { isSupabaseConfigured };

function parseClinicalPdfQuota(value: unknown): ClinicalPdfQuota {
  if (!value || typeof value !== 'object'
    || !('plan' in value) || (value.plan !== 'free' && value.plan !== 'premium')
    || !('limit' in value) || typeof value.limit !== 'number' || !Number.isInteger(value.limit) || value.limit < 1
    || !('used' in value) || typeof value.used !== 'number' || !Number.isInteger(value.used) || value.used < 0
    || !('remaining' in value) || typeof value.remaining !== 'number' || !Number.isInteger(value.remaining) || value.remaining < 0
    || value.remaining !== Math.max(0, value.limit - value.used)
    || !('window' in value) || (value.window !== 'day' && value.window !== 'month')
    || !('resetAt' in value) || typeof value.resetAt !== 'string' || !Number.isFinite(Date.parse(value.resetAt))
    || !('timezone' in value) || value.timezone !== 'America/Argentina/Buenos_Aires') {
    throw new Error('El servidor no devolvio un cupo PDF valido.');
  }
  return {
    plan: value.plan, limit: value.limit, used: value.used,
    remaining: value.remaining, window: value.window,
    resetAt: value.resetAt, timezone: value.timezone,
  };
}

export async function fetchClinicalPdfQuota(): Promise<ClinicalPdfQuota> {
  const { data, error } = await supabase.rpc('get_clinical_pdf_quota');
  if (error) throw new Error('No se pudo consultar el cupo PDF. Verifica que la migracion 069 este disponible.');
  return parseClinicalPdfQuota(data);
}

export class ClinicalPdfSendError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message);
  }
}

async function clinicalPdfSessionToken(expectedUserId: string): Promise<string> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token || session.user.id !== expectedUserId) {
    throw new Error('La sesion cambio. No se envio el PDF.');
  }
  const token: string = session.access_token;
  const { data: { user }, error: verifyError } = await supabase.auth.getUser(token);
  if (verifyError || user?.id !== expectedUserId || user.is_anonymous) {
    throw new Error('No se pudo validar la identidad original del envio.');
  }
  const { data: latest, error: latestError } = await supabase.auth.getSession();
  if (latestError || latest.session?.user.id !== expectedUserId
    || latest.session?.access_token !== token) {
    throw new Error('La sesion cambio antes del transporte. No se envio el PDF.');
  }
  return token;
}

function parseClinicalPdfSendStatus(value: unknown): ClinicalPdfSendStatus {
  if (!value || typeof value !== 'object'
    || !('requestId' in value) || typeof value.requestId !== 'string'
    || !('status' in value) || (value.status !== 'not_found' && value.status !== 'reserved'
      && value.status !== 'sending' && value.status !== 'uncertain'
      && value.status !== 'sent' && value.status !== 'failed')) {
    throw new Error('El servidor no devolvio un estado PDF valido.');
  }
  return { requestId: value.requestId, status: value.status };
}

export async function fetchClinicalPdfSendStatus(
  requestId: string, expectedUserId: string,
): Promise<ClinicalPdfSendStatus> {
  // Token fijo tambien para lecturas: el SDK no puede cambiar la cuenta
  // mientras resuelve asincronamente su sesion.
  const token = await clinicalPdfSessionToken(expectedUserId);
  const { data, error } = await supabase.rpc('get_clinical_pdf_send_status', {
    p_request: requestId,
  }).setHeader('Authorization', `Bearer ${token}`);
  if (error) throw new Error('No se pudo recuperar el estado PDF. Se requiere la migracion 070.');
  const status = parseClinicalPdfSendStatus(data);
  if (status.requestId !== requestId) throw new Error('La respuesta no corresponde a esta operacion PDF.');
  return status;
}

export async function fetchPendingClinicalPdfSends(): Promise<ClinicalPdfSendStatus[]> {
  const { data, error } = await supabase.rpc('get_pending_clinical_pdf_sends');
  if (error || !Array.isArray(data)) throw new Error('No se pudieron consultar las operaciones PDF pendientes (070).');
  return data.map(parseClinicalPdfSendStatus);
}

export async function sendClinicalPdfEmail(
  body: ClinicalPdfEmailRequest, expectedUserId: string, assertSession: () => void,
): Promise<ClinicalPdfQuota> {
  const controller = new AbortController();
  const { data: { subscription: listener } } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
    if (session?.user.id !== expectedUserId) controller.abort();
  });
  try {
    const token = await clinicalPdfSessionToken(expectedUserId);
    assertSession();
    if (controller.signal.aborted) throw new Error('La sesion cambio antes del transporte. No se envio el PDF.');
    const { data, error } = await supabase.functions.invoke('send-clinical-pdf', {
      body, headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (error) {
      let payload: unknown;
      if (error.context instanceof Response) {
        try {
          payload = await error.context.json();
        } catch {
          console.error('Respuesta de error PDF sin JSON valido.');
        }
      }
      const message = payload && typeof payload === 'object' && 'error' in payload
        && typeof payload.error === 'string' ? payload.error : 'No se pudo confirmar el envio del PDF.';
      const code = payload && typeof payload === 'object' && 'code' in payload
        && typeof payload.code === 'string' ? payload.code : undefined;
      throw new ClinicalPdfSendError(message, code);
    }
    if (!data?.success) throw new ClinicalPdfSendError('El servidor no confirmo el envio del PDF.');
    return parseClinicalPdfQuota(data.quota);
  } finally {
    listener.unsubscribe();
    window.dispatchEvent(new Event('clinical-pdf-quota-changed'));
  }
}

export async function fetchUserProfile(userId: string, strict = false): Promise<AppUser | null> {
  const { data: user, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (error || !user) {
    if (strict) throw new Error('No se pudo recuperar el perfil de usuario.');
    return null;
  }

  const { data: subscription, error: subscriptionError } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .single();
  if (strict && subscriptionError) throw new Error('No se pudo comprobar tu suscripcion. Recarga para reintentar.');

  const { data: adminRow } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();

  const accessMode = (user.access_mode || 'free') as 'guest' | 'free' | 'premium';
  const expiresAt: string | null = subscription?.expires_at ?? null;
  // Columnas de la migracion 067: pueden no existir aun en el servidor; el
  // mapeo tolerante (?? null) hace que resolveAccessState las trate como
  // ausentes hasta que la migracion este aplicada.
  const graceUntil: string | null = subscription?.grace_until ?? null;
  const cancelRequestedAt: string | null = subscription?.cancel_requested_at ?? null;
  const accessState = resolveAccessState({
    accessMode,
    subscription: subscription
      ? {
          plan: subscription.plan,
          isActive: subscription.is_active,
          expiresAt,
          graceUntil,
          cancelRequestedAt,
        }
      : null,
  });
  // Acceso completo: premium vigente, gracia autorizada o cancelacion con
  // periodo pagado vigente. Un Premium vencido o inconsistente se presenta
  // como free (sin perder datos: solo cambia el modo de acceso).
  const fullAccess = accessState === 'premium' || accessState === 'grace' || accessState === 'canceled_pending';

  const resolvedSubscription = fullAccess
    ? { plan: 'premium' as const, isActive: true, expiresAt, graceUntil, cancelRequestedAt }
    : {
        plan: 'free' as const,
        isActive: accessMode !== 'guest' && subscription?.plan === 'free' && subscription.is_active === true,
        expiresAt,
        graceUntil,
        cancelRequestedAt,
      };

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    avatarUrl: user.avatar_url,
    whatsappPhone: user.whatsapp_phone || undefined,
    whatsappOptIn: Boolean(user.whatsapp_opt_in),
    whatsappOptInAt: user.whatsapp_opt_in_at || null,
    whatsappOptInSource: user.whatsapp_opt_in_source || null,
    newsOptIn: Boolean(user.news_opt_in),
    newsOptInAt: user.news_opt_in_at || null,
    newsOptInSource: user.news_opt_in_source || null,
    isGuest: accessMode === 'guest',
    isAdmin: Boolean(adminRow?.user_id),
    subscription: resolvedSubscription,
    accessState,
    // Mascota activa del plan Free (067). Si la columna no existe aun en el
    // servidor, activePetSupport queda en false y la proteccion de mascotas
    // permanece desactivada (comportamiento previo intacto).
    activePetId: user.active_pet_id ?? null,
    activePetChangedAt: user.active_pet_changed_at ?? null,
    activePetSupport: Object.prototype.hasOwnProperty.call(user, 'active_pet_id'),
  };
}

// Selecciona (o limpia) la mascota activa del plan Free. Requiere la
// migracion 067 aplicada: users.active_pet_id con grant de columna y el
// trigger guard_user_active_pet, que valida propiedad y aplica el cooldown de
// 30 dias (su mensaje llega tal cual al usuario). active_pet_changed_at lo
// escribe solo el trigger: el cliente nunca lo envia.
export async function updateUserActivePet(userId: string, petId: string | null): Promise<void> {
  const { error } = await supabase
    .from('users')
    .update({ active_pet_id: petId })
    .eq('id', userId);

  if (error) {
    // 42703 (undefined_column) / PGRST204 (columna fuera del schema cache):
    // la 067 todavia no esta aplicada en este entorno.
    if (error.code === '42703' || error.code === 'PGRST204') {
      throw new Error('La seleccion de mascota activa todavia no esta habilitada en el servidor.');
    }
    throw new Error(error.message || 'No se pudo actualizar la mascota activa.');
  }
}

export async function updateUserNotificationProfile(args: {
  userId: string;
  whatsappPhone: string | null;
  whatsappOptIn: boolean;
  whatsappOptInSource: string | null;
}): Promise<void> {
  const payload = {
    whatsapp_phone: args.whatsappPhone,
    whatsapp_opt_in: args.whatsappOptIn,
    whatsapp_opt_in_at: args.whatsappOptIn ? new Date().toISOString() : null,
    whatsapp_opt_in_source: args.whatsappOptIn ? (args.whatsappOptInSource || 'mi_cuenta') : null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('users')
    .update(payload)
    .eq('id', args.userId);

  if (error) {
    throw error;
  }
}

export async function updateUserNewsOptIn(args: {
  userId: string;
  newsOptIn: boolean;
  newsOptInSource?: string | null;
}): Promise<void> {
  const payload = {
    news_opt_in: args.newsOptIn,
    news_opt_in_at: args.newsOptIn ? new Date().toISOString() : null,
    news_opt_in_source: args.newsOptIn ? (args.newsOptInSource || 'mi_cuenta') : null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('users')
    .update(payload)
    .eq('id', args.userId);

  if (error) {
    throw error;
  }
}

function mapCotutorRow(row: any): Cotutor {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    email: row.email,
    whatsappPhone: row.whatsapp_phone || undefined,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchCotutors(ownerUserId: string): Promise<Cotutor[]> {
  const { data, error } = await supabase
    .from('pet_cotutors')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching cotutors:', error);
    return [];
  }

  return (data || []).map(mapCotutorRow);
}

export async function createCotutor(ownerUserId: string, data: CotutorFormData): Promise<Cotutor | null> {
  const { data: row, error } = await supabase
    .from('pet_cotutors')
    .insert([
      {
        owner_user_id: ownerUserId,
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        whatsapp_phone: data.whatsappPhone || null,
      },
    ])
    .select()
    .single();

  if (error) {
    throw error;
  }

  return row ? mapCotutorRow(row) : null;
}

export async function updateCotutorActive(cotutorId: string, active: boolean): Promise<void> {
  const { error } = await supabase
    .from('pet_cotutors')
    .update({ active })
    .eq('id', cotutorId);

  if (error) {
    throw error;
  }
}

export async function deleteCotutor(cotutorId: string): Promise<void> {
  const { error } = await supabase
    .from('pet_cotutors')
    .delete()
    .eq('id', cotutorId);

  if (error) {
    throw error;
  }
}

export async function fetchPets(userId: string, strict = false): Promise<Pet[]> {
  const { data, error } = await supabase
    .from('pets')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching pets:', error);
    if (strict) throw new Error('No se pudieron recuperar tus mascotas. Recarga para reintentar.');
    return [];
  }

  return (data || []).map((pet: any) => ({
    id: pet.id,
    userId: pet.user_id,
    name: pet.name,
    breed: pet.breed,
    species: pet.species,
    sex: pet.sex,
    birthDate: pet.birth_date || undefined,
    ageYears: pet.age_years,
    ageMonths: pet.age_months,
    weightKg: pet.weight_kg,
    photoUrl: pet.photo_url,
    notes: pet.notes,
    distinguishingMarks: pet.distinguishing_marks || undefined,
    publicCode: pet.public_code || undefined,
    createdAt: pet.created_at,
    updatedAt: pet.updated_at,
  }));
}

export async function createPet(userId: string, petData: any): Promise<Pet | null> {
  const { data, error } = await supabase
    .from('pets')
    .insert([
      {
        user_id: userId,
        name: petData.name,
        breed: petData.breed,
        species: petData.species,
        sex: petData.sex,
        birth_date: petData.birthDate || null,
        age_years: petData.ageYears,
        age_months: petData.ageMonths,
        weight_kg: petData.weightKg,
        photo_url: petData.photoUrl,
        notes: petData.notes,
        distinguishing_marks: petData.distinguishingMarks || null,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creating pet:', error);
    return null;
  }

  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    breed: data.breed,
    species: data.species,
    sex: data.sex,
    birthDate: data.birth_date || undefined,
    ageYears: data.age_years,
    ageMonths: data.age_months,
    weightKg: data.weight_kg,
    photoUrl: data.photo_url,
    notes: data.notes,
    distinguishingMarks: data.distinguishing_marks || undefined,
    publicCode: data.public_code || undefined,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function updatePetRecord(petId: string, petData: any): Promise<Pet | null> {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if ('name' in petData) payload.name = petData.name;
  if ('breed' in petData) payload.breed = petData.breed;
  if ('species' in petData) payload.species = petData.species;
  if ('sex' in petData) payload.sex = petData.sex;
  if ('birthDate' in petData) payload.birth_date = petData.birthDate || null;
  if ('ageYears' in petData) payload.age_years = petData.ageYears;
  if ('ageMonths' in petData) payload.age_months = petData.ageMonths;
  if ('weightKg' in petData) payload.weight_kg = petData.weightKg;
  if ('photoUrl' in petData) payload.photo_url = petData.photoUrl || null;
  if ('notes' in petData) payload.notes = petData.notes;
  if ('distinguishingMarks' in petData) payload.distinguishing_marks = petData.distinguishingMarks || null;

  const { data, error } = await supabase
    .from('pets')
    .update(payload)
    .eq('id', petId)
    .select()
    .single();

  if (error) {
    console.error('Error updating pet:', error);
    return null;
  }

  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    breed: data.breed,
    species: data.species,
    sex: data.sex,
    birthDate: data.birth_date || undefined,
    ageYears: data.age_years,
    ageMonths: data.age_months,
    weightKg: data.weight_kg,
    photoUrl: data.photo_url,
    notes: data.notes,
    distinguishingMarks: data.distinguishing_marks || undefined,
    publicCode: data.public_code || undefined,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deletePet(petId: string): Promise<boolean> {
  const { error } = await supabase.from('pets').delete().eq('id', petId);
  return !error;
}

export async function fetchPetSightingMessages(petId: string): Promise<PetSightingMessage[]> {
  const { data, error } = await supabase
    .from('pet_sighting_messages')
    .select('*')
    .eq('pet_id', petId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching pet sighting messages:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    petId: row.pet_id,
    source: row.source,
    message: row.message || undefined,
    contactInfo: row.contact_info || undefined,
    latitude: row.latitude != null ? Number(row.latitude) : undefined,
    longitude: row.longitude != null ? Number(row.longitude) : undefined,
    readAt: row.read_at || undefined,
    createdAt: row.created_at,
  }));
}

export async function markSightingMessageRead(messageId: string): Promise<boolean> {
  const { error } = await supabase
    .from('pet_sighting_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('id', messageId);

  if (error) {
    console.error('Error marking sighting message as read:', error);
    return false;
  }
  return true;
}

export async function fetchPetTagRequest(petId: string): Promise<PetTagRequest | null> {
  const { data, error } = await supabase
    .from('pet_tag_requests')
    .select('*')
    .eq('pet_id', petId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching pet tag request:', error);
    return null;
  }
  if (!data) {
    return null;
  }

  return {
    id: data.id,
    petId: data.pet_id,
    userId: data.user_id,
    status: data.status,
    shippingAddress: data.shipping_address || undefined,
    notes: data.notes || undefined,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function createPetTagRequest(petId: string, userId: string): Promise<PetTagRequest | null> {
  const { data, error } = await supabase
    .from('pet_tag_requests')
    .insert([{ pet_id: petId, user_id: userId }])
    .select()
    .single();

  if (error) {
    console.error('Error creating pet tag request:', error);
    return null;
  }

  return {
    id: data.id,
    petId: data.pet_id,
    userId: data.user_id,
    status: data.status,
    shippingAddress: data.shipping_address || undefined,
    notes: data.notes || undefined,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function fetchPetWeightLogs(petId: string): Promise<PetWeightLog[]> {
  const { data, error } = await supabase
    .from('pet_weight_logs')
    .select('*')
    .eq('pet_id', petId)
    .order('recorded_at', { ascending: true });

  if (error) {
    console.error('Error fetching pet weight logs:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    petId: row.pet_id,
    weightKg: Number(row.weight_kg),
    recordedAt: row.recorded_at,
    createdAt: row.created_at,
  }));
}

export async function createPetWeightLog(
  petId: string,
  weightKg: number,
  recordedAt: string,
): Promise<PetWeightLog | null> {
  const { data, error } = await supabase
    .from('pet_weight_logs')
    .insert([{ pet_id: petId, weight_kg: weightKg, recorded_at: recordedAt }])
    .select()
    .single();

  if (error) {
    console.error('Error creating pet weight log:', error);
    return null;
  }

  return {
    id: data.id,
    petId: data.pet_id,
    weightKg: Number(data.weight_kg),
    recordedAt: data.recorded_at,
    createdAt: data.created_at,
  };
}

export async function fetchClinicalEntries(petId: string, strict = false): Promise<ClinicalTimelineEntry[]> {
  const { data, error } = await supabase
    .from('clinical_entries')
    .select('*')
    .eq('pet_id', petId)
    .order('event_date', { ascending: false });

  if (error) {
    console.error('Error fetching clinical entries:', error);
    if (strict) throw new Error('No se pudo recuperar el historial clinico. Recarga para reintentar.');
    return [];
  }

  return (data || []).map((entry: any) => ({
    id: entry.id,
    petId: entry.pet_id,
    category: entry.category,
    title: entry.title,
    description: entry.description,
    eventDate: entry.event_date,
    createdAt: entry.created_at,
    metadata: entry.metadata || {},
  }));
}

export async function createClinicalEntry(
  petId: string,
  entryData: any,
): Promise<ClinicalTimelineEntry | null> {
  const { data, error } = await supabase
    .from('clinical_entries')
    .insert([
      {
        pet_id: petId,
        category: entryData.category,
        title: entryData.title,
        description: entryData.description,
        event_date: entryData.eventDate,
        metadata: entryData.metadata,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creating clinical entry:', error);
    return null;
  }

  return {
    id: data.id,
    petId: data.pet_id,
    category: data.category,
    title: data.title,
    description: data.description,
    eventDate: data.event_date,
    createdAt: data.created_at,
    metadata: data.metadata || {},
  };
}

export async function fetchPreventiveTasks(petId: string, strict = false): Promise<PreventiveTask[]> {
  const { data, error } = await supabase
    .from('preventive_tasks')
    .select('*')
    .eq('pet_id', petId)
    .order('due_date', { ascending: true });

  if (error) {
    console.error('Error fetching preventive tasks:', error);
    if (strict) throw new Error('No se pudo recuperar la agenda. Recarga para reintentar.');
    return [];
  }

  return (data || []).map((task: any) => ({
    ...(task.metadata || {}),
    id: task.id,
    petId: task.pet_id,
    title: task.title,
    category: task.category,
    dueDate: task.due_date,
    completed: task.completed,
    notes: task.notes,
    createdAt: task.created_at,
  }));
}

export async function createPreventiveTask(
  petId: string,
  taskData: any,
): Promise<PreventiveTask | null> {
  const { data, error } = await supabase
    .from('preventive_tasks')
    .insert([
      {
        pet_id: petId,
        title: taskData.title,
        category: taskData.category,
        due_date: taskData.dueDate,
        completed: taskData.completed || false,
        notes: taskData.notes,
        metadata: {
          dose: taskData.dose ?? null,
          frequency: taskData.frequency ?? null,
          scheduleTimes: taskData.scheduleTimes ?? null,
          startDate: taskData.startDate ?? null,
          endDate: taskData.endDate ?? null,
          durationDays: taskData.durationDays ?? null,
          remindersEnabled: taskData.remindersEnabled ?? null,
          treatmentGroupId: taskData.treatmentGroupId ?? null,
          completedAt: taskData.completedAt ?? null,
          appointmentReason: taskData.appointmentReason ?? null,
          appointmentTime: taskData.appointmentTime ?? null,
          appointmentLocation: taskData.appointmentLocation ?? null,
          appointmentReference: taskData.appointmentReference ?? null,
          notificationLeadTime: taskData.notificationLeadTime ?? null,
          notificationChannels: taskData.notificationChannels ?? null,
          notificationEmail: taskData.notificationEmail ?? null,
          notificationPhone: taskData.notificationPhone ?? null,
          foodBrand: taskData.foodBrand ?? null,
          foodVariety: taskData.foodVariety ?? null,
          foodBagWeightKg: taskData.foodBagWeightKg ?? null,
          foodPurchaseDate: taskData.foodPurchaseDate ?? null,
          foodPurchaseGroupId: taskData.foodPurchaseGroupId ?? null,
          foodSharedPetIds: taskData.foodSharedPetIds ?? null,
          foodAppliesToPetsCount: taskData.foodAppliesToPetsCount ?? null,
          foodEstimatedDailyKgTotal: taskData.foodEstimatedDailyKgTotal ?? null,
          foodEstimatedDailyKgPerPet: taskData.foodEstimatedDailyKgPerPet ?? null,
          foodEstimatedDurationDays: taskData.foodEstimatedDurationDays ?? null,
          foodPreviousPurchaseDate: taskData.foodPreviousPurchaseDate ?? null,
          foodUseAsDefaultNext: taskData.foodUseAsDefaultNext ?? null,
          foodEntryType: taskData.foodEntryType ?? null,
        },
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creating preventive task:', error);
    return null;
  }

  return {
    ...(data.metadata || {}),
    id: data.id,
    petId: data.pet_id,
    title: data.title,
    category: data.category,
    dueDate: data.due_date,
    completed: data.completed,
    notes: data.notes,
    createdAt: data.created_at,
  };
}

export async function togglePreventiveTask(
  taskId: string,
  completed: boolean,
  completedAt: string | null = null,
): Promise<boolean> {
  const { data: existing, error: readError } = await supabase
    .from('preventive_tasks')
    .select('metadata')
    .eq('id', taskId)
    .single();

  if (readError) {
    console.error('Error reading preventive task metadata:', readError);
    return false;
  }

  const metadata = {
    ...(existing?.metadata || {}),
    completedAt,
  };

  const { error } = await supabase
    .from('preventive_tasks')
    .update({ completed, metadata })
    .eq('id', taskId);

  if (error) {
    console.error('Error toggling preventive task:', error);
    return false;
  }

  return true;
}

export async function deletePreventiveTask(taskId: string): Promise<boolean> {
  const { error } = await supabase
    .from('preventive_tasks')
    .delete()
    .eq('id', taskId);

  if (error) {
    console.error('Error deleting preventive task:', error);
    return false;
  }

  return true;
}

export async function updatePreventiveTaskSchedule(
  taskId: string,
  dueDate: string,
  time: string,
): Promise<boolean> {
  const { data: existing, error: readError } = await supabase
    .from('preventive_tasks')
    .select('metadata')
    .eq('id', taskId)
    .single();

  if (readError) {
    console.error('Error reading preventive task metadata:', readError);
    return false;
  }

  const metadata = {
    ...(existing?.metadata || {}),
    appointmentTime: time,
    scheduleTimes: [time],
  };

  const { error } = await supabase
    .from('preventive_tasks')
    .update({
      due_date: dueDate,
      metadata,
    })
    .eq('id', taskId);

  if (error) {
    console.error('Error updating preventive task schedule:', error);
    return false;
  }

  return true;
}

export async function updatePreventiveTaskReminders(
  taskId: string,
  remindersEnabled: boolean,
): Promise<boolean> {
  const { data: existing, error: readError } = await supabase
    .from('preventive_tasks')
    .select('metadata')
    .eq('id', taskId)
    .single();

  if (readError) {
    console.error('Error reading preventive task metadata:', readError);
    return false;
  }

  const metadata = {
    ...(existing?.metadata || {}),
    remindersEnabled,
  };

  const { error } = await supabase
    .from('preventive_tasks')
    .update({ metadata })
    .eq('id', taskId);

  if (error) {
    console.error('Error updating preventive task reminders:', error);
    return false;
  }

  return true;
}

function mapVeterinaryProfileRow(row: any): VeterinaryProfile {
  return {
    id: row.id,
    name: row.name,
    zoneLabel: row.zone_label,
    address: row.address,
    phoneWhatsapp: row.phone_whatsapp || undefined,
    phoneSecondary: row.phone_secondary || undefined,
    latitude: typeof row.latitude === 'number' ? row.latitude : undefined,
    longitude: typeof row.longitude === 'number' ? row.longitude : undefined,
    status: row.status,
    suggestedByUserId: row.suggested_by_user_id || undefined,
    upvotesCount: Number(row.upvotes_count || 0),
    validationsGoal: Number(row.validations_goal || 5),
    claimedByOwnerId: row.claimed_by_owner_id || undefined,
    claimToken: row.claim_token || undefined,
    claimSourceRefUserId: row.claim_source_ref_user_id || undefined,
    isVerified: Boolean(row.is_verified),
    contactEmail: row.contact_email || undefined,
    consentGranted: Boolean(row.consent_granted),
    basicDataConfirmed: Boolean(row.basic_data_confirmed),
    subscriptionPlan: row.subscription_plan === 'premium' ? 'premium' : 'free',
    subscriptionBillingMode:
      row.subscription_billing_mode === 'monthly_auto' || row.subscription_billing_mode === 'annual'
        ? row.subscription_billing_mode
        : undefined,
    businessDays: row.business_days || undefined,
    businessHours: row.business_hours || undefined,
    services: row.services || undefined,
    websiteUrl: row.website_url || undefined,
    instagramUrl: row.instagram_url || undefined,
    facebookUrl: row.facebook_url || undefined,
    highlightPriority: Number(row.highlight_priority || 0),
    activatedAt: row.activated_at || undefined,
    lastValidationAt: row.last_validation_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapVeterinaryClaimPreviewRow(row: any): VeterinaryClaimPreview {
  return {
    id: row.id,
    name: row.name,
    zoneLabel: row.zone_label,
    address: row.address,
    phoneWhatsapp: row.phone_whatsapp || undefined,
    status: row.status,
    upvotesCount: Number(row.upvotes_count || 0),
    validationsGoal: Number(row.validations_goal || 5),
    isClaimed: Boolean(row.is_claimed),
    suggestedClients: Number(row.suggested_clients || row.upvotes_count || 0),
  };
}

function mapVeterinaryClaimLandingRow(row: any): VeterinaryClaimLanding {
  return {
    ...mapVeterinaryClaimPreviewRow(row),
    phoneSecondary: row.phone_secondary || undefined,
    contactEmail: row.contact_email || undefined,
    consentGranted: Boolean(row.consent_granted),
    basicDataConfirmed: Boolean(row.basic_data_confirmed),
    subscriptionPlan: row.subscription_plan === 'premium' ? 'premium' : 'free',
    subscriptionBillingMode:
      row.subscription_billing_mode === 'monthly_auto' || row.subscription_billing_mode === 'annual'
        ? row.subscription_billing_mode
        : undefined,
    businessDays: row.business_days || undefined,
    businessHours: row.business_hours || undefined,
    services: row.services || undefined,
    websiteUrl: row.website_url || undefined,
    instagramUrl: row.instagram_url || undefined,
    facebookUrl: row.facebook_url || undefined,
    veterinaryPremiumMonthlyArs: Number(row.veterinary_premium_monthly_ars || 0),
    veterinaryPremiumAnnualArs: Number(row.veterinary_premium_annual_ars || 0),
  };
}

export async function suggestVeterinary(input: {
  name: string;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  latitude?: number;
  longitude?: number;
  claimSourceRefUserId?: string;
  contactEmail?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
}): Promise<VeterinaryProfile | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('create_veterinary_suggestion', {
    p_name: input.name,
    p_zone_label: input.zoneLabel,
    p_address: input.address,
    p_phone_whatsapp: input.phoneWhatsapp ?? null,
    p_latitude: input.latitude ?? null,
    p_longitude: input.longitude ?? null,
    p_claim_source_ref_user_id: input.claimSourceRefUserId ?? null,
    p_contact_email: input.contactEmail ?? null,
    p_website_url: input.websiteUrl ?? null,
    p_instagram_url: input.instagramUrl ?? null,
    p_facebook_url: input.facebookUrl ?? null,
  });

  if (error || !data) {
    console.error('Error creating veterinary suggestion:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryProfileRow(row) : null;
}

export async function claimVeterinaryAdminNotification(veterinaryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }
  const { data, error } = await supabase.rpc('claim_veterinary_admin_notification', {
    p_veterinary_id: veterinaryId,
  });
  if (error) {
    console.error('Error claiming veterinary admin notification:', error);
    return false;
  }
  return Boolean(data);
}

export async function claimPetFriendlyPlaceAdminNotification(placeId: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }
  const { data, error } = await supabase.rpc('claim_pet_friendly_place_admin_notification', {
    p_place_id: placeId,
  });
  if (error) {
    console.error('Error claiming pet friendly place admin notification:', error);
    return false;
  }
  return Boolean(data);
}

export async function notifyAdminThreshold(args: {
  entityType: 'veterinary' | 'place';
  name: string;
  zoneLabel?: string;
  address?: string;
  upvotesCount?: number;
  validationsGoal?: number;
  claimUrl?: string;
}): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }
  const { data, error } = await supabase.functions.invoke('notify-admin-threshold', {
    body: {
      entityType: args.entityType,
      name: args.name,
      zoneLabel: args.zoneLabel ?? null,
      address: args.address ?? null,
      upvotesCount: args.upvotesCount ?? null,
      validationsGoal: args.validationsGoal ?? null,
      claimUrl: args.claimUrl ?? null,
    },
  });
  if (error) {
    console.error('Error notifying admin threshold:', error);
    return false;
  }
  return Boolean((data as { sent?: boolean } | null)?.sent);
}

export type GooglePlaceCandidate = {
  googlePlaceId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

// Complementa la busqueda de OpenStreetMap/Overpass con resultados de Google
// Places API (New), cacheados por zona en el servidor (ver edge function
// `search-google-places` y migracion `048_external_places_cache.sql`). Para
// `pet_friendly_place` solo llegan lugares con `allowsDogs = true` en Google;
// para `veterinary` no hay filtro adicional.
export async function fetchGooglePlacesByZone(args: {
  entityType: 'veterinary' | 'pet_friendly_place';
  category?: PetFriendlyPlaceCategory;
  latitude: number;
  longitude: number;
  radiusMeters?: number;
}): Promise<GooglePlaceCandidate[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const { data, error } = await supabase.functions.invoke('search-google-places', {
    body: {
      entityType: args.entityType,
      category: args.category ?? null,
      latitude: args.latitude,
      longitude: args.longitude,
      radiusMeters: args.radiusMeters ?? null,
    },
  });

  if (error) {
    console.error('Error fetching Google Places:', error);
    return [];
  }

  const places = (data as { places?: Array<Record<string, unknown>> } | null)?.places ?? [];
  return places
    .map((row) => ({
      googlePlaceId: String(row.google_place_id ?? ''),
      name: String(row.name ?? ''),
      address: String(row.address ?? ''),
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
    }))
    .filter((place) => place.googlePlaceId.length > 0 && Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
}

export async function fetchVeterinaryIncubatorByZone(args: {
  zoneLabel: string;
  userId?: string;
  limit?: number;
}): Promise<VeterinaryIncubatorItem[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(args.limit ?? 25, 50));
  const cleanedZone = args.zoneLabel.trim();
  const zoneFilter = cleanedZone.length > 0 ? `%${cleanedZone}%` : '%';

  const { data, error } = await supabase
    .from('veterinary_profiles')
    .select('id,name,zone_label,address,phone_whatsapp,phone_secondary,latitude,longitude,status,suggested_by_user_id,upvotes_count,validations_goal,claimed_by_owner_id,claim_source_ref_user_id,is_verified,activated_at,last_validation_at,created_at,updated_at')
    .in('status', ['IN_INCUBATOR', 'CLAIMABLE_PROFILE'])
    .ilike('zone_label', zoneFilter)
    .order('upvotes_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error('Error fetching veterinary incubator:', error);
    return [];
  }

  const profiles: VeterinaryProfile[] = (data || []).map((row: any) => mapVeterinaryProfileRow(row));
  if (!args.userId || profiles.length === 0) {
    return profiles.map((profile) => ({ ...profile, userHasValidated: false }));
  }

  const profileIds = profiles.map((profile) => profile.id);
  const { data: votes, error: votesError } = await supabase
    .from('veterinary_validations')
    .select('veterinary_id')
    .eq('user_id', args.userId)
    .in('veterinary_id', profileIds);

  if (votesError) {
    console.error('Error fetching user veterinary validations:', votesError);
    return profiles.map((profile) => ({ ...profile, userHasValidated: false }));
  }

  const validatedIds = new Set((votes || []).map((row: any) => row.veterinary_id as string));
  return profiles.map((profile) => ({
    ...profile,
    userHasValidated: validatedIds.has(profile.id),
  }));
}

export async function fetchActiveVeterinaryProfilesByZone(args: {
  zoneLabel: string;
  limit?: number;
}): Promise<VeterinaryProfile[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(args.limit ?? 50, 100));
  const cleanedZone = args.zoneLabel.trim();
  const zoneFilter = cleanedZone.length > 0 ? `%${cleanedZone}%` : '%';

  const { data, error } = await supabase
    .from('veterinary_profiles')
    .select('id,name,zone_label,address,phone_whatsapp,phone_secondary,latitude,longitude,status,suggested_by_user_id,upvotes_count,validations_goal,claimed_by_owner_id,claim_source_ref_user_id,is_verified,activated_at,last_validation_at,created_at,updated_at,contact_email,consent_granted,basic_data_confirmed,subscription_plan,subscription_billing_mode,business_days,business_hours,services,website_url,instagram_url,facebook_url,highlight_priority')
    .in('status', ['ACTIVE_FREE', 'ACTIVE_PREMIUM'])
    .ilike('zone_label', zoneFilter)
    .order('highlight_priority', { ascending: false })
    .order('upvotes_count', { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error('Error fetching active veterinary profiles:', error);
    return [];
  }

  return (data || []).map((row: any) => mapVeterinaryProfileRow(row));
}

export async function fetchVeterinaryProfileById(veterinaryId: string): Promise<VeterinaryProfile | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase
    .from('veterinary_profiles')
    .select('id,name,zone_label,address,phone_whatsapp,phone_secondary,latitude,longitude,status,suggested_by_user_id,upvotes_count,validations_goal,claimed_by_owner_id,claim_source_ref_user_id,is_verified,activated_at,last_validation_at,created_at,updated_at,contact_email,consent_granted,basic_data_confirmed,subscription_plan,subscription_billing_mode,business_days,business_hours,services,website_url,instagram_url,facebook_url,highlight_priority')
    .eq('id', veterinaryId)
    .maybeSingle();

  if (error || !data) {
    if (error) {
      console.error('Error fetching veterinary profile by id:', error);
    }
    return null;
  }

  return mapVeterinaryProfileRow(data);
}

export type VeterinaryFavorite = {
  source: 'platform' | 'osm';
  veterinaryId?: string;
  osmPlaceId?: string;
  name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
};

export async function fetchVeterinaryFavorite(userId: string): Promise<VeterinaryFavorite | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase
    .from('veterinary_favorites')
    .select('source,veterinary_id,osm_place_id,name,address,latitude,longitude')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    if (error) {
      console.error('Error fetching veterinary favorite:', error);
    }
    return null;
  }

  return {
    source: data.source === 'osm' ? 'osm' : 'platform',
    veterinaryId: data.veterinary_id || undefined,
    osmPlaceId: data.osm_place_id || undefined,
    name: data.name || undefined,
    address: data.address || undefined,
    latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
    longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
  };
}

export async function setPlatformVeterinaryFavorite(userId: string, veterinaryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }

  const { error } = await supabase.from('veterinary_favorites').upsert(
    {
      user_id: userId,
      source: 'platform',
      veterinary_id: veterinaryId,
      osm_place_id: null,
      name: null,
      address: null,
      latitude: null,
      longitude: null,
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    console.error('Error setting veterinary favorite:', error);
    return false;
  }

  return true;
}

export async function setOsmVeterinaryFavorite(
  userId: string,
  place: { osmPlaceId: string; name: string; address: string; latitude?: number; longitude?: number },
): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }

  const { error } = await supabase.from('veterinary_favorites').upsert(
    {
      user_id: userId,
      source: 'osm',
      veterinary_id: null,
      osm_place_id: place.osmPlaceId,
      name: place.name,
      address: place.address,
      latitude: place.latitude ?? null,
      longitude: place.longitude ?? null,
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    console.error('Error setting veterinary favorite:', error);
    return false;
  }

  return true;
}

export async function clearVeterinaryFavorite(userId: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }

  const { error } = await supabase
    .from('veterinary_favorites')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error('Error clearing veterinary favorite:', error);
    return false;
  }

  return true;
}

export async function validateVeterinary(veterinaryId: string): Promise<VeterinaryProfile | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('validate_veterinary', {
    p_veterinary_id: veterinaryId,
  });

  if (error || !data) {
    console.error('Error validating veterinary:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryProfileRow(row) : null;
}

export async function getVeterinaryClaimPreview(claimToken: string): Promise<VeterinaryClaimPreview | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('get_veterinary_claim_preview', {
    p_claim_token: claimToken,
  });

  if (error || !data) {
    console.error('Error fetching veterinary claim preview:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryClaimPreviewRow(row) : null;
}

export async function getVeterinaryClaimLanding(claimToken: string): Promise<VeterinaryClaimLanding | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('get_veterinary_claim_landing', {
    p_claim_token: claimToken,
  });

  if (error || !data) {
    console.error('Error fetching veterinary claim landing:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryClaimLandingRow(row) : null;
}

export async function submitVeterinaryClaimDecision(args: {
  claimToken: string;
  action: 'correct' | 'reject' | 'subscribe';
  name?: string;
  zoneLabel?: string;
  address?: string;
  phoneWhatsapp?: string;
  phoneSecondary?: string;
  contactEmail?: string;
  consentGranted?: boolean;
  basicDataConfirmed?: boolean;
  businessDays?: string;
  businessHours?: string;
  services?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  notifyIdentity?: boolean;
  suggestedOwnerAlias?: string;
  suggestedOwnerPets?: string;
}): Promise<VeterinaryProfile | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('submit_veterinary_claim_decision', {
    p_claim_token: args.claimToken,
    p_action: args.action,
    p_name: args.name ?? null,
    p_zone_label: args.zoneLabel ?? null,
    p_address: args.address ?? null,
    p_phone_whatsapp: args.phoneWhatsapp ?? null,
    p_phone_secondary: args.phoneSecondary ?? null,
    p_contact_email: args.contactEmail ?? null,
    p_consent_granted: args.consentGranted ?? null,
    p_basic_data_confirmed: args.basicDataConfirmed ?? null,
    p_business_days: args.businessDays ?? null,
    p_business_hours: args.businessHours ?? null,
    p_services: args.services ?? null,
    p_website_url: args.websiteUrl ?? null,
    p_instagram_url: args.instagramUrl ?? null,
    p_facebook_url: args.facebookUrl ?? null,
    p_subscription_billing_mode: args.subscriptionBillingMode ?? null,
    p_notify_identity: args.notifyIdentity ?? false,
    p_suggested_owner_alias: args.suggestedOwnerAlias ?? null,
    p_suggested_owner_pets: args.suggestedOwnerPets ?? null,
  });

  if (error || !data) {
    console.error('Error submitting veterinary claim decision:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryProfileRow(row) : null;
}

export async function triggerVeterinaryConsentWhatsApp(args: {
  veterinaryId: string;
  force?: boolean;
}): Promise<{
  sent: boolean;
  reason?: string;
  error?: string;
  providerMessageId?: string | null;
  providerStatus?: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { sent: false, reason: 'supabase_not_configured' };
  }

  const { data, error } = await supabase.functions.invoke('send-veterinary-consent-whatsapp', {
    body: { veterinaryId: args.veterinaryId, force: Boolean(args.force) },
  });

  if (error) {
    console.error('Error triggering veterinary consent WhatsApp:', error);
    return {
      sent: false,
      reason: 'invoke_error',
      error: error.message,
    };
  }

  const payload = (data || {}) as {
    sent?: boolean;
    reason?: string;
    error?: string;
    providerMessageId?: string | null;
    providerStatus?: string | null;
  };
  return {
    sent: Boolean(payload.sent),
    reason: payload.reason,
    error: payload.error,
    providerMessageId: payload.providerMessageId,
    providerStatus: payload.providerStatus,
  };
}

export async function claimVeterinaryProfile(args: {
  claimToken: string;
  plan: 'free' | 'premium';
}): Promise<VeterinaryProfile | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('claim_veterinary_profile', {
    p_claim_token: args.claimToken,
    p_plan: args.plan,
  });

  if (error || !data) {
    console.error('Error claiming veterinary profile:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapVeterinaryProfileRow(row) : null;
}

function mapPetFriendlyPlaceRow(row: any): PetFriendlyPlace {
  return {
    id: row.id,
    category: (row.category || 'otro') as PetFriendlyPlaceCategory,
    name: row.name,
    zoneLabel: row.zone_label,
    address: row.address,
    phoneWhatsapp: row.phone_whatsapp || undefined,
    phoneSecondary: row.phone_secondary || undefined,
    contactEmail: row.contact_email || undefined,
    latitude: typeof row.latitude === 'number' ? row.latitude : undefined,
    longitude: typeof row.longitude === 'number' ? row.longitude : undefined,
    status: row.status,
    suggestedByUserId: row.suggested_by_user_id || undefined,
    upvotesCount: Number(row.upvotes_count || 0),
    validationsGoal: Number(row.validations_goal || 5),
    claimedByOwnerId: row.claimed_by_owner_id || undefined,
    claimToken: row.claim_token || undefined,
    claimSourceRefUserId: row.claim_source_ref_user_id || undefined,
    isVerified: Boolean(row.is_verified),
    consentGranted: Boolean(row.consent_granted),
    basicDataConfirmed: Boolean(row.basic_data_confirmed),
    subscriptionPlan: row.subscription_plan === 'premium' ? 'premium' : 'free',
    subscriptionBillingMode:
      row.subscription_billing_mode === 'monthly_auto' || row.subscription_billing_mode === 'annual'
        ? row.subscription_billing_mode
        : undefined,
    petPolicy: row.pet_policy || undefined,
    businessDays: row.business_days || undefined,
    businessHours: row.business_hours || undefined,
    websiteUrl: row.website_url || undefined,
    instagramUrl: row.instagram_url || undefined,
    facebookUrl: row.facebook_url || undefined,
    imageUrl: row.image_url || undefined,
    highlightPriority: Number(row.highlight_priority || 0),
    ratingAvg: Number(row.rating_avg || 0),
    ratingCount: Number(row.rating_count || 0),
    activatedAt: row.activated_at || undefined,
    lastValidationAt: row.last_validation_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPetFriendlyPlaceClaimLandingRow(row: any): PetFriendlyPlaceClaimLanding {
  return {
    id: row.id,
    name: row.name,
    category: (row.category || 'otro') as PetFriendlyPlaceCategory,
    zoneLabel: row.zone_label,
    address: row.address,
    phoneWhatsapp: row.phone_whatsapp || undefined,
    phoneSecondary: row.phone_secondary || undefined,
    status: row.status,
    upvotesCount: Number(row.upvotes_count || 0),
    validationsGoal: Number(row.validations_goal || 5),
    isClaimed: Boolean(row.is_claimed),
    suggestedClients: Number(row.suggested_clients || row.upvotes_count || 0),
    contactEmail: row.contact_email || undefined,
    consentGranted: Boolean(row.consent_granted),
    basicDataConfirmed: Boolean(row.basic_data_confirmed),
    subscriptionPlan: row.subscription_plan === 'premium' ? 'premium' : 'free',
    subscriptionBillingMode:
      row.subscription_billing_mode === 'monthly_auto' || row.subscription_billing_mode === 'annual'
        ? row.subscription_billing_mode
        : undefined,
    petPolicy: row.pet_policy || undefined,
    businessDays: row.business_days || undefined,
    businessHours: row.business_hours || undefined,
    websiteUrl: row.website_url || undefined,
    instagramUrl: row.instagram_url || undefined,
    facebookUrl: row.facebook_url || undefined,
    imageUrl: row.image_url || undefined,
    placePremiumMonthlyArs: Number(row.place_premium_monthly_ars || 0),
    placePremiumAnnualArs: Number(row.place_premium_annual_ars || 0),
  };
}

function mapPetFriendlyPlaceReviewRow(row: any): PetFriendlyPlaceReview {
  return {
    id: row.id,
    placeId: row.place_id,
    userId: row.user_id,
    userLabel: row.author_label || undefined,
    rating: Number(row.rating || 0),
    comment: row.comment || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function suggestPetFriendlyPlace(input: {
  name: string;
  category: PetFriendlyPlaceCategory;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  latitude?: number;
  longitude?: number;
  claimSourceRefUserId?: string;
  contactEmail?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
}): Promise<PetFriendlyPlace | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('create_pet_friendly_place_suggestion', {
    p_name: input.name,
    p_category: input.category,
    p_zone_label: input.zoneLabel,
    p_address: input.address,
    p_phone_whatsapp: input.phoneWhatsapp ?? null,
    p_latitude: input.latitude ?? null,
    p_longitude: input.longitude ?? null,
    p_claim_source_ref_user_id: input.claimSourceRefUserId ?? null,
    p_contact_email: input.contactEmail ?? null,
    p_website_url: input.websiteUrl ?? null,
    p_instagram_url: input.instagramUrl ?? null,
    p_facebook_url: input.facebookUrl ?? null,
  });

  if (error || !data) {
    console.error('Error creating pet friendly place suggestion:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceRow(row) : null;
}

export async function fetchPetFriendlyPlaceIncubatorByZone(args: {
  zoneLabel: string;
  userId?: string;
  category?: PetFriendlyPlaceCategory;
  limit?: number;
}): Promise<PetFriendlyPlaceIncubatorItem[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(args.limit ?? 25, 50));
  const cleanedZone = args.zoneLabel.trim();
  const zoneFilter = cleanedZone.length > 0 ? `%${cleanedZone}%` : '%';

  let query = supabase
    .from('pet_friendly_places')
    .select('*')
    .in('status', ['IN_INCUBATOR', 'CLAIMABLE_PROFILE'])
    .ilike('zone_label', zoneFilter);

  if (args.category) {
    query = query.eq('category', args.category);
  }

  const { data, error } = await query
    .order('upvotes_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error('Error fetching pet friendly place incubator:', error);
    return [];
  }

  const places: PetFriendlyPlace[] = (data || []).map((row: any) => mapPetFriendlyPlaceRow(row));
  if (!args.userId || places.length === 0) {
    return places.map((place) => ({ ...place, userHasValidated: false }));
  }

  const placeIds = places.map((place) => place.id);
  const { data: votes, error: votesError } = await supabase
    .from('pet_friendly_place_validations')
    .select('place_id')
    .eq('user_id', args.userId)
    .in('place_id', placeIds);

  if (votesError) {
    console.error('Error fetching user place validations:', votesError);
    return places.map((place) => ({ ...place, userHasValidated: false }));
  }

  const validatedIds = new Set((votes || []).map((row: any) => row.place_id as string));
  return places.map((place) => ({ ...place, userHasValidated: validatedIds.has(place.id) }));
}

export async function fetchActivePetFriendlyPlacesByZone(args: {
  zoneLabel: string;
  category?: PetFriendlyPlaceCategory;
  limit?: number;
}): Promise<PetFriendlyPlace[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(args.limit ?? 50, 100));
  const cleanedZone = args.zoneLabel.trim();
  const zoneFilter = cleanedZone.length > 0 ? `%${cleanedZone}%` : '%';

  let query = supabase
    .from('pet_friendly_places')
    .select('*')
    .in('status', ['ACTIVE_FREE', 'ACTIVE_PREMIUM'])
    .ilike('zone_label', zoneFilter);

  if (args.category) {
    query = query.eq('category', args.category);
  }

  const { data, error } = await query
    .order('highlight_priority', { ascending: false })
    .order('rating_avg', { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error('Error fetching active pet friendly places:', error);
    return [];
  }

  return (data || []).map((row: any) => mapPetFriendlyPlaceRow(row));
}

export async function fetchActivePetFriendlyPlacesByBounds(args: {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  category?: PetFriendlyPlaceCategory;
  limit?: number;
}): Promise<PetFriendlyPlace[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(args.limit ?? 80, 150));

  let query = supabase
    .from('pet_friendly_places')
    .select('*')
    .in('status', ['ACTIVE_FREE', 'ACTIVE_PREMIUM'])
    .gte('latitude', args.minLat)
    .lte('latitude', args.maxLat)
    .gte('longitude', args.minLng)
    .lte('longitude', args.maxLng);

  if (args.category) {
    query = query.eq('category', args.category);
  }

  const { data, error } = await query
    .order('highlight_priority', { ascending: false })
    .order('rating_avg', { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error('Error fetching pet friendly places by bounds:', error);
    return [];
  }

  return (data || []).map((row: any) => mapPetFriendlyPlaceRow(row));
}

export async function validatePetFriendlyPlace(placeId: string): Promise<PetFriendlyPlace | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('validate_pet_friendly_place', { p_place_id: placeId });

  if (error || !data) {
    console.error('Error validating pet friendly place:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceRow(row) : null;
}

export async function getPetFriendlyPlaceClaimLanding(claimToken: string): Promise<PetFriendlyPlaceClaimLanding | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('get_pet_friendly_place_claim_landing', {
    p_claim_token: claimToken,
  });

  if (error || !data) {
    console.error('Error fetching pet friendly place claim landing:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceClaimLandingRow(row) : null;
}

export async function submitPetFriendlyPlaceClaimDecision(args: {
  claimToken: string;
  action: 'correct' | 'reject' | 'subscribe';
  name?: string;
  category?: PetFriendlyPlaceCategory;
  zoneLabel?: string;
  address?: string;
  phoneWhatsapp?: string;
  phoneSecondary?: string;
  contactEmail?: string;
  consentGranted?: boolean;
  basicDataConfirmed?: boolean;
  petPolicy?: string;
  businessDays?: string;
  businessHours?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  deniedReason?: string;
}): Promise<PetFriendlyPlace | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('submit_pet_friendly_place_claim_decision', {
    p_claim_token: args.claimToken,
    p_action: args.action,
    p_name: args.name ?? null,
    p_category: args.category ?? null,
    p_zone_label: args.zoneLabel ?? null,
    p_address: args.address ?? null,
    p_phone_whatsapp: args.phoneWhatsapp ?? null,
    p_phone_secondary: args.phoneSecondary ?? null,
    p_contact_email: args.contactEmail ?? null,
    p_consent_granted: args.consentGranted ?? null,
    p_basic_data_confirmed: args.basicDataConfirmed ?? null,
    p_pet_policy: args.petPolicy ?? null,
    p_business_days: args.businessDays ?? null,
    p_business_hours: args.businessHours ?? null,
    p_website_url: args.websiteUrl ?? null,
    p_instagram_url: args.instagramUrl ?? null,
    p_facebook_url: args.facebookUrl ?? null,
    p_subscription_billing_mode: args.subscriptionBillingMode ?? null,
    p_denied_reason: args.deniedReason ?? null,
  });

  if (error || !data) {
    console.error('Error submitting pet friendly place claim decision:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceRow(row) : null;
}

export async function uploadPetFriendlyPlaceImage(args: {
  claimToken: string;
  imageDataUrl: string;
}): Promise<string | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.functions.invoke('upload-place-image', {
    body: { claimToken: args.claimToken, imageDataUrl: args.imageDataUrl },
  });

  if (error) {
    console.error('Error uploading pet friendly place image:', error);
    return null;
  }

  const payload = (data || {}) as { imageUrl?: string };
  return payload.imageUrl || null;
}

export async function fetchPetFriendlyPlaceReviews(placeId: string): Promise<PetFriendlyPlaceReview[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  const { data, error } = await supabase
    .from('pet_friendly_place_reviews')
    .select('id,place_id,user_id,rating,comment,author_label,created_at,updated_at')
    .eq('place_id', placeId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching pet friendly place reviews:', error);
    return [];
  }

  return (data || []).map((row: any) => mapPetFriendlyPlaceReviewRow(row));
}

export async function upsertPetFriendlyPlaceReview(args: {
  placeId: string;
  rating: number;
  comment?: string;
}): Promise<PetFriendlyPlaceReview | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const { data, error } = await supabase.rpc('upsert_pet_friendly_place_review', {
    p_place_id: args.placeId,
    p_rating: args.rating,
    p_comment: args.comment ?? null,
  });

  if (error || !data) {
    console.error('Error saving pet friendly place review:', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceReviewRow(row) : null;
}

export async function deletePetFriendlyPlaceReview(placeId: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }

  const { error } = await supabase.rpc('delete_pet_friendly_place_review', { p_place_id: placeId });

  if (error) {
    console.error('Error deleting pet friendly place review:', error);
    return false;
  }

  return true;
}

export async function fetchAdminPetFriendlyPlaces(): Promise<PetFriendlyPlace[]> {
  const { data, error } = await supabase.rpc('admin_list_pet_friendly_places');

  if (error) {
    throw error;
  }

  return (data || []).map((row: any) => mapPetFriendlyPlaceRow(row));
}

export async function adminUpdatePetFriendlyPlace(args: {
  id: string;
  status?: string;
  highlightPriority?: number;
  imageUrl?: string;
}): Promise<PetFriendlyPlace | null> {
  const { data, error } = await supabase.rpc('admin_update_pet_friendly_place', {
    p_id: args.id,
    p_status: args.status ?? null,
    p_highlight_priority: args.highlightPriority ?? null,
    p_image_url: args.imageUrl ?? null,
  });

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return row ? mapPetFriendlyPlaceRow(row) : null;
}

export async function adminDeletePetFriendlyPlaceReview(reviewId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_pet_friendly_place_review', { p_review_id: reviewId });

  if (error) {
    throw error;
  }
}

export async function fetchChatMessages(userId: string, strict = false): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching chat messages:', error);
    if (strict) throw new Error('No se pudieron recuperar las conversaciones. Recarga para reintentar.');
    return [];
  }

  return (data || []).map((msg: any) => ({
    id: msg.id,
    role: msg.role,
    content: msg.content,
    petId: msg.pet_id || null,
    createdAt: msg.created_at,
    imageUrl: msg.image_url || null,
  }));
}

export async function createChatMessage(
  userId: string,
  petId: string | null,
  role: string,
  content: string,
  imageUrl?: string | null,
): Promise<ChatMessage | null> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert([
      {
        user_id: userId,
        pet_id: petId,
        role,
        content,
        image_url: imageUrl ?? null,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creating chat message:', error);
    return null;
  }

  return {
    id: data.id,
    role: data.role,
    content: data.content,
    petId: data.pet_id || null,
    createdAt: data.created_at,
    imageUrl: data.image_url || null,
  };
}

export async function askPetAssistant(payload: PetAssistantRequest): Promise<PetAssistantResponse> {
  const { data, error } = await supabase.functions.invoke('pet-ai-chat', {
    body: payload,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo invocar la funcion de IA');
  }

  if (!data || typeof data.answer !== 'string') {
    throw new Error('Respuesta invalida de la funcion de IA');
  }
  const response = data as PetAssistantResponse;
  const product = response.suggestedProduct;
  const link = product ? validateAffiliateLink(product.link) : null;
  return { ...response, suggestedProduct: product ? { ...product, link } : null };
}

export async function fetchShopCatalog(signal?: AbortSignal): Promise<{ products: ShopProduct[]; warning: string | null }> {
  if (Capacitor.isNativePlatform()) {
    const { shopCategory } = await import('../../supabase/functions/_shared/shopCatalogPolicy.mjs');
    const rows = await fetchBeneficiosProductos();
    const dimensions = await fetchShopCompatibility(rows.map(row => row.id));
    if (signal?.aborted) throw new Error('Consulta de tienda cancelada.');
    return {
      products: rows.map(row => {
        const global = publicShopResearch({ ...row, compatibility_dimensions: dimensions.get(row.id) });
        return {
        ...global,
        id: row.id, externalId:null, title:row.title, thumbnail:row.thumbnail,
        category: isShopResearchRecord(row.research_record) ? row.research_record.category : shopCategory(row.title, row.grupo),
        price:row.price, originalPrice:null, currency:null, checkedAt:null, priceStatus:'unverified',
        source:'supabase',seller:null,
        brand:isShopResearchRecord(row.research_record) ? row.research_record.brand : null,
        presentation:null,attributes:isShopResearchRecord(row.research_record) ? row.research_record.attributes : [],
        petTypes:global.verifiedDimensions?.species || (isShopResearchRecord(row.research_record) ? row.research_record.petTypes : row.pet_types),
        lifeStages:global.verifiedDimensions?.stage || (isShopResearchRecord(row.research_record) ? row.research_record.lifeStages : row.life_stages),
        sizes:global.verifiedDimensions?.size || (isShopResearchRecord(row.research_record) ? row.research_record.sizes : row.size_categories),
        needs:[],freeShipping:row.free_shipping,fastDelivery:row.fast_delivery,link:null,
      }; }),
      warning:'Catalogo nativo de Supabase: precios sin verificar y enlaces de compra no disponibles sin la API web.',
    };
  }
    const response = await fetch('/api/beneficios?shop=true', { signal });
    if (!response.ok) throw new Error('No se pudo cargar el catalogo de la tienda.');
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || !('products' in payload) || !Array.isArray(payload.products)) {
      throw new Error('El catalogo recibio una respuesta invalida.');
    }
    const categories = ['alimentos','juguetes','paseo','higiene','salud','entrenamiento','descanso','tecnologia'];
    const products = payload.products.map((p: unknown): ShopProduct => {
      if (!p || typeof p !== 'object') throw new Error('Producto invalido.');
      const row = p as Record<string, unknown>;
      const stringOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';
      const numberOrNull = (value: unknown): value is number | null => value === null || typeof value === 'number' && Number.isFinite(value) && value > 0;
      if (typeof row.id !== 'string' || typeof row.title !== 'string'
        || !categories.includes(String(row.category))
        || !numberOrNull(row.price) || !numberOrNull(row.originalPrice)
        || !['supabase','api','static'].includes(String(row.source))
        || !['unverified','ok','error'].includes(String(row.priceStatus))
        || !['externalId','thumbnail','currency','checkedAt','seller','brand','presentation','link'].every(key => stringOrNull(row[key]))
        || row.currency !== null && !/^[A-Z]{3}$/.test(String(row.currency))
        || row.checkedAt !== null && !Number.isFinite(Date.parse(String(row.checkedAt)))
        || typeof row.freeShipping !== 'boolean' || typeof row.fastDelivery !== 'boolean'
        || !Array.isArray(row.petTypes) || !row.petTypes.every(v => ['perro','gato','otro'].includes(v))
        || !Array.isArray(row.lifeStages) || !row.lifeStages.every(v => ['cachorro','adulto','senior','todas'].includes(v))
        || !Array.isArray(row.sizes) || !row.sizes.every(v => ['pequeño','mediano','grande','todos'].includes(v))
        || !Array.isArray(row.needs) || !row.needs.every(v => typeof v === 'string')
        || !Array.isArray(row.attributes) || !row.attributes.every(a => a && typeof a.name === 'string' && typeof a.value === 'string')) {
        throw new Error('La tienda recibio datos de producto incompletos o invalidos.');
      }
      const product = p as ShopProduct;
      if (product.research != null && !isShopResearchRecord(product.research)
        || product.compatibilityEvidence !== undefined && (!product.compatibilityEvidence
          || !['species','stage','size'].every(key => typeof (product.compatibilityEvidence as Record<string, unknown>)[key] === 'boolean'))) {
        throw new Error('Fuentes de investigacion invalidas en el catalogo.');
      }
      const evidence = product.compatibilityEvidence;
      const research = product.research;
      const global = publicShopResearch({ research_record:product.research,
        researched_at:product.researchedAt, approval_status:product.approvalStatus, catalog_product_id:product.catalogProductId,
        compatibility_dimensions:product.verifiedDimensions });
      if (evidence && (evidence.species || evidence.stage || evidence.size) && !global.verifiedDimensions) throw new Error('Compatibilidad sin dimensiones verificadas.');
      if (product.approvalStatus && product.approvalStatus !== 'approved') throw new Error('El catalogo publico recibio un producto sin aprobar.');
      return { ...product, ...global,
        petTypes:global.verifiedDimensions?.species || research?.petTypes || product.petTypes,
        lifeStages:global.verifiedDimensions?.stage || research?.lifeStages || product.lifeStages,
        sizes:global.verifiedDimensions?.size || research?.sizes || product.sizes,
        link: 'affiliateAvailable' in payload && payload.affiliateAvailable === true ? validateAffiliateLink(product.link) : null };
    });
    return { products, warning: 'warning' in payload && typeof payload.warning === 'string' ? payload.warning : null };
}

async function fetchShopCompatibility(ids: string[]): Promise<Map<string, unknown>> {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.rpc('get_shop_compatibility', { p_products: ids });
  if (error || !Array.isArray(data) || !data.every((row: { product_id?: unknown; dimensions?: unknown }) =>
    typeof row?.product_id === 'string' && publicShopResearch({ compatibility_dimensions: row.dimensions }).verifiedDimensions)) {
    throw new Error('No se pudo verificar compatibilidad; requiere migracion 073.');
  }
  return new Map(data.map((row: { product_id: string; dimensions: unknown }) => [row.product_id, row.dimensions]));
}

export async function fetchAdminShopDimensions(productId: string): Promise<ShopDimensionRecord[]> {
  const { data, error } = await supabase.rpc('admin_get_shop_dimensions', { p_product: productId });
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'No se pudieron consultar dimensiones.');
  return data as ShopDimensionRecord[];
}

export async function saveAdminShopDimension(productId: string, dimension: ShopDimension, action: 'save'|'enable'|'disable', record?: ShopDimensionRecord): Promise<void> {
  const { error } = await supabase.rpc('admin_shop_dimension', {
    p_product: productId, p_dimension: dimension, p_action: action,
    p_values: record?.values_text ?? null, p_verification: record?.verification ?? null,
    p_source: record?.source ?? null, p_verified_at: record?.verified_at ?? null, p_sku: record?.sku ?? null,
  });
  if (error) throw new Error(error.message || 'No se pudo guardar la dimension.');
}

export async function fetchShopPriceHistory(productIds: string[]): Promise<ShopPriceHistory[]> {
    if (!productIds.length || productIds.length > 30 || !productIds.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
      throw new Error('Selecciona publicaciones incorporadas al catalogo para consultar su historial.');
    }
    const { data, error } = await supabase.rpc('get_shop_price_history', { p_products: productIds });
    if (error) throw new Error('Historial no disponible. Requiere activar la migracion 071; no se verificaron precios nuevos.');
    if (!Array.isArray(data)) throw new Error('Respuesta invalida de historial de precios.');
    return data.map((row: unknown) => {
      if (!row || typeof row !== 'object') throw new Error('Historial invalido.');
      const r = row as Record<string, unknown>;
      if (typeof r.productId !== 'string' || !['untracked','ok','error'].includes(String(r.status))
        || !Array.isArray(r.changes) || r.changes.length > 4
        || !['price','regularPrice','promotionalPrice','minimum','maximum'].every(key => r[key] === null || typeof r[key] === 'number' && Number.isFinite(r[key]) && r[key] > 0)
        || !['lastSuccessAt','lastAttemptAt'].every(key => r[key] === null || typeof r[key] === 'string' && Number.isFinite(Date.parse(r[key])))
        || r.currency !== null && (typeof r.currency !== 'string' || !/^[A-Z]{3}$/.test(r.currency))
        || r.error !== null && typeof r.error !== 'string'
        || !r.changes.every(c => c && typeof c.detectedAt === 'string' && Number.isFinite(Date.parse(c.detectedAt))
          && typeof c.previousPrice === 'number' && c.previousPrice > 0
          && typeof c.price === 'number' && c.price > 0
          && typeof c.difference === 'number' && Number.isFinite(c.difference)
          && typeof c.percent === 'number' && Number.isFinite(c.percent) && ['up','down'].includes(c.direction))) {
        throw new Error('Historial de precios incompleto o invalido.');
      }
      return row as ShopPriceHistory;
    });
}

export async function markShopProductViewed(productId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
    throw new Error('Selecciona una publicacion valida del catalogo.');
  }
  const { error } = await supabase.rpc('mark_shop_product_viewed', { p_product: productId });
  if (error) throw new Error('No se pudo priorizar la actualizacion del producto.');
}

export async function fetchAdminShopRadar(offset = 0): Promise<ShopRadarDashboard> {
  if (!Number.isInteger(offset) || offset<0) throw new Error('Pagina Radar invalida.');
  const { data, error } = await supabase.rpc('admin_list_shop_radar', { p_offset:offset });
  if (error) throw new Error(error.message || 'Radar no disponible. Requiere migracion 072 y acceso administrativo.');
  if (!data || !Array.isArray(data.candidates) || !Array.isArray(data.runs)
    || !data.candidates.every((row: { id?: unknown; events?: unknown; research_record?: unknown }) =>
      typeof row.id === 'string' && Array.isArray(row.events) && row.research_record && typeof row.research_record === 'object')) {
    throw new Error('Respuesta invalida del Radar.');
  }
  return data as ShopRadarDashboard;
}
export async function reviewAdminShopRadar(id: string, action: 'approve'|'publish'|'reject'|'postpone'|'revise'|'retry', reason: string, record?: ShopResearchRecord, until?: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error('Candidato Radar invalido.');
  }
  if (reason.trim().length < 3) throw new Error('Indica un motivo de al menos tres caracteres.');
  if (record && !isShopResearchRecord(record)) throw new Error('La ficha requiere atributos y fuentes validos.');
  const { error } = await supabase.rpc('admin_review_shop_radar_safe', {
    p_id:id, p_action:action, p_reason:reason.trim(), p_record:record || null, p_until:until || null,
  });
  if (error) throw new Error(error.message || 'No se pudo guardar la decision del Radar.');
}

interface WeightInsightRequest {
  petId: string;
  previousWeightKg: number;
  currentWeightKg: number;
  daysBetween: number;
}

export interface WeightInsightResponse {
  answer: string;
  suggestedProduct?: {
    title: string;
    thumbnail: string | null;
    price: number | null;
    link: string | null;
  } | null;
  recommendVetVisit?: boolean;
}

// Aviso proactivo automatico de IA al registrar un nuevo peso (compara contra el registro
// anterior). No consume el cupo de consultas IA del usuario (el edge function lo maneja
// como un modo separado, sin tocar ai_pet_usage).
export async function requestPetWeightInsight(payload: WeightInsightRequest): Promise<WeightInsightResponse> {
  const { data, error } = await supabase.functions.invoke('pet-ai-chat', {
    body: {
      petId: payload.petId,
      question: 'Analisis automatico de registro de peso.',
      recentMessages: [],
      mode: 'weight_insight',
      previousWeightKg: payload.previousWeightKg,
      currentWeightKg: payload.currentWeightKg,
      daysBetween: payload.daysBetween,
    },
  });

  if (error) {
    throw new Error(error.message || 'No se pudo invocar el analisis de IA');
  }

  if (!data || typeof data.answer !== 'string') {
    throw new Error('Respuesta invalida del analisis de IA');
  }

  const response = data as WeightInsightResponse;
  const product = response.suggestedProduct;
  const link = product ? validateAffiliateLink(product.link) : null;
  return {
    ...response,
    suggestedProduct: product ? { ...product, link } : null,
  };
}

export async function sendFeedbackMessage(args: {
  userId?: string | null;
  name?: string;
  email: string;
  type: 'sugerencia' | 'reclamo' | 'otro';
  message: string;
  page?: string;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke('send-feedback', {
    body: args,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo enviar el mensaje.');
  }

  if (!data?.success) {
    throw new Error('No se pudo enviar el mensaje.');
  }
}

export async function fetchAiUsageSettings(): Promise<AiUsageSettings> {
  const { data, error } = await supabase.rpc('get_ai_usage_settings');

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      guestLimitPerPet: 3,
      freeLimitPerPet: 10,
      premiumLimitPerPet: 100,
    };
  }

  return {
    guestLimitPerPet: Number(row.guest_limit_per_pet ?? 3),
    freeLimitPerPet: Number(row.free_limit_per_pet ?? 10),
    premiumLimitPerPet: Number(row.premium_limit_per_pet ?? 100),
  };
}

export async function fetchUserPetAiUsage(): Promise<PetAiUsageRow[]> {
  const { data, error } = await supabase.rpc('get_user_pet_ai_usage');

  if (error) {
    throw error;
  }

  return (data || []).map((row: any) => ({
    petId: row.pet_id,
    usageCount: Number(row.usage_count || 0),
  }));
}

export async function fetchAdminAiUsageSettings(): Promise<AiUsageSettings> {
  const { data, error } = await supabase.rpc('admin_get_ai_usage_settings');

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('No se encontro configuracion de limites IA');
  }

  return {
    guestLimitPerPet: Number(row.guest_limit_per_pet),
    freeLimitPerPet: Number(row.free_limit_per_pet),
    premiumLimitPerPet: Number(row.premium_limit_per_pet),
  };
}

export async function updateAdminAiUsageSettings(settings: AiUsageSettings): Promise<void> {
  const { error } = await supabase.rpc('admin_update_ai_usage_settings', {
    p_guest_limit: settings.guestLimitPerPet,
    p_free_limit: settings.freeLimitPerPet,
    p_premium_limit: settings.premiumLimitPerPet,
  });

  if (error) {
    throw error;
  }
}

const DEFAULT_BILLING_PRICING: BillingPricingSettings = {
  premiumMonthlyAutoArs: 9900,
  premiumMonthlyAutoUsd: 9.9,
  premiumAnnualAutoArs: 99900,
  premiumAnnualAutoUsd: 99.9,
  premiumMonthlyManualArs: 9900,
  premiumMonthlyManualUsd: 9.9,
  veterinaryPremiumMonthlyArs: 24900,
  veterinaryPremiumAnnualArs: 239000,
  placePremiumMonthlyArs: 9900,
  placePremiumAnnualArs: 95000,
};

export async function fetchBillingPricingSettings(): Promise<BillingPricingSettings> {
  const { data, error } = await supabase.rpc('get_billing_pricing_settings');

  if (error) {
    console.error('No se pudo cargar pricing de planes:', error);
    return { ...DEFAULT_BILLING_PRICING };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return { ...DEFAULT_BILLING_PRICING };
  }

  return {
    premiumMonthlyAutoArs: Number(row.premium_monthly_auto_ars ?? DEFAULT_BILLING_PRICING.premiumMonthlyAutoArs),
    premiumMonthlyAutoUsd: Number(row.premium_monthly_auto_usd ?? DEFAULT_BILLING_PRICING.premiumMonthlyAutoUsd),
    premiumAnnualAutoArs: Number(row.premium_annual_auto_ars ?? DEFAULT_BILLING_PRICING.premiumAnnualAutoArs),
    premiumAnnualAutoUsd: Number(row.premium_annual_auto_usd ?? DEFAULT_BILLING_PRICING.premiumAnnualAutoUsd),
    premiumMonthlyManualArs: Number(row.premium_monthly_manual_ars ?? DEFAULT_BILLING_PRICING.premiumMonthlyManualArs),
    premiumMonthlyManualUsd: Number(row.premium_monthly_manual_usd ?? DEFAULT_BILLING_PRICING.premiumMonthlyManualUsd),
    veterinaryPremiumMonthlyArs: Number(
      row.veterinary_premium_monthly_ars ?? DEFAULT_BILLING_PRICING.veterinaryPremiumMonthlyArs,
    ),
    veterinaryPremiumAnnualArs: Number(
      row.veterinary_premium_annual_ars ?? DEFAULT_BILLING_PRICING.veterinaryPremiumAnnualArs,
    ),
    placePremiumMonthlyArs: Number(
      row.place_premium_monthly_ars ?? DEFAULT_BILLING_PRICING.placePremiumMonthlyArs,
    ),
    placePremiumAnnualArs: Number(
      row.place_premium_annual_ars ?? DEFAULT_BILLING_PRICING.placePremiumAnnualArs,
    ),
  };
}

export async function fetchAdminBillingPricingSettings(): Promise<BillingPricingSettings> {
  const { data, error } = await supabase.rpc('admin_get_billing_pricing_settings');

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('No se encontro configuracion de precios de planes.');
  }

  return {
    premiumMonthlyAutoArs: Number(row.premium_monthly_auto_ars),
    premiumMonthlyAutoUsd: Number(row.premium_monthly_auto_usd),
    premiumAnnualAutoArs: Number(row.premium_annual_auto_ars),
    premiumAnnualAutoUsd: Number(row.premium_annual_auto_usd),
    premiumMonthlyManualArs: Number(row.premium_monthly_manual_ars),
    premiumMonthlyManualUsd: Number(row.premium_monthly_manual_usd),
    veterinaryPremiumMonthlyArs: Number(
      row.veterinary_premium_monthly_ars ?? DEFAULT_BILLING_PRICING.veterinaryPremiumMonthlyArs,
    ),
    veterinaryPremiumAnnualArs: Number(
      row.veterinary_premium_annual_ars ?? DEFAULT_BILLING_PRICING.veterinaryPremiumAnnualArs,
    ),
    placePremiumMonthlyArs: Number(
      row.place_premium_monthly_ars ?? DEFAULT_BILLING_PRICING.placePremiumMonthlyArs,
    ),
    placePremiumAnnualArs: Number(
      row.place_premium_annual_ars ?? DEFAULT_BILLING_PRICING.placePremiumAnnualArs,
    ),
  };
}

export async function updateAdminBillingPricingSettings(settings: BillingPricingSettings): Promise<void> {
  const { error } = await supabase.rpc('admin_update_billing_pricing_settings', {
    p_premium_monthly_auto_ars: settings.premiumMonthlyAutoArs,
    p_premium_monthly_auto_usd: settings.premiumMonthlyAutoUsd,
    p_premium_annual_auto_ars: settings.premiumAnnualAutoArs,
    p_premium_annual_auto_usd: settings.premiumAnnualAutoUsd,
    p_premium_monthly_manual_ars: settings.premiumMonthlyManualArs,
    p_premium_monthly_manual_usd: settings.premiumMonthlyManualUsd,
    p_veterinary_premium_monthly_ars: settings.veterinaryPremiumMonthlyArs,
    p_veterinary_premium_annual_ars: settings.veterinaryPremiumAnnualArs,
    p_place_premium_monthly_ars: settings.placePremiumMonthlyArs,
    p_place_premium_annual_ars: settings.placePremiumAnnualArs,
  });

  if (error) {
    throw error;
  }
}

export async function fetchAdminAiDashboardMetrics(): Promise<AdminAiDashboardMetrics> {
  const { data, error } = await supabase.rpc('admin_get_ai_dashboard_metrics');

  if (error) {
    throw error;
  }

  const metrics = data || {};
  return {
    consultasHoy: Number(metrics.consultasHoy || 0),
    consultas7d: Number(metrics.consultas7d || 0),
    tokens7d: Number(metrics.tokens7d || 0),
    percentLimitesAgotados: Number(metrics.percentLimitesAgotados || 0),
    topMascotas: Array.isArray(metrics.topMascotas)
      ? metrics.topMascotas.map((item: any) => ({
          petName: String(item.petName || 'Mascota'),
          count: Number(item.count || 0),
        }))
      : [],
  };
}

export async function fetchAdminAiQueryAudit(limit = 20): Promise<AdminAiAuditEntry[]> {
  const { data, error } = await supabase.rpc('admin_list_ai_query_audit', {
    p_limit: limit,
  });

  if (error) {
    throw error;
  }

  return (data || []).map((row: any) => ({
    createdAt: row.created_at,
    userEmail: row.user_email,
    petName: row.pet_name,
    tier: row.tier,
    model: row.model || undefined,
    estimatedTotalTokens: Number(row.estimated_total_tokens || 0),
    questionChars: Number(row.question_chars || 0),
    answerChars: Number(row.answer_chars || 0),
  }));
}

async function getAuthTokenOrThrow(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message || 'No se pudo validar la sesion actual.');
  }

  const token = session?.access_token;
  if (!token) {
    throw new Error('Debes iniciar sesion para continuar con la suscripcion.');
  }

  return token;
}

async function postMercadoPagoEndpoint<TResponse>(path: string, payload: Record<string, unknown>): Promise<TResponse> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : '';
    throw new Error(detail || 'No se pudo iniciar el checkout de Mercado Pago.');
  }

  return body as TResponse;
}

export async function createMercadoPagoRecurringSubscription(
  planCode: MercadoPagoPlanCode,
  context?: CheckoutContext,
): Promise<MercadoPagoInitPointResponse> {
  return postMercadoPagoEndpoint<MercadoPagoInitPointResponse>('/api/mercadopago/create-subscription', {
    planCode,
    countryCode: context?.countryCode,
    discountCode: context?.discountCode,
  });
}

export async function createMercadoPagoOneTimeMonthlyPayment(context?: CheckoutContext): Promise<MercadoPagoInitPointResponse> {
  return postMercadoPagoEndpoint<MercadoPagoInitPointResponse>('/api/mercadopago/create-checkout', {
    planCode: 'monthly_manual',
    countryCode: context?.countryCode,
    discountCode: context?.discountCode,
  });
}

// Valida un codigo de descuento contra el catalogo de discount_codes (activo, no
// vencido, con cupo disponible). Devuelve null si el codigo no es valido/no existe,
// nunca lanza por codigo invalido (solo por error real de red/RPC).
export async function validateDiscountCode(code: string): Promise<DiscountCodeValidation | null> {
  const trimmed = code.trim();
  if (!trimmed) {
    return null;
  }

  const { data, error } = await supabase.rpc('validate_discount_code', { p_code: trimmed });

  if (error) {
    throw new Error(error.message || 'No se pudo validar el codigo de descuento.');
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return null;
  }

  return {
    code: row.code,
    percentOff: Number(row.percent_off),
  };
}

export async function fetchAdminDiscountCodes(): Promise<DiscountCode[]> {
  const { data, error } = await supabase.rpc('admin_list_discount_codes');

  if (error) {
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    code: row.code,
    percentOff: Number(row.percent_off),
    active: Boolean(row.active),
    maxUses: row.max_uses === null || row.max_uses === undefined ? null : Number(row.max_uses),
    usedCount: Number(row.used_count || 0),
    expiresAt: row.expires_at || null,
    notes: row.notes || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function saveAdminDiscountCode(input: {
  id?: string | null;
  code: string;
  percentOff: number;
  active: boolean;
  maxUses?: number | null;
  expiresAt?: string | null;
  notes?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_upsert_discount_code', {
    p_id: input.id ?? null,
    p_code: input.code,
    p_percent_off: input.percentOff,
    p_active: input.active,
    p_max_uses: input.maxUses ?? null,
    p_expires_at: input.expiresAt ?? null,
    p_notes: input.notes ?? null,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo guardar el codigo de descuento.');
  }

  return data as string;
}

export async function deleteAdminDiscountCode(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_discount_code', { p_id: id });

  if (error) {
    throw new Error(error.message || 'No se pudo eliminar el codigo de descuento.');
  }
}

// ── Publicaciones en redes sociales (Admin > Publicaciones) ────────────────

async function infographicAdminRequest(action: string, input: object): Promise<Record<string, unknown>> {
  const token = await getAuthTokenOrThrow();
  const response = await fetch('/api/admin/infographic-catalog', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, input }),
  });
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Respuesta del catalogo invalida.');
  const result = body as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'No se pudo consultar el catalogo.');
  return result;
}

export async function fetchBlogInfographics(blogPostId: string): Promise<BlogInfographicCandidate[]> {
  const result = await infographicAdminRequest('list-blog', { blogPostId });
  if (!Array.isArray(result.infographics)) throw new Error('Listado de infografías inválido.');
  return result.infographics.map((row: unknown) => {
    if (!row || typeof row !== 'object') throw new Error('Infografía inválida.');
    const item = row as Record<string, unknown>;
    if (typeof item.infographic_id !== 'string' || typeof item.version !== 'string' || typeof item.name !== 'string') {
      throw new Error('Infografía incompleta.');
    }
    return { id: item.infographic_id, version: item.version, name: item.name };
  });
}

export async function previewBlogInfographic(input: { blogPostId: string; id: string; version: string }): Promise<string> {
  const result = await infographicAdminRequest('preview-blog', input);
  if (typeof result.image !== 'string' || !result.image) throw new Error('Vista previa inválida.');
  return `data:image/png;base64,${result.image}`;
}

export async function previewAssociatedBlogInfographic(
  input: { blogPostId: string; format: InfographicPreviewFormat },
): Promise<AssociatedInfographicPreview> {
  const result = await infographicAdminRequest('preview-associated', input);
  if (result.associated === false) return { associated: false };
  const available = result.available as Record<string, unknown> | undefined;
  if (result.associated !== true || typeof result.id !== 'string' || typeof result.version !== 'string'
    || typeof result.name !== 'string' || typeof result.approval !== 'string'
    || (result.format !== 'horizontal' && result.format !== 'vertical')
    || !available || typeof available.horizontal !== 'boolean' || typeof available.vertical !== 'boolean'
    || (result.image !== null && typeof result.image !== 'string')) {
    throw new Error('Vista previa de la infografía inválida.');
  }
  return {
    associated: true, id: result.id, version: result.version, name: result.name, approval: result.approval,
    format: result.format, available: { horizontal: available.horizontal, vertical: available.vertical },
    image: result.image ? `data:image/png;base64,${result.image}` : null,
    width: typeof result.width === 'number' ? result.width : null,
    height: typeof result.height === 'number' ? result.height : null,
  };
}

export async function fetchInfographicProduction(blogPostId: string): Promise<InfographicProductionState> {
  const result = await infographicAdminRequest('production-state', { blogPostId });
  if (!Array.isArray(result.scenes) || !Array.isArray(result.compositions) || typeof result.needsPlan !== 'boolean' || typeof result.canCompose !== 'boolean') {
    throw new Error('Estado de producción inválido.');
  }
  return result as unknown as InfographicProductionState;
}

export async function prepareInfographicPlan(blogPostId: string): Promise<void> {
  await infographicAdminRequest('production-prepare-plan', { blogPostId });
}

export async function generateInfographicScene(input: {
  blogPostId: string; sceneKey: string; format: InfographicPreviewFormat; regenerate?: boolean;
}): Promise<void> {
  await infographicAdminRequest('production-generate-scene', { ...input, confirmCredits: true });
}

export async function previewInfographicScene(input: { blogPostId: string; id: string; version: string }): Promise<InfographicProductionImage> {
  const result = await infographicAdminRequest('production-preview-scene', input);
  if (typeof result.image !== 'string' || !result.image) throw new Error('Vista previa inválida.');
  return { image: `data:${typeof result.mime === 'string' ? result.mime : 'image/webp'};base64,${result.image}`,
    width: typeof result.width === 'number' ? result.width : null, height: typeof result.height === 'number' ? result.height : null };
}

export async function reviewInfographicScene(input: {
  blogPostId: string; id: string; version: string; kind: 'visual' | 'license';
  state: 'approved' | 'adjustments' | 'rejected' | 'verified'; note?: string; declaration?: boolean;
}): Promise<void> {
  await infographicAdminRequest('production-review-scene', input);
}

export async function composeInfographic(blogPostId: string): Promise<{ id: string; version: string }> {
  const result = await infographicAdminRequest('production-compose', { blogPostId });
  if (typeof result.id !== 'string' || typeof result.version !== 'string') throw new Error('Composición inválida.');
  return { id: result.id, version: result.version };
}

export async function previewInfographicComposition(input: {
  blogPostId: string; id: string; version: string; format: InfographicPreviewFormat;
}): Promise<InfographicProductionImage> {
  const result = await infographicAdminRequest('production-preview-composition', input);
  if (typeof result.image !== 'string' || !result.image) throw new Error('Vista previa inválida.');
  return { image: `data:${typeof result.mime === 'string' ? result.mime : 'image/webp'};base64,${result.image}`,
    width: typeof result.width === 'number' ? result.width : null, height: typeof result.height === 'number' ? result.height : null,
    approval: typeof result.approval === 'string' ? result.approval : undefined };
}

export async function reviewInfographicComposition(input: {
  id: string; version: string; state: 'approved' | 'rejected'; evidence: string; artDirectionChecks?: Record<string, boolean>;
}): Promise<void> {
  await infographicAdminRequest('review', input);
}

export async function attachBlogInfographic(input: { blogPostId: string; id: string; version: string }): Promise<void> {
  await infographicAdminRequest('attach-blog', { ...input, confirmEditorialReview: true });
}

export async function publishBlogInfographic(input: { blogPostId: string; id: string; version: string }): Promise<void> {
  await infographicAdminRequest('publish-blog', input);
}

export async function fetchPublishedInfographics(): Promise<PublishedInfographic[]> {
  const result = await infographicAdminRequest('list-published', {});
  if (!Array.isArray(result.infographics)) throw new Error('Listado de infografias invalido.');
  return result.infographics.map((row: unknown) => {
    if (!row || typeof row !== 'object') throw new Error('Infografia invalida.');
    const item = row as Record<string, unknown>;
    if (typeof item.infographic_id !== 'string' || typeof item.version !== 'string'
      || typeof item.name !== 'string' || typeof item.blog_post_id !== 'string' || typeof item.blog_title !== 'string') {
      throw new Error('Infografia incompleta.');
    }
    return { id: item.infographic_id, version: item.version, name: item.name, blogPostId: item.blog_post_id, blogTitle: item.blog_title };
  });
}

export async function scheduleInfographicSocial(input: InfographicSocialRequest): Promise<string> {
  const result = await infographicAdminRequest('schedule-social', input);
  if (typeof result.postId !== 'string' || !result.postId) throw new Error('Respuesta de publicacion invalida.');
  return result.postId;
}

export async function fetchAdminSocialPosts(): Promise<SocialPost[]> {
  const { data, error } = await supabase.rpc('admin_list_social_posts');

  if (error) {
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    mediaUrl: row.media_url,
    mediaType: row.media_type,
    caption: row.caption || null,
    scheduledAt: row.scheduled_at || null,
    status: row.status,
    source: row.source || null,
    sourceRefId: row.source_ref_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    targets: (row.targets || []).map((t: any) => ({
      platform: t.platform,
      status: t.status,
      externalPostId: t.externalPostId || null,
      error: t.error || null,
      publishedAt: t.publishedAt || null,
    })),
  }));
}

export async function createAdminSocialPost(input: {
  mediaUrl: string;
  mediaType: SocialPostMediaType;
  caption?: string | null;
  scheduledAt: string;
  platforms: SocialPostPlatform[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_social_post', {
    p_media_url: input.mediaUrl,
    p_media_type: input.mediaType,
    p_caption: input.caption ?? null,
    p_scheduled_at: input.scheduledAt,
    p_platforms: input.platforms,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo crear la publicacion.');
  }

  return data as string;
}

export async function updateAdminSocialPost(input: {
  id: string;
  caption?: string | null;
  scheduledAt: string;
  platforms: SocialPostPlatform[];
}): Promise<void> {
  const { error } = await supabase.rpc('admin_update_social_post', {
    p_id: input.id,
    p_caption: input.caption ?? null,
    p_scheduled_at: input.scheduledAt,
    p_platforms: input.platforms,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo actualizar la publicacion.');
  }
}

export async function cancelAdminSocialPost(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_cancel_social_post', { p_id: id });

  if (error) {
    throw new Error(error.message || 'No se pudo cancelar la publicacion.');
  }
}

export async function deleteAdminSocialPost(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_social_post', { p_id: id });

  if (error) {
    throw new Error(error.message || 'No se pudo eliminar la publicacion.');
  }
}

export async function uploadAdminSocialMedia(args: {
  file: File;
}): Promise<{ mediaUrl: string; mediaType: SocialPostMediaType }> {
  const formData = new FormData();
  formData.append('file', args.file);

  const { data, error } = await supabase.functions.invoke('admin-upload-social-media', {
    body: formData,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo subir el archivo.');
  }

  const payload = (data || {}) as { mediaUrl?: string; mediaType?: SocialPostMediaType };
  if (!payload.mediaUrl || !payload.mediaType) {
    throw new Error('Respuesta invalida al subir el archivo.');
  }

  return { mediaUrl: payload.mediaUrl, mediaType: payload.mediaType };
}

// Dispara la generacion "a demanda" (guion-gancho + voz en off + subtitulos +
// banner/logo + zoom Ken Burns) del reel de una guia puntual, via el endpoint
// serverless (necesita ffmpeg/sharp, no puede ser una Edge Function de
// Supabase). El backend valida que quien llama sea admin (tabla admin_users).
export async function generateGuideSocialReel(slug: string): Promise<{ socialPostId: string; hasAudio: boolean }> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch('/api/admin/generate-guide-reel', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ slug }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : '';
    throw new Error(detail || 'No se pudo generar el reel de la guia.');
  }

  return { socialPostId: body.socialPostId, hasAudio: Boolean(body.hasAudio) };
}

// Igual que el reel de una guia, pero para un articulo publicado del blog, con su portada o su infografia a eleccion.
export async function generateBlogSocialReel(input: {
  postId: string;
  image: 'cover' | 'infographic';
}): Promise<{ socialPostId: string; hasAudio: boolean }> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch('/api/admin/generate-guide-reel', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ type: 'blog', postId: input.postId, image: input.image }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : '';
    throw new Error(detail || 'No se pudo generar el reel del artículo.');
  }

  return { socialPostId: body.socialPostId, hasAudio: Boolean(body.hasAudio) };
}

// Regenera la imagen (IA) de un post de blog ya creado, por si quedo con la
// especie equivocada o el admin quiere ajustarla antes de programar la
// publicacion (ver AdminPublicacionesSection). Borra y recrea el borrador en
// social_posts, por eso devuelve el id NUEVO de ese borrador.
export async function regenerateBlogPostImage(input: {
  postId: string;
  species: 'perro' | 'gato';
  extraInstructions?: string;
}): Promise<{ imageUrl: string; socialPostId: string | null }> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch('/api/admin/regenerate-blog-post-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      postId: input.postId,
      species: input.species,
      extraInstructions: input.extraInstructions?.trim() || undefined,
    }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : '';
    throw new Error(detail || 'No se pudo regenerar la imagen.');
  }

  return { imageUrl: body.imageUrl, socialPostId: body.socialPostId || null };
}

// Genera bajo demanda el video Ken Burns (con voz+subtitulos si se puede)
// para un borrador puntual de social_posts, sin esperar a la proxima corrida
// del cron programado.
export async function generateSocialPostVideo(
  socialPostId: string,
): Promise<{ upgraded: boolean; mediaUrl?: string; hasAudio?: boolean; reason?: string }> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch('/api/admin/generate-post-video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ postId: socialPostId }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : '';
    throw new Error(detail || 'No se pudo generar el video.');
  }

  return body;
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const { data, error } = await supabase.rpc('admin_list_user_access');

  if (error) {
    console.error('Error fetching admin users:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name || undefined,
    access: row.access as UserAccessLevel,
    subscriptionPlan: row.subscription_plan as SubscriptionPlan,
    subscriptionActive: Boolean(row.subscription_active),
    createdAt: row.created_at,
    petsCount: Number(row.pets_count) || 0,
  }));
}

export async function updateAdminUserAccess(userId: string, access: UserAccessLevel): Promise<boolean> {
  const { error } = await supabase.rpc('admin_set_user_access', {
    p_user_id: userId,
    p_access: access,
  });

  if (error) {
    console.error('Error updating admin user access:', error);
    throw error;
  }

  return true;
}

// ── Buzon de correos entrantes (Admin) ────────────────────────────────────────

export async function fetchAdminInboundEmails(): Promise<InboundEmailRow[]> {
  const { data, error } = await supabase.rpc('admin_list_inbound_emails');

  if (error) {
    console.error('Error fetching inbound emails:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    messageId: row.message_id || undefined,
    fromAddress: row.from_address,
    toAddresses: row.to_addresses || [],
    subject: row.subject || undefined,
    htmlBody: row.html_body || undefined,
    textBody: row.text_body || undefined,
    receivedAt: row.received_at,
    isRead: Boolean(row.is_read),
    repliedAt: row.replied_at || undefined,
    hasAttachments: Boolean(row.has_attachments),
    attachmentCount: Number(row.attachment_count) || 0,
  }));
}

export async function fetchAdminInboundEmailReplies(inboundEmailId: string): Promise<InboundEmailReply[]> {
  const { data, error } = await supabase.rpc('admin_list_inbound_email_replies', {
    p_inbound_email_id: inboundEmailId,
  });

  if (error) {
    console.error('Error fetching inbound email replies:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
  }));
}

export async function markAdminInboundEmailRead(inboundEmailId: string): Promise<boolean> {
  const { error } = await supabase.rpc('admin_mark_inbound_email_read', {
    p_inbound_email_id: inboundEmailId,
  });

  if (error) {
    console.error('Error marking inbound email as read:', error);
    throw error;
  }

  return true;
}

export async function sendAdminInboundEmailReply(inboundEmailId: string, body: string): Promise<boolean> {
  const { error } = await supabase.functions.invoke('admin-reply-inbound-email', {
    body: { inboundEmailId, body },
  });

  if (error) {
    console.error('Error sending inbound email reply:', error);
    throw error;
  }

  return true;
}

// ── Chapitas (Admin) ───────────────────────────────────────────────────────

export async function fetchAdminPetTagRequests(): Promise<AdminPetTagRequestRow[]> {
  const { data, error } = await supabase.rpc('admin_list_pet_tag_requests');

  if (error) {
    console.error('Error fetching admin pet tag requests:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    petId: row.pet_id,
    petName: row.pet_name,
    petPublicCode: row.pet_public_code,
    userId: row.user_id,
    userEmail: row.user_email,
    userFullName: row.user_full_name || undefined,
    userWhatsappPhone: row.user_whatsapp_phone || undefined,
    status: row.status,
    shippingAddress: row.shipping_address || undefined,
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function updateAdminPetTagRequest(
  requestId: string,
  status: PetTagRequestStatus,
  notes?: string,
): Promise<boolean> {
  const { error } = await supabase.rpc('admin_update_pet_tag_request', {
    p_id: requestId,
    p_status: status,
    p_notes: notes ?? null,
  });

  if (error) {
    console.error('Error updating admin pet tag request:', error);
    throw error;
  }

  return true;
}

// ── Chapitas: lotes de codigos QR pre-generados (Admin) ────────────────────

export async function adminCreatePetTagCodesBatch(quantity: number): Promise<{ batchId: string; codes: string[] }> {
  const { data, error } = await supabase.rpc('admin_create_pet_tag_codes_batch', { p_quantity: quantity });

  if (error) {
    console.error('Error creating pet tag codes batch:', error);
    throw error;
  }

  const rows = data || [];
  return {
    batchId: rows[0]?.batch_id ?? '',
    codes: rows.map((row: any) => row.code),
  };
}

export async function fetchAdminPetTagCodeBatches(): Promise<AdminPetTagCodeBatchRow[]> {
  const { data, error } = await supabase.rpc('admin_list_pet_tag_code_batches');

  if (error) {
    console.error('Error fetching admin pet tag code batches:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    quantity: row.quantity,
    createdAt: row.created_at,
    downloadedZipAt: row.downloaded_zip_at || undefined,
    downloadedPdfAt: row.downloaded_pdf_at || undefined,
    linkedCount: row.linked_count,
    orphanCount: row.orphan_count,
  }));
}

export async function fetchPetTagCodeBatchCodes(batchId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('admin_get_pet_tag_code_batch_codes', { p_batch_id: batchId });

  if (error) {
    console.error('Error fetching pet tag code batch codes:', error);
    throw error;
  }

  return (data || []).map((row: any) => (typeof row === 'string' ? row : row.admin_get_pet_tag_code_batch_codes));
}

export async function markPetTagCodeBatchDownloaded(batchId: string, format: 'zip' | 'pdf'): Promise<void> {
  const { error } = await supabase.rpc('admin_mark_pet_tag_code_batch_downloaded', { p_batch_id: batchId, p_format: format });

  if (error) {
    console.error('Error marking pet tag code batch as downloaded:', error);
    throw error;
  }
}

export async function fetchAdminPetTagCodes(status?: PetTagCodeStatus): Promise<AdminPetTagCodeRow[]> {
  const { data, error } = await supabase.rpc('admin_list_pet_tag_codes', { p_status: status ?? null });

  if (error) {
    console.error('Error fetching admin pet tag codes:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    code: row.code,
    status: row.status,
    petId: row.pet_id || undefined,
    petName: row.pet_name || undefined,
    petPublicCode: row.pet_public_code || undefined,
    userEmail: row.user_email || undefined,
    userFullName: row.user_full_name || undefined,
    createdAt: row.created_at,
    linkedAt: row.linked_at || undefined,
  }));
}

// ── Blog "Tips del día" (contenido publico, generado por el cron de IA) ────

function mapBlogPostRow(row: any): BlogPost {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    content: row.content,
    imageUrl: row.image_url || undefined,
    sourceName: row.source_name || undefined,
    estimatedReadingTime: row.estimated_reading_time,
    createdAt: row.created_at,
    status: row.status === 'published' ? 'published' : 'draft',
    relatedGuideSlug: row.related_guide_slug || undefined,
    relatedBlogSlug: row.related_blog_slug || undefined,
    relatedProductId: row.related_product_id || undefined,
    metaDescription: row.meta_description || undefined,
    editorialMetadata: row.editorial_metadata || undefined,
  };
}

export async function fetchBlogPosts(limit = 20, offset = 0): Promise<BlogPost[]> {
  const { data, error } = await supabase.rpc('list_blog_posts', { p_limit: limit, p_offset: offset });

  if (error) {
    console.error('Error fetching blog posts:', error);
    throw error;
  }

  return (data || []).map(mapBlogPostRow).filter((post: BlogPost) => isBlogPostPubliclyAvailable(post.slug));
}

export async function fetchBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  if (!isBlogPostPubliclyAvailable(slug)) return null;

  const { data, error } = await supabase.rpc('get_blog_post_by_slug', { p_slug: slug });

  if (error) {
    console.error('Error fetching blog post by slug:', error);
    throw error;
  }

  if (!data) {
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  // get_blog_post_by_slug() devuelve public.blog_posts (una sola fila, no
  // SETOF). Cuando el slug no matchea ningun post publicado, Postgres/PostgREST
  // serializa esto como un objeto con TODOS los campos en null (no como JSON
  // null), por eso no alcanza con `row ? ... : null`: hay que chequear que la
  // fila tenga un id real para saber si el post existe de verdad.
  if (!row || row.id == null) {
    return null;
  }
  return mapBlogPostRow(row);
}

// Admin: ve todos los posts (draft y published) para revisarlos antes de publicar.
export async function fetchAdminBlogPosts(): Promise<BlogPost[]> {
  const { data, error } = await supabase.rpc('admin_list_blog_posts');

  if (error) {
    console.error('Error fetching admin blog posts:', error);
    throw error;
  }

  return (data || []).map(mapBlogPostRow);
}

export async function fetchAdminBlogGenerationRuns(): Promise<BlogGenerationRun[]> {
  const { data, error } = await supabase.rpc('admin_list_blog_generation_runs');
  if (error) throw error;
  return (data || []).map((row: any) => ({ id: row.id, stage: row.stage, createdAt: row.created_at, error: row.error || undefined, payload: row.payload || {},
    species: row.species || undefined, topicId: row.topic_id || undefined, selection: row.selection && Object.keys(row.selection).length > 0 ? row.selection : undefined }));
}

export async function fetchAdminBlogGenerationRunDetail(runId: string): Promise<BlogGenerationRunDetail> {
  const { data, error } = await supabase.rpc('admin_blog_generation_run_detail', { p_run_id: runId });
  if (error) throw error;
  return {
    postId: data?.post_id || undefined,
    completedAt: data?.run?.completed_at || undefined,
    attempts: (data?.attempts || []).map((row: any) => ({ id: row.id, at: row.at, sourceId: row.source_id, url: row.url, title: row.title || undefined, species: row.species || undefined,
      category: row.category || undefined, outcome: row.outcome, reasonCode: row.reason_code || undefined, httpStatus: row.http_status || undefined,
      detail: row.detail || undefined, verificationCounted: Boolean(row.verification_counted) })),
  };
}

export async function fetchAdminBlogCandidatePool(): Promise<BlogCandidatePoolRow[]> {
  const { data, error } = await supabase.rpc('admin_blog_candidate_pool_summary');
  if (error) throw error;
  return (data || []).map((row: any) => ({ sourceId: row.source_id, species: row.species, total: row.total, eligible: row.eligible, used: row.used, discarded: row.discarded }));
}

export async function updateAdminBlogPost(input: {
  id: string;
  title: string;
  content: string;
  status: 'draft' | 'published';
  relatedGuideSlug?: string | null;
  relatedBlogSlug?: string | null;
  relatedProductId?: string | null;
  metaDescription?: string | null;
}): Promise<BlogPost> {
  const { data, error } = await supabase.rpc('admin_update_blog_post', {
    p_id: input.id,
    p_title: input.title,
    p_content: input.content,
    p_status: input.status,
    p_related_guide_slug: input.relatedGuideSlug || null,
    p_related_blog_slug: input.relatedBlogSlug || null,
    p_related_product_id: input.relatedProductId || null,
    p_meta_description: input.metaDescription || null,
    // El panel admin siempre conoce el valor vigente a conservar/aplicar (ver
    // AdminBlogSection.tsx), asi que siempre pide actualizar este campo; el
    // default false de la RPC es la red de seguridad para otros callers que
    // no conozcan este parametro.
    p_update_meta_description: true,
  });

  if (error) {
    console.error('Error updating admin blog post:', error);
    throw error;
  }

  return mapBlogPostRow(data);
}

export async function deleteAdminBlogPost(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_blog_post', { p_id: id });

  if (error) {
    console.error('Error deleting admin blog post:', error);
    throw error;
  }
}

// ── Chapitas: vincular/desvincular codigo <-> mascota (usuario final) ──────

export async function linkPetTagCode(code: string, petId: string): Promise<void> {
  const { error } = await supabase.rpc('link_pet_tag_code', { p_code: code, p_pet_id: petId });
  if (error) {
    throw new Error(error.message || 'No se pudo vincular el codigo de chapita.');
  }
}

export async function unlinkPetTagCode(petId: string): Promise<void> {
  const { error } = await supabase.rpc('unlink_pet_tag_code', { p_pet_id: petId });
  if (error) {
    throw new Error(error.message || 'No se pudo desvincular el codigo de chapita.');
  }
}

export async function fetchLinkedPetTagCode(petId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_pet_tag_code', { p_pet_id: petId });
  if (error) {
    console.error('Error fetching linked pet tag code:', error);
    return null;
  }
  return data || null;
}

// ── Campañas de novedades por email (Admin) ───────────────────────────────────

function mapNewsCampaignRow(row: any): NewsCampaign {
  return {
    id: row.id,
    subject: row.subject,
    bodyText: row.body_text,
    imageUrl: row.image_url || null,
    buttonText: row.button_text || null,
    buttonUrl: row.button_url || null,
    scheduledAt: row.scheduled_at,
    status: row.status,
    createdAt: row.created_at,
    sentAt: row.sent_at || null,
    usersNotified: Number(row.users_notified) || 0,
    errorMessage: row.error_message || null,
  };
}

export async function fetchAdminNewsCampaigns(): Promise<NewsCampaign[]> {
  const { data, error } = await supabase
    .from('news_campaigns')
    .select('*')
    .order('scheduled_at', { ascending: false });

  if (error) {
    console.error('Error fetching news campaigns:', error);
    throw error;
  }

  return (data || []).map(mapNewsCampaignRow);
}

export async function createAdminNewsCampaign(payload: {
  subject: string;
  bodyText: string;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
  scheduledAt: string;
  createdBy: string;
}): Promise<void> {
  const { error } = await supabase.from('news_campaigns').insert({
    subject: payload.subject,
    body_text: payload.bodyText,
    image_url: payload.imageUrl,
    button_text: payload.buttonText,
    button_url: payload.buttonUrl,
    scheduled_at: payload.scheduledAt,
    created_by: payload.createdBy,
  });

  if (error) {
    console.error('Error creating news campaign:', error);
    throw error;
  }
}

export async function updateAdminNewsCampaign(id: string, payload: {
  subject: string;
  bodyText: string;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
  scheduledAt: string;
}): Promise<void> {
  const { error } = await supabase
    .from('news_campaigns')
    .update({
      subject: payload.subject,
      body_text: payload.bodyText,
      image_url: payload.imageUrl,
      button_text: payload.buttonText,
      button_url: payload.buttonUrl,
      scheduled_at: payload.scheduledAt,
    })
    .eq('id', id)
    .eq('status', 'scheduled');

  if (error) {
    console.error('Error updating news campaign:', error);
    throw error;
  }
}

export async function cancelAdminNewsCampaign(id: string): Promise<void> {
  const { error } = await supabase
    .from('news_campaigns')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'scheduled');

  if (error) {
    console.error('Error cancelling news campaign:', error);
    throw error;
  }
}

export async function deleteAdminNewsCampaign(id: string): Promise<void> {
  const { error } = await supabase.from('news_campaigns').delete().eq('id', id);

  if (error) {
    console.error('Error deleting news campaign:', error);
    throw error;
  }
}

// ── Beneficios Productos ──────────────────────────────────────────────────────

export async function fetchBeneficiosProductos(
  grupo?: string,
  petTypes?: PetType[],
  lifeStages?: PetLifeStage[],
  sizeCategories?: PetSizeCategory[],
): Promise<import('../types').PublicBeneficioProducto[]> {
  let query = supabase
    .from('beneficios_productos')
    .select('id,title,thumbnail,price,grupo,pet_types,life_stages,size_categories,free_shipping,fast_delivery,active,created_at,updated_at,catalog_product_id,research_record,researched_at,approval_status')
    .eq('active', true)
    .eq('approval_status', 'approved')
    .order('created_at', { ascending: false });

  if (grupo) query = query.eq('grupo', grupo);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data ?? []) as import('../types').PublicBeneficioProducto[];
  if (!petTypes?.length && !lifeStages?.length && !sizeCategories?.length) return rows;
  const verified = await fetchShopCompatibility(rows.map(row => row.id));
  return rows.filter(row => {
    const d = publicShopResearch({ compatibility_dimensions: verified.get(row.id) }).verifiedDimensions;
    return d && row.grupo !== 'salud'
      && (!petTypes?.length || petTypes.some(value => d.species.includes(value)))
      && (!lifeStages?.length || d.stage.includes('todas') || lifeStages.some(value => d.stage.includes(value)))
      && (!sizeCategories?.length || d.size.includes('todos') || sizeCategories.some(value => d.size.includes(value)));
  });
}

export async function fetchAllBeneficiosProductos(): Promise<import('../types').BeneficioProducto[]> {
  const { data, error } = await supabase
    .from('beneficios_productos')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as import('../types').BeneficioProducto[];
}

// Producto puntual para el link "articulo sugerido" en guias/blog (ver
// RelatedLinksBlock.tsx). Solo devuelve el producto si esta activo (misma
// policy RLS de lectura publica que fetchBeneficiosProductos), asi que si el
// admin lo desactiva el link deja de mostrarse solo.
export async function fetchBeneficioProductoById(
  id: string,
): Promise<import('../types').PublicBeneficioProducto | null> {
  const { data, error } = await supabase
    .from('beneficios_productos')
    .select('id,title,thumbnail,price,grupo,pet_types,life_stages,size_categories,free_shipping,fast_delivery,active,created_at,updated_at')
    .eq('id', id)
    .eq('active', true)
    .maybeSingle();
  if (error) {
    console.error('Error fetching beneficio producto by id:', error);
    return null;
  }
  return (data as import('../types').PublicBeneficioProducto) ?? null;
}

export async function insertBeneficioProducto(
  producto: Omit<import('../types').BeneficioProducto, 'id' | 'created_at' | 'updated_at'>,
): Promise<import('../types').BeneficioProducto> {
  const { data, error } = await supabase
    .from('beneficios_productos')
    .insert(producto)
    .select()
    .single();
  if (error) throw error;
  return data as import('../types').BeneficioProducto;
}

export async function updateBeneficioProducto(
  id: string,
  updates: Partial<import('../types').BeneficioProducto>,
): Promise<void> {
  const { error } = await supabase
    .from('beneficios_productos')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteBeneficioProducto(id: string): Promise<void> {
  const { error } = await supabase.from('beneficios_productos').delete().eq('id', id);
  if (error) throw error;
}
