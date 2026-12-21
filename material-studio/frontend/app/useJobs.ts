import { useCallback, useEffect, useRef, useState } from 'react';
import { exampleAssets } from './studioExamples';
import { studioRequest, type Asset, type Catalog, type Decision } from './presets';

const legacyKey = 'material-studio-assets';

function browserAssets(): Asset[] {
  const saved = JSON.parse(localStorage.getItem(legacyKey) || '[]');
  return Array.isArray(saved) ? saved : [];
}

const examplePreference = 'material-studio-show-examples';
const notesKey = 'material-studio-example-notes';
function readNotes(): Record<string, string | (Decision & { feedback: string })> {
  try {
    return JSON.parse(localStorage.getItem(notesKey) || '{}') || {};
  } catch {
    return {};
  }
}

export function useJobs(catalog: Catalog | null) {
  const [showExamples, setShowExamples] = useState(() => {
    try {
      return localStorage.getItem(examplePreference) !== '0';
    } catch {
      return true;
    }
  });
  const [notes, setNotes] = useState(readNotes);
  function toggleExamples() {
    setShowExamples(!showExamples);
    try {
      localStorage.setItem(examplePreference, showExamples ? '0' : '1');
    } catch {
      /* Keep the in-memory preference. */
    }
  }
  const [jobs, setJobs] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState('');
  const sequence = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(async () => {
    const token = ++sequence.current;
    try {
      const rows = await studioRequest<Asset[]>('jobs');
      if (token !== sequence.current) return;
      setSyncError('');
      try {
        for (const a of browserAssets()) {
          if (a.status === '已入库' && !rows.some((row) => row.id === a.id))
            rows.push({ ...a, state: 'ready' });
        }
      } catch {
        setSyncError('本浏览器的旧素材读取失败。');
      }
      setJobs(rows);
    } catch {
      if (token === sequence.current) setSyncError('暂时无法同步任务，正在重新连接。');
    } finally {
      if (token === sequence.current) {
        setLoading(false);
        setAttempt(token);
      }
    }
  }, []);
  const running = jobs.filter((a) => a.state === 'running');
  const polling = running.length > 0;
  useEffect(() => {
    const first = window.setTimeout(refresh, 0);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  useEffect(() => {
    if (!polling && !syncError) return;
    const timer = window.setTimeout(refresh, syncError ? 5000 : 1800);
    return () => window.clearTimeout(timer);
  }, [attempt, polling, syncError, refresh]);

  async function update(item: Asset, feedback: string, decision: Decision) {
    if (item.demo) {
      const next = { ...readNotes(), [item.clip?.id || item.id]: { feedback, ...decision } };
      localStorage.setItem(notesKey, JSON.stringify(next));
      setNotes(next);
      return;
    }
    let patch: Partial<Asset> = { feedback, ...decision };
    if (item.revision === undefined) {
      const saved = browserAssets().map((a) => (a.id === item.id ? { ...a, ...patch } : a));
      localStorage.setItem(legacyKey, JSON.stringify(saved));
    } else {
      patch = await studioRequest<Partial<Asset>>('assets/' + item.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback, ...decision, revision: item.revision }),
      });
    }
    setJobs((previous) => previous.map((a) => (a.id === item.id ? { ...a, ...patch } : a)));
    void refresh();
  }
  const fixtures = showExamples && catalog ? exampleAssets(catalog, notes) : [];
  const imported = new Set(
    jobs.filter((a) => a.sampleFile && a.state === 'ready').map((a) => a.sampleFile),
  );
  const records = !showExamples
    ? jobs.filter((a) => !a.sample)
    : [
        ...jobs.map((a) => {
          if (!a.sampleFile || a.type !== '短视频') return a;
          const match = fixtures.find((t) => t.sampleFile === a.sampleFile);
          return match ? { ...a, poster: match.poster } : a;
        }),
        ...fixtures.filter((a) => !a.sample || a.clip || !imported.has(a.name)),
      ];
  return {
    jobs,
    records,
    showExamples,
    toggleExamples,
    loading,
    refresh,
    syncError,
    running,
    update,
  };
}
