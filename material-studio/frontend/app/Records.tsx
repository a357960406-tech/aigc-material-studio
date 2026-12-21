import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Columns2,
  Download,
  Film,
  History,
  Image as ImageIcon,
  Layers3,
  LoaderCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Prompt } from './Campaign';
import { ClipAction } from './StudioClips';
import type { Asset } from './presets';

export function stateLabel(a: Asset) {
  return a.state === 'running'
    ? '运行中'
    : a.state === 'ready'
      ? '已入库'
      : a.blocked
        ? '校验未通过'
        : '处理失败';
}
function modeLabel(a: Asset) {
  return a.revision === undefined ? '浏览器旧记录' : a.mode === 'ai' ? 'AI 生成' : '成品导入';
}
function dateLabel(a: Asset) {
  if (!a.created) return '';
  const date = new Date(a.created.replace(' ', 'T') + 'Z');
  return isNaN(date.getTime())
    ? ''
    : date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
}
function versionLabel(a: Asset) {
  if ((a.count || 0) > 1) return '批次内 ' + a.position + '/' + a.count;
  if (a.parent) return '复用版本';
  return '';
}
function retryLabel(a: Asset) {
  return a.state === 'ready' ? '复用参数' : a.blocked ? '修改后重试' : '失败重试';
}
export function Media({ item, large = false }: { item: Asset; large?: boolean }) {
  if (!item.file)
    return item.state === 'running' ? (
      <LoaderCircle className="spinning" size={24} />
    ) : item.type === '短视频' ? (
      <Film />
    ) : (
      <ImageIcon />
    );
  if (item.mime.startsWith('video/'))
    return (
      <video
        controls={large}
        muted={!large}
        playsInline
        poster={item.poster}
        preload={item.poster && !large ? 'none' : 'metadata'}
        src={item.file + '#t=0.01'}
      />
    );
  // Serve the original local download and legacy data URLs without a remote optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={item.file} alt={item.product} loading="lazy" />;
}

function Scores({ item: a }: { item: Asset }) {
  const weights = a.rating?.weights || { 画面合规: 40, 卖点匹配: 35, 风格适配: 25 };
  const minimum = a.rating?.minimum || { 画面合规: 80, 综合: 75 };
  return (
    <div className="rating-panel">
      <div>
        <strong>{a.demo && a.scores ? '示例评分' : '质量评分'}</strong>
        {a.scores && <b>综合 {a.scores.综合} 分</b>}
      </div>
      {a.scores ? (
        <>
          {Object.entries(weights).map(([key, weight]) => (
            <div className="rating-row" key={key}>
              <span>
                {key} <small>{weight}%</small>
              </span>
              <div className="stat-track">
                <span style={{ width: a.scores![key] + '%' }} />
              </div>
              <b>{a.scores![key]}</b>
            </div>
          ))}
          <small>
            入库要求为画面合规 ≥ {minimum.画面合规} 分，综合 ≥ {minimum.综合} 分，且无风险项。
          </small>
        </>
      ) : (
        <p>
          {a.demo && a.sample
            ? '预置案例，未调用评分模型。'
            : a.revision === undefined
              ? '旧记录未保存评分。'
              : a.mode === 'import'
                ? '导入成品只做本地检查，不计算模型分数。'
                : a.state === 'running'
                  ? '等待模型返回评分。'
                  : '本次未获得模型评分。'}
        </p>
      )}
      {a.checks && <p>{a.checks}</p>}
    </div>
  );
}

