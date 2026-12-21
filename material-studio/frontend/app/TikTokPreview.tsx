import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Pause, Play } from 'lucide-react';
import Image from 'next/image';
import { previewRoot } from './presets';
import type { references } from './studioReferences';

export type Post = (typeof references)['社媒爆款'][number];

// The external link is the original post. Previews use only the studio's own assets.
function SocialLoop({ item, detail = false }: { item: Post; detail?: boolean }) {
  const surface = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [manual, setManual] = useState<boolean | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const active = visible && (manual ?? !reduceMotion);
  const cover = previewRoot + item.cover + '.webp';

  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    function sync() {
      setReduceMotion(motion.matches);
      setVisible(inView && !document.hidden && (detail || !document.querySelector('dialog[open]')));
    }
    const viewport = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.15;
      sync();
    }, { threshold: 0.15 });
    viewport.observe(node);
    const dialogs = new MutationObserver(sync);
    if (!detail) dialogs.observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    return () => {
      viewport.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
    };
  }, [detail]);

  useEffect(() => {
    const clip = video.current;
    if (!clip || !active) return;
    let stopped = false;
    clip.muted = true;
    // The animated cover stays in place on slow connections or blocked autoplay.
    void clip.play().catch(() => { if (!stopped) setHasFrame(false); });
    return () => {
      stopped = true;
      clip.pause();
    };
  }, [active]);

  const Icon = active ? Pause : Play;
  const action = active ? '暂停预览' : '播放预览';
  return (
    <>
      <div
        ref={surface}
        aria-hidden="true"
        className={'social-loop motion-' + item.cover}
        data-active={active}
        data-video={hasFrame}
      >
        <div className="social-art">
          <Image unoptimized fill src={cover} alt="" />
        </div>
        {item.preview && (
          <video
            ref={video}
            muted
            playsInline
            loop
            preload="none"
            src={previewRoot + item.preview + '.mp4'}
            onPlaying={() => setHasFrame(true)}
            onWaiting={() => setHasFrame(false)}
            onError={() => setHasFrame(false)}
          />
        )}
      </div>
      {detail && (
        <button
          type="button"
          className="post-play"
          aria-label={action}
          title={action}
          onClick={() => setManual(!active)}
        >
          <Icon size={15} fill="currentColor" />
        </button>
      )}
    </>
  );
}

export function TikTokDetail({ item, onClose }: { item: Post; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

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
        <SocialLoop item={item} detail />
      </div>
      <div className="post-credits">
        <h2 id="post-heading">{item.title}</h2>
        <small>{item.href.split('/')[3]} · 品类动效示意，完整视频见 TikTok</small>
      </div>
    </dialog>
  );
}

export function TikTokPreview({ item, onView }: { item: Post; onView: (item: Post) => void }) {
  const creator = item.href.split('/')[3];
  const { icon: TagIcon, label, color } = item.tag;
  return (
    <article className="shelf-post">
      <div className="shelf-cover">
        <SocialLoop item={item} />
        <button
          type="button"
          className="post-open"
          aria-haspopup="dialog"
          aria-label={'放大预览 · ' + item.title + ' · ' + label}
          onClick={() => onView(item)}
        >
          <span className="cover-tag">
            <TagIcon aria-hidden="true" size={13} color={color} strokeWidth={2.4} />
            {label}
          </span>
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
      </div>
      <button type="button" className="post-title" aria-haspopup="dialog" onClick={() => onView(item)}>
        <strong>{item.title}</strong>
        <small title={item.brand}>TikTok · {creator}</small>
      </button>
    </article>
  );
}
