import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, Inbox, LoaderCircle } from 'lucide-react';
import { inboxHeaders } from './StudioAccount';
import { studioRequest, previewRoot } from './presets';
import './notifications.css';

const sections = { system: '系统通知', personal: '个人消息' };
const actions = { video: '查看分镜', library: '打开素材库', history: '查看历史', job: '任务详情' };
type Section = keyof typeof sections;
export type Notice = {
  id: string;
  kind: Section;
  title: string;
  body: string;
  created: string;
  read: boolean;
  target: keyof typeof actions;
};

function deliveryTime(value: string, now: number) {
  const date = new Date(value.replace(' ', 'T') + 'Z');
  const minutes = Math.floor((now - date.getTime()) / 60000);
  const label =
    minutes < 1
      ? '刚刚'
      : minutes < 60
        ? minutes + ' 分钟前'
        : minutes < 1440
          ? Math.floor(minutes / 60) + ' 小时前'
          : minutes < 10080
            ? Math.floor(minutes / 1440) + ' 天前'
            : date.toLocaleDateString('zh-CN');
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString('zh-CN')}>
      {label}
    </time>
  );
}

function Counter({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="inbox-counter" aria-hidden>
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function StudioNotifications({
  name,
  finished,
  visit,
}: {
  name: string;
  finished: number;
  visit: (notice: Notice) => void;
}) {
  const id = useId();
  const bell = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<Notice[] | null>(null);
  const [tab, setTab] = useState<Section>('system');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(0);
  const version = useRef(0);
  const load = useCallback(async () => {
    const request = ++version.current;
    try {
      const data = await studioRequest<Notice[]>('notifications', { headers: inboxHeaders(name) });
      if (request !== version.current) return;
      setMessages(data);
      setNow(Date.now());
      setError('');
    } catch {
      if (request === version.current) setError('消息暂时无法加载');
    }
  }, [name]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    window.addEventListener('focus', load);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', load);
    };
  }, [load, finished]);

  function position() {
    const box = panel.current;
    const rect = bell.current?.getBoundingClientRect();
    if (!box || !rect) return;
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    if (rect.bottom < 0 || rect.top > height) {
      box.hidePopover();
      return;
    }
    const edge = Math.max(12, Math.min(width - rect.right, width - box.offsetWidth - 12));
    box.style.right = edge + 'px';
    const above = height - rect.bottom < 270 && rect.top > height - rect.bottom;
    box.style.top = above ? 'auto' : rect.bottom + 12 + 'px';
    box.style.bottom = above ? height - rect.top + 12 + 'px' : 'auto';
    box.style.maxHeight = Math.min(574, (above ? rect.top : height - rect.bottom) - 26) + 'px';
  }

  useEffect(() => {
    function move() {
      if (panel.current?.matches(':popover-open')) position();
    }
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move);
    return () => {
      window.removeEventListener('resize', move);
      window.removeEventListener('scroll', move);
    };
  }, []);

  const unread = messages?.filter((m) => !m.read) ?? [];
  const list = messages?.filter((m) => m.kind === tab) ?? [];
  const pending = unread.filter((m) => m.kind === tab);
  async function mark(items: Notice[], open?: Notice) {
    if (saving) return;
    const ids = new Set(items.filter((m) => !m.read).map((m) => m.id));
    if (ids.size) {
      setSaving(true);
      try {
        await studioRequest('notifications/read', {
          method: 'PATCH',
          headers: { ...inboxHeaders(name), 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [...ids] }),
        });
        version.current++;
        setMessages((old) => old?.map((m) => (ids.has(m.id) ? { ...m, read: true } : m)) ?? null);
        setError('');
      } catch {
        setError('已读状态未保存');
        return;
      } finally {
        setSaving(false);
      }
    }
    if (open && panel.current?.matches(':popover-open')) {
      panel.current.hidePopover();
      visit(open);
    }
  }

  return (
    <>
      <button
        ref={bell}
        type="button"
        className="inbox-bell"
        popoverTarget={id}
        aria-label={'消息提醒，' + unread.length + ' 条未读'}
        title="消息提醒"
        aria-haspopup="dialog"
      >
        <Bell size={19} strokeWidth={1.9} />
        <Counter count={unread.length} />
      </button>
      <div
        popover="auto"
        id={id}
        ref={panel}
        className="inbox-panel"
        role="dialog"
        aria-label="消息提醒"
        onToggle={(event) => {
          if (event.newState !== 'open') return;
          position();
          setTab(unread.some((m) => m.kind === 'personal') ? 'personal' : 'system');
          void load();
        }}
      >
        <div className="inbox-tabs" role="group" aria-label="消息分类">
          {(Object.keys(sections) as Section[]).map((key) => {
            const count = unread.filter((m) => m.kind === key).length;
            return (
              <button
                type="button"
                key={key}
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
              >
                {sections[key]}
                <Counter count={count} />
                {count > 0 && <span className="sr-only">，{count} 条未读</span>}
              </button>
            );
          })}
        </div>
        {error && (
          <div role="alert" className="inbox-alert">
            {error}
            <button type="button" onClick={() => void load()}>
              重新加载
            </button>
          </div>
        )}
        <div key={tab} className="inbox-list">
          {!messages && !error && (
            <div className="inbox-empty">
              <LoaderCircle className="spinning" size={22} />
              正在加载消息
            </div>
          )}
          {messages && !list.length && (
            <div className="inbox-empty">
              <Inbox size={30} strokeWidth={1.5} />
              <strong>暂无{sections[tab]}</strong>
              {tab === 'personal' && <span>提交生成或导入任务后，可以在这里查看结果。</span>}
            </div>
          )}
          {list.map((m) => (
            <button
              type="button"
              key={m.id}
              className="inbox-item"
              disabled={saving}
              onClick={() => void mark([m], m)}
            >
              {m.target === 'video' && (
                <span
                  className="inbox-cover"
                  aria-hidden="true"
                  style={{
                    backgroundImage: `linear-gradient(125deg,#1529339e,#2d535b55),url(${previewRoot}vial-line.webp)`,
                  }}
                >
                  <b>短视频分镜</b>
                  <span>8 秒 · 3 个镜头</span>
                </span>
              )}
              <span className="inbox-title">
                <strong>{m.title}</strong>
                {!m.read && (
                  <span className="inbox-dot">
                    <span className="sr-only">未读</span>
                  </span>
                )}
              </span>
              <span className="inbox-copy">{m.body}</span>
              <span className="inbox-meta">
                {deliveryTime(m.created, now)}
                <span>
                  {actions[m.target]}
                  <ChevronRight size={13} />
                </span>
              </span>
            </button>
          ))}
        </div>
        {!!list.length && (
          <div className="inbox-footer">
            <span>{pending.length ? pending.length + ' 条未读' : '已全部阅读'}</span>
            <button
              type="button"
              disabled={saving || !pending.length}
              onClick={() => void mark(pending)}
              title={'将' + sections[tab] + '全部标为已读'}
            >
              <CheckCheck size={15} />
              全部已读
            </button>
          </div>
        )}
      </div>
    </>
  );
}
