export type Species = 'dog' | 'cat' | 'other';
export type AssetStatus = 'pending' | 'approved' | 'archived';
export interface CharacterSelection {
  id: string;
  version: string;
  pose?: string;
  expression?: string;
  perspective?: string;
  accessories?: string[];
}
export interface CharacterDefinition {
  id: string;
  name: string;
  species: Species | 'human';
  version: string;
  status: AssetStatus;
  styleId: string;
  masterResourceId: string;
  variants: string[];
  identity: {
    silhouette: string;
    proportions: string;
    features: string[];
    palette: string[];
    contour: { color: string; width: number };
    lighting: string;
    accessories: string[];
  };
  source: ResourceMetadata['source'];
}
export interface VisualIdea {
  id: string;
  heading: string;
  text: string;
  evidence?: { quote: string; sourceIds: string[] };
}
export interface VisualRequest {
  schemaVersion: 1;
  topic: string;
  title: string;
  intro?: string;
  content: string;
  ideas: VisualIdea[];
  species: Species[];
  piece: 'infographic' | 'social-post';
  output: { format: 'png' | 'webp' | 'svg'; width: number; height: number };
  styleId: 'aipf-soft-editorial-v1';
  preferredAssets?: string[];
  resources: Array<{ role: string; tags: string[]; character?: CharacterSelection }>;
  constraints: {
    preserveText: true;
    targetDisplayWidth: number;
    minBodyTextPx: number;
    forbiddenTags: string[];
  };
  footer: { label: string; sourceLabel: string };
}
export interface ResourceMetadata {
  id: string;
  name: string;
  category: 'dogs' | 'cats' | 'people' | 'objects' | 'care' | 'scenarios' | 'graphics';
  tags: string[];
  themes: string[];
  species: Species[];
  variants: string[];
  styleId: string;
  colors: string[];
  dimensions: { width: number; height: number };
  viewBox: [number, number, number, number];
  anchor: [number, number];
  perspective: string;
  lighting: string;
  allowMirror: boolean;
  character?: { id: string; version: string; pose: string; expression: string; accessories: string[] };
  format: 'svg';
  file: string;
  source: { origin: string; creator: string; license: string; licenseFile: string };
  addedAt: string;
  version: string;
  status: AssetStatus;
}
export type VisualNode =
  | { kind: 'text'; id: string; text: string; x: number; y: number; width: number; size: number; maxLines: number; color: string; role: 'title' | 'body' | 'label' }
  | { kind: 'asset'; id: string; role: string; x: number; y: number; width: number; height: number; mirror?: boolean; overlapGroup?: string }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; fill: string; radius?: number };
export interface Composition {
  version: string;
  width: number;
  height: number;
  nodes: VisualNode[];
}
export interface UsedResource extends ResourceMetadata { sha256: string }
export type VisualResult =
  | { status: 'needs-assets'; missing: Array<{ role: string; tags: string[]; character?: CharacterSelection; reason: string }>; warnings: string[] }
  | { status: 'rendered'; bytes: Buffer; svg: string; composition: Composition; resources: UsedResource[];
      characters: CharacterDefinition[]; fingerprint: string; quality: { visualApproval: 'pending'; warnings: string[]; mobileBodyPx: number;
        textBoxes: Array<{ id: string; text: string; left: number; top: number; right: number; bottom: number }> } };
export interface RenderOptions { previewPending?: boolean }
export function generateVisual(request: VisualRequest, options?: RenderOptions): Promise<VisualResult>;
export interface MasterComposition {
  width: number;
  height: number;
  assets: Array<{ id: string; version: string; left: number; top: number; width: number; height: number }>;
}
export function renderMasterComposition(request: MasterComposition, options?: { directory?: string }): Promise<{
  bytes: Buffer;
  visualApproval: 'pending';
  license: 'pending-verification';
  eligible: false;
}>;
