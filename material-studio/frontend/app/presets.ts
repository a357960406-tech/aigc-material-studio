export const publicDemo = process.env.NEXT_PUBLIC_STUDIO_DEMO === '1';
export const studioBase = process.env.NEXT_PUBLIC_STUDIO_BASE || '';
export const previewRoot = studioBase + '/template-previews/';
export type Kind = '产品图' | '场景图' | '短视频';
export type Visual = Record<string, string>;
export type Clip = {
  requestId?: string;
  id: string;
  name: string;
  source: string;
  start: number;
  seconds: number;
  width: number;
  height: number;
  checks: string;
};
export function clipUrl(clip: Clip, part: 'file' | 'poster' = 'file') {
  return '/api/studio/clips/' + clip.id + '/' + part;
}
export type Template = {
  clip?: Clip;
  kind: Kind;
  style: string;
  title: string;
  base: string;
  cover?: string;
  scenes?: string[];
  example?: { sku: string; selling: string; file: string; channel: string };
  parameters: Record<string, string>;
};
export type SavedTemplate = Pick<Template, 'kind' | 'style' | 'title'> & {
  selling: string;
  visual?: Visual;
};
export type Product = {
  sku: string;
  name: string;
  form: string;
  appearance: string;
  selling: string;
  avoid: string;
  audience: string;
  version: number;
};
export type Shot = { scene: string; camera: string; locked: boolean };
export type Plan = {
  visual?: Visual;
  engine: 'settings' | 'qwen-seedance';
  missing?: string[];
  profile: Product | null;
  channel: string;
  goal: string;
  shots: Shot[];
  direction: string;
  prompt: string;
  flags: string[];
  models: Record<string, string>;
  parameters: Record<string, string>;
};
export type Draft = Plan & {
  linked?: string;
  id: string;
  product: string;
  type: Kind;
  template: string;
  style: string;
  selling: string;
  market: string;
  mode: 'import' | 'ai';
  source: string;
};
export type Decision = { adoption: string; reason: string };
export type Catalog = {
  visualOptions: Record<Kind, Record<string, string[]>>;
  products: Product[];
  channels: string[];
  goals: string[];
  reasons: string[];
  drafts: Draft[];
  saved: SavedTemplate[];
  templates: Template[];
  markets: string[];
  vision: boolean;
  missing: Record<'i2i' | 't2i' | 'i2v' | 't2v', string[]>;
};
export type Asset = Partial<Plan & Decision> & {
  sample?: boolean;
  clip?: Clip;
  sampleBase?: string;
  sampleFile?: string | null;
  draft?: boolean;
  linked?: string;
  id: string;
  name: string;
  product: string;
  type: string;
  market: string;
  template: string;
  selling: string;
  file?: string;
  demo?: boolean;
  poster?: string;
  state: 'running' | 'ready' | 'failed';
  error?: string;
  blocked?: boolean;
  inputName?: string;
  created?: string;
  stage?: string;
  style?: string;
  series?: string;
  parent?: string;
  count?: number;
  position?: number;

  rating?: { weights: Record<string, number>; minimum: Record<string, number>; issues: string[] };
  mime: string;
  status?: string;
  feedback: string;
  revision?: number;
  mode?: string;
  source?: string;
  checks?: string;
  scores?: Record<string, number>;
};

export class StudioError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function studioRequest<T>(path: string, options?: RequestInit): Promise<T> {
  if (publicDemo) {
    const { demoRequest } = await import('./publicDemo');
    return (await demoRequest(path, options)) as T;
  }
  const response = await fetch('/api/studio/' + path, { cache: 'no-store', ...options });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new StudioError(
      typeof result?.detail === 'string'
        ? result.detail
        : response.status === 422
          ? '请检查输入内容和文件。'
          : '服务暂不可用，请确认后端已启动。',
      response.status,
    );
  }
  return result;
}
