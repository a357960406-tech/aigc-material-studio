import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, LoaderCircle, Play, Pause, RotateCw } from 'lucide-react';
import Image from 'next/image';
import { previewRoot } from './presets';
import type { references } from './studioReferences';

const origin = 'https://www.tiktok.com';
const seconds = 5;
export type PreviewPolicy = 'auto' | 'limited' | 'manual';
export type Post = (typeof references)['社媒爆款'][number];

function rateLimited(error?: { errorCode?: number; errorType?: string }) {
  return error?.errorCode === 2005 || error?.errorType === 'TOO_MANY_REQUESTS';
}

export function TikTokDetail({
  item,
  limited,
  onLimit,
  onClose,
}: {
  item: Post;
  limited: boolean;
  onLimit: (policy: 'limited') => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    limited ? 'failed' : 'loading',
  );
  const player = origin + '/player/v1/' + item.href.split('/').pop() + '?controls=1&rel=0';

  useEffect(() => {
    dialog.current?.showModal();
    const target = frame.current?.contentWindow;
    if (!target) return;
    const timeout = window.setTimeout(() => setStatus('failed'), 12000);
    function receive(event: MessageEvent) {
      if (event.origin !== origin || event.source !== target || !event.data?.['x-tiktok-player'])
        return;
      const { type, value } = event.data;
      if (type === 'onPlayerReady' || (type === 'onStateChange' && value === 1)) {
        window.clearTimeout(timeout);
        setStatus('ready');
      } else if (type === 'onPlayerError') {
        window.clearTimeout(timeout);
        if (rateLimited(value)) onLimit('limited');
        setStatus('failed');
      }
    }
    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, [onLimit]);

  return (
    <dialog
      ref={dialog}
      className="remix-dialog post-detail"
      aria-labelledby="post-heading"
      onClose={onClose}
    >
      <div className="post-toolbar">
        <button type="button" onClick={() => dialog.current?.close()}>
          <ArrowLeft size={17} />
          返回社媒爆款
        </button>
        <a href={item.href} target="_blank" rel="noopener noreferrer">
          TikTok 原视频 <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="post-screen">
        {status !== 'ready' && (
          <>
            <Image unoptimized fill src={previewRoot + item.cover + '.webp'} alt="" />
            <div className="post-status" role="status">
              {status === 'loading' ? (
                <>
                  <LoaderCircle size={19} className="spinning" /> 正在加载视频
                </>
              ) : (
                <>
                  <span>暂时无法在站内播放</span>
                  <a href={item.href} target="_blank" rel="noopener noreferrer">
                    去 TikTok 观看 <ArrowUpRight size={15} />
                  </a>
                </>
              )}
            </div>
          </>
        )}
        {status !== 'failed' && (
          <iframe
            ref={frame}
            title={item.title + ' · 完整视频'}
            src={player}
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            hidden={status !== 'ready'}
          />
        )}
      </div>
      <div className="post-credits">
        <h2 id="post-heading">{item.title}</h2>
        <small>
          {item.href.split('/')[3]} · {item.category}
        </small>
      </div>
    </dialog>
  );
}

export function TikTokPreview({
  item,
  index,
  policy,
  onView,
  onLimit,
}: {
  item: Post;
  index: number;
  policy: PreviewPolicy;
  onView: (item: Post) => void;
  onLimit: (policy: 'limited') => void;
}) {
  const cover = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const position = useRef<number | null>(null);
  const [visibility, setVisibility] = useState<'off' | 'manual' | 'auto'>('off');
  const [manual, setManual] = useState<boolean | null>(null);
  const [status, setStatus] = useState<'idle' | 'ready' | 'unavailable'>('idle');
  const failed = status === 'unavailable';
  const limited = policy === 'limited' && status !== 'ready';
  const auto = visibility === 'auto' && (policy === 'auto' || status === 'ready');
  const [scheduled, setScheduled] = useState(false);
  const active = !limited && !failed && visibility !== 'off' && (manual ?? (auto && scheduled));
  const id = item.href.split('/').pop();
  const creator = item.href.split('/')[3];
  const player = origin + '/player/v1/' + id + '?autoplay=0&force_muted=1&controls=0&loop=0&rel=0';

  // Stagger first loads and cancel queued embeds when the user scrolls past.
  useEffect(() => {
    if (!auto || scheduled || manual !== null) return;
    const timer = window.setTimeout(() => setScheduled(true), 180 + index * 550);
    return () => window.clearTimeout(timer);
  }, [auto, scheduled, manual, index]);

  useEffect(() => {
    const node = cover.current;
    if (!node) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    function sync() {
      const hidden = !inView || document.hidden || !!document.querySelector('dialog[open]');
      setVisibility(hidden ? 'off' : motion.matches ? 'manual' : 'auto');
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.intersectionRatio >= 0.25;
        sync();
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    const dialogs = new MutationObserver(sync);
    dialogs.observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    function send(type: string, value?: number) {
      target?.postMessage({ 'x-tiktok-player': true, type, value }, origin);
    }
    function fromPlayer(event: MessageEvent) {
      return event.origin === origin && event.source === target && event.data?.['x-tiktok-player'];
    }
    if (!active) {
      // Some embedded players restart on their own after acknowledging pause.
      function onRestart(event: MessageEvent) {
        if (fromPlayer(event) && event.data.type === 'onStateChange' && event.data.value === 1) {
          position.current = null;
          setStatus('idle');
        }
      }
      window.addEventListener('message', onRestart);
      send('pause');
      return () => window.removeEventListener('message', onRestart);
    }

    // Seek inside the same embed so each loop doesn't fetch a new player.
    let timer: number;
    function rewind() {
      window.clearTimeout(timer);
      position.current = 0;
      send('seekTo', 0);
      send('play');
    }
    function schedule(time: number) {
      window.clearTimeout(timer);
      position.current = time;
      if (time >= seconds) rewind();
      else timer = window.setTimeout(rewind, (seconds - time) * 1000);
    }
    const timeout = window.setTimeout(() => setStatus('unavailable'), 12000);
    function onMessage(event: MessageEvent) {
      if (!fromPlayer(event)) return;
      const { type, value } = event.data;
      if (type === 'onPlayerError') {
        if (rateLimited(value)) {
          position.current = null;
          setManual(null);
          onLimit('limited');
          setStatus('idle');
        } else setStatus('unavailable');
      } else if (type === 'onPlayerReady') {
        send('mute');
        send('play');
      } else if (type === 'onStateChange' && value === 0) {
        rewind();
      } else if (type === 'onStateChange' && (value === 2 || value === 3)) {
        window.clearTimeout(timer);
      } else if (
        (type === 'onStateChange' && value === 1) ||
        (type === 'onCurrentTime' && Number.isFinite(value?.currentTime) && value.currentTime > 0)
      ) {
        window.clearTimeout(timeout);
        setStatus('ready');
        schedule(type === 'onCurrentTime' ? value.currentTime : (position.current ?? 0));
      }
    }
    window.addEventListener('message', onMessage);
    if (position.current !== null) send('play');
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
    };
  }, [active, onLimit]);

  const loading =
    (auto && manual === null && !failed && !scheduled) || (active && status === 'idle');
  const label = failed ? '重试预览' : loading ? '取消加载' : active ? '暂停预览' : '播放预览';
  const Icon = failed ? RotateCw : loading ? LoaderCircle : active ? Pause : Play;
  return (
    <article className="shelf-post">
      <div className="shelf-cover" ref={cover}>
        <Image unoptimized fill src={previewRoot + item.cover + '.webp'} alt="" />
        {(active || status === 'ready') && (
          <iframe
            title={item.title + ' 静音预览'}
            ref={frame}
            tabIndex={-1}
            allow="autoplay"
            referrerPolicy="strict-origin-when-cross-origin"
            src={player}
            className={status === 'ready' ? 'playing' : ''}
          />
        )}
        <button
          type="button"
          className="post-open"
          aria-haspopup="dialog"
          aria-label={'查看视频 · ' + item.title}
          onClick={() => onView(item)}
        >
          <span className="cover-tag">TikTok</span>
          {failed && <span className="post-error">预览不可用</span>}
        </button>
        <a
          className="cover-action"
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          title="在新标签页打开 TikTok 原视频"
          aria-label={'在新标签页打开 ' + creator + ' 的 TikTok 原视频 · ' + item.title}
        >
          <ArrowUpRight size={16} />
        </a>
        {!limited && (
          <button
            type="button"
            className="post-play"
            aria-label={item.title + ' · ' + label}
            title={label}
            onClick={() => {
              if (failed) {
                position.current = null;
                setStatus('idle');
              }
              setManual(!active && !loading);
            }}
          >
            <Icon size={12} className={loading ? 'spinning' : ''} />
            {loading ? '加载中' : active ? '5 秒循环' : failed ? '重试预览' : '预览 5 秒'}
          </button>
        )}
      </div>
      <button
        type="button"
        className="post-title"
        aria-haspopup="dialog"
        onClick={() => onView(item)}
      >
        <strong>{item.title}</strong>
        <small title={item.brand}>{creator}</small>
      </button>
    </article>
  );
}
