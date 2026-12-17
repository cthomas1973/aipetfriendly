export type PetSex = 'male' | 'female' | 'unknown';

export type OfferGrupo = 'alimentos' | 'accesorios' | 'higiene' | 'descanso' | 'salud' | 'tecnologia';
export type PetType = 'perro' | 'gato' | 'otro';
export type PetLifeStage = 'cachorro' | 'adulto' | 'senior' | 'todas';
export type PetSizeCategory = 'pequeño' | 'mediano' | 'grande' | 'todos';

export type ShopCategory = 'alimentos' | 'juguetes' | 'paseo' | 'higiene' | 'salud' | 'entrenamiento' | 'descanso' | 'tecnologia';
export type ShopCompatibility = 'recommended' | 'compatible' | 'not_recommended' | 'unknown';
export interface ShopVerifiedDimensions {
  species: PetType[];
  stage: PetLifeStage[];
  size: PetSizeCategory[];
}
export type ShopDimension = keyof ShopVerifiedDimensions;
export interface ShopDimensionRecord {
  product_id: string;
  dimension: ShopDimension;
  values_text: string[];
  verification: 'unknown' | 'partial' | 'conflict' | 'confirmed';
  source: string;
  verified_at: string;
  sku: string;
  enabled: boolean;
}
export interface ShopAttributeSource {
  source: string;
  researchedAt: string;
  method?: string;
}
export interface ShopResearchRecord {
  title: string;
  permalink: string;
  description: string | null;
  brand: string | null;
  images: string[];
  category: ShopCategory;
  categoryId?: string;
  petTypes: PetType[];
  lifeStages: PetLifeStage[];
  sizes: PetSizeCategory[];
  attributes: Array<{ id?: string; name: string; value: string; source: string; researchedAt: string }>;
  provenance: Record<string, ShopAttributeSource>;
  limitations: string[];
}
export interface ShopRadarCandidate {
  id: string;
  mla_id: string | null;
  catalog_product_id: string | null;
  category_name: string;
  category_id: string;
  detected_at: string;
  detection_source: string;
  ranking_position: number | null;
  duplicate_product_id: string | null;
  research_status: 'queued' | 'researching' | 'ready' | 'error' | 'unsupported';
  research_record: ShopResearchRecord | Record<string, never>;
  research_error: string | null;
  researched_at: string | null;
  review_status: 'pending' | 'approved' | 'rejected' | 'postponed';
  decision_reason: string | null;
  postponed_until: string | null;
  listing_active: boolean;
  events: Array<{ id: number; action: string; reason: string | null; event_at: string; snapshot: unknown }>;
}
export interface ShopRadarDashboard {
  candidates: ShopRadarCandidate[];
  total?: number;
  runs: Array<{ id: string; run_day: string; detected_count: number; limitations: string[]; finished_at: string | null }>;
}

export interface ShopPriceChange {
  detectedAt: string;
  previousPrice: number;
  price: number;
  difference: number;
  percent: number;
  direction: 'up' | 'down';
}

export interface ShopPriceHistory {
  productId: string;
  price: number | null;
  regularPrice: number | null;
  promotionalPrice: number | null;
  currency: string | null;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  status: 'untracked' | 'ok' | 'error';
  error: string | null;
  minimum: number | null;
  maximum: number | null;
  changes: ShopPriceChange[];
}

export interface ShopProduct {
  id: string;
  externalId: string | null;
  title: string;
  thumbnail: string | null;
  category: ShopCategory;
  price: number | null;
  originalPrice: number | null;
  currency: string | null;
  checkedAt: string | null;
  priceStatus: 'unverified' | 'ok' | 'error';
  source: 'supabase' | 'api' | 'static';
  seller: string | null;
  brand: string | null;
  presentation: string | null;
  attributes: Array<{ name: string; value: string }>;
  petTypes: PetType[];
  lifeStages: PetLifeStage[];
  sizes: PetSizeCategory[];
  needs: string[];
  freeShipping: boolean;
  fastDelivery: boolean;
  link: string | null;
  catalogProductId?: string | null;
  research?: ShopResearchRecord | null;
  researchedAt?: string | null;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  compatibilityEvidence?: { species: boolean; stage: boolean; size: boolean };
  verifiedDimensions?: ShopVerifiedDimensions | null;
}

