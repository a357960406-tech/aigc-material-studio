import { publicDemo, studioRequest } from './presets';
// Sample the central area to describe visible colours, without inferring materials or performance.
async function palette(file: File) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('无法读取图片');
  ctx.drawImage(
    image,
    image.width * 0.25,
    image.height * 0.25,
    image.width * 0.5,
    image.height * 0.5,
    0,
    0,
    32,
    32,
  );
  image.close();
  const { data } = ctx.getImageData(0, 0, 32, 32);
  const counts = new Map<string, number>();
  for (let n = 0; n < data.length; n += 4) {
    if (data[n + 3] < 180) continue;
    const [r, g, b] = data.slice(n, n + 3);
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      range = max - min;
    let color = '';
    if (range < 22) color = max < 65 ? '黑' : max > 215 ? '白' : '灰';
    else {
      const hue =
        (360 +
          60 *
            (max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range)) %
        360;
      color =
        hue < 15 || hue >= 345
          ? '红'
          : hue < 45
            ? '橙'
            : hue < 66
              ? '黄'
              : hue < 160
                ? '绿'
                : hue < 195
                  ? '青'
                  : hue < 250
                    ? '蓝'
                    : hue < 290
                      ? '紫'
                      : '粉';
    }
    counts.set(color, (counts.get(color) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([, count]) => count > 50)
    .slice(0, 2)
    .map(([color]) => color);
}
export async function photoDraft(file: File, ai = false) {
  if (ai)
    return studioRequest<{ text: string; method: string }>('visual-features?ai=true', {
      method: 'POST',
      body: file,
    });
  const colors = await palette(file);
  const parts = colors.length
    ? ['画面中央以' + colors.join('、') + '色调为主，可突出商品配色。']
    : [];
  let method = '画面取色';
  try {
    const res = publicDemo
      ? null
      : await fetch('/api/studio/visual-features', { method: 'POST', body: file });
    if (res?.ok) {
      const { words, labels } = (await res.json()) as { words: string[]; labels: string[] };
      if (words.length)
        parts.push('图中可见文字「' + words.slice(0, 3).join(' / ') + '」，请核对后使用。');
      if (labels.length)
        parts.push(
          '可见外观线索：' +
            labels
              .slice(0, 3)
              .map((s) => s.replaceAll('_', ' '))
              .join('、') +
            '。',
        );
      if (words.length || labels.length) method = '本机看图识别';
    }
  } catch {
    /* The measured palette remains available offline. */
  }
  if (!parts.length) throw Error('画面线索不足，请手动填写商品卖点。');
  return { text: parts.join('\n'), method };
}
