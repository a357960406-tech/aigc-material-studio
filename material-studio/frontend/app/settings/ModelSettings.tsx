'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  CircleCheck,
  CircleDashed,
  Clapperboard,
  ImagePlus,
  Images,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  MonitorCheck,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
} from 'lucide-react';
import { publicDemo, studioRequest, StudioError } from '../presets';
import './settings.css';

const tasks = [
  {
    key: 'image_t2i',
    title: '文生图',
    text: '用文字生成图片或视频首帧。',
    icon: ImagePlus,
  },
  { key: 'image_it2i', title: '图生图', text: '保留商品外观，调整背景和构图。', icon: Images },
  {
    key: 'video_first_frame',
    title: '首帧生视频',
    text: '生成 8 秒竖屏短片 · 720P',
    icon: Clapperboard,
  },
  {
    key: 'vlm',
    title: '看图与评测',
    text: '从图片提取卖点，为生成结果评分。',
    icon: ScanEye,
  },
] as const;
type Slot = (typeof tasks)[number]['key'];
type Model = { id: string; label: string; provider: string };
type Config = {
  selected: Record<Slot, string>;
  locked: Slot[];
  options: Record<Slot, Model[]>;
  fixed: Record<string, string>;
  credentials: Record<string, Record<string, { set: boolean; locked: boolean }>>;
};
const names: Record<string, string> = {
  dashscope: '阿里云百炼',
  ark: '火山方舟',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  kling: '可灵',
  openai_compatible: 'OpenAI 兼容服务',
};
const keyNames: Record<string, string> = {
  api_key: 'API Key',
  access_key: 'Access Key',
  secret_key: 'Secret Key',
};
const providerName = (provider: string) => names[provider] || provider;

