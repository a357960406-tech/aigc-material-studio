import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  ArrowUp,
  ArrowUpRight,
  ChevronRight,
  CopyPlus,
  Film,
  Layers3,
  Search,
  X,
} from 'lucide-react';
import { Media, RecordDialog } from './Records';
import { previewRoot, type Asset } from './presets';
import { references } from './studioReferences';
import { TikTokDetail, TikTokPreview, type Post, type PreviewPolicy } from './TikTokPreview';

type Section = '最近创作' | keyof typeof references;
type Props = {
  records: Asset[];
  loading: boolean;
  reasons: string[];
  reuse: (a: Asset, video?: boolean) => void;
  update: (
    a: Asset,
    feedback: string,
    decision: { adoption: string; reason: string },
  ) => Promise<void>;
  openLibrary: () => void;
};
const external = { target: '_blank', rel: 'noopener noreferrer' };

function ReferenceGrid({ section }: { section: keyof typeof references }) {
  const [category, setCategory] = useState('全部');
  const [query, setQuery] = useState('');
  const [post, setPost] = useState<Post | null>(null);
  const [policy, setPolicy] = useState<PreviewPolicy>('auto');
  useEffect(() => {
    if (policy !== 'limited') return;
    // After a cooldown, allow individual retries without reloading the whole grid.
    const timer = window.setTimeout(() => setPolicy('manual'), 60_000);
    return () => window.clearTimeout(timer);
  }, [policy]);
  const [searching, setSearching] = useState(false);
  const items = references[section];
  const categories = ['全部', ...new Set(items.map((item) => item.category))];
  const visible = items.filter(
    (item) =>
      (category === '全部' || category === item.category) &&
      [
        item.title,
        item.category,
        item.brand,
        new URL(item.href).hostname,
        new URL(item.href).pathname.split('/')[1],
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="shelf-options">
        <div role="group" aria-label="商品品类" className="shelf-filters">
          {categories.map((c) => (
            <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <button
          className="shelf-search"
          aria-expanded={searching}
          aria-label={searching ? '关闭搜索' : '搜索案例'}
          onClick={() => {
            setSearching(!searching);
            setQuery('');
          }}
        >
          {searching ? <X size={16} /> : <Search size={16} />}
        </button>
      </div>
      {searching && (
        <input
          autoFocus
          className="shelf-query"
          type="search"
          aria-label="搜索案例或品牌"
          placeholder="搜索案例、品牌或来源"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {policy !== 'auto' && (
        <p role="status" className="preview-limit">
          {policy === 'limited'
            ? 'TikTok 暂时限制预览，可点卡片右上角的箭头查看原视频。'
            : '自动加载已暂停，可单独点击预览或打开原视频。'}
        </p>
      )}
      {visible.length ? (
        <div className="shelf-grid">
          {visible.map((item, index) => {
            if (section === '社媒爆款')
              return (
                <TikTokPreview
                  key={item.href}
                  item={item}
                  index={index}
                  onView={setPost}
                  policy={policy}
                  onLimit={setPolicy}
                />
              );
            const site = item.href.includes('behance.net') ? 'Behance' : 'Dieline';
            return (
              <a
                key={item.href}
                className="shelf-link"
                href={item.href}
                {...external}
                aria-label={item.title + '，在新标签页打开 ' + site + ' 的 ' + item.brand + ' 案例'}
              >
                <span className="shelf-cover">
                  <Image
                    unoptimized
                    fill
                    src={previewRoot + item.cover + '.webp'}
                    alt=""
                  />
                  <span className="cover-tag">{site}</span>
                  <span className="cover-action">
                    <ArrowUpRight size={16} />
                  </span>
                </span>
                <strong>{item.title}</strong>
                <small>{item.brand}</small>
              </a>
            );
          })}
        </div>
      ) : (
        <div className="no-results" role="status">
          没有匹配的案例。
          <button
            onClick={() => {
              setCategory('全部');
              setQuery('');
            }}
          >
            查看全部
          </button>
        </div>
      )}
      {post && (
        <TikTokDetail
          item={post}
          limited={policy === 'limited'}
          onLimit={setPolicy}
          onClose={() => setPost(null)}
        />
      )}
      <p className="shelf-caption">
        {section === '社媒爆款'
          ? '精选商品视频，非实时排行。默认静音循环播放前 5 秒，点击卡片查看完整视频。封面为品类示意图。'
          : '封面为品类示意图，点击卡片在新标签页查看原作。'}
      </p>
    </>
  );
}

function ClipPreview({ item }: { item: Asset }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    function sync() {
      if (visible && !motion.matches && !document.hidden && !document.querySelector('dialog[open]'))
        void video!.play().catch(() => {});
      else video!.pause();
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold: 0.2 },
    );
    io.observe(video);
    const changes = new MutationObserver(sync);
    changes.observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    return () => {
      io.disconnect();
      changes.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      video.pause();
    };
  }, []);
  return (
    <video ref={ref} muted playsInline loop preload="none" poster={item.poster} src={item.file} />
  );
}

export function StudioShelf({ records, loading, reuse, update, openLibrary, reasons }: Props) {
  const [choice, setChoice] = useState<Section | null>(null);
  const [view, setView] = useState<string[]>([]);
  // Jobs are newest first. Keep examples separate from the user's own work.
  const ready = records.filter((a) => a.state === 'ready' && a.file);
  const replaced = new Set(ready.filter((a) => a.clip).map((a) => a.sampleBase + '.mp4'));
  const seen = new Set<string>();
  const recent = ready
    .filter((a) => {
      if (!a.sampleFile) return !a.demo || !!a.clip;
      const key = a.sampleFile;
      if (replaced.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
  if (!recent.length) recent.push(...ready.slice(0, 4));
  const section = choice ?? (loading || recent.length ? '最近创作' : '发现灵感');
  return (
    <section className="studio-shelf" aria-label="创作与灵感">
      <div className="shelf-heading">
        <div className="shelf-tabs" role="group" aria-label="浏览内容">
          {(['最近创作', '社媒爆款', '发现灵感'] as const).map((label) => (
            <button key={label} aria-pressed={section === label} onClick={() => setChoice(label)}>
              {label}
            </button>
          ))}
        </div>
        {section === '最近创作' && (
          <button className="shelf-more" onClick={openLibrary}>
            素材库 <ChevronRight size={15} />
          </button>
        )}
        {section === '社媒爆款' && (
          <div className="shelf-actions">
            <a
              className="shelf-more"
              {...external}
              href="https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en"
            >
              TikTok 热门广告 <ArrowUpRight size={15} />
            </a>
            <button type="button" className="shelf-more" onClick={() => window.scrollTo(0, 0)}>
              <ArrowUp size={15} /> 返回创作台
            </button>
          </div>
        )}
      </div>
      {section !== '最近创作' ? (
        <ReferenceGrid key={section} section={section} />
      ) : recent.length ? (
        <div className="shelf-grid">
          {recent.map((a) => (
            <article key={a.id} className="shelf-recent">
              <button
                className="shelf-preview"
                aria-label={'预览 ' + a.product + ' · ' + a.template}
                aria-haspopup="dialog"
                onClick={() => setView([a.id])}
              >
                <span className="shelf-cover">
                  {a.sample && a.poster ? (
                    <ClipPreview key={a.file} item={a} />
                  ) : (
                    <Media item={a} />
                  )}
                  {(a.demo || a.sample) && (
                    <span className="cover-tag">{a.clip ? '实拍示例' : '示例'}</span>
                  )}
                  {a.type === '短视频' && (
                    <span className="cover-action">
                      <Film size={15} />
                    </span>
                  )}
                </span>
                <strong>
                  {(a.clip || a.sampleFile) && a.type === '短视频' ? a.template : a.product}
                </strong>
                <small>
                  {a.clip
                    ? '实拍 · ' + a.clip.seconds + ' 秒'
                    : a.sampleFile && a.type === '短视频'
                      ? '三维示意 · 8 秒'
                      : a.type + ' · ' + (a.channel || a.market)}
                </small>
              </button>
              {a.revision !== undefined && (
                <button
                  className="shelf-reuse"
                  aria-haspopup="dialog"
                  aria-label={'复用' + a.product + ' · ' + a.template + '的参数'}
                  onClick={() => reuse(a)}
                >
                  <CopyPlus size={14} />
                  复用参数
                </button>
              )}
            </article>
          ))}
        </div>
      ) : loading ? (
        <p role="status">正在读取创作记录…</p>
      ) : (
        <div className="shelf-empty">
          <Layers3 size={20} />
          素材通过校验后，可以在这里预览并复用参数。
          <button onClick={() => setChoice('发现灵感')}>
            先看看灵感 <ChevronRight size={14} />
          </button>
        </div>
      )}
      <RecordDialog
        reasons={reasons}
        view={view}
        setView={setView}
        jobs={ready}
        update={update}
        reuse={reuse}
      />
    </section>
  );
}