export interface BeneficioProducto {
  id: string;
  url_ml: string;
  mla_id: string;
  permalink: string;
  title: string;
  thumbnail: string | null;
  price: number | null;
  grupo: OfferGrupo;
  pet_types: PetType[];
  life_stages: PetLifeStage[];
  size_categories: PetSizeCategory[];
  free_shipping: boolean;
  fast_delivery: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
  catalog_product_id?: string | null;
  research_record?: ShopResearchRecord | Record<string, never>;
  researched_at?: string | null;
  approval_status?: 'pending' | 'approved' | 'rejected';
}

export type PublicBeneficioProducto = Pick<
  BeneficioProducto,
  | 'id'
  | 'title'
  | 'thumbnail'
  | 'price'
  | 'grupo'
  | 'pet_types'
  | 'life_stages'
  | 'size_categories'
  | 'free_shipping'
  | 'fast_delivery'
  | 'active'
  | 'created_at'
  | 'updated_at'
  | 'catalog_product_id'
  | 'research_record'
  | 'researched_at'
  | 'approval_status'
>;

export type ClinicalEntryCategory =
  | 'medication'
  | 'deworming'
  | 'vaccine'
  | 'treatment'
  | 'clinical_note';

export type SubscriptionPlan = 'free' | 'premium';
export interface ClinicalPdfQuota {
  plan: SubscriptionPlan;
  limit: number;
  used: number;
  remaining: number;
  window: 'day' | 'month';
  resetAt: string;
  timezone: string;
}

export interface ClinicalPdfEmailRequest {
  requestId: string;
  pet_id: string;
  email: string;
  fileName: string;
  pdfBytes: number[];
  petName: string;
  reportTitle: string;
}

export interface ClinicalPdfSendStatus {
  requestId: string;
  status: 'not_found' | 'reserved' | 'sending' | 'uncertain' | 'sent' | 'failed';
}

export type UserAccessLevel = 'guest' | 'free' | 'premium';

// Estado de acceso efectivo (Fase 7). 'grace' y 'canceled_pending' conservan
// acceso completo temporal; 'free' limita la escritura a la mascota activa.
export type AccessState = 'guest' | 'premium' | 'grace' | 'canceled_pending' | 'free';

export type AppTab = 'blog' | 'pets' | 'clinical' | 'agenda' | 'map' | 'places' | 'offers' | 'subscription' | 'admin';

export type Species = 'dog' | 'cat' | 'other';

export type PreventiveCategory =
  | 'medication'
  | 'vaccine'
  | 'deworming'
  | 'appointment'
  | 'feeding'
  | 'other';

export type VeterinaryStatus = 'IN_INCUBATOR' | 'CLAIMABLE_PROFILE' | 'ACTIVE_FREE' | 'ACTIVE_PREMIUM' | 'REJECTED';

export type PetFriendlyPlaceCategory =
  | 'restaurante'
  | 'hotel_alojamiento'
  | 'playa'
  | 'tienda'
  | 'plaza_parque'
  | 'bar_cafe'
  | 'otro';

