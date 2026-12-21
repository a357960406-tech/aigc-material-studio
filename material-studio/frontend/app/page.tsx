'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ModelSettings } from './settings/ModelSettings';
import { useEffect, useRef, useState } from 'react';
import {
  History,
  FilePenLine,
  Play,
  Settings,
  LoaderCircle,
  BookmarkPlus,
  PanelsTopLeft,
  Layers3,
  Film,
  X,
  ArrowUpRight,
  Sparkles,
  Lightbulb,
  ArrowRight,
} from 'lucide-react';
import { TemplatePreview } from './TemplatePreview';
import { MediaInput } from './MediaInput';
import { photoDraft } from './photoDraft';
import {
  StudioError,
  studioRequest,
  type Asset,
  type Catalog,
  type SavedTemplate,
  type Template,
  type Kind,
  type Product,
  type Shot,
  type Draft,
} from './presets';
import { brand } from '@/config/brand';
import { StudioIdeas, type Idea } from './StudioIdeas';
import { useJobs } from './useJobs';
import { Records, RecordDialog } from './Records';
import { StudioShelf } from './StudioShelf';
import { StudioAccount, inboxHeaders, useStudioName } from './StudioAccount';
import { StudioNotifications } from './StudioNotifications';
import { DocumentImport, BatchOptions, TemplateStats } from './StudioTools';
import './studio.css';
import './records.css';
import { Products, DraftList, usePlan, Storyboard, PlanView } from './Campaign';
import './campaign.css';
import { ClipAction, ClipContext, ClipManager } from './StudioClips';
import { modeCopy, PhotoControls, VideoTrack } from './ModeTools';
import { clipUrl, studioBase, previewRoot, publicDemo, type Visual, type Clip } from './presets';
import './modes.css';