export function ModelSettings({
  onSaved,
  onDirty,
}: {
  onSaved: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [config, setConfig] = useState<Config>();
  const [retry, setRetry] = useState(0);
  const [models, setModels] = useState<Partial<Record<Slot, string>>>({});
  const [credentials, setCredentials] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const dirty = !!Object.keys(models).length || !!Object.keys(credentials).length;
  useEffect(() => {
    const abort = new AbortController();
    studioRequest<Config>('model-settings', { signal: abort.signal })
      .then((data) => {
        if (!abort.signal.aborted) setConfig(data);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError('暂时无法读取模型设置，请确认本机服务已启动。');
      });
    return () => abort.abort();
  }, [retry]);
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      onDirty(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, onDirty]);

  function reset() {
    setError('');
    setSuccess(false);
    setModels({});
    setCredentials({});
  }
  function editKey(provider: string, key: string, value: string) {
    setSuccess(false);
    setError('');
    const fields = { ...credentials[provider] };
    if (value) fields[key] = value;
    else delete fields[key];
    const next = { ...credentials };
    if (Object.keys(fields).length) next[provider] = fields;
    else delete next[provider];
    setCredentials(next);
  }
  async function save() {
    if (!config || !dirty || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await studioRequest<Config>('model-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ models, credentials }),
      });
      setConfig(data);
      reset();
      setSuccess(true);
      onSaved();
    } catch (e) {
      setError(e instanceof StudioError ? e.message : '未能确认保存结果，请重新读取设置。');
    } finally {
      setBusy(false);
    }
  }
  const selected = { ...config?.selected, ...models };
  const usage = new Map<string, string[]>();
  function addUsage(provider: string, task: string) {
    const labels = usage.get(provider) || [];
    if (!labels.includes(task)) labels.push(task);
    usage.set(provider, labels);
  }
  if (config) {
    for (const task of tasks) {
      const model = config.options[task.key].find((m) => m.id === selected[task.key]);
      if (model) addUsage(model.provider, task.title);
    }
    // The optional fixed plan can need a provider that no default task uses.
    for (const provider of Object.values(config.fixed))
      if (!usage.has(provider)) addUsage(provider, '单次指定方案');
    for (const provider of Object.keys(credentials))
      if (!usage.has(provider)) addUsage(provider, '已编辑密钥');
  }
  return (
    <section className="body model-settings" aria-labelledby="model-heading">
      <div className="model-heading">
        <h1 id="model-heading">模型设置</h1>
        {!publicDemo && (
          <div className="model-actions">
            {dirty && (
              <button className="plain-btn" onClick={reset} disabled={busy}>
                <RotateCcw size={15} />
                撤销更改
              </button>
            )}
            <button className="primary" disabled={!dirty || busy} onClick={save}>
              {busy ? <LoaderCircle size={16} className="spinning" /> : <Check size={16} />}
              {busy ? '正在保存' : '保存设置'}
            </button>
          </div>
        )}
        {success && (
          <p className="model-success" role="status">
            <CircleCheck size={15} />
            设置已保存，新任务将使用更新后的配置。
          </p>
        )}
        {error && (
          <p className="model-error" role="alert">
            {error}
            {!config && (
              <button
                onClick={() => {
                  setError('');
                  setRetry((n) => n + 1);
                }}
              >
                重新读取
              </button>
            )}
          </p>
        )}
      </div>
      <div className="local-hint">
        <MonitorCheck size={19} />
        <span>
          {publicDemo
            ? '公开演示仅展示默认模型。要配置密钥或调用模型，请使用本地版。'
            : '体验案例、导入成品和替换实拍都可在本机完成，无需密钥。'}
        </span>
      </div>
      {!config ? (
        !error && <p role="status">正在读取模型设置…</p>
      ) : (
        <div className={publicDemo ? '' : 'model-columns'}>
          <section className="card intake model-defaults">
            <h2>
              <SlidersHorizontal size={18} />
              默认模型
            </h2>
            <p>创作时选择「跟随模型设置」，系统会按任务调用模型。</p>
            {tasks.map(({ key, title, text, icon: Icon }) => {
              const options = config.options[key];
              const current = options.find((m) => m.id === selected[key]);
              const locked = config.locked.includes(key);
              const providers = Array.from(new Set(options.map((m) => m.provider)));
              return (
                <div className="model-row" key={key}>
                  <div className="model-purpose">
                    <span className="model-icon">
                      <Icon size={19} />
                    </span>
                    <div>
                      <b>{title}</b>
                      <small>{text}</small>
                    </div>
                  </div>
                  <div className="model-choice">
                    <select
                      aria-label={title + '模型'}
                      disabled={publicDemo || busy || locked || !options.length}
                      value={selected[key]}
                      onChange={(e) => {
                        const next = { ...models };
                        if (e.target.value === config.selected[key]) delete next[key];
                        else next[key] = e.target.value;
                        setModels(next);
                        setError('');
                        setSuccess(false);
                      }}
                    >
                      {!current && (
                        <option disabled value={selected[key]}>
                          {selected[key] || '未选择模型'}
                        </option>
                      )}
                      {providers.map((p) => (
                        <optgroup key={p} label={providerName(p)}>
                          {options
                            .filter((m) => m.provider === p)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <small>
                      {locked && (
                        <>
                          <LockKeyhole size={12} />
                          环境指定 ·{' '}
                        </>
                      )}
                      {current ? providerName(current.provider) : '当前配置不适用于此任务'}
                    </small>
                  </div>
                </div>
              );
            })}
            <details>
              <summary>单独选择模型时，哪些设置仍然生效？</summary>
              <p>
                在创作台单独选用千问图像 2.0 或 Seedance 2.0 时，图片走
                {providerName(config.fixed.图片)}，视频走{providerName(config.fixed.视频)}
                。看图与评测仍使用上面的默认模型。
              </p>
            </details>
          </section>
          {!publicDemo && (
            <section className="card model-keys">
              <h2>
                <KeyRound size={18} />
                服务商密钥
              </h2>
              <p>同一服务商的任务共用密钥，按需填写即可。</p>
              {[...usage].map(([provider, titles]) => {
                const fields = Object.entries(config.credentials[provider] || {});
                const ready = fields.length > 0 && fields.every(([, field]) => field.set);
                const pending = !!credentials[provider];
                return (
                  <div className="provider-item" key={provider}>
                    <div className="provider-name">
                      <b>{providerName(provider)}</b>
                      <span className={ready || pending ? 'has-key' : ''}>
                        {ready && !pending ? <CircleCheck size={13} /> : <CircleDashed size={13} />}
                        {pending ? '待保存' : ready ? '已配置' : '待配置'}
                      </span>
                    </div>
                    <small>{titles.join(' · ')}</small>
                    {fields.map(([key, field]) =>
                      field.locked ? (
                        <small key={key} className="key-lock">
                          <LockKeyhole size={13} />
                          {keyNames[key]} 由运行环境管理
                        </small>
                      ) : (
                        <input
                          type="password"
                          key={key}
                          aria-label={providerName(provider) + ' ' + keyNames[key]}
                          autoComplete="new-password"
                          disabled={busy}
                          spellCheck={false}
                          maxLength={4096}
                          placeholder={
                            field.set
                              ? '如需更换，输入新的 ' + keyNames[key]
                              : '输入 ' + keyNames[key]
                          }
                          value={credentials[provider]?.[key] || ''}
                          onChange={(e) => editKey(provider, key, e.target.value)}
                        />
                      ),
                    )}
                  </div>
                );
              })}
              <div className="model-footnote">
                <LockKeyhole size={14} />
                <p>密钥保存在本机。保存时不调用模型，也不验证额度。实际生成和评测可能产生费用。</p>
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