type Props = {
  reasons: string[];
  library: boolean;
  showExamples: boolean;
  toggleExamples: () => void;
  jobs: Asset[];
  loading: boolean;
  initialFilter: string;
  notifications: React.ReactNode;
  create: () => void;
  reuse: (a: Asset, video?: boolean) => void;
  update: (
    a: Asset,
    feedback: string,
    decision: { adoption: string; reason: string },
  ) => Promise<void>;
  refresh: () => Promise<void>;
};
function Feedback({
  item,
  update,
  reasons,
}: {
  item: Asset;
  update: Props['update'];
  reasons: string[];
}) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [text, setText] = useState(item.feedback || '');
  const [base, setBase] = useState(item);
  const [adoption, setAdoption] = useState(item.adoption || '未标记');
  const [reason, setReason] = useState(item.reason || '');
  const changed =
    base.feedback !== text ||
    adoption !== (base.adoption || '未标记') ||
    reason !== (base.reason || '');
  const valid = adoption !== '未采纳' || (reason && (reason !== '其他' || !!text.trim()));
  async function save() {
    if (saving || !changed || !valid) return;
    setSaving(true);
    try {
      await update(base, text, { adoption, reason });
      const rev = base.revision;
      setBase({
        ...base,
        feedback: text,
        adoption,
        reason,
        revision: rev === undefined ? undefined : rev + 1,
      });
      setNotice('已保存');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '保存失败。');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="item-feedback">
      <h3>使用反馈</h3>
      <fieldset className="decision" disabled={saving}>
        <legend className="sr-only">是否采纳</legend>
        {['未标记', '已采纳', '未采纳'].map((d) => (
          <button
            key={d}
            aria-pressed={adoption === d}
            onClick={() => {
              setAdoption(d);
              if (d !== '未采纳') setReason('');
              setNotice('');
            }}
          >
            {d}
          </button>
        ))}
        {adoption === '未采纳' && (
          <label className="intake">
            未采纳原因
            <select
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setNotice('');
              }}
            >
              <option value="">请选择原因</option>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        )}
      </fieldset>
      <label>
        <span className="sr-only">使用反馈</span>
        <textarea
          maxLength={3000}
          value={text}
          disabled={saving}
          onChange={(e) => {
            setNotice('');
            setText(e.target.value);
          }}
          placeholder={reason === '其他' ? '请填写未采纳原因' : '记录投放效果或需要改进的地方'}
        />
      </label>
      <div>
        <small role="status">{notice}</small>
        <button className="plain-btn" disabled={saving || !changed || !valid} onClick={save}>
          {saving ? '正在保存…' : '保存反馈'}
        </button>
      </div>
    </div>
  );
}
function Detail({
  item: a,
  reasons,
  update,
  reuse,
  compare,
  compact,
}: {
  item: Asset;
  reasons: string[];
  update: Props['update'];
  reuse: Props['reuse'];
  compare?: () => void;
  compact: boolean;
}) {
  return (
    <article className="item-detail">
      {a.file && (
        <div className="large-media">
          <Media item={a} large />
        </div>
      )}
      <div className="item-facts">
        <div className="item-title">
          <h2>{a.product}</h2>
          {(a.demo || a.sample) && (
            <span className="demo-label">{a.clip ? '实拍示例' : '模拟案例'}</span>
          )}
          <span className={'task-state ' + a.state}>{stateLabel(a)}</span>
        </div>
        <p>
          {a.type} · {a.market} · {modeLabel(a)} · {a.template}
        </p>
        <small>
          {a.clip
            ? `实拍示例 · ${a.clip.seconds} 秒 · ${a.clip.width} × ${a.clip.height}`
            : a.sampleFile && a.type === '短视频'
              ? '三维示意动画 · 非工厂实拍'
              : a.demo
                ? '素材和任务记录用于演示，不计入真实统计。'
                : dateLabel(a)}
          　{versionLabel(a)}
        </small>
        {a.state === 'running' && <p role="status">{a.stage || '等待处理'}…</p>}
        {a.error && (
          <p className="failure">
            {a.stage && a.stage + ' · '}
            {a.error}
          </p>
        )}
        <div className="item-actions">
          {a.file && (
            <a className="plain-btn" href={a.file} download={a.name}>
              <Download size={15} />
              下载素材
            </a>
          )}
          {a.sampleBase && !compact && a.type === '短视频' && (
            <ClipAction base={a.sampleBase} label={a.clip ? '更换实拍' : '换成实拍'} />
          )}
          {a.file && a.type !== '短视频' && !compact && (
            <button className="plain-btn video-action" onClick={() => reuse(a, true)}>
              <Film size={15} />
              用图做视频
            </button>
          )}
          {a.state !== 'running' && a.revision !== undefined && (
            <button className="plain-btn" onClick={() => reuse(a)}>
              {retryLabel(a)}
            </button>
          )}
          {compare && (
            <button className="plain-btn" onClick={compare}>
              同组对比
            </button>
          )}
        </div>
        {a.channel && (
          <div className="profile-info">
            <strong>
              {a.channel} · {a.goal}
            </strong>
            {a.profile && (
              <p>
                {a.profile.sku} · 版本 {a.profile.version} · {a.profile.form}
                <br />
                {a.profile.appearance}
              </p>
            )}
            {a.models &&
              Object.entries(a.models).map(([role, name]) => (
                <small key={role}>
                  {role}　{name}
                  <br />
                </small>
              ))}
          </div>
        )}
        <Scores item={a} />
        {a.file && !compact && <Feedback item={a} update={update} reasons={reasons} />}
        <h3>核心卖点</h3>
        <p className="detail-selling">{a.selling}</p>
        {a.source && (
          <small>
            来源　{a.source} {a.inputName}
          </small>
        )}
        {a.parameters && (
          <>
            <h3>{a.clip ? '生成模板参数（不改变实拍文件）' : '模板参数'}</h3>
            <dl className="params">
              {Object.entries(a.parameters).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {!!a.shots?.length && (
          <div className="shot-summary">
            <h3>分镜方案</h3>
            {a.shots.map((shot, i) => (
              <p key={i}>
                <b>
                  {['0–2', '2–5', '5–8'][i]} 秒 · {shot.camera}
                </b>
                　{shot.scene}
              </p>
            ))}
          </div>
        )}
        {a.prompt && <Prompt text={a.prompt} />}
        {compact && a.feedback && <p>使用反馈　{a.feedback}</p>}
      </div>
    </article>
  );
}
function exportSet(items: Asset[]) {
  const samples = items
    .filter((a) => !a.demo && !a.sample && a.revision !== undefined && a.state === 'ready')
    .map((a) => ({
      id: a.id,
      product: a.product,
      market: a.market,
      channel: a.channel,
      goal: a.goal,
      type: a.type,
      template: a.template,
      selling: a.selling,
      parameters: a.parameters,
      shots: a.shots,
      file: a.file,
      mode: a.mode,
      models: a.models,
      scores: a.scores ?? null,
      rating: a.rating,
      adoption: a.adoption || '未标记',
      reason: a.reason,
      feedback: a.feedback,
    }));
  const uri = URL.createObjectURL(
    new Blob([JSON.stringify({ exported: new Date().toISOString(), samples }, null, 2)], {
      type: 'application/json',
    }),
  );
  const link = document.createElement('a');
  link.href = uri;
  link.download = '素材评测集-' + samples.length + '份.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(uri), 1000);
}

export function Records({
  notifications,
  library,
  reasons,
  showExamples,
  toggleExamples,
  jobs,
  loading,
  create,
  reuse,
  update,
  initialFilter,
  refresh,
}: Props) {
  const [state, setState] = useState(initialFilter);
  const [adoption, setAdoption] = useState('');
  const [channel, setChannel] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [market, setMarket] = useState('');
  const [mode, setMode] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [view, setView] = useState<string[]>([]);
  const all = jobs.filter((a) => !library || a.state === 'ready');
  const visible = all.filter(
    (a) =>
      (!state || stateLabel(a) === state) &&
      (!kind || a.type === kind) &&
      (!adoption || (a.adoption || '未标记') === adoption) &&
      (!channel || a.channel === channel) &&
      (!market || a.market === market) &&
      (!mode || modeLabel(a) === mode) &&
      [
        a.product,
        a.selling,
        a.template,
        a.name,
        a.feedback,
        a.market,
        a.inputName,
        a.reason,
        a.channel,
        a.profile?.sku,
        a.goal,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const statuses = ['运行中', '已入库', '校验未通过', '处理失败'];
  function toggle(id: string) {
    setChosen((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : prev.length < 3 ? [...prev, id] : prev,
    );
  }
  function compareButton(a: Asset) {
    if (!a.file) return null;
    const on = chosen.includes(a.id);
    return (
      <button
        className="compare-btn"
        aria-pressed={on}
        disabled={!on && chosen.length >= 3}
        onClick={() => toggle(a.id)}
      >
        {on ? <Check size={15} /> : <Columns2 size={15} />}
        {on ? '已选' : '对比'}
      </button>
    );
  }
  return (
    <section className="body library-body records">
      <div className="heading">
        <div>
          <h1>{library ? '素材库' : '生成历史'}</h1>
          <p>
            {library
              ? '查看已入库的素材，下载成品或记录反馈。'
              : '跟踪生成与导入任务，查看校验结果或复用参数。'}
          </p>
        </div>
        <div className="record-controls">
          <button
            className="examples-toggle"
            role="switch"
            aria-checked={showExamples}
            title="示例为模拟数据，不计入模板使用统计"
            onClick={() => {
              setChosen([]);
              setChannel('');
              setAdoption('');
              setMarket('');
              setMode('');
              toggleExamples();
            }}
          >
            <span aria-hidden="true" />
            显示示例
          </button>
          <button className="plain-btn" aria-label="刷新记录" onClick={() => void refresh()}>
            <RefreshCw size={15} />
            {all.length} {library ? '份素材' : '个任务'}
          </button>
          {notifications}
        </div>
      </div>
      {!library && (
        <div className="state-tabs">
          {['', ...statuses].map((s) => (
            <button key={s} aria-pressed={s === state} onClick={() => setState(s)}>
              {s || '全部'}{' '}
              <span>{s ? all.filter((a) => stateLabel(a) === s).length : all.length}</span>
            </button>
          ))}
        </div>
      )}
      {!!all.length && (
        <div className="record-filters intake">
          <label>
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索记录"
              placeholder="搜索商品、模板、卖点或反馈"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {all.some((a) => a.channel) && (
            <select
              aria-label="筛选渠道"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="">全部渠道</option>
              {[...new Set(all.map((a) => a.channel).filter(Boolean))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <select aria-label="筛选类型" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">所有类型</option>
            {['产品图', '场景图', '短视频'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select aria-label="筛选市场" value={market} onChange={(e) => setMarket(e.target.value)}>
            <option value="">全部市场</option>
            {[...new Set(all.map((a) => a.market).filter(Boolean))].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <select aria-label="筛选方式" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="">创作方式</option>
            {[...new Set(all.map(modeLabel))].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      )}
      {library && !!all.length && (
        <div className="decision-filter">
          <div className="state-tabs">
            {['', '已采纳', '未采纳', '未标记'].map((d) => (
              <button key={d} aria-pressed={adoption === d} onClick={() => setAdoption(d)}>
                {d || '全部'}
              </button>
            ))}
          </div>
          <button
            className="plain-btn"
            disabled={!visible.some((a) => !a.demo && !a.sample && a.revision !== undefined)}
            title="导出当前筛选结果中的真实入库记录，不含示例和媒体文件"
            onClick={() => exportSet(visible)}
          >
            <Download size={14} />
            导出评测集
          </button>
        </div>
      )}
      {chosen.length > 0 && (
        <div className="compare-tray">
          <span>已选 {chosen.length}/3</span>
          <button onClick={() => setChosen([])}>清空</button>
          <button className="primary" disabled={chosen.length < 2} onClick={() => setView(chosen)}>
            对比版本
          </button>
        </div>
      )}
      {!visible.length ? (
        !all.length ? (
          <div className="gallery-cards">
            <button className="empty card" disabled={loading} onClick={create}>
              {library ? (
                <Layers3 size={28} strokeWidth={1.5} />
              ) : (
                <History size={28} strokeWidth={1.5} />
              )}
              <strong>{loading ? '正在读取…' : library ? '暂无素材' : '暂无任务'}</strong>
              {!loading && (
                <span>
                  去创作台 <ArrowRight size={14} />
                </span>
              )}
            </button>
          </div>
        ) : (
          <div className="no-results">
            {state === '运行中' && !all.some((a) => a.state === 'running')
              ? '当前没有运行中的任务。'
              : '没有匹配的记录。'}
            <button
              onClick={() => {
                setState('');
                setMarket('');
                setKind('');
                setMode('');
                setQuery('');
                setAdoption('');
                setChannel('');
              }}
            >
              查看全部
            </button>
          </div>
        )
      ) : library ? (
        <div className="gallery-cards">
          {visible.map((a) => (
            <article className="library-tile" key={a.id}>
              <button
                onClick={() => setView([a.id])}
                aria-label={'预览 ' + a.product + ' · ' + a.template}
              >
                <div className="tile-image">
                  <Media item={a} />
                  {(a.demo || a.sample) && <span className="demo-label">示例</span>}
                  {a.type === '短视频' && <Film size={18} />}
                </div>
                <strong>{a.product}</strong>
                <p>
                  {a.channel || a.type} · {a.market} · {a.template}
                  {a.adoption && a.adoption !== '未标记' ? ' · ' + a.adoption : ''}
                </p>
              </button>
              <div className="tile-tools">
                <button onClick={() => setView([a.id])}>
                  {a.scores ? '评分 ' + a.scores.综合 : '详情与反馈'}
                </button>
                {compareButton(a)}
                <a aria-label={'下载 ' + a.product} href={a.file} download={a.name}>
                  <Download size={16} />
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="history-list">
          {visible.map((a) => (
            <article className="task-row" key={a.id}>
              <button
                className="row-thumb"
                onClick={() => setView([a.id])}
                aria-label={'查看 ' + a.product}
              >
                <Media item={a} />
              </button>
              <div className="row-info">
                <div className="item-title">
                  <button onClick={() => setView([a.id])}>
                    <strong>{a.product}</strong>
                  </button>
                  <span className={'task-state ' + a.state}>{stateLabel(a)}</span>
                  {a.scores && <span>{a.scores.综合} 分</span>}
                </div>
                <p>
                  {a.type} · {a.template} · {a.market} · {modeLabel(a)}
                  {a.channel ? ' · ' + a.channel : ''}
                </p>
                <small>
                  {(a.demo || a.sample) && <span className="demo-label">示例</span>}
                  {dateLabel(a)}　{versionLabel(a)}
                </small>
                {a.state === 'running' && <p className="running-text">{a.stage || '等待处理'}…</p>}
                {a.error && <p className="failure">{a.error}</p>}
              </div>
              <div className="row-tools">
                {compareButton(a)}
                <button onClick={() => setView([a.id])}>{a.scores ? '评分详情' : '详情'}</button>
                {a.state !== 'running' && a.revision !== undefined && (
                  <button className="plain-btn" onClick={() => reuse(a)}>
                    {retryLabel(a)}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <RecordDialog
        reasons={reasons}
        view={view}
        setView={setView}
        jobs={jobs}
        update={update}
        reuse={reuse}
      />
    </section>
  );
}

export function RecordDialog({
  view,
  reasons,
  setView,
  jobs,
  update,
  reuse,
}: Pick<Props, 'jobs' | 'update' | 'reuse' | 'reasons'> & {
  view: string[];
  setView: (ids: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = view.flatMap((id) => jobs.filter((a) => a.id === id));
  const single = detail.length === 1;
  useEffect(() => {
    if (view.length && dialog.current) {
      if (!dialog.current.open) dialog.current.showModal();
      dialog.current.scrollTop = 0;
    }
  }, [view]);
  return (
    <dialog
      ref={dialog}
      aria-label={single ? '任务详情' : '版本对比'}
      className="remix-dialog record-dialog"
      onClose={() => setView([])}
    >
      <div className="remix-header">
        <h2>{single ? '任务详情' : '版本对比'}</h2>
        <button aria-label="关闭详情" onClick={() => dialog.current?.close()}>
          <X size={18} />
        </button>
      </div>
      <div
        className={'record-details ' + (single ? 'single' : 'multi')}
        style={{ '--count': detail.length } as React.CSSProperties}
      >
        {detail.map((a) => {
          const related = jobs.filter(
            (b) => b.file && b.id !== a.id && (b.series || b.id) === (a.series || a.id),
          );
          return (
            <Detail
              key={a.clip?.id || a.id}
              item={a}
              update={update}
              reasons={reasons}
              reuse={(item, video) => {
                dialog.current?.close();
                reuse(item, video);
              }}
              compact={!single}
              compare={
                single && a.file && related.length
                  ? () => setView([a.id, ...related.slice(0, 2).map((b) => b.id)])
                  : undefined
              }
            />
          );
        })}
      </div>
    </dialog>
  );
}
