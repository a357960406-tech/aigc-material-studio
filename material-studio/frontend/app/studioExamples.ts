import { clipUrl, type Asset, type Catalog, type Decision } from './presets';

// Read-only fixtures stay outside the job database. Only the user's notes are stored locally.
type Example = {
  base: string;
  product: string;
  market: string;
  selling: string;
  series?: string;
  scores?: [number, number, number];
  feedback?: string;
  error?: string;
  blocked?: boolean;
  mode?: 'ai' | 'import';
};

const examples: Example[] = [
  {
    base: 'scene-coast',
    product: '海盐柠檬气泡水',
    market: '澳大利亚',
    selling: '用罐身的冷凝水和海浪突出冰镇饮品的清爽感，保留蓝色罐身与黄色图案。',
    scores: [98, 94, 96],
    feedback: '适合夏季上新，主图保留柠檬和浪花。',
  },
  {
    base: 'citrus',
    product: '鲜榨橙汁',
    market: '美国',
    selling: '先拍倒入果汁的一瞬间，再用冰块和橙片的近景表现清爽口感。',
    mode: 'import',
  },
  {
    base: 'studio-0',
    product: '奶油色蘑菇台灯',
    market: '德国',
    selling: '突出圆弧形灯罩和一体式灯身，让暖色光晕自然落在桌面上。',
    scores: [96, 91, 94],
  },
  {
    base: 'scene-camp',
    product: '复古手提露营灯',
    market: '加拿大',
    selling: '重点展示可提握的弧形手柄、灯罩纹理和暖光，在湖边展示实际摆放效果。',
    scores: [99, 92, 96],
  },
  {
    base: 'space-0',
    product: '暖阳系列淡香水',
    market: '法国',
    selling: '浅青背景衬托琥珀色香水，强调圆润的瓶盖和透明瓶身。',
    scores: [96, 92, 88],
    series: 'perfume',
    feedback: '适合官网产品页，保留冷色背景。',
  },
  {
    base: 'space-1',
    product: '暖阳系列淡香水',
    market: '法国',
    selling: '用暖橙色背景表现日落氛围，让玻璃折射出一束自然光。',
    scores: [98, 95, 96],
    series: 'perfume',
  },
  {
    base: 'espresso',
    product: '家用意式咖啡机',
    market: '英国',
    selling: '从装好手柄拍到浓缩咖啡流入杯中，用连贯动作展示晨间咖啡的制作过程。',
    mode: 'import',
  },
  {
    base: 'scene-desk',
    product: '复古桌面音箱',
    market: '日本',
    selling: '以键盘作尺寸参照，用斜射光表现旋钮的细密纹理和橘色机身。',
    scores: [95, 89, 95],
  },
  {
    base: 'texture-0',
    product: '复古相机',
    market: '美国',
    selling: '突出金属拨轮和刻度细节，保留相机的完整轮廓。',
    scores: [94, 48, 59],
    blocked: true,
    error: '综合评分未达 75 分。画面裁切过多，没有完整展示商品轮廓。',
  },
  {
    base: 'scene-bath',
    product: '陶瓷洗手液瓶',
    market: '新加坡',
    selling: '保留乳白色竖纹瓶身和金色泵头，放在清晨的洗漱台上。',
    mode: 'import',
    error: '图片损坏，无法读取。请更换文件后重试。',
  },
];

export function exampleAssets(
  catalog: Catalog,
  notes: Record<string, string | (Decision & { feedback: string })>,
): Asset[] {
  const results: Asset[] = [];
  const order = [
    'copper',
    'vial-line',
    'pearl',
    'vial-freeze',
    'powder',
    'kit',
    'lab',
    'vial-series',
    'vial-copper',
    'cleanroom',
    'chamber',
    'range',
  ];
  for (const base of order) {
    const t = catalog.templates.find((t) => t.base === base);
    const e = t?.example;
    const profile = catalog.products.find((p) => p.sku === e?.sku);
    if (!t || !e || !profile) continue;
    const id = 'example-' + base;
    const clip = t.clip;
    const note = notes[clip?.id || id];
    const video = t.kind === '短视频';
    results.push({
      id,
      demo: true,
      sample: true,
      sampleBase: base,
      clip,
      sampleFile: clip ? null : e.file,
      profile,
      product: profile.name,
      market: '美国',
      channel: e.channel,
      goal: video ? '突出细节' : '新品展示',
      type: t.kind,
      style: t.style,
      template: t.title,
      parameters: t.parameters,
      mode: 'import',
      selling: e.selling,
      source: clip?.source || '内置示例',
      state: 'ready',
      stage: '已入库',
      name: clip ? clip.name.replace(/\.[^.]+$/, '.mp4') : e.file,
      linked: clip?.id || e.file,
      mime: video ? 'video/mp4' : e.file.endsWith('.png') ? 'image/png' : 'image/webp',
      poster: clip
        ? clipUrl(clip, 'poster')
        : video
          ? '/template-previews/' + base + '.webp'
          : undefined,
      file: clip ? clipUrl(clip) : '/template-previews/' + e.file,
      checks: clip?.checks,
      shots: t.scenes?.map((scene, i) => ({
        scene,
        camera: t.parameters['镜头'].split(' → ')[i],
        locked: false,
      })),
      revision: 0,
      ...(typeof note === 'string' ? { feedback: note } : note || { feedback: '' }),
    });
  }
  for (const example of examples) {
    const t = catalog.templates.find((t) => t.base === example.base);
    if (!t) continue;
    const { base, product, market, selling, blocked, error } = example;
    const video = t.kind === '短视频';
    const name = base + (video ? '.mp4' : '.webp');
    const id = 'example-' + base;
    const scores = example.scores;
    const note = notes[id];
    results.push({
      id,
      demo: true,
      product,
      market,
      selling,
      blocked,
      error,
      name,
      style: t.style,
      type: t.kind,
      template: t.title,
      series: example.series ? 'example-' + example.series : id,
      parameters: t.parameters,
      mode: example.mode || 'ai',
      state: error ? 'failed' : 'ready',
      stage: error ? (blocked ? '质量评分' : '检查上传素材') : '已入库',
      mime: video ? 'video/mp4' : 'image/webp',
      file: error ? undefined : '/template-previews/' + name,
      poster: video ? '/template-previews/' + base + '.webp' : undefined,
      source: example.mode === 'import' ? '示例文件' : '文字创作',
      ...(typeof note === 'string'
        ? { feedback: note }
        : note || { feedback: example.feedback ?? '' }),
      revision: 0,
      scores: scores
        ? {
            画面合规: scores[0],
            卖点匹配: scores[1],
            风格适配: scores[2],
            综合: Math.round((40 * scores[0] + 35 * scores[1] + 25 * scores[2]) / 10) / 10,
          }
        : undefined,
    });
  }
  return results;
}
