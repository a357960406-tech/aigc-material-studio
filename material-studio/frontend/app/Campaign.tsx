import { useEffect, useState, useRef } from 'react';
import {
  Box,
  ChevronRight,
  Clipboard,
  FilePenLine,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { studioRequest, type Product, type Plan, type Draft, type Shot } from './presets';
import { DocumentImport } from './StudioTools';

const empty: Product = {
  sku: '',
  name: '',
  form: '',
  appearance: '',
  selling: '',
  avoid: '',
  audience: '',
  version: 0,
};
const labels = [
  ['sku', '商品编号', '例如 P-001', 40],
  ['name', '商品名称', '例如 肽类冻干粉', 150],
  ['form', '商品形态与规格', '例如 白色干粉，单瓶分装', 100],
  ['audience', '目标买家（可选）', '例如 海外化妆品原料采购商', 100],
  ['appearance', '必须保留的外观', '例如 透明玻璃瓶，银色瓶盖，粉末位于瓶底', 300],
  ['selling', '商品卖点', '填写已核实的产品特点', 1000],
  ['avoid', '禁用词与画面元素（可选）', '多个词用顿号分隔，例如 滴管、液滴', 240],
] as const;

export function Products({
  products,
  current,
  apply,
  saved,
  name,
  selling,
}: {
  products: Product[];
  current: Product | null;
  apply: (p: Product | null) => void;
  saved: (p: Product) => void;
  name: string;
  selling: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [edit, setEdit] = useState<Product | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function choose(p: Product | null) {
    apply(p);
    dialog.current?.close();
  }
  async function save() {
    if (!edit || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await studioRequest<Product>('products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit),
      });
      saved(next);
      choose(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试。');
    } finally {
      setBusy(false);
    }
  }
  const list = products.filter((p) =>
    (p.sku + ' ' + p.name).toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <button
        type="button"
        className="products-trigger"
        aria-haspopup="dialog"
        onClick={() => {
          setQuery('');
          setError('');
          setEdit(null);
          dialog.current?.showModal();
        }}
      >
        <Box size={16} />
        <span>{current ? current.name : '商品资料'}</span>
        <ChevronRight size={14} />
      </button>
      <dialog
        ref={dialog}
        className="remix-dialog product-dialog"
        aria-label="商品资料"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="remix-header">
          <h2>{edit ? (edit.version ? '编辑商品' : '新建商品') : '商品资料'}</h2>
          <button
            type="button"
            disabled={busy}
            aria-label="关闭商品资料"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {!edit ? (
          <div className="sku-panel">
            <div className="sku-actions">
              <input
                type="search"
                aria-label="搜索商品"
                placeholder="搜索商品名称或编号"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                className="plain-btn"
                onClick={() =>
                  setEdit({
                    ...empty,
                    name: current ? '' : name,
                    selling: current ? '' : selling.slice(0, 1000),
                  })
                }
              >
                <Plus size={16} />
                新建商品
              </button>
            </div>
            <small>选用后带入商品名称、卖点和外观要求。切换商品会更新当前卖点。</small>
            {current && (
              <button className="text-action" onClick={() => choose(null)}>
                解除关联并保留文案
              </button>
            )}
            {!list.length && <p>没有匹配的商品</p>}
            {list.map((p) => (
              <article key={p.sku}>
                <div className="sku-title">
                  <strong>{p.name}</strong>
                  <small>
                    {p.sku} · {/^DEMO-P0[123]$/.test(p.sku) ? '示例' : '版本 ' + p.version}
                  </small>
                </div>
                <p>
                  {p.form}　{p.audience}
                </p>
                <p>{p.appearance}</p>
                <p>{p.selling}</p>
                {p.avoid && <small>避开　{p.avoid}</small>}
                <div className="sku-buttons">
                  <button
                    onClick={() =>
                      setEdit(/^DEMO-P0[123]$/.test(p.sku) ? { ...p, sku: '', version: 0 } : p)
                    }
                  >
                    {/^DEMO-P0[123]$/.test(p.sku) ? '复制新建' : '编辑资料'}
                  </button>
                  <button className="primary" onClick={() => choose(p)}>
                    用于创作
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <form
            className="intake sku-panel"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy}>
              <DocumentImport
                apply={(f) =>
                  setEdit({
                    ...edit,
                    name: (edit.name || f.product).slice(0, 150),
                    selling: [edit.selling, f.selling].filter(Boolean).join('\n').slice(0, 1000),
                  })
                }
              />
              <div className="fields">
                {labels.map(([key, label, placeholder, max]) => {
                  const props = {
                    placeholder,
                    value: edit[key],
                    maxLength: max,
                    required: !['avoid', 'audience'].includes(key),
                    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                      setEdit({ ...edit, [key]: e.target.value }),
                  };
                  return (
                    <label key={key} className={max >= 240 ? 'wide' : ''}>
                      {label}
                      {max >= 300 ? (
                        <textarea {...props} />
                      ) : (
                        <input {...props} disabled={!!edit.version && key === 'sku'} />
                      )}
                    </label>
                  );
                })}
              </div>
              {error && (
                <p className="failure" role="alert">
                  {error}
                </p>
              )}
              <div className="sku-buttons">
                <button
                  type="button"
                  onClick={() => {
                    setEdit(null);
                    setError('');
                  }}
                >
                  返回
                </button>
                <button type="submit" className="primary">
                  {busy ? '保存中…' : '保存并使用'}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </dialog>
    </>
  );
}

export function usePlan(body: string, catalog: unknown) {
  const [result, setResult] = useState<{ key: string; plan?: Plan; error?: string }>();
  useEffect(() => {
    if (!body) return;
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const plan = await studioRequest<Plan>('plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: abort.signal,
        });
        if (!abort.signal.aborted) setResult({ key: body, plan });
      } catch (e) {
        if (!abort.signal.aborted)
          setResult({ key: body, error: e instanceof Error ? e.message : '方案读取失败' });
      }
    }, 240);
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [body, catalog]);
  return result?.key === body ? result : undefined;
}

const times = ['0–2 秒', '2–5 秒', '5–8 秒'];
const names = ['开场', '特写', '收尾'];
const alternates = [
  [
    ['正面推近', '由远及近，突出商品的完整轮廓和主色'],
    ['侧向滑动', '商品从画面侧面进入，焦点落在正面'],
  ],
  [
    ['微距移焦', '从包装边缘移焦到商品最具辨识度的细节'],
    ['近景环绕', '借侧光呈现商品的表面质感，保持原有形态'],
  ],
  [
    ['平视定镜', '回到完整商品，画面上方预留文案空间'],
    ['缓慢拉远', '主体保持居中，交代环境并定格一秒'],
  ],
];
export function Storyboard({
  shots,
  change,
  focusShot,
}: {
  shots: Shot[];
  change: (s: Shot[]) => void;
  focusShot: number | null;
}) {
  const timeline = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusShot === null) return;
    const row = timeline.current?.querySelectorAll('.shot-row')[focusShot];
    row?.scrollIntoView({ block: 'center' });
    row?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
  }, [focusShot]);
  function edit(index: number, patch: Partial<Shot>) {
    change(shots.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }
  return (
    <div className="storyboard" ref={timeline}>
      <div className="sku-title">
        <h2>视频分镜</h2>
        <small>3 个镜头 · 8 秒</small>
      </div>
      <small>按时间段编辑画面，锁定可防止误改。换方案仅替换本段文字。</small>
      <div className="shot-timeline">
        {times.map((time, i) => (
          <span key={time}>
            {time} · {names[i]}
          </span>
        ))}
      </div>
      {shots.map((s, i) => (
        <div className="shot-row" key={i}>
          <div className="shot-head">
            <b>{times[i]}</b>
            <input
              maxLength={60}
              aria-label={names[i] + '运镜'}
              placeholder="运镜"
              disabled={s.locked}
              value={s.camera}
              onChange={(e) => edit(i, { camera: e.target.value })}
            />
            <button
              className="text-action"
              disabled={s.locked}
              onClick={() => {
                const [camera, scene] = alternates[i][s.camera === alternates[i][0][0] ? 1 : 0];
                edit(i, { camera, scene });
              }}
            >
              <RefreshCw size={12} />
              换方案
            </button>
            <button
              aria-label={(s.locked ? '解锁' : '锁定') + names[i]}
              aria-pressed={s.locked}
              onClick={() => edit(i, { locked: !s.locked })}
            >
              {s.locked ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}
            </button>
          </div>
          <textarea
            maxLength={200}
            rows={2}
            aria-label={names[i] + '画面'}
            value={s.scene}
            disabled={s.locked}
            onChange={(e) => edit(i, { scene: e.target.value })}
          />
        </div>
      ))}
    </div>
  );
}

export function Prompt({ text }: { text: string }) {
  const [state, setState] = useState('');
  return (
    <details className="prompt-view" onToggle={() => setState('')}>
      <summary>查看生成提示词</summary>
      <p>{text}</p>
      <button
        className="text-action"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState('已复制');
          } catch {
            setState('请选中上方文字复制');
          }
        }}
      >
        <Clipboard size={14} />
        {state || '复制提示词'}
      </button>
    </details>
  );
}