export default function Home() {
  const [tab, setTab] = useState<'create' | 'templates' | 'history' | 'library'>('create');
  const inSettings = usePathname().replace(/\/$/, '') === '/settings';
  const activeTab = inSettings ? 'settings' : tab;
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [mode, setMode] = useState<'import' | 'ai'>('import');
  const [source, setSource] = useState('');
  const lastRequest = useRef<{ key: string; id: string; files: File[] } | null>(null);
  const [type, setType] = useState<Kind>('产品图');
  const [clipTarget, setClipTarget] = useState('');
  const [visual, setVisual] = useState<Visual>({});
  const [targetShot, setTargetShot] = useState<number | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const templates = catalog?.templates.filter((item) => item.kind === type) || [];
  const savedTemplates = catalog?.saved.filter((item) => item.kind === type) || [];
  const saveDialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [title, setTitle] = useState('');
  const [style, setStyle] = useState('');
  const videoInput = type === '短视频' && mode === 'import';
  const [editing, setEditing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  function openTemplate(
    item: Template,
    origin: Asset | null = null,
    shotIndex: number | null = null,
  ) {
    if (!previousBrief.current && item.base !== applied?.base) setSuggestion(null);
    setTargetShot(shotIndex);
    setExtraStyles([]);
    setShots(
      origin?.shots?.length
        ? origin.shots
        : !origin && item.base === template?.base && !previousBrief.current
          ? shots
          : null,
    );
    setParent(origin);
    setTemplate(item);
    setMessage('');
    setEditing(true);
  }
  useEffect(() => {
    if (editing && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [editing]);
  const [product, setProduct] = useState('');
  const [profile, setProfile] = useState<Product | null>(null);
  const [engine, setEngine] = useState<'settings' | 'qwen-seedance'>('settings');
  const [channel, setChannel] = useState('通用');
  const [goal, setGoal] = useState('新品展示');
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [market, setMarket] = useState('美国');
  const [selling, setSelling] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const [suggestion, setSuggestion] = useState<{
    base: string;
    before: string;
    after: string;
  } | null>(null);
  const applied = suggestion && selling === suggestion.after ? suggestion : null;
  const recommended = templates.find((t) => t.base === applied?.base);
  function chooseIdea(idea: Idea) {
    const before = applied?.before ?? selling;
    const undo = applied?.base === idea.base;
    const after = undo ? before : [before, idea.text].filter((s) => s.trim()).join('\n');
    if (after.length > 3000) {
      setMessage('加入灵感后会超过 3000 字，请先精简当前内容。');
      return;
    }
    setMessage('');
    setSelling(after);
    setSuggestion(undo ? null : { base: idea.base, before, after });
    composer.current?.focus({ preventScroll: true });
  }
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<{ text: string; method: string } | null>(null);
  const generation = useRef(0);
  const [linked, setLinked] = useState('');
  function chooseFile(next: File | null) {
    setLinked('');
    generation.current++;
    setDraft(null);
    setReading(false);
    setFile(next);
    setExtraFiles([]);
    setSource('');
    setMessage('');
  }
  async function suggest() {
    if (!file || !file.type.startsWith('image/')) return;
    const version = ++generation.current;
    setReading(true);
    try {
      const result = await photoDraft(file, mode === 'ai' && !!catalog?.vision);
      if (version === generation.current) setDraft(result);
    } catch (err) {
      if (version === generation.current)
        setMessage(err instanceof Error ? err.message : '图片识别失败。');
    } finally {
      if (version === generation.current) setReading(false);
    }
  }
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const {
    jobs,
    records,
    showExamples,
    toggleExamples,
    running,
    refresh,
    syncError,
    loading,
    update,
  } = useJobs(catalog);
  const profileName = useStudioName();
  const [messageView, setMessageView] = useState<string[]>([]);
  const [historyFilter, setHistoryFilter] = useState('');
  const [listKey, setListKey] = useState(0);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);
  const [extraStyles, setExtraStyles] = useState<string[]>([]);
  const [parent, setParent] = useState<Asset | null>(null);
  const campaign = {
    engine,
    channel,
    goal,
    sku: profile?.sku || '',
    version: profile?.version || 0,
    shots: type === '短视频' ? shots : null,
    visual: type === '短视频' ? {} : visual,
  };
  const planBody =
    editing && template
      ? JSON.stringify({
          kind: type,
          style: template.style,
          template_title: template.title,
          product,
          selling,
          market,
          campaign,
          mode,
          reference: !!file && mode === 'ai',
          filename: file?.name || '',
          linked,
        })
      : '';
  const result = usePlan(planBody, catalog);
  const plan = result?.plan;
  const missing = plan?.missing || [];
  const products = catalog && (
    <Products
      products={catalog.products}
      current={profile}
      name={product}
      selling={selling}
      apply={(p) => {
        setProfile(p);
        if (!editing) setTemplate(null);
        if (p) {
          setProduct(p.name);
          setSelling(p.selling);
          setSuggestion(null);
        }
        setShots(null);
        setMessage('');
      }}
      saved={(p) =>
        setCatalog({
          ...catalog,
          products: [p, ...catalog.products.filter((x) => x.sku !== p.sku)],
        })
      }
    />
  );
  const taskCount = 1 + (mode === 'ai' ? extraStyles.length : extraFiles.length);
  const needsReference =
    !!parent && parent.mode === 'ai' && parent.source !== '文字创作' && mode === 'ai' && !file;

  useEffect(() => {
    let active = true;
    studioRequest<Catalog>('catalog')
      .then((config) => {
        if (active) setCatalog(config);
      })
      .catch(() => {
        if (active)
          setMessage(
            publicDemo ? '模板加载失败，请刷新页面重试。' : '模板加载失败，请检查后端后刷新页面。',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep unsaved composer input in this page when visiting settings. An editor
  // dialog can also open settings in a second tab and receive a refresh notice.
  function refreshModels() {
    studioRequest<Catalog>('catalog')
      .then(setCatalog)
      .catch(() => setMessage('模型配置刷新失败，请重试。'));
  }
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('studio-model-settings');
    channel.onmessage = refreshModels;
    return () => channel.close();
  }, []);

  function navigate(key: typeof tab, filter = '') {
    if (inSettings) {
      if (settingsDirty && !window.confirm('模型设置尚未保存，放弃更改并离开？')) return;
      window.history.pushState(null, '', studioBase + '/');
    }
    setTab(key);
    setHistoryFilter(filter);
    setListKey((k) => k + 1);
    setMessage('');
    if (key !== 'create') void refresh();
    window.scrollTo(0, 0);
  }

  // Editing a previous job must not replace a work-in-progress in the composer.
  const previousBrief = useRef<null | (() => void)>(null);
  function closeEditor() {
    setEditing(false);
    setParent(null);
    previousBrief.current?.();
    previousBrief.current = null;
  }

  const perKind = useRef<Partial<Record<Kind, () => void>>>({});
  function snapshotBrief() {
    return () => {
      setVisual(visual);
      chooseFile(file);
      setLinked(linked);
      setSource(source);
      setProduct(product);
      setSelling(selling);
      setType(type);
      setMarket(market);
      setMode(mode);
      setTemplate(template);
      setExtraFiles(extraFiles);
      setDraft(draft);
      setProfile(profile);
      setEngine(engine);
      setChannel(channel);
      setGoal(goal);
      setShots(shots);
      setSuggestion(suggestion);
    };
  }
  function rememberBrief() {
    previousBrief.current = snapshotBrief();
  }
  function switchKind(next: Kind) {
    if (next === type || busy) return;
    perKind.current[type] = snapshotBrief();
    const restore = perKind.current[next];
    if (restore) {
      restore();
      return;
    }
    chooseFile(null);
    setType(next);
    setTemplate(null);
    setSelling(profile?.selling || '');
    setSuggestion(null);
    setShots(null);
    setMode('import');
    setVisual({});
  }
  function updateClip(base: string, clip?: Clip) {
    setCatalog((c) =>
      c ? { ...c, templates: c.templates.map((t) => (t.base === base ? { ...t, clip } : t)) } : c,
    );
    setTemplate((t) => (t?.base === base ? { ...t, clip } : t));
    setMessage(clip ? '已替换实拍示例，原片可随时恢复。' : '已恢复内置示例。');
  }
  // Examples and suggestions never choose the user's template.
  const selectedPreset = template?.kind === type ? template : null;
  const examplePreset =
    templates.find((t) => t.example && t.base === selectedPreset?.base) ||
    recommended ||
    templates.find((t) => t.example?.sku === profile?.sku && t.example) ||
    templates.find((t) => t.example);
  const videoPreview = selectedPreset || examplePreset;
  const hasBrief = !!selling.trim() || !!file;
  const canContinue = hasBrief && !busy && templates.length > 0;
  const copy = modeCopy[type];

  function toggleTemplate(item: Template) {
    const clear = item.base === selectedPreset?.base;
    setTemplate(clear ? null : item);
    setShots(null);
    setMessage('');
  }

  async function tryExample(preset = examplePreset, record?: Asset) {
    const sample = preset?.example;
    const productInfo = record?.profile || catalog?.products.find((p) => p.sku === sample?.sku);
    if (!catalog || busy || !productInfo || !sample) return;
    setBusy(true);
    try {
      const clip = record ? record.clip : preset.clip;
      const res = await fetch(clip ? clipUrl(clip) : previewRoot + sample.file);
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (!previousBrief.current) rememberBrief();
      setType(preset.kind);
      chooseFile(
        new File([blob], clip ? clip.name.replace(/\.[^.]+$/, '.mp4') : sample.file, {
          type: blob.type,
        }),
      );
      setSource(clip?.source || '内置示例');
      setLinked(clip?.id || sample.file);
      setVisual(record ? record.visual || {} : visual);
      setMarket(record?.market || '美国');
      setMode('import');
      setChannel(record?.channel || (channel === '通用' ? sample.channel : channel));
      setGoal(record?.goal || (preset.kind === '产品图' ? '采购询盘' : '突出细节'));
      setProfile(productInfo);
      setProduct(record?.product || productInfo.name);
      setSelling(record?.selling || sample.selling);
      if (record) setEngine(record.engine || 'settings');
      openTemplate(
        record ? { ...preset, clip, title: record.template } : preset,
        record && !record.demo ? record : null,
      );
    } catch {
      setMessage('无法加载内置示例，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }
  async function toVideo(a: Asset) {
    if (!catalog || !a.file || busy) return;
    const base =
      a.profile?.sku === 'DEMO-P02'
        ? 'vial-copper'
        : a.profile?.sku === 'DEMO-P03'
          ? 'vial-series'
          : a.profile?.sku === 'DEMO-P01' || /冻干|粉末|粉体|肽/.test(a.product + ' ' + a.selling)
            ? 'vial-line'
            : 'serum';
    const preset = catalog.templates.find((t) => t.base === base);
    if (!preset) return;
    setBusy(true);
    try {
      const res = await fetch(a.file);
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (blob.size > 3 * 1024 * 1024) throw Error('参考图超过 3 MB，请压缩后上传。');
      rememberBrief();
      chooseFile(new File([blob], a.name, { type: blob.type }));
      setSource(a.source === '内置示例' ? '内置示例' : '');
      if (!a.demo && a.revision !== undefined) setLinked(a.id);
      else if (a.demo && a.linked) setLinked(a.linked);
      setMode('ai');
      setType('短视频');
      setProduct(a.product);
      setSelling(a.selling);
      setMarket(a.market);
      setProfile(a.profile || null);
      setChannel(a.channel && a.channel !== '通用' ? a.channel : 'TikTok');
      setGoal(a.goal || '突出细节');
      openTemplate(preset);
    } catch (err) {
      setMessage(
        err instanceof Error && err.message.startsWith('参考图')
          ? err.message
          : '无法读取原图，请重新打开素材。',
      );
    } finally {
      setBusy(false);
    }
  }
  async function openDraft(d: Draft) {
    if (busy) return;
    const record: Asset = { ...d, draft: true, name: '', feedback: '', mime: '', state: 'ready' };
    if (!d.linked) {
      reuse(record);
      return;
    }
    setBusy(true);
    try {
      const builtIn = catalog?.templates.some((t) => t.example?.file === d.linked);
      const original = jobs.find((j) => j.id === d.linked && j.state === 'ready');
      const clip = catalog?.templates.find((t) => t.clip?.id === d.linked)?.clip;
      const url = clip ? clipUrl(clip) : builtIn ? previewRoot + d.linked : original?.file;
      if (!url) throw Error();
      const res = await fetch(url);
      if (!res.ok) throw Error();
      const blob = await res.blob();
      reuse(record);
      chooseFile(
        new File(
          [blob],
          clip ? clip.name.replace(/\.[^.]+$/, '.mp4') : original?.name || d.linked,
          { type: blob.type },
        ),
      );
      if (builtIn && d.type === '短视频') setTemplate((t) => t && { ...t, clip: undefined });
      setLinked(d.linked);
      setSource(clip?.source || (builtIn || original?.source === '内置示例' ? '内置示例' : ''));
    } catch {
      reuse(record);
      setMessage('原文件读取失败，已恢复文字和分镜，请重新上传。');
    } finally {
      setBusy(false);
    }
  }
  async function savePlan() {
    if (!catalog || busy || !plan || !planBody) return;
    setBusy(true);
    setMessage('');
    try {
      const d = await studioRequest<Draft>('drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: planBody,
      });
      setCatalog({ ...catalog, drafts: [d, ...catalog.drafts.filter((x) => x.id !== d.id)] });
      setMessage(
        '已存入创作台的方案草稿，未调用模型。' + (file && !linked ? '临时文件需重新上传。' : ''),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '保存草稿失败。');
    } finally {
      setBusy(false);
    }
  }
  function reuse(a: Asset, video = false) {
    if (video) {
      void toVideo(a);
      return;
    }
    if (!catalog) return;
    const saved = catalog.saved.find((t) => t.kind === a.type && t.title === a.template);
    const preset = catalog.templates.find(
      (t) =>
        t.kind === a.type &&
        (t.style === (a.style || saved?.style) || (!a.style && t.title === a.template)),
    );
    if (!preset) {
      setMessage('原模板已不可用，请从模板页重新选择。');
      return;
    }
    if (preset.example && (a.clip || a.sampleFile === preset.example.file)) {
      void tryExample(preset, a);
      return;
    }
    rememberBrief();
    setVisual(a.visual || {});
    setEngine(a.engine || 'settings');
    setProfile(a.profile || null);
    setChannel(a.channel || '通用');
    setGoal(a.goal || '新品展示');
    chooseFile(null);
    setType(preset.kind);
    setProduct(a.product);
    setSelling(a.selling);
    setMarket(a.market);
    setMode(a.mode === 'ai' ? 'ai' : 'import');
    openTemplate(
      { ...preset, title: a.template, parameters: a.parameters || preset.parameters },
      a,
    );
  }

  const submitHint =
    !product.trim() || !selling.trim()
      ? '请填写商品名称和核心卖点'
      : mode === 'import' && !file
        ? '请先选择成品文件'
        : file && !source
          ? '请选择素材来源'
          : needsReference
            ? '请重新选择参考图'
            : '';
  const canSubmit =
    !!plan &&
    !plan.flags.length &&
    !busy &&
    !reading &&
    !submitHint &&
    (mode !== 'ai' || !missing.length);
  async function add() {
    if (!canSubmit || !template || !plan) return;
    setBusy(true);
    setMessage('');
    const fields = {
      kind: type,
      style: template.style,
      template_title: template.title,
      product,
      selling,
      market,
      source,
      mode,
      campaign: JSON.stringify(campaign),
      ...(parent && !parent.demo && !parent.draft ? { parent_id: parent.id } : {}),
    };
    const key = JSON.stringify([fields, extraStyles, profileName]);
    const attachments = file ? [file, ...extraFiles] : [];
    const previous = lastRequest.current;
    if (
      !previous ||
      previous.key !== key ||
      attachments.length !== previous.files.length ||
      attachments.some((f, i) => f !== previous.files[i])
    ) {
      lastRequest.current = { key, files: attachments, id: crypto.randomUUID() };
    }
    const body = new FormData();
    body.set('request_id', lastRequest.current!.id);
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    if (file) body.set('file', file);
    extraFiles.forEach((f) => body.append('extra_files', f));
    extraStyles.forEach((style) => body.append('extra_styles', style));
    try {
      const result = await studioRequest<{ ids: string[] }>('jobs', {
        method: 'POST',
        headers: inboxHeaders(profileName),
        body,
      });
      lastRequest.current = null;
      chooseFile(null);
      closeEditor();
      setExtraStyles([]);
      if ((source === '内置示例' || /^DEMO-P0[123]$/.test(profile?.sku || '')) && !showExamples)
        toggleExamples();
      navigate('history');
      setMessage(
        publicDemo
          ? '已将 ' + result.ids.length + ' 份素材加入当前浏览器的演示素材库。'
          : '已提交 ' + result.ids.length + ' 个任务，校验通过后自动入库。',
      );
    } catch (error) {
      if (error instanceof StudioError && error.status < 500) lastRequest.current = null;
      setMessage(
        error instanceof StudioError ? error.message : '提交结果暂时未知，请先查看生成历史。',
      );
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  const kindPicker = (
    <div className="choices" role="group" aria-label="素材类型">
      {(['产品图', '场景图', '短视频'] as const).map((name) => (
        <button
          key={name}
          aria-pressed={type === name}
          className={'choice ' + (type === name ? 'selected' : '')}
          disabled={busy}
          onClick={() => switchKind(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
  async function saveTemplate() {
    if (!catalog || saving || !selling.trim() || !title.trim() || !style) return;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await studioRequest<SavedTemplate>('templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: type, title, style, selling, visual: campaign.visual }),
      });
      const others = catalog.saved.filter(
        (item) => item.kind !== saved.kind || item.title !== saved.title,
      );
      setCatalog({ ...catalog, saved: [saved, ...others] });
      saveDialog.current?.close();
      setMessage('已保存至「模板 · 我的模板」');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  }

  function browseTemplates() {
    setMessage('');
    navigate('templates');
  }
  const notifications = (
    <StudioNotifications
      key={profileName}
      name={profileName}
      finished={jobs.length - running.length}
      visit={({ id, target }) => {
        if (target === 'job') {
          setMessageView([id]);
          void refresh();
        } else if (target === 'video') {
          navigate('create');
          switchKind('短视频');
        } else navigate(target);
      }}
    />
  );
  return (
    <ClipContext.Provider value={setClipTarget}>
      <main className="studio">
        <aside className="sidebar">
          <Link
            className="brand"
            href="/"
            aria-label={brand.name + '，返回首页'}
            onNavigate={(event) => {
              event.preventDefault();
              navigate('create');
            }}
          >
            <span className="brand-symbol" aria-hidden="true" />
            <span className="brand-name">
              {brand.name.startsWith('AIGC') && <span className="brand-latin">AIGC</span>}
              <span className="brand-han">{brand.name.replace(/^AIGC/, '')}</span>
            </span>
          </Link>
          <nav aria-label="工作空间">
            {(
              [
                { key: 'create', label: '创作台', icon: PanelsTopLeft },
                { key: 'templates', label: '模板', icon: Lightbulb },
                { key: 'history', label: '生成历史', icon: History },
                { key: 'library', label: '素材库', icon: Layers3 },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                aria-current={activeTab === key ? 'page' : undefined}
                className={activeTab === key ? 'active' : ''}
                onClick={() => {
                  navigate(key);
                }}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          {running.length > 0 && (
            <button className="running-panel" onClick={() => navigate('history', '运行中')}>
              <span>
                <LoaderCircle className="spinning" size={15} />
                运行中任务 <b>{running.length}</b>
              </span>
              {running.slice(0, 3).map((a) => (
                <small key={a.id}>
                  {a.product} · {a.stage || '等待处理'}
                </small>
              ))}
            </button>
          )}
          <a
            className="settings-link"
            href={studioBase + '/settings'}
            aria-current={inSettings ? 'page' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              if (!inSettings) {
                setMessage('');
                window.history.pushState(null, '', studioBase + '/settings');
                window.scrollTo(0, 0);
              }
            }}
            aria-label="模型设置"
            title="模型设置"
          >
            <Settings size={17} />
            <span>模型设置</span>
          </a>
          <span className="demo">{publicDemo ? '公开演示' : '本地演示'}</span>
        </aside>
        <section className="content">
          {syncError && (
            <div className="notice" role="alert">
              {syncError}
            </div>
          )}
          {message && !editing && (
            <div className="notice" role="status">
              {message}
            </div>
          )}
          {inSettings && (
            <ModelSettings
              onDirty={setSettingsDirty}
              onSaved={() => {
                if (typeof BroadcastChannel === 'undefined') refreshModels();
                else {
                  const channel = new BroadcastChannel('studio-model-settings');
                  channel.postMessage('saved');
                  channel.close();
                }
              }}
            />
          )}
          {activeTab === 'create' && (
            <div className="workbench">
              <div className="workbench-inner" data-kind={type}>
                <div className="mode-bar">
                  {kindPicker}
                  <div className="studio-profile-tools">
                    {notifications}
                    <StudioAccount />
                  </div>
                </div>
                <div className="composer-heading">
                  <h1>
                    {copy.title}
                    <Sparkles aria-hidden size={21} strokeWidth={1.7} />
                  </h1>
                </div>
                <section className="composer" aria-label="创作需求" inert={busy}>
                  <div className="brief-bar">
                    <div className="composer-upload">
                      <MediaInput
                        compact
                        key={String(videoInput)}
                        file={file}
                        video={videoInput}
                        onFile={chooseFile}
                        error={setMessage}
                      />
                    </div>
                    {products}
                    {catalog && (
                      <div className="intake channel-compact">
                        <select
                          aria-label="创作渠道"
                          value={channel}
                          onChange={(e) => setChannel(e.target.value)}
                        >
                          {catalog.channels.map((c) => (
                            <option key={c} value={c}>
                              {c === '通用' ? '通用渠道' : c}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <button
                      className="try-example"
                      disabled={!examplePreset || busy}
                      onClick={() => void tryExample()}
                    >
                      <Play size={13} />
                      体验案例
                    </button>
                  </div>
                  <textarea
                    maxLength={3000}
                    ref={composer}
                    aria-label="商品卖点"
                    placeholder={copy.placeholder}
                    value={selling}
                    onChange={(e) => setSelling(e.target.value)}
                  />
                  {catalog &&
                    (type === '短视频' ? (
                      videoPreview && (
                        <VideoTrack
                          item={videoPreview}
                          example={!selectedPreset}
                          shots={selectedPreset ? shots : null}
                          edit={(i) => openTemplate(videoPreview, null, i)}
                        />
                      )
                    ) : (
                      <PhotoControls
                        kind={type}
                        options={catalog.visualOptions[type]}
                        visual={visual}
                        change={setVisual}
                      />
                    ))}
                  <div className="composer-tools">
                    <button className="template-trigger" onClick={browseTemplates}>
                      <Lightbulb size={18} />
                      模板
                    </button>
                    <button
                      className="save-trigger"
                      aria-haspopup="dialog"
                      disabled={!selling.trim() || !templates.length || saving}
                      onClick={() => {
                        setTitle(selling.trim().split(/\s*\n/)[0].slice(0, 16));
                        setStyle(selectedPreset?.style || '');
                        setSaveError('');
                        saveDialog.current?.showModal();
                      }}
                    >
                      <BookmarkPlus size={17} />
                      设为模板
                    </button>
                    <button
                      className="continue-button"
                      disabled={!canContinue}
                      title={
                        !hasBrief
                          ? '请先填写创作需求或添加素材'
                          : selectedPreset
                            ? '编辑「' + selectedPreset.title + '」方案'
                            : '下一步选择模板'
                      }
                      onClick={() => {
                        if (!canContinue) return;
                        if (selectedPreset) openTemplate(selectedPreset);
                        else browseTemplates();
                      }}
                    >
                      {selectedPreset ? copy.submit : '下一步'}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </section>
                <dialog
                  className="remix-dialog save-dialog"
                  ref={saveDialog}
                  aria-labelledby="save-title"
                  onCancel={(e) => {
                    if (saving) e.preventDefault();
                  }}
                >
                  <form
                    className="intake"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveTemplate();
                    }}
                  >
                    <div className="save-heading">
                      <h2 id="save-title">保存{type}模板</h2>
                      <button
                        type="button"
                        aria-label="取消保存"
                        disabled={saving}
                        onClick={() => saveDialog.current?.close()}
                      >
                        <X size={19} />
                      </button>
                    </div>
                    <label>
                      模板名称
                      <input
                        autoFocus
                        maxLength={32}
                        value={title}
                        disabled={saving}
                        onChange={(e) => {
                          setTitle(e.target.value);
                          setSaveError('');
                        }}
                      />
                    </label>
                    <label>
                      模板风格
                      <select
                        value={style}
                        disabled={saving}
                        onChange={(e) => setStyle(e.target.value)}
                      >
                        <option value="" disabled>
                          请选择模板风格
                        </option>
                        {templates.map((item) => (
                          <option key={item.style} value={item.style}>
                            {item.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="save-preview">{selling.trim()}</p>
                    {saveError && (
                      <p className="notice" role="alert">
                        {saveError}
                      </p>
                    )}
                    <button
                      type="submit"
                      className="primary"
                      disabled={!title.trim() || !selling.trim() || !style || saving}
                    >
                      {saving ? '正在保存…' : '保存到我的模板'}
                    </button>
                  </form>
                </dialog>
                <div className="quick-starts" key={type}>
                  <StudioIdeas kind={type} selected={applied?.base} pick={chooseIdea} />
                  <div className="quick-templates" data-kind={type} aria-label="快捷模板">
                    {templates.slice(0, 4).map((item) => (
                      <button
                        key={item.base}
                        aria-label={item.title}
                        aria-pressed={selectedPreset?.base === item.base}
                        disabled={busy}
                        onClick={() => toggleTemplate(item)}
                      >
                        <TemplatePreview template={item} thumbnail />
                        <span>{item.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {catalog && <DraftList drafts={catalog.drafts} open={openDraft} />}
                <StudioShelf
                  reasons={catalog?.reasons || []}
                  records={records}
                  loading={loading}
                  reuse={reuse}
                  update={update}
                  openLibrary={() => navigate('library')}
                />
              </div>
            </div>
          )}
          {activeTab === 'templates' && (
            <section className="body template-gallery" aria-labelledby="templates-heading">
              <div className="gallery-heading">
                <h1 id="templates-heading">模板</h1>
                <div className="template-actions">
                  {type === '短视频' && examplePreset && (
                    <ClipAction base={examplePreset.base} label="管理实拍" />
                  )}
                  <TemplateStats jobs={jobs} catalog={catalog} type={type} />
                  {kindPicker}
                  {notifications}
                </div>
              </div>
              {savedTemplates.length > 0 && (
                <>
                  <h2>我的模板</h2>
                  <div className="gallery-cards saved-templates">
                    {savedTemplates.map((saved) => {
                      const preset = templates.find((t) => t.style === saved.style);
                      if (!preset) return null;
                      return (
                        <button
                          className="saved-template"
                          key={saved.title}
                          aria-haspopup="dialog"
                          onClick={() => {
                            setVisual(saved.visual || {});
                            setSelling(saved.selling);
                            openTemplate({ ...preset, title: saved.title });
                          }}
                        >
                          <span className="saved-style">
                            <TemplatePreview template={preset} thumbnail />
                            {preset.title}
                          </span>
                          <strong>{saved.title}</strong>
                          <span className="saved-copy">{saved.selling}</span>
                          <span className="remix-action">
                            做同款 <ArrowUpRight size={14} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <h2>推荐模板</h2>
                </>
              )}
              <div className="gallery-cards">
                {templates.map((item) => (
                  <button
                    type="button"
                    key={item.style}
                    className="gallery-card"
                    aria-label={item.title + '，做同款'}
                    aria-haspopup="dialog"
                    onClick={() => openTemplate(item)}
                  >
                    <TemplatePreview template={item} active={!editing} />
                    {type === '短视频' && (
                      <span className="clip-length">
                        <Film size={13} />{' '}
                        {item.clip ? '实拍 · ' + item.clip.seconds + ' 秒' : '0:08'}
                      </span>
                    )}
                    <span className="card-caption">
                      <strong>{item.title}</strong>
                      <span className="remix-action">
                        做同款 <ArrowUpRight size={14} />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
          {editing && template && catalog && (
            <dialog
              ref={dialog}
              className="remix-dialog"
              aria-labelledby="remix-title"
              onClose={(e) => {
                if (e.target === dialog.current) closeEditor();
              }}
              onCancel={(e) => {
                if (busy) e.preventDefault();
              }}
            >
              <div className="remix-header">
                <div>
                  <span>{type}模板</span>
                  <h2 id="remix-title">
                    {type === '短视频' && profile
                      ? profile.name + ' · ' + template.style
                      : template.title}
                  </h2>
                </div>
                <button
                  disabled={busy}
                  aria-label="关闭模板详情"
                  onClick={() => dialog.current?.close()}
                >
                  <X size={21} />
                </button>
              </div>
              <div className="remix-layout">
                <figure className="remix-example">
                  {mode === 'ai' &&
                  source === '内置示例' &&
                  file?.type.startsWith('image/') &&
                  catalog.templates.some((t) => t.example?.file === file.name) ? (
                    <Image
                      unoptimized
                      width={540}
                      height={720}
                      className="cover-media"
                      src={previewRoot + file.name}
                      alt={product + '参考图'}
                    />
                  ) : (
                    <TemplatePreview template={template} detail />
                  )}
                  <figcaption>
                    {template.clip && (mode !== 'ai' || source !== '内置示例')
                      ? '实拍示例 · ' + template.clip.width + ' × ' + template.clip.height
                      : source === '内置示例' && mode === 'import'
                        ? type === '短视频'
                          ? '三维示意动画 · 540 × 960'
                          : '内置示例 · ' + template.title
                        : source === '内置示例' &&
                            file?.type.startsWith('image/') &&
                            catalog.templates.some((t) => t.example?.file === file.name)
                          ? '商品参考图 · 内置示例'
                          : '模板参考 · ' + template.title}
                    <span>
                      {template.clip
                        ? template.clip.seconds + ' 秒'
                        : type === '短视频'
                          ? '8 秒 · 9:16'
                          : channel}
                    </span>
                  </figcaption>
                </figure>
                <section className="intake remix-form">
                  <fieldset disabled={busy} onInput={() => setMessage('')}>
                    {parent && (
                      <p className="mode-note restore-note">
                        {parent.draft
                          ? '已恢复方案草稿。'
                          : parent.demo
                            ? '示例已填入，提交将创建新任务。'
                            : '已恢复「' + parent.product + '」的模板、市场和卖点。'}
                        {file && linked
                          ? '已带入关联素材。'
                          : mode === 'import'
                            ? '请重新选择成品并确认来源。'
                            : needsReference
                              ? '请重新上传参考图并确认来源。'
                              : '确认提交后才会调用模型。'}
                        {parent.error && <span>上次未入库 · {parent.error}</span>}
                      </p>
                    )}
                    <div className="studio-modes" role="group" aria-label="创作方式">
                      {(['import', 'ai'] as const).map((value) => (
                        <button
                          key={value}
                          aria-pressed={mode === value}
                          onClick={() => {
                            if (mode === value) return;
                            if (type === '短视频') chooseFile(null);
                            setMessage('');
                            generation.current++;
                            setReading(false);
                            setDraft(null);
                            setExtraStyles([]);
                            setExtraFiles([]);
                            setMode(value);
                          }}
                        >
                          {value === 'import' ? '导入成品' : 'AI 生成'}
                        </button>
                      ))}
                    </div>
                    {mode === 'ai' && (
                      <p className="mode-note">
                        {type === '短视频'
                          ? '上传图片生成视频，或用文字先生成首帧再生成视频。'
                          : '上传参考图进行图生图，留空则使用文生图。'}
                        {!publicDemo && '模型调用可能产生费用。'}
                      </p>
                    )}
                    {mode === 'ai' && (
                      <label className="engine-picker">
                        模型方案
                        <select
                          value={engine}
                          onChange={(e) => setEngine(e.target.value as typeof engine)}
                        >
                          <option value="settings">跟随模型设置</option>
                          <option value="qwen-seedance">
                            {type !== '短视频'
                              ? '千问图像 2.0'
                              : file
                                ? 'Seedance 2.0 · 图生视频'
                                : '千问首帧 + Seedance 2.0'}
                          </option>
                        </select>
                      </label>
                    )}
                    {source === '内置示例' && (
                      <p className="example-note">使用预置文件体验流程。示例记录不计入使用统计。</p>
                    )}
                    {mode === 'import' &&
                      template.example &&
                      !file &&
                      !product.trim() &&
                      !selling.trim() && (
                        <button
                          className="text-action fill-example"
                          onClick={() => void tryExample(template)}
                        >
                          <Play size={14} />
                          带入示例文件和卖点
                        </button>
                      )}
                    <h2>
                      {mode === 'import'
                        ? copy.file
                        : type === '短视频'
                          ? '视频首帧（可选）'
                          : '商品参考图（可选）'}
                    </h2>
                    <MediaInput
                      key={String(videoInput)}
                      file={file}
                      video={videoInput}
                      onFile={chooseFile}
                      error={setMessage}
                    />
                    <div className="source-row">
                      <small>单个文件上限 3 MB</small>
                      {file && <button onClick={() => chooseFile(null)}>移除文件</button>}
                    </div>
                    {file && source !== '内置示例' && (
                      <label className="source-label">
                        素材来源
                        <select value={source} onChange={(e) => setSource(e.target.value)}>
                          <option value="">请选择来源</option>
                          <option>自有素材</option>
                          <option>已获授权</option>
                        </select>
                      </label>
                    )}
                    {mode === 'import' && source !== '内置示例' && (
                      <BatchOptions
                        mode={mode}
                        video={type === '短视频'}
                        file={file}
                        files={extraFiles}
                        setFiles={setExtraFiles}
                        template={template}
                        templates={templates}
                        styles={extraStyles}
                        setStyles={setExtraStyles}
                      />
                    )}
                    <div className="sku-title">
                      <h2>商品信息</h2>
                      {products}
                    </div>
                    {profile && (
                      <div className="profile-info">
                        <strong>
                          {profile.sku} · {profile.form}
                        </strong>
                        <p>保留　{profile.appearance}</p>
                        {profile.avoid && <p>避开　{profile.avoid}</p>}
                        {profile.audience && <p>受众　{profile.audience}</p>}
                      </div>
                    )}
                    <DocumentImport
                      apply={({ product: name, selling: points }) => {
                        if (!product.trim() && name) setProduct(name);
                        const joined = [selling, points].filter(Boolean).join('\n');
                        if (joined.length > 3000)
                          setMessage('卖点超过 3000 字，仅保留前 3000 字，请核对。');
                        setSelling(joined.slice(0, 3000));
                      }}
                    />
                    <div className="fields campaign-fields">
                      <label>
                        商品名称
                        <input
                          maxLength={150}
                          value={product}
                          readOnly={!!profile}
                          onChange={(e) => setProduct(e.target.value)}
                          placeholder="例如：肽类冻干粉"
                        />
                      </label>
                      <label>
                        目标市场
                        <select value={market} onChange={(e) => setMarket(e.target.value)}>
                          {catalog.markets.map((name) => (
                            <option key={name}>{name}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        投放渠道
                        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
                          {catalog.channels.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        营销目标
                        <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                          {catalog.goals.map((g) => (
                            <option key={g}>{g}</option>
                          ))}
                        </select>
                      </label>
                      <div className="wide">
                        <div className="selling-head">
                          <label htmlFor="selling">核心卖点</label>
                          {!videoInput && (
                            <button
                              onClick={suggest}
                              disabled={!file || reading}
                              className="suggest"
                            >
                              <Sparkles size={14} />
                              {reading ? '正在识别…' : '从图片提取'}
                            </button>
                          )}
                        </div>
                        {draft && (
                          <div className="draft">
                            <b>{draft.method} · 待确认草稿</b>
                            <p>{draft.text}</p>
                            <button
                              onClick={() => {
                                setSelling(selling ? selling + '\n' + draft.text : draft.text);
                                setDraft(null);
                              }}
                            >
                              采用草稿
                            </button>
                          </div>
                        )}
                        <textarea
                          id="selling"
                          maxLength={3000}
                          value={selling}
                          onChange={(e) => setSelling(e.target.value)}
                          placeholder="填写已核实的卖点，或采用看图草稿后编辑"
                        />
                      </div>
                    </div>
                    {type === '短视频' ? (
                      (shots || plan?.shots) && (
                        <Storyboard
                          shots={shots || plan!.shots}
                          change={setShots}
                          focusShot={targetShot}
                        />
                      )
                    ) : (
                      <>
                        <h2>{type === '产品图' ? '商品拍摄设置' : '场景构图'}</h2>
                        <PhotoControls
                          kind={type}
                          options={catalog.visualOptions[type]}
                          visual={visual}
                          change={setVisual}
                        />
                      </>
                    )}
                    {plan ? (
                      <PlanView plan={plan} mode={mode} />
                    ) : result?.error ? (
                      <p className="plan-error">{result.error}</p>
                    ) : (
                      <p className="channel-note">正在更新方案…</p>
                    )}
                    {mode === 'ai' && (
                      <BatchOptions
                        mode={mode}
                        video={type === '短视频'}
                        file={file}
                        files={extraFiles}
                        setFiles={setExtraFiles}
                        template={template}
                        templates={templates}
                        styles={extraStyles}
                        setStyles={setExtraStyles}
                      />
                    )}
                    {publicDemo && (
                      <p className="mode-note">
                        {mode === 'ai'
                          ? '公开演示可编辑和保存方案。实际生成请使用本地版，或切换到「导入成品」体验入库。'
                          : '素材仅保存到当前浏览器。演示版只预检文案，不执行画面审核。'}
                      </p>
                    )}
                    {!publicDemo && mode === 'ai' && missing.length > 0 && (
                      <p className="mode-note">
                        待配置模型：{missing.join('、')}。
                        <a href={studioBase + '/settings'} target="_blank" rel="noreferrer">
                          模型设置
                        </a>
                        <button
                          onClick={async () => {
                            try {
                              setCatalog(await studioRequest<Catalog>('catalog'));
                            } catch {
                              setMessage('无法读取模型配置。');
                            }
                          }}
                        >
                          刷新配置
                        </button>
                      </p>
                    )}
                    <div className="plan-footer">
                      {plan?.flags.length ? (
                        <p role="alert" className="plan-error">
                          请调整后再提交 · {plan.flags.join('、')}
                        </p>
                      ) : message ? (
                        <p className="notice" role="status">
                          {message}
                        </p>
                      ) : (
                        submitHint && (
                          <small className="submit-hint" role="status">
                            {submitHint}
                          </small>
                        )
                      )}
                      <div className="plan-actions">
                        <button
                          className="plain-btn"
                          onClick={savePlan}
                          title="只保存方案及已入库的素材关联，临时文件需重新选择"
                          disabled={
                            !plan ||
                            !!plan.flags.length ||
                            !product.trim() ||
                            !selling.trim() ||
                            busy
                          }
                        >
                          <FilePenLine size={15} />
                          保存方案
                        </button>
                        <button className="primary submit" onClick={add} disabled={!canSubmit}>
                          {busy
                            ? '正在提交…'
                            : publicDemo
                              ? mode === 'ai'
                                ? '本地版可生成'
                                : '加入演示素材库'
                              : mode === 'ai'
                                ? taskCount > 1
                                  ? '批量生成 ' + taskCount + ' 份并校验'
                                  : '生成、校验并入库'
                                : taskCount > 1
                                  ? '批量校验并入库 ' + taskCount + ' 份'
                                  : '校验并入库'}{' '}
                          →
                        </button>
                      </div>
                    </div>
                  </fieldset>
                </section>
              </div>
            </dialog>
          )}
          {(activeTab === 'library' || activeTab === 'history') && (
            <Records
              reasons={catalog?.reasons || []}
              key={listKey}
              library={tab === 'library'}
              notifications={notifications}
              initialFilter={historyFilter}
              jobs={records}
              showExamples={showExamples}
              toggleExamples={toggleExamples}
              loading={loading}
              refresh={refresh}
              create={() => navigate('create')}
              reuse={reuse}
              update={update}
            />
          )}
        </section>
        <RecordDialog
          reasons={catalog?.reasons || []}
          view={messageView}
          setView={setMessageView}
          jobs={jobs}
          update={update}
          reuse={reuse}
        />
        {clipTarget && catalog && (
          <ClipManager
            templates={catalog.templates}
            initial={clipTarget}
            close={() => setClipTarget('')}
            apply={updateClip}
          />
        )}
      </main>
    </ClipContext.Provider>
  );
}
