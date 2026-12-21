'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { clipUrl, type Template } from './presets';

export function TemplatePreview({
  template,
  detail = false,
  active = true,
  thumbnail = false,
}: {
  template: Template;
  detail?: boolean;
  active?: boolean;
  thumbnail?: boolean;
}) {
  const { kind, title } = template;
  const ref = useRef<HTMLVideoElement>(null);
  const isVideo = kind === '短视频';
  const base = '/template-previews/' + template.base;
  const movie = template.clip ? clipUrl(template.clip) : base + '.mp4';
  const poster = template.clip
    ? clipUrl(template.clip, 'poster')
    : template.cover
      ? '/template-previews/' + template.cover
      : base + '.webp';

  useEffect(() => {
    const video = ref.current;
    if (!video || !active) {
      video?.pause();
      return;
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    function update() {
      if (visible && !document.hidden && !motion.matches) void video!.play().catch(() => {});
      else video!.pause();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        update();
      },
      { threshold: 0.1 },
    );
    observer.observe(video);
    document.addEventListener('visibilitychange', update);
    motion.addEventListener('change', update);
    return () => {
      observer.disconnect();
      video.pause();
      document.removeEventListener('visibilitychange', update);
      motion.removeEventListener('change', update);
    };
  }, [active, movie, kind, thumbnail]);

  return isVideo && !thumbnail ? (
    <video
      ref={ref}
      className="cover-media"
      aria-label={title + '视频样例'}
      src={movie}
      poster={poster}
      muted
      loop
      playsInline
      controls={detail}
      preload="metadata"
    />
  ) : (
    <Image
      unoptimized
      width={540}
      height={720}
      className="cover-media"
      src={poster}
      alt={title + '模板样图'}
    />
  );
}