export function PlanView({ plan, mode }: { plan: Plan; mode: string }) {
  return (
    <>
      <h2 className="remix-params-heading">{mode === 'import' ? '方案参数' : '生成参数'}</h2>
      <p className="channel-note">
        {plan.channel} · {plan.direction}
        {mode === 'import' ? '。导入保留原文件，参数仅用于复用。' : ''}
      </p>
      <dl className="params">
        {Object.entries(plan.parameters).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {mode === 'ai' && (
        <p className="model-route">
          {Object.entries(plan.models).map(([role, model]) => (
            <span key={role}>
              {role}　{model}
            </span>
          ))}
        </p>
      )}
      <Prompt text={plan.prompt} />
      {!plan.flags.length && (
        <p className="plan-ok">
          <ShieldCheck size={15} />
          文案预检未发现冲突
        </p>
      )}
    </>
  );
}

export function DraftList({ drafts, open }: { drafts: Draft[]; open: (d: Draft) => void }) {
  const [all, setAll] = useState(false);
  if (!drafts.length) return null;
  return (
    <section className="draft-list">
      <div className="sku-title">
        <strong>方案草稿 · {drafts.length}</strong>
        {drafts.length > 3 && (
          <button className="text-action" onClick={() => setAll(!all)}>
            {all ? '收起' : '查看全部'}
          </button>
        )}
      </div>
      <div>
        {(all ? drafts : drafts.slice(0, 3)).map((d) => (
          <button key={d.id} onClick={() => open(d)}>
            <FilePenLine size={17} />
            <span>
              <strong>{d.product}</strong>
              <small>
                {d.type} · {d.channel} · {d.type === '短视频' && d.profile ? d.style : d.template}
              </small>
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
    </section>
  );
}
