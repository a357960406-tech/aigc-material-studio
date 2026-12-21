// Loaded only by the static demo build. Never forward form data to a server.
import {
  studioBase,
  previewRoot,
  StudioError,
  type Asset,
  type Catalog,
  type Kind,
  type Plan,
  type Product,
  type SavedTemplate,
  type Shot,
  type Visual,
} from './presets';
import type { Notice } from './StudioNotifications';

type Builtins = {
  catalog: Catalog;
  notices: Record<string, Pick<Notice, 'title' | 'body' | 'target'>>;
  channels: Record<string, [string, string]>;
  goals: Record<string, string>;
  video: Record<string, string[]>;
  rules: Record<string, string>;
  settings: { selected: Record<string, string> };
};
type Brief = {
  kind: Kind;
  style: string;
  template_title: string;
  product: string;
  selling: string;
  market: string;
  mode: 'ai' | 'import';
  reference: boolean;
  campaign: {
    channel: string;
    goal: string;
    sku: string;
    shots: Shot[] | null;
    visual: Visual;
    engine: Plan['engine'];
  };
};
const prefix = 'studio-public-v1:';
const timestamp = () => new Date().toISOString().slice(0, 19);
let builtins: Promise<Builtins> | undefined;
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    throw new Error('无法保存，请检查当前浏览器的存储空间和权限。');
  }
}
function compile(input: Brief, data: Builtins, products: Product[]): Plan {
  const c = input.campaign;
  const template = data.catalog.templates.find(
    (t) => t.kind === input.kind && t.style === input.style,
  );
  if (!template) throw new Error('请选择有效的模板。');
  const profile = products.find((p) => p.sku === c.sku) || null;
  const parameters = { ...template.parameters };
  const [size, direction] = data.channels[c.channel];
  const video = input.kind === '短视频';
  let shots: Shot[] = [];
  if (video) {
    const [scene, ...moves] = data.video[template.base] || [
      parameters.场景,
      ...parameters.镜头.split(' → '),
    ];
    const scenes = template.scenes || [
      '在' + scene + '中展示商品完整轮廓',
      '特写' + (profile?.appearance || '商品表面的纹理、结构与颜色'),
      data.goals[c.goal] + '，最后一秒稳定定格',
    ];
    shots = c.shots || scenes.map((scene, i) => ({ scene, camera: moves[i], locked: false }));
    parameters.镜头 = shots.map((s) => s.camera).join(' → ');
    parameters.场景 = scene;
  } else if (size) parameters.输出 = size;
  Object.assign(parameters, c.visual);
  const script = shots
    .map((s, i) => ['0–2', '2–5', '5–8'][i] + ' 秒，' + s.camera + '，' + s.scene + '。')
    .join('');
  const text = [input.product, input.selling, script].join(' ').normalize('NFKC');
  const flags = Object.keys(data.rules).filter((key) =>
    new RegExp(data.rules[key], 'i').test(text),
  );
  if (profile?.avoid)
    for (const word of profile.avoid.split(/[、，,；;]/).map((x) => x.trim())) {
      if (word && text.includes(word)) flags.push('商品禁用词「' + word + '」');
    }
  if (shots.some((s) => !s.scene.trim() || !s.camera.trim())) flags.push('请补充分镜的画面和运镜');
  const prompt = [
    '面向' + input.market + '市场，为' + (input.product || '商品') + '制作' + input.kind + '。',
    c.channel + ' · ' + direction + '。' + data.goals[c.goal] + '。',
    input.selling,
    profile ? '保留' + profile.appearance + '。' : '',
    profile?.avoid ? '避免出现' + profile.avoid + '。' : '',
    Object.entries(parameters)
      .map(([key, value]) => key + '为' + value)
      .join('，') + '。',
    script,
  ]
    .filter(Boolean)
    .join('\n');
  const models: Record<string, string> = {};
  if (input.mode === 'ai') {
    const selected = data.settings.selected;
    const custom = c.engine === 'qwen-seedance';
    if (!video || !input.reference)
      models.图片 = custom
        ? 'qwen-image-2.0'
        : selected[input.reference ? 'image_it2i' : 'image_t2i'];
    if (video) models.视频 = custom ? 'Seedance 2.0' : selected.video_first_frame;
    models.评测 = selected.vlm;
  }
  return {
    profile,
    parameters,
    direction,
    prompt,
    shots,
    flags,
    models,
    channel: c.channel,
    goal: c.goal,
    visual: c.visual,
    engine: c.engine,
    missing: Object.values(models),
  };
}