// Contacto adicional (Premium) que recibe los mismos avisos de Agenda que el
// titular. Por ahora es solo notificacion: no tiene login propio todavia.
export interface Cotutor {
  id: string;
  ownerUserId: string;
  name: string;
  email: string;
  whatsappPhone?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CotutorFormData {
  name: string;
  email: string;
  whatsappPhone?: string;
}

export interface Pet {
  id: string;
  userId: string;
  name: string;
  breed: string;
  species: Species;
  sex: PetSex;
  birthDate?: string;
  ageYears: number;
  ageMonths: number;
  weightKg: number;
  photoUrl?: string;
  notes?: string;
  distinguishingMarks?: string;
  publicCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PetFormData {
  name: string;
  breed: string;
  species: Species;
  sex: PetSex;
  birthDate: string;
  ageYears: number;
  ageMonths: number;
  weightKg: number;
  photoUrl?: string;
  notes?: string;
  distinguishingMarks?: string;
}

export type PetSightingSource = 'cartel' | 'chapita';

export interface PetSightingMessage {
  id: string;
  petId: string;
  source: PetSightingSource;
  message?: string;
  contactInfo?: string;
  latitude?: number;
  longitude?: number;
  readAt?: string;
  createdAt: string;
}

export type PetTagRequestStatus =
  | 'requested'
  | 'pending_payment'
  | 'stl_generated'
  | 'printed'
  | 'shipped'
  | 'linked'
  | 'cancelled';

export interface PetTagRequest {
  id: string;
  petId: string;
  userId: string;
  status: PetTagRequestStatus;
  shippingAddress?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPetTagRequestRow {
  id: string;
  petId: string;
  petName: string;
  petPublicCode: string;
  userId: string;
  userEmail: string;
  userFullName?: string;
  userWhatsappPhone?: string;
  status: PetTagRequestStatus;
  shippingAddress?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PetPublicProfile {
  name: string;
  species: Species;
  breed: string;
  photoUrl?: string;
}

// Resultado de resolver un codigo publico (propio de mascota o de chapita
// pre-generada) desde la edge function pet-public-contact.
export interface PetPublicLookupResult {
  orphan: boolean;
  profile: PetPublicProfile | null;
}

export type PetTagCodeStatus = 'orphan' | 'linked';

export interface AdminPetTagCodeRow {
  id: string;
  code: string;
  status: PetTagCodeStatus;
  petId?: string;
  petName?: string;
  petPublicCode?: string;
  userEmail?: string;
  userFullName?: string;
  createdAt: string;
  linkedAt?: string;
}

export interface AdminPetTagCodeBatchRow {
  id: string;
  quantity: number;
  createdAt: string;
  downloadedZipAt?: string;
  downloadedPdfAt?: string;
  linkedCount: number;
  orphanCount: number;
}

// Post del blog "Tips del día", generado automaticamente por el cron de IA
// (ver api/cron/generate-blog-post.js) y leido publicamente desde /blog.
// Se genera como 'draft' y un admin lo revisa/publica (ver AdminBlogSection.tsx).
export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl?: string;
  sourceName?: string;
  estimatedReadingTime: number;
  createdAt: string;
  status: 'draft' | 'published';
  relatedGuideSlug?: string;
  relatedBlogSlug?: string;
  relatedProductId?: string;
  metaDescription?: string;
  editorialMetadata?: BlogEditorialMetadata;
}

export interface BlogEditorialMetadata {
  editorial_version?: string;
  editorial_policy?: { status: 'allowed' | 'reformulate' | 'excluded'; code: string; reason: string; clinicalClaims: string[] };
  policy_rejection_reason?: string;
  cover_alt?: string;
  infographic_url?: string;
  infographic_alt?: string;
  infographic_caption?: string;
  visual_infographic?: { id: string; version: string; editorial_review?: string; width?: number; height?: number };
  category?: string;
  tags?: string[];
  generated_at?: string;
  sources?: Array<{ id: string; title: string; url: string; organization: string; author?: string | null; consulted_at: string; text_sha256?: string; supports?: string }>;
  evidence?: Array<{ source_id: string; claim: string; quote: string }>;
  visual_plan?: { kind: string; title: string; closing: string; sections: Array<{ heading: string; layout: string; items: Array<{ icon: string; label: string; anchor: string }> }> };
  brand?: { logo_sha256: string; renderer: string };
  infographic_validation?: { valid: boolean; pending?: boolean; reason?: string; content_hash?: string; logo_sha256?: string; renderer?: string };
  infographic_plan?: InfographicPlan;
  validation_snapshot?: { content?: string; title?: string; cover_url?: string; source_name?: string; infographic_url?: string };
  vet_review?: { approved: boolean; confidence?: number | null; issues?: string[]; invalidated?: boolean; invalidated_reason?: string; invalidated_at?: string };
  quality?: { ready: boolean; failed: string[]; veterinaryReviewRequired: boolean; humanEditorialReviewRequired: boolean;
    criteria?: Record<string, boolean>; wordCount?: number; reviewScope?: string;
    semanticReview?: { approved: boolean; issues: string[] }; depth?: { wordCount: number; repetition: number; consistentVoseo: boolean };
    review_warnings?: string[]; humanDecisionRequired?: boolean };
}

export interface BlogSearchState {
  started_at?: string;
  pulses?: number;
  verifications?: number;
  semantic_checks?: number;
  drafts?: number;
  species_order?: string[];
  discarded?: Array<{ title: string; url: string; code: string }>;
}

export interface BlogGenerationSelection {
  phase?: string;
  pulses?: number;
  verifications?: number;
  semantic_checks?: number;
  drafts?: number;
  alternatives_tried?: number;
  species_order?: string[];
  outcome?: string;
  selected?: { candidate_id?: string; title?: string; url?: string; source_id?: string; species?: string; category?: string } | null;
}

export interface BlogGenerationRun {
  id: string;
  stage: string;
  createdAt: string;
  error?: string;
  species?: string;
  topicId?: string;
  selection?: BlogGenerationSelection;
  payload: BlogEditorialMetadata & { title?: string; content?: string; cover_url?: string; phase?: string; search?: BlogSearchState };
}

export interface BlogGenerationAttempt {
  id: number;
  at: string;
  sourceId: string;
  url: string;
  title?: string;
  species?: string;
  category?: string;
  outcome: string;
  reasonCode?: string;
  httpStatus?: number;
  detail?: string;
  verificationCounted: boolean;
}

export interface BlogGenerationRunDetail {
  postId?: string;
  completedAt?: string;
  attempts: BlogGenerationAttempt[];
}

export interface BlogCandidatePoolRow {
  sourceId: string;
  species: string;
  total: number;
  eligible: number;
  used: number;
  discarded: number;
}


export interface PetWeightLog {
  id: string;
  petId: string;
  weightKg: number;
  recordedAt: string;
  createdAt: string;
}

export interface MedicationFormData {
  petId: string;
  medicationName: string;
  dose: string;
  route?: string;
  startDate: string;
  endDate?: string;
  frequency?: string;
  veterinarian?: string;
  notes?: string;
}

export interface PreventiveFormData {
  petId: string;
  title: string;
  category: PreventiveCategory;
  dueDate: string;
  completed: boolean;
  notes?: string;
  dose?: string;
  frequency?: string;
  scheduleTimes?: string[];
  startDate?: string;
  endDate?: string;
  durationDays?: number;
  remindersEnabled?: boolean;
  appointmentReason?: string;
  appointmentTime?: string;
  appointmentLocation?: string;
  appointmentReference?: string;
  notificationLeadTime?: string;
  notificationChannels?: string[];
  notificationEmail?: string;
  notificationPhone?: string;
  createClinicalEntry?: boolean;
  treatmentGroupId?: string;
  completedAt?: string;
  foodBrand?: string;
  foodVariety?: string;
  foodBagWeightKg?: number;
  foodPurchaseDate?: string;
  foodPurchaseGroupId?: string;
  foodSharedPetIds?: string[];
  foodAppliesToPetsCount?: number;
  foodEstimatedDailyKgTotal?: number;
  foodEstimatedDailyKgPerPet?: number;
  foodEstimatedDurationDays?: number;
  foodPreviousPurchaseDate?: string;
  foodUseAsDefaultNext?: boolean;
  foodEntryType?: 'purchase' | 'reminder';
}

export interface PreventiveTask extends PreventiveFormData {
  id: string;
  createdAt: string;
}

export interface VeterinaryProfile {
  id: string;
  name: string;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  phoneSecondary?: string;
  latitude?: number;
  longitude?: number;
  status: VeterinaryStatus;
  suggestedByUserId?: string;
  upvotesCount: number;
  validationsGoal: number;
  claimedByOwnerId?: string;
  claimToken?: string;
  claimSourceRefUserId?: string;
  isVerified: boolean;
  contactEmail?: string;
  consentGranted: boolean;
  basicDataConfirmed: boolean;
  subscriptionPlan: 'free' | 'premium';
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  businessDays?: string;
  businessHours?: string;
  services?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  highlightPriority: number;
  activatedAt?: string;
  lastValidationAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VeterinaryIncubatorItem extends VeterinaryProfile {
  userHasValidated: boolean;
}

export interface VeterinaryClaimPreview {
  id: string;
  name: string;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  status: VeterinaryStatus;
  upvotesCount: number;
  validationsGoal: number;
  isClaimed: boolean;
  suggestedClients: number;
}

export interface VeterinaryClaimLanding extends VeterinaryClaimPreview {
  phoneSecondary?: string;
  contactEmail?: string;
  consentGranted: boolean;
  basicDataConfirmed: boolean;
  subscriptionPlan: 'free' | 'premium';
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  businessDays?: string;
  businessHours?: string;
  services?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  veterinaryPremiumMonthlyArs: number;
  veterinaryPremiumAnnualArs: number;
}

export interface ClinicalNoteFormData {
  petId: string;
  title: string;
  content: string;
  category: ClinicalEntryCategory;
  eventDate: string;
}

export interface ClinicalTimelineEntry {
  id: string;
  petId: string;
  category: ClinicalEntryCategory;
  title: string;
  description: string;
  eventDate: string;
  createdAt: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface ChatMessage {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  petId?: string | null;
  createdAt: string;
  /** Imagen adjunta por el usuario (foto para que la IA la analice). Data URL en memoria/sesion, o URL publica una vez persistida en Storage. */
  imageUrl?: string | null;
  /** true cuando este mensaje de asistente es un aviso de error (no se pudo obtener respuesta real de la IA), para distinguirlo de una respuesta valida y habilitar reintento manual. */
  isError?: boolean;
  shoppingProductIds?: string[];
}

export interface AiUsageSettings {
  guestLimitPerPet: number;
  freeLimitPerPet: number;
  premiumLimitPerPet: number;
}

export interface BillingPricingSettings {
  premiumMonthlyAutoArs: number;
  premiumMonthlyAutoUsd: number;
  premiumAnnualAutoArs: number;
  premiumAnnualAutoUsd: number;
  premiumMonthlyManualArs: number;
  premiumMonthlyManualUsd: number;
  veterinaryPremiumMonthlyArs: number;
  veterinaryPremiumAnnualArs: number;
  placePremiumMonthlyArs: number;
  placePremiumAnnualArs: number;
}

export interface PetFriendlyPlace {
  id: string;
  category: PetFriendlyPlaceCategory;
  name: string;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  phoneSecondary?: string;
  contactEmail?: string;
  latitude?: number;
  longitude?: number;
  status: VeterinaryStatus;
  suggestedByUserId?: string;
  upvotesCount: number;
  validationsGoal: number;
  claimedByOwnerId?: string;
  claimToken?: string;
  claimSourceRefUserId?: string;
  isVerified: boolean;
  consentGranted: boolean;
  basicDataConfirmed: boolean;
  subscriptionPlan: 'free' | 'premium';
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  petPolicy?: string;
  businessDays?: string;
  businessHours?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  imageUrl?: string;
  highlightPriority: number;
  ratingAvg: number;
  ratingCount: number;
  activatedAt?: string;
  lastValidationAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PetFriendlyPlaceIncubatorItem extends PetFriendlyPlace {
  userHasValidated: boolean;
}

export interface PetFriendlyPlaceClaimLanding {
  id: string;
  name: string;
  category: PetFriendlyPlaceCategory;
  zoneLabel: string;
  address: string;
  phoneWhatsapp?: string;
  phoneSecondary?: string;
  status: VeterinaryStatus;
  upvotesCount: number;
  validationsGoal: number;
  isClaimed: boolean;
  suggestedClients: number;
  contactEmail?: string;
  consentGranted: boolean;
  basicDataConfirmed: boolean;
  subscriptionPlan: 'free' | 'premium';
  subscriptionBillingMode?: 'monthly_auto' | 'annual';
  petPolicy?: string;
  businessDays?: string;
  businessHours?: string;
  websiteUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  imageUrl?: string;
  placePremiumMonthlyArs: number;
  placePremiumAnnualArs: number;
}

export interface PetFriendlyPlaceReview {
  id: string;
  placeId: string;
  userId: string;
  userLabel?: string;
  rating: number;
  comment?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiscountCode {
  id: string;
  code: string;
  percentOff: number;
  active: boolean;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscountCodeValidation {
  code: string;
  percentOff: number;
}

// ── Publicaciones en redes sociales (Admin > Publicaciones) ────────────────
export type SocialPostPlatform = 'facebook' | 'instagram' | 'youtube' | 'tiktok';
export type SocialPostMediaType = 'image' | 'video';
export type SocialPostStatus = 'draft' | 'scheduled' | 'processing' | 'done' | 'cancelled';
export type SocialPostTargetStatus = 'pending' | 'processing' | 'published' | 'failed' | 'skipped';

export interface PublishedInfographic {
  id: string;
  version: string;
  name: string;
  blogPostId: string;
  blogTitle: string;
}

export interface InfographicSocialRequest {
  id: string;
  version: string;
  format: 'horizontal' | 'vertical';
  caption: string | null;
  scheduledAt?: string;
  platforms: SocialPostPlatform[];
  saveAsDraft?: boolean;
}

export interface BlogInfographicCandidate {
  id: string;
  version: string;
  name: string;
}

export type InfographicPreviewFormat = 'horizontal' | 'vertical';

// Plan visual propuesto al crear el borrador (no genera imágenes por sí solo).
export interface InfographicPlanElement { id: string; version: string; role: string }
export interface InfographicPlanStep {
  heading: string;
  detail: string;
  scene: { key: string; action: string; setting: string; needs_person: boolean; objects: string[]; described_objects?: string[];
    references: InfographicPlanElement[]; status: string; formats: InfographicPreviewFormat[] };
}
export interface InfographicPlan {
  version: number;
  status: 'proposed' | 'failed' | string;
  error?: string;
  created_at?: string;
  species?: string | null;
  title?: string;
  subtitle?: string;
  footer?: string;
  steps?: InfographicPlanStep[];
  elements?: { reused: InfographicPlanElement[]; missing: { kind: string; description: string }[] };
  estimated_generations?: number;
}

// Vista previa de solo lectura de la composicion ya asociada a un borrador.
export type AssociatedInfographicPreview =
  | { associated: false }
  | {
    associated: true;
    id: string;
    version: string;
    name: string;
    approval: string;
    format: InfographicPreviewFormat;
    available: Record<InfographicPreviewFormat, boolean>;
    image: string | null;
    width: number | null;
    height: number | null;
  };

// Producción de la infografía de un borrador desde Admin (escenas, revisión y composición).
export interface InfographicProductionScene {
  id: string;
  key: string;
  format: InfographicPreviewFormat;
  step: number;
  version: string | null;
  attempt: 'reserved' | 'registered' | 'failed' | null;
  attemptedAt: string | null;
  error: string | null;
  visual: 'pending' | 'approved' | 'adjustments' | 'rejected' | null;
  license: 'pending-verification' | 'verified' | 'rejected' | null;
  eligible: boolean;
  hasOriginal: boolean;
}

export interface InfographicProductionComposition {
  id: string;
  version: string;
  name: string;
  approval: 'pending' | 'approved' | 'rejected';
  eligible: boolean;
}

export interface InfographicProductionState {
  blogPostId: string;
  needsPlan: boolean;
  planError: string | null;
  hasPreviousInfographic: boolean;
  canReplacePlan?: boolean;
  plan: { title: string; subtitle: string | null; steps: { key: string; heading: string; detail: string; action: string }[] } | null;
  scenes: InfographicProductionScene[];
  missingReferences: string[];
  pendingImages: number;
  canGenerate: boolean;
  canCompose: boolean;
  compositions: InfographicProductionComposition[];
  checks: { id: string; label: string }[];
}

export interface InfographicProductionImage {
  image: string;
  width: number | null;
  height: number | null;
  approval?: string;
}

export interface SocialPostTarget {
  platform: SocialPostPlatform;
  status: SocialPostTargetStatus;
  externalPostId: string | null;
  error: string | null;
  publishedAt: string | null;
}

export interface SocialPost {
  id: string;
  mediaUrl: string;
  mediaType: SocialPostMediaType;
  caption: string | null;
  scheduledAt: string | null;
  status: SocialPostStatus;
  /** 'blog_auto' cuando lo genero el cron del blog; null/undefined si lo creo un admin a mano. */
  source: string | null;
  sourceRefId: string | null;
  createdAt: string;
  updatedAt: string;
  targets: SocialPostTarget[];
}

export interface PetAiUsageRow {
  petId: string;
  usageCount: number;
}

export interface AdminAiAuditEntry {
  createdAt: string;
  userEmail: string;
  petName: string;
  tier: UserAccessLevel;
  model?: string;
  estimatedTotalTokens: number;
  questionChars: number;
  answerChars: number;
}

export interface AdminAiDashboardMetrics {
  consultasHoy: number;
  consultas7d: number;
  tokens7d: number;
  percentLimitesAgotados: number;
  topMascotas: Array<{
    petName: string;
    count: number;
  }>;
}

export interface DailyAiUsage {
  date: string;
  count: number;
}

export interface UserSubscription {
  plan: SubscriptionPlan;
  isActive: boolean;
  expiresAt?: string | null;
  // Columnas de la migracion 067 (pueden no existir aun en el servidor):
  // se mapean de forma tolerante (undefined/null => sin gracia/cancelacion).
  graceUntil?: string | null;
  cancelRequestedAt?: string | null;
}

export interface AppUser {
  id: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  whatsappPhone?: string;
  whatsappOptIn?: boolean;
  whatsappOptInAt?: string | null;
  whatsappOptInSource?: string | null;
  newsOptIn?: boolean;
  newsOptInAt?: string | null;
  newsOptInSource?: string | null;
  subscription: UserSubscription;
  isGuest?: boolean;
  isAdmin?: boolean;
  // Estado de acceso calculado en fetchUserProfile con la fila cruda de
  // suscripcion (regla compartida de premiumAccess.mjs).
  accessState?: AccessState;
  // Mascota activa del plan Free (users.active_pet_id, migracion 067).
  activePetId?: string | null;
  activePetChangedAt?: string | null;
  // true solo cuando el servidor expone la columna active_pet_id (067
  // aplicada). Si es false, la proteccion de mascotas queda desactivada.
  activePetSupport?: boolean;
}

export interface AdminUserRow {
  id: string;
  email: string;
  fullName?: string;
  access: UserAccessLevel;
  subscriptionPlan: SubscriptionPlan;
  subscriptionActive: boolean;
  createdAt: string;
  petsCount: number;
}

export interface InboundEmailRow {
  id: string;
  messageId?: string;
  fromAddress: string;
  toAddresses: string[];
  subject?: string;
  htmlBody?: string;
  textBody?: string;
  receivedAt: string;
  isRead: boolean;
  repliedAt?: string;
  hasAttachments: boolean;
  attachmentCount: number;
}

export interface InboundEmailReply {
  id: string;
  body: string;
  createdAt: string;
}

export type NewsCampaignStatus = 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';

export interface NewsCampaign {
  id: string;
  subject: string;
  bodyText: string;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
  scheduledAt: string;
  status: NewsCampaignStatus;
  createdAt: string;
  sentAt: string | null;
  usersNotified: number;
  errorMessage: string | null;
}

export interface SubscriptionState {
  isPremiumUser: boolean;
  accessState: AccessState;
  isSubscribed: boolean;
  canAddPet: boolean;
  canUseAI: boolean;
  freePetLimit: number;
  freeAiDailyLimit: number;
  // Seleccion de mascota activa (plan Free, Fase 7 / migracion 067).
  activePetId: string | null;
  activePetChangedAt: string | null;
  activePetSupport: boolean;
  needsActivePetSelection: boolean;
  activePetCooldownUntil: string | null;
  isPetEditable: (petId: string) => boolean;
}
