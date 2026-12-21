import { useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, CircleUserRound, LogOut, X } from 'lucide-react';

// The interview workspace has one shared library. This local profile never asks for credentials.
const key = 'material-studio-demo-user';
const change = 'studio-profile-change';
function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener(change, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(change, notify);
  };
}
function readName() {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}
export function useStudioName() {
  return useSyncExternalStore(subscribe, readName, () => '');
}

// The profile is local. Only send an opaque inbox ID, never the display name.
const sessionIds = new Map<string, string>();
export function inboxHeaders(name: string) {
  const storageKey = 'material-studio-inbox:' + name;
  let id = sessionIds.get(storageKey);
  if (!id) {
    id = crypto.randomUUID();
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) id = stored;
      else localStorage.setItem(storageKey, id);
    } catch {
      // Keep guest notifications available for this session without local storage.
    }
    sessionIds.set(storageKey, id);
  }
  return { 'X-Studio-Inbox': id };
}

export function StudioAccount() {
  const [error, setError] = useState('');
  const name = useStudioName();
  const dialog = useRef<HTMLDialogElement>(null);
  function save(value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event(change));
      dialog.current?.close();
    } catch {
      setError('无法保存登录状态，请检查浏览器的本地存储权限。');
    }
  }
  return (
    <>
      <button
        type="button"
        className="studio-user"
        aria-haspopup="dialog"
        aria-label={name ? '账户信息 · ' + name : '登录'}
        onClick={() => {
          setError('');
          dialog.current?.showModal();
        }}
      >
        {name ? (
          <span className="profile-icon">{Array.from(name)[0]}</span>
        ) : (
          <CircleUserRound size={19} />
        )}
        <span>{name || '登录'}</span>
        {name && <ChevronDown size={14} />}
      </button>
      <dialog
        className="remix-dialog save-dialog account-panel"
        ref={dialog}
        aria-labelledby="account-title"
      >
        <div className="save-heading">
          <h2 id="account-title">{name ? '账户信息' : '登录演示工作区'}</h2>
          <button type="button" aria-label="关闭账户窗口" onClick={() => dialog.current?.close()}>
            <X size={19} />
          </button>
        </div>
        {name ? (
          <>
            <div className="profile-line">
              <span className="profile-icon">{Array.from(name)[0]}</span>
              <div>
                <strong>{name}</strong>
                <small>海外营销部 · 外贸业务员</small>
              </div>
            </div>
            <p>本机演示账号，素材库和生成记录在本机共享。</p>
            <button type="button" className="plain-btn" onClick={() => save('')}>
              <LogOut size={15} />
              退出登录
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = String(new FormData(e.currentTarget).get('name') || '').trim();
              if (value) save(value);
            }}
          >
            <label>
              显示名称
              <input
                name="name"
                type="text"
                required
                maxLength={12}
                pattern=".*\S.*"
                defaultValue="林悦"
                autoComplete="off"
              />
            </label>
            <p>
              海外营销部 · 外贸业务员
              <br />
              演示账号仅保存在当前浏览器，共用本机素材库。
            </p>
            <button type="submit" className="primary">
              使用演示账号登录
            </button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