// Use a browser-only database for visitors' own files. Built-in samples keep their public URLs.
type LocalJob = Asset & { upload?: File; recipient: string };
const urls = new Map<string, string>();
async function jobsStore(write?: LocalJob[]) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(prefix + 'imports', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('jobs', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<LocalJob[]>((resolve, reject) => {
      const tx = db.transaction('jobs', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('jobs');
      if (write) for (const item of write) store.put(item);
      const result = store.getAll();
      tx.oncomplete = () =>
        resolve(result.result.sort((a, b) => (b.created || '').localeCompare(a.created || '')));
      tx.onabort = () => reject(new Error('保存失败，请检查浏览器存储空间。'));
    });
  } finally {
    db.close();
  }
}
function publicJob(item: LocalJob) {
  if (!item.upload) return item;
  if (!urls.has(item.id)) urls.set(item.id, URL.createObjectURL(item.upload));
  return { ...item, upload: undefined, file: urls.get(item.id) };
}
function importFiles(body: FormData, recipient: string, data: Builtins, products: Product[]) {
  const fields = Object.fromEntries(body);
  if (fields.mode !== 'import') throw new StudioError('请在本地版调用生成模型。', 409);
  const input = { ...fields, campaign: JSON.parse(String(fields.campaign)) } as unknown as Brief;
  const plan = compile(input, data, products);
  if (plan.flags.length) throw new Error(plan.flags.join('、'));
  const files = [body.get('file'), ...body.getAll('extra_files')];
  const batch = String(fields.request_id);
  const records: LocalJob[] = files.map((file, i) => {
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 3145728 ||
      !(
        input.kind === '短视频'
          ? ['video/mp4', 'video/webm']
          : ['image/jpeg', 'image/png', 'image/webp']
      ).includes(file.type)
    )
      throw new Error('请检查文件类型和大小。');
    const sample =
      fields.source === '内置示例' &&
      data.catalog.templates.some((t) => t.example?.file === file.name);
    return {
      ...plan,
      recipient,
      id: i ? batch + '-' + i : batch,
      product: input.product,
      template: input.template_title,
      style: input.style,
      market: input.market,
      type: input.kind,
      selling: input.selling,
      mode: 'import',
      source: String(fields.source),
      sample,
      sampleFile: sample ? file.name : null,
      name: file.name,
      mime: file.type,
      file: sample ? previewRoot + file.name : undefined,
      upload: sample ? undefined : file,
      created: timestamp(),
      feedback: '',
      revision: 0,
      state: 'ready',
      status: '已入库',
      stage: '已入库',
      count: files.length,
      position: i + 1,
      series: String(fields.parent_id || batch),
      checks: '公开演示 · 仅在浏览器中检查文案与文件格式',
    };
  });
  return jobsStore(records).then(() => ({ ids: records.map((r) => r.id) }));
}

export async function demoRequest(path: string, options?: RequestInit) {
  if (!builtins)
    builtins = fetch(studioBase + '/demo.json')
      .then((r) => {
        if (!r.ok) throw Error('无法加载演示数据');
        return r.json() as Promise<Builtins>;
      })
      .catch((e) => {
        builtins = undefined;
        throw e;
      });
  const data = await builtins;
  const recipient = new Headers(options?.headers).get('X-Studio-Inbox') || '';
  const body = typeof options?.body === 'string' ? JSON.parse(options.body) : null;
  const products = [...read<Product[]>('products', []), ...data.catalog.products];
  const drafts = read<Catalog['drafts']>('drafts', []);
  const saved = read<SavedTemplate[]>('templates', []);
  switch (path) {
    case 'catalog':
      return { ...data.catalog, products, drafts, saved };
    case 'model-settings':
      return data.settings;
    case 'plan':
      return compile(body, data, products);
    case 'products': {
      const product: Product = { ...body, sku: body.sku.trim(), version: body.version + 1 };
      if (
        !product.sku ||
        !product.name.trim() ||
        !product.form.trim() ||
        !product.selling.trim() ||
        !product.appearance.trim()
      )
        throw new Error('请补齐商品资料必填项。');
      if (data.catalog.products.some((p) => p.sku === product.sku))
        throw new Error('请使用新的商品编号。');
      save('products', [
        product,
        ...read<Product[]>('products', []).filter((p) => p.sku !== product.sku),
      ]);
      return product;
    }
    case 'templates':
      save('templates', [
        body,
        ...saved.filter((t) => t.kind !== body.kind || t.title !== body.title),
      ]);
      return body;
    case 'drafts': {
      const draft = {
        ...compile(body, data, products),
        id: crypto.randomUUID(),
        product: body.product,
        type: body.kind,
        template: body.template_title,
        style: body.style,
        selling: body.selling,
        market: body.market,
        mode: body.mode,
        linked: body.linked,
        source: body.reference ? '参考图' : '文字创作',
      };
      save('drafts', [draft, ...drafts]);
      return draft;
    }
    case 'jobs':
      return options?.body instanceof FormData
        ? importFiles(options.body, recipient, data, products)
        : (await jobsStore()).map(publicJob);
    case 'notifications': {
      const readIds = read<string[]>('read:' + recipient, []);
      const created = read('firstVisit', timestamp());
      if (!read('firstVisit', '')) {
        try {
          save('firstVisit', created);
        } catch {
          /* read-only browser */
        }
      }
      const items: Notice[] = Object.entries(data.notices).map(([id, notice]) => ({
        ...notice,
        id,
        created,
        kind: 'system',
        read: readIds.includes(id),
      }));
      const jobs = await jobsStore();
      for (const item of jobs)
        if (item.recipient === recipient)
          items.push({
            id: item.id,
            kind: 'personal',
            target: 'job',
            created: item.created!,
            read: readIds.includes(item.id),
            title: item.product + ' · ' + item.type + '已入库',
            body: '演示导入 · ' + item.template + ' · ' + item.market,
          });
      return items;
    }
    case 'notifications/read':
      save('read:' + recipient, [
        ...new Set([...read<string[]>('read:' + recipient, []), ...body.ids]),
      ]);
      return { ok: true };
  }
  if (path.startsWith('assets/') && options?.method === 'PATCH') {
    const item = (await jobsStore()).find((j) => j.id === path.slice(7));
    if (!item || body.revision !== item.revision) throw new Error('素材信息已更改，请刷新后重试。');
    const patch = {
      feedback: body.feedback,
      adoption: body.adoption,
      reason: body.reason,
      revision: body.revision + 1,
    };
    await jobsStore([{ ...item, ...patch }]);
    return patch;
  }
  throw new StudioError('此功能需在本地版中使用。', 409);
}
