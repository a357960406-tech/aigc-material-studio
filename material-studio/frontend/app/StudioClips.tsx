'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Camera, Check, Film, LoaderCircle, RotateCcw, UploadCloud, X } from 'lucide-react';
import {
  clipUrl,
  previewRoot,
  publicDemo,
  studioRequest,
  StudioError,
  type Catalog,
  type Clip,
  type Template,
} from './presets';

export const ClipContext = createContext<(base: string) => void>(() => {});
export function ClipAction({ base, label = '换成实拍' }: { base: string; label?: string }) {
  const open = useContext(ClipContext);
  if (publicDemo) return null;
  return (
    <button
      type="button"
      className="clip-action plain-btn"
      aria-haspopup="dialog"
      onClick={() => open(base)}
    >
      <Camera size={15} />
      {label}
    </button>
  );
}

type Props = {
  templates: Template[];
  initial: string;
  close: () => void;
  apply: (base: string, clip?: Clip) => void;
};
export function ClipManager({ templates, initial, close, apply }: Props) {
  const options = templates.filter((t) => t.kind === '短视频' && t.example);
  const [base, setBase] = useState(initial);
  const current = options.find((t) => t.base === base) || options[0];
  const clip = current.clip;
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [duration, setDuration] = useState(0);
  const [unsupported, setUnsupported] = useState(false);
  const [start, setStart] = useState(0);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(false);

  useEffect(() => {
    modal.current?.showModal();
  }, []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function select(next?: File) {
    setFile(undefined);
    setPreview('');
    setDuration(0);
    setStart(0);
    setSource('');
    setError('');
    setReset(false);
    setUnsupported(false);
    if (!next) return;
    if (!/\.(mov|mp4|webm)$/i.test(next.name) || !next.size || next.size > 50 * 1024 * 1024) {
      setError('请选用 50 MB 以内的非空 MP4、MOV 或 WebM 视频。');
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setError('');
    const requestId = crypto.randomUUID();
    try {
      if (reset && clip) {
        await studioRequest('clips/' + clip.id, { method: 'DELETE' });
        apply(current.base);
      } else if (file && source) {
        const body = new FormData();
        body.set('source', source);
        body.set('request_id', requestId);
        body.set('expected', clip?.id || '');
        body.set('start', String(start));
        body.set('file', file);
        const result = await studioRequest<Clip>('clips/' + current.base, { method: 'PUT', body });
        apply(current.base, result);
      }
      modal.current?.close();
    } catch (e) {
      if (e instanceof StudioError && e.status < 500 && e.status !== 409) {
        setError(e.message);
        return;
      }
      // A disconnected proxy does not tell us whether the write committed.
      const latest = await studioRequest<Catalog>('catalog').catch(() => null);
      const updated = latest?.templates.find((t) => t.base === current.base);
      if (updated && (reset ? !updated.clip : updated.clip?.requestId === requestId)) {
        apply(current.base, updated.clip);
        modal.current?.close();
        return;
      }
      setError(
        e instanceof StudioError && e.status === 409
          ? e.message
          : '暂未确认保存结果。请刷新后检查当前示例，再决定是否重试。',
      );
    } finally {
      setBusy(false);
    }
  }
  const original = previewRoot + current.example!.file;
  const chosen = preview || (reset || !clip ? original : clipUrl(clip));
  const canApply = reset || (file && source && (unsupported || duration - start >= 1));
  return (
    <dialog
      ref={modal}
      className="remix-dialog clip-manager"
      aria-labelledby="clip-heading"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={close}
    >
      <div className="remix-header">
        <h2 id="clip-heading">替换实拍视频</h2>
        <button aria-label="关闭实拍设置" disabled={busy} onClick={() => modal.current?.close()}>
          <X size={19} />
        </button>
      </div>
      <fieldset className="clip-panel intake" disabled={busy}>
        <div className="clip-stage">
          <span>
            <Film size={14} />
            {file ? '待替换片段' : reset ? '内置原片' : clip ? '当前实拍' : '内置示例'}
          </span>
          {file && unsupported ? (
            <p>本浏览器暂时无法预览这段视频，可交由本机转码后播放。</p>
          ) : (
            <video
              ref={player}
              key={chosen}
              src={chosen}
              controls
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                if (!file || !preview) return;
                const s = e.currentTarget.duration;
                if (!Number.isFinite(s)) {
                  setUnsupported(true);
                  return;
                }
                setDuration(s);
                if (s < 1) setError('片段太短，请选择至少 1 秒的视频。');
              }}
              onError={() => {
                if (file && preview) setUnsupported(true);
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (file && !v.paused && v.currentTime >= start + 8) {
                  v.pause();
                  v.currentTime = start;
                }
              }}
              onPlay={(e) => {
                const v = e.currentTarget;
                if (file && (v.currentTime < start || v.currentTime >= start + 8))
                  v.currentTime = start;
              }}
            />
          )}
        </div>
        <div className="clip-settings">
          <label>
            替换哪个示例
            <select
              value={current.base}
              onChange={(e) => {
                setBase(e.target.value);
                setReset(false);
                setError('');
              }}
            >
              {options.map((t) => (
                <option key={t.base} value={t.base}>
                  {t.title}
                  {t.clip ? ' · 已用实拍' : ''}
                </option>
              ))}
            </select>
          </label>
          {reset ? (
            <p>恢复后将移除本机保存的实拍预览，原始文件和已入库的成品不受影响。</p>
          ) : (
            <>
              <input
                ref={input}
                hidden
                type="file"
                aria-label="选择实拍文件"
                accept=".mp4,.mov,.webm"
                onChange={(e) => {
                  if (e.target.files?.length) select(e.target.files[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="clip-drop"
                onClick={() => input.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!busy) select(e.dataTransfer.files[0]);
                }}
              >
                <UploadCloud size={21} />
                <b>{file ? file.name : '选择或拖入实拍视频'}</b>
                <small>{file ? '点击重新选择' : 'MP4、MOV、WebM · 最大 50 MB'}</small>
              </button>
              {file && unsupported && (
                <label>
                  截取起点（秒）
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    value={start}
                    onChange={(e) => setStart(Number(e.target.value))}
                  />
                </label>
              )}
              {file && duration > 8 && (
                <label className="clip-trim">
                  截取 {start.toFixed(1)} – {Math.min(start + 8, duration).toFixed(1)} 秒
                  <input
                    type="range"
                    aria-label="截取起点"
                    min="0"
                    max={Math.floor((duration - 8) * 10) / 10}
                    step="0.1"
                    value={start}
                    onChange={(e) => {
                      const time = Number(e.target.value);
                      setStart(time);
                      if (player.current) {
                        player.current.pause();
                        player.current.currentTime = time;
                      }
                    }}
                  />
                </label>
              )}
              {file && (
                <label>
                  实拍素材来源
                  <select value={source} onChange={(e) => setSource(e.target.value)}>
                    <option value="">请选择来源</option>
                    <option>自有素材</option>
                    <option>已获授权</option>
                  </select>
                </label>
              )}
              <p>
                本机截取最长 8
                秒，静音保留原画幅。检查通过后更新首页和模板示例，可随时恢复内置动画。
              </p>
              {clip && !file && (
                <small>
                  当前片段 · {clip.name} · {clip.seconds} 秒
                </small>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="plan-error">
              {error}
            </p>
          )}
          <div className="clip-actions">
            {reset ? (
              <button className="text-action" onClick={() => setReset(false)}>
                取消恢复
              </button>
            ) : (
              clip && (
                <button
                  className="text-action"
                  onClick={() => {
                    select();
                    setReset(true);
                  }}
                >
                  <RotateCcw size={14} />
                  恢复内置示例
                </button>
              )
            )}
            <button className="primary" disabled={!canApply || busy} onClick={save}>
              {busy ? <LoaderCircle size={15} className="spinning" /> : <Check size={15} />}
              {reset ? '确认恢复' : busy ? '正在转码和校验…' : '校验并替换'}
            </button>
          </div>
        </div>
      </fieldset>
    </dialog>
  );
}
