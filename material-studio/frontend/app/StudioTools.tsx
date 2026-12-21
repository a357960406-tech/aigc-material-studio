import { useRef, useState } from 'react';
import { ChartNoAxesColumn, FileText, X } from 'lucide-react';
import { publicDemo, studioRequest, type Asset, type Catalog, type Kind, type Template } from './presets';

type Facts = { product: string; selling: string; excerpt: boolean };
export function DocumentImport({ apply }: { apply: (facts: Facts) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function read(file?: File) {
    if (!file) return;
    setError('');
    setFacts(null);
    if (file.size > 5 * 1024 * 1024) {
      setError('说明书不能超过 5 MB。');
      return;
    }
    const body = new FormData();
    body.set('file', file);
    setBusy(true);
    try {
      setFacts(await studioRequest<Facts>('document', { method: 'POST', body }));
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取文档失败。');
    } finally {
      setBusy(false);
    }
  }
  if (publicDemo) return null;
  return (
    <div className="doc-tool">
      <input
        hidden
        ref={input}
        type="file"
        accept=".docx,.pdf,.txt,.md"
        aria-label="选择产品说明书"
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        className="doc-button"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <FileText size={15} />
        {busy ? '正在读取…' : '从说明书提取'}
      </button>
      <small>PDF、DOCX、TXT、MD · 本地读取，最多 5 MB</small>
      {error && <p role="alert">{error}</p>}
      {facts && (
        <div className="draft">
          <b>{facts.excerpt ? '说明书摘录' : '商品信息草稿'} · 请核对</b>
          {facts.product && <p>商品名称　{facts.product}</p>}
          {facts.selling && <p>{facts.selling}</p>}
          <button
            type="button"
            onClick={() => {
              apply(facts);
              setFacts(null);
            }}
          >
            填入空白名称并追加卖点
          </button>
          <button type="button" onClick={() => setFacts(null)}>
            取消
          </button>
        </div>
      )}
    </div>
  );
}

type BatchProps = {
  mode: 'import' | 'ai';
  video: boolean;
  file: File | null;
  files: File[];
  setFiles: (files: File[]) => void;
  template: Template;
  templates: Template[];
  styles: string[];
  setStyles: (value: string[]) => void;
};
export function BatchOptions({
  mode,
  video,
  file,
  files,
  setFiles,
  template,
  templates,
  styles,
  setStyles,
}: BatchProps) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const accept = video ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp';
  function select(list: FileList | null) {
    if (!list?.length) return;
    const more = Array.from(list);
    if (files.length + more.length > 3) {
      setError('每批含首份文件最多 4 份。');
      return;
    }
    if (more.some((f) => !accept.split(',').includes(f.type) || !f.size || f.size > 3 * 1024 * 1024)) {
      setError(video ? '请选择 3 MB 以内的 MP4 或 WebM。' : '请选择 3 MB 以内的 JPG、PNG 或 WebP。');
      return;
    }
    setFiles([...files, ...more]);
    setError('');
  }
  if (mode === 'import')
    return file ? (
      <div className="batch-import">
        <input
          hidden
          type="file"
          ref={input}
          multiple
          accept={accept}
          aria-label="选择更多成品"
          onChange={(e) => {
            select(e.target.files);
            e.target.value = '';
          }}
        />
        <button disabled={files.length >= 3} onClick={() => input.current?.click()}>
          ＋ 批量导入同款成品　{files.length + 1}/4
        </button>
        {files.map((f, i) => (
          <div className="more-file" key={i}>
            <span>{f.name}</span>
            <button
              aria-label={'移除 ' + f.name}
              onClick={() => {
                setError('');
                setFiles(files.filter((_, n) => n !== i));
              }}
            >
              <X size={15} />
            </button>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
        {!!files.length && <small>整批共用商品信息、模板和来源，逐份校验。</small>}
      </div>
    ) : null;
  return (
    <div className="batch-styles">
      <strong>批量生成</strong>
      <small>当前模板已选，可再选 3 种风格{video ? '。新增模板使用各自的默认分镜。' : ''}</small>
      <div>
        {templates
          .filter((t) => t.style !== template.style)
          .map((t) => (
            <button
              key={t.style}
              disabled={styles.length >= 3 && !styles.includes(t.style)}
              aria-pressed={styles.includes(t.style)}
              onClick={() =>
                setStyles(
                  styles.includes(t.style) ? styles.filter((s) => s !== t.style) : [...styles, t.style],
                )
              }
            >
              {styles.includes(t.style) ? '✓ ' : '＋ '}
              {t.title}
            </button>
          ))}
      </div>
      <p>
        共 {styles.length + 1} 个{video ? '视频' : '图片'}任务，每个任务会调用
        {video ? (file ? '视频' : '图片、视频') : '图片'}和视觉模型，分别计费。
      </p>
    </div>
  );
}

export function TemplateStats({
  jobs,
  type,
  catalog,
}: {
  jobs: Asset[];
  type: Kind;
  catalog: Catalog | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const rows = new Map<string, Asset[]>();
  for (const t of [...(catalog?.templates || []), ...(catalog?.saved || [])]) {
    if (t.kind === type) rows.set(t.title, []);
  }
  for (const a of jobs) {
    if (a.type !== type || a.revision === undefined || a.sample || a.demo) continue;
    if (!rows.has(a.template)) rows.set(a.template, []);
    rows.get(a.template)!.push(a);
  }
  return (
    <>
      <button className="plain-btn" onClick={() => ref.current?.showModal()}>
        <ChartNoAxesColumn size={16} />
        使用统计
      </button>
      <dialog ref={ref} className="remix-dialog stats-dialog" aria-label="模板使用统计">
        <div className="remix-header">
          <h2>{type} · 模板使用统计</h2>
          <button aria-label="关闭统计" onClick={() => ref.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="stats-content">
          {[...rows]
            .sort((a, b) => b[1].length - a[1].length)
            .map(([title, items]) => {
              const scores = items.flatMap((i) =>
                typeof i.scores?.综合 === 'number' ? [i.scores.综合] : [],
              );
              const decisions = items.filter((a) => a.adoption === '已采纳' || a.adoption === '未采纳');
              const adopted = decisions.filter((a) => a.adoption === '已采纳').length;
              const reasons = [...new Set(decisions.map((a) => a.reason).filter(Boolean))];
              const n = items.length;
              const ai = items.filter((a) => a.mode === 'ai').length;
              const ready = items.filter((a) => a.state === 'ready').length;
              return (
                <section key={title}>
                  <div>
                    <strong>{title}</strong>
                    <span>{n} 次使用</span>
                  </div>
                  <div className="stat-track">
                    <span style={{ width: (n ? (100 * ready) / n : 0) + '%' }} />
                  </div>
                  <p>
                    AI 生成 {ai}　导入 {n - ai}　已入库 {ready}　反馈{' '}
                    {
                      items.filter(
                        (a) => a.feedback?.trim() || a.adoption === '已采纳' || a.adoption === '未采纳',
                      ).length
                    }
                  </p>
                  <p>
                    {decisions.length
                      ? '采纳率 ' +
                        Math.round((100 * adopted) / decisions.length) +
                        '% · 已采纳 ' +
                        adopted +
                        ' / 已标记 ' +
                        decisions.length
                      : '暂无采纳数据'}
                  </p>
                  {!!reasons.length && (
                    <p>
                      未采纳原因　
                      {reasons
                        .map((r) => r + ' × ' + decisions.filter((a) => a.reason === r).length)
                        .join('　')}
                    </p>
                  )}
                  {!!scores.length && (
                    <p>
                      综合均分 {(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)} 分 ·
                      已评分 {scores.length} 份
                    </p>
                  )}
                </section>
              );
            })}
          <small>
            每份任务计一次，包含运行中和未通过的任务。色条表示已入库占比。均分仅统计有模型评分的结果。采纳率按已采纳数除以已标记数计算。所有指标均排除示例。
          </small>
        </div>
      </dialog>
    </>
  );
}
