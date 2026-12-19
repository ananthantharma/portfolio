/* eslint-disable react-memo/require-memo, react-memo/require-usememo */
'use client';

import {
  BookUser,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  GitBranch,
  Layers,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import styles from './OrgChart.module.css';
import {diffPeople, Engagement, ENGAGEMENTS, isUnder, newId, OrgChange, OrgChartDoc, OrgPerson, StaffOption} from './types';

type Mode = 'view' | 'edit';
type Panel = 'person' | 'add' | 'gemini' | 'coverage' | null;
/** 'tag' highlights full time / rotation / placeholders */
type Highlight = {kind: 'bundle' | 'lob' | 'tag'; value: string} | null;

const TAGS = [...ENGAGEMENTS, {value: 'placeholder' as const, label: 'Placeholders'}];

function matchesHighlight(p: OrgPerson, h: Highlight) {
  if (!h) return true;
  if (h.kind === 'bundle') return p.bundles.includes(h.value);
  if (h.kind === 'lob') return p.lobs.includes(h.value);
  return h.value === 'placeholder' ? !!p.placeholder : p.engagement === h.value;
}

function EngagementBadge({value}: {value?: Engagement}) {
  if (value === 'full-time') return <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200">Full time</span>;
  if (value === 'rotation')
    return (
      <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-200">
        <RefreshCw className="h-2.5 w-2.5" /> Rotation
      </span>
    );
  return null;
}
type Proposal = {people: OrgPerson[]; changes: OrgChange[]; summary: string};

export type OrgChartBackend = {
  /** Ask Gemini for a new version of the chart from pasted text */
  build: (input: {text: string; replace: boolean; chart: OrgChartDoc}) => Promise<{people: OrgPerson[]; summary: string}>;
  /** Persist the chart (creates it when it has no _id); returns the saved copy */
  save: (chart: OrgChartDoc) => Promise<OrgChartDoc>;
  /** Delete a saved chart */
  remove: (chart: OrgChartDoc) => Promise<void>;
  /** Everyone in your People notebooks / staff list */
  staff: () => Promise<StaffOption[]>;
  /** Make a People-notebook page for someone who doesn't have one */
  createPage: (input: {name: string; role: string}) => Promise<StaffOption>;
  /** Open someone's People page in Notes */
  openPage: (person: OrgPerson) => void;
};

const label = 'mb-1 block text-[10px] font-bold uppercase tracking-widest text-slate-400';
const field = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-teal-400';

// ---------- small pieces ----------

function Chip({children, tone, dim}: {children: React.ReactNode; tone: 'bundle' | 'lob'; dim?: boolean}) {
  const cls = tone === 'bundle' ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-violet-200 bg-violet-50 text-violet-700';
  return <span className={`inline-flex max-w-full items-center truncate rounded-md border px-1.5 py-[1px] text-[10.5px] font-semibold ${cls} ${dim ? 'opacity-40' : ''}`}>{children}</span>;
}

function initialsOf(name: string) {
  return (
    name
      .split(/\s+/)
      .map(s => s[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}

function ChipInput({title, values, onChange, suggestions, tone}: {title: string; values: string[]; onChange: (v: string[]) => void; suggestions: string[]; tone: 'bundle' | 'lob'}) {
  const [draft, setDraft] = useState('');
  const listId = `chips-${title.replace(/\W/g, '')}`;
  const add = () => {
    const v = draft.trim();
    if (v && !values.some(x => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setDraft('');
  };
  return (
    <div>
      <label className={label}>{title}</label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 focus-within:border-teal-400">
        {values.map(v => (
          <span className="inline-flex items-center gap-1" key={v}>
            <Chip tone={tone}>{v}</Chip>
            <button aria-label={`Remove ${v}`} className="-ml-0.5 rounded text-slate-300 hover:text-rose-500" onClick={() => onChange(values.filter(x => x !== v))} type="button">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          className="min-w-[90px] flex-1 border-0 bg-transparent p-0 text-[12.5px] text-slate-700 shadow-none outline-none placeholder:text-slate-300 focus:ring-0"
          list={listId}
          onBlur={add}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            } else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
          }}
          placeholder="Type and press Enter"
          value={draft}
        />
        <datalist id={listId}>
          {suggestions.filter(s => !values.includes(s)).map(s => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

/** Bullet list editor: Enter starts a new bullet, Backspace on an empty one removes it. */
function BulletEditor({values, onChange}: {values: string[]; onChange: (v: string[]) => void}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    if (focusAt.current !== null) {
      refs.current[focusAt.current]?.focus();
      focusAt.current = null;
    }
  });
  const items = values.length ? values : [''];
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-teal-400">
      {items.map((v, i) => (
        <div className="group flex items-center gap-2" key={i}>
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
          <input
            className="flex-1 border-0 bg-transparent px-0 py-1 text-[12.5px] text-slate-700 shadow-none outline-none placeholder:text-slate-300 focus:ring-0"
            onChange={e => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                focusAt.current = i + 1;
                onChange([...items.slice(0, i + 1), '', ...items.slice(i + 1)]);
              } else if (e.key === 'Backspace' && !v && items.length > 1) {
                e.preventDefault();
                focusAt.current = Math.max(0, i - 1);
                onChange(items.filter((_, j) => j !== i));
              }
            }}
            placeholder={i === 0 ? 'What are they working on?' : ''}
            ref={el => void (refs.current[i] = el)}
            value={v}
          />
          {items.length > 1 && (
            <button aria-label="Remove bullet" className="invisible text-slate-300 hover:text-rose-500 group-hover:visible" onClick={() => onChange(items.filter((_, j) => j !== i))} type="button">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- card ----------

type CardProps = {
  person: OrgPerson;
  mode: Mode;
  selected: boolean;
  reports: number;
  collapsed: boolean;
  expanded: boolean;
  highlight: Highlight;
  mark?: OrgChange['kind'];
  dropTarget: boolean;
  onSelect: () => void;
  onToggleTeam: () => void;
  onToggleWorkload: () => void;
  onAddReport: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
};

function PersonCard(props: CardProps) {
  const {person: p, mode, selected, reports, collapsed, expanded, highlight, mark} = props;
  const matches = matchesHighlight(p, highlight);
  const ring = mark === 'added' ? 'ring-2 ring-emerald-400' : mark === 'changed' ? 'ring-2 ring-amber-400' : selected ? 'ring-2 ring-teal-500' : props.dropTarget ? 'ring-2 ring-teal-400' : '';
  const bullets = p.workload.filter(Boolean);
  return (
    <div
      className={`group relative w-[232px] cursor-pointer rounded-2xl border p-3 text-left shadow-sm transition hover:shadow-md ${p.placeholder ? 'border-dashed border-slate-300 bg-slate-50/80' : 'border-slate-200 bg-white'} ${ring} ${matches ? '' : 'opacity-35'} ${
        mode === 'edit' ? 'cursor-grab hover:border-teal-300' : ''
      } ${props.dropTarget ? 'bg-teal-50/60' : ''}`}
      draggable={mode === 'edit'}
      onClick={props.onSelect}
      onDragEnd={props.onDragEnd}
      onDragOver={props.onDragOver}
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move';
        props.onDragStart();
      }}
      onDrop={e => {
        e.preventDefault();
        props.onDrop();
      }}>
      {mark && (
        <span className={`absolute -top-2 left-3 rounded-full px-2 py-[1px] text-[9.5px] font-bold uppercase tracking-wider text-white ${mark === 'added' ? 'bg-emerald-500' : 'bg-amber-500'}`}>
          {mark === 'added' ? 'New' : 'Changed'}
        </span>
      )}
      <div className="flex items-start gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${p.sectionId ? 'bg-slate-800 text-white' : 'border border-dashed border-slate-300 bg-white text-slate-400'}`}
          title={p.placeholder ? 'Placeholder' : p.sectionId ? 'Has a People page in Notes' : 'Not linked to a People page'}>
          {p.placeholder ? <UserRound className="h-4 w-4" /> : initialsOf(p.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`flex items-center gap-1 truncate text-[13px] font-bold leading-tight ${p.placeholder ? 'text-slate-500' : 'text-slate-800'}`}>
            <span className="truncate">{p.name || (p.placeholder ? 'Open role' : 'Unnamed')}</span>
            {p.sectionId && <BookUser aria-label="Linked to People page" className="h-3 w-3 shrink-0 text-teal-500" />}
          </p>
          <p className="truncate text-[11px] text-slate-500">{p.role || (p.placeholder ? 'Placeholder' : 'No role yet')}</p>
          {(p.placeholder || p.engagement) && (
            <div className="mt-1 flex flex-wrap gap-1">
              {p.placeholder && <span className="rounded-full border border-dashed border-slate-300 bg-white px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide text-slate-500">Placeholder</span>}
              <EngagementBadge value={p.engagement} />
            </div>
          )}
        </div>
      </div>
      {(p.bundles.length > 0 || p.lobs.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {p.bundles.map(b => (
            <Chip dim={highlight?.kind === 'bundle' && highlight.value !== b} key={`b-${b}`} tone="bundle">
              {b}
            </Chip>
          ))}
          {p.lobs.map(l => (
            <Chip dim={highlight?.kind === 'lob' && highlight.value !== l} key={`l-${l}`} tone="lob">
              {l}
            </Chip>
          ))}
        </div>
      )}
      {p.comments && (
        <p className="mt-2 line-clamp-2 text-[11px] italic leading-snug text-slate-500" title={p.comments}>
          {p.comments}
        </p>
      )}
      {/* workload: minimized to a count; maximize to read the bullets */}
      <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50/80">
        <button
          aria-expanded={expanded}
          className="flex w-full items-center gap-1.5 px-2 py-1 text-[10.5px] font-semibold text-slate-500 hover:text-slate-800"
          onClick={e => {
            e.stopPropagation();
            props.onToggleWorkload();
          }}
          title={expanded ? 'Minimize workload' : 'Show workload'}
          type="button">
          <ListChecks className="h-3 w-3" />
          Workload
          <span className="rounded-full bg-white px-1.5 text-[10px] text-slate-600 shadow-sm">{bullets.length}</span>
          {expanded ? <Minimize2 className="ml-auto h-3 w-3" /> : <Maximize2 className="ml-auto h-3 w-3" />}
        </button>
        {expanded && (
          // Plain divs: the chart's tree CSS styles every ul/li inside it
          <div className="flex flex-col gap-0.5 px-2 pb-1.5 text-[11px] leading-snug text-slate-600">
            {bullets.length ? (
              bullets.map((t, i) => (
                <div className="flex gap-1.5" key={i}>
                  <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                  <span>{t}</span>
                </div>
              ))
            ) : (
              <span className="italic text-slate-400">Nothing listed yet</span>
            )}
          </div>
        )}
      </div>
      {reports > 0 && (
        <button
          className="absolute -bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-slate-200 bg-white px-2 py-[1px] text-[10px] font-bold text-slate-500 shadow-sm hover:text-slate-800"
          onClick={e => {
            e.stopPropagation();
            props.onToggleTeam();
          }}
          title={collapsed ? 'Show team' : 'Hide team'}
          type="button">
          {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {reports}
        </button>
      )}
      {mode === 'edit' && (
        <div className="absolute -right-2 -top-2 hidden gap-1 group-hover:flex">
          <button
            aria-label="Add a direct report"
            className="rounded-full border border-slate-200 bg-white p-1 text-teal-600 shadow-sm hover:bg-teal-50"
            onClick={e => {
              e.stopPropagation();
              props.onAddReport();
            }}
            title="Add a direct report"
            type="button">
            <UserPlus className="h-3.5 w-3.5" />
          </button>
          <button
            aria-label="Remove from chart"
            className="rounded-full border border-slate-200 bg-white p-1 text-rose-500 shadow-sm hover:bg-rose-50"
            onClick={e => {
              e.stopPropagation();
              props.onRemove();
            }}
            title="Remove from chart (their reports move up; their People page stays)"
            type="button">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- window ----------

export default function OrgChartWindow({onClose, initialCharts, backend}: {onClose: () => void; initialCharts: OrgChartDoc[]; backend: OrgChartBackend}) {
  const [charts, setCharts] = useState<OrgChartDoc[]>(initialCharts.length ? initialCharts : [{name: 'My team', people: []}]);
  const [activeIdx, setActiveIdx] = useState(0);
  const saved = charts[activeIdx] || {name: 'New chart', people: []};
  const [people, setPeople] = useState<OrgPerson[]>(saved.people);
  const [chartName, setChartName] = useState(saved.name);
  const [error, setError] = useState('');
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [mode, setMode] = useState<Mode>('view');
  const [panel, setPanel] = useState<Panel>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addUnder, setAddUnder] = useState<string | null>(null);
  const [addQuery, setAddQuery] = useState('');
  const [newPage, setNewPage] = useState(true);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const [history, setHistory] = useState<OrgPerson[][]>([]);
  const lastEdit = useRef<{key: string; at: number} | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [geminiText, setGeminiText] = useState('');
  const [replace, setReplace] = useState(false);
  const [geminiState, setGeminiState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [geminiError, setGeminiError] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [linking, setLinking] = useState(false);
  const [mounted, setMounted] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  /** Zoom so the whole chart fits the canvas width (never above 100%) */
  const fit = () => {
    const canvas = canvasRef.current;
    const content = contentRef.current;
    if (!canvas || !content) return;
    const natural = content.getBoundingClientRect().width / zoomRef.current;
    setZoom(Math.max(0.4, Math.min(1, Math.floor(((canvas.clientWidth - 16) / natural) * 20) / 20)));
  };

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    backend.staff().then(setStaff, () => setStaff([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!mounted) return;
    const t = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, activeIdx]);
  useEffect(() => {
    setPeople((charts[activeIdx] || {people: []}).people);
    setChartName((charts[activeIdx] || {name: 'New chart'}).name);
    setHistory([]);
    setSelectedId(null);
    setProposal(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIdx]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (panel) setPanel(null);
      else close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const shown = proposal ? proposal.people : people;
  const marks = useMemo(() => new Map((proposal?.changes || []).map(c => [c.id, c.kind])), [proposal]);
  const byManager = useMemo(() => {
    const ids = new Set(shown.map(p => p.id));
    const m = new Map<string | null, OrgPerson[]>();
    for (const p of shown) {
      const key = p.managerId && ids.has(p.managerId) ? p.managerId : null;
      m.set(key, [...(m.get(key) || []), p]);
    }
    return m;
  }, [shown]);
  const selected = people.find(p => p.id === selectedId) || null;
  const allBundles = useMemo(() => [...new Set(shown.flatMap(p => p.bundles))].sort(), [shown]);
  const allLobs = useMemo(() => [...new Set(shown.flatMap(p => p.lobs))].sort(), [shown]);
  const placeholderCount = shown.filter(p => p.placeholder).length;
  const rotationCount = shown.filter(p => p.engagement === 'rotation').length;
  const tagCounts = TAGS.map(t => ({...t, count: shown.filter(p => matchesHighlight(p, {kind: 'tag', value: t.value})).length})).filter(t => t.count > 0);
  const onChart = useMemo(() => new Set(people.map(p => p.staffId).filter(Boolean)), [people]);
  const available = staff.filter(s => !onChart.has(s._id));
  const dirty = !saved._id || chartName !== saved.name || JSON.stringify(people) !== JSON.stringify(saved.people);
  const confirmDiscard = () => !dirty || (!saved._id && !people.length) || window.confirm('You have unsaved changes on this chart. Discard them?');
  const close = () => {
    if (confirmDiscard()) onClose();
  };
  const linkedCount = shown.filter(p => p.sectionId).length;
  const allExpanded = shown.length > 0 && shown.every(p => expanded.has(p.id));

  // ----- edits (undoable; typing in one field counts as one step) -----
  const commit = (next: OrgPerson[], key?: string) => {
    const now = Date.now();
    const coalesce = key && lastEdit.current?.key === key && now - lastEdit.current.at < 1500;
    if (!coalesce) setHistory(h => [...h.slice(-49), people]);
    lastEdit.current = key ? {key, at: now} : null;
    setPeople(next);
  };
  const update = (id: string, patch: Partial<OrgPerson>, key?: string) => commit(people.map(p => (p.id === id ? {...p, ...patch} : p)), key ? `${id}:${key}` : undefined);
  const select = (id: string) => {
    setSelectedId(id);
    setPanel('person');
  };
  const addPerson = (managerId: string | null, from?: StaffOption, name?: string, placeholder = false) => {
    const person: OrgPerson = {
      id: newId(),
      placeholder,
      engagement: '',
      name: from?.name || name || (placeholder ? 'Open role' : 'New person'),
      role: from?.role || '',
      managerId,
      bundles: [],
      lobs: [],
      comments: '',
      workload: [],
      staffId: from?._id || null,
      sectionId: from?.sectionId || null,
      categoryId: from?.categoryId || null,
    };
    commit([...people, person]);
    if (managerId) setCollapsed(c => new Set([...c].filter(x => x !== managerId)));
    select(person.id);
    return person;
  };
  const startAdd = (managerId: string | null) => {
    setAddUnder(managerId);
    setAddQuery('');
    setPanel('add');
  };
  const remove = (id: string) => {
    const gone = people.find(p => p.id === id);
    if (!gone) return;
    commit(people.filter(p => p.id !== id).map(p => (p.managerId === id ? {...p, managerId: gone.managerId} : p)));
    if (selectedId === id) {
      setSelectedId(null);
      setPanel(null);
    }
  };
  const move = (id: string, managerId: string | null) => {
    if (managerId && isUnder(people, managerId, id)) return; // can't report to your own report
    update(id, {managerId});
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(h => h.slice(0, -1));
    lastEdit.current = null;
    setPeople(prev);
  };
  // Linking someone (also how a placeholder gets filled: its role and assignments carry over)
  const linkTo = (id: string, s: StaffOption) =>
    update(id, {placeholder: false, staffId: s._id, sectionId: s.sectionId, categoryId: s.categoryId, name: s.name, role: people.find(p => p.id === id)?.role || s.role || ''});
  const createPageFor = async (p: OrgPerson) => {
    setLinking(true);
    setError('');
    try {
      const s = await backend.createPage({name: p.name, role: p.role});
      setStaff(list => [...list, s]);
      linkTo(p.id, s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create their People page.');
    } finally {
      setLinking(false);
    }
  };

  const save = async () => {
    setSaveState('saving');
    setError('');
    try {
      const doc = await backend.save({...saved, name: chartName, people});
      setCharts(cs => cs.map((c, i) => (i === activeIdx ? doc : c)));
      setPeople(doc.people);
      setChartName(doc.name);
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 1600);
    } catch (e) {
      setSaveState('error');
      setError(e instanceof Error ? e.message : 'Could not save the chart.');
    }
  };

  const deleteChart = async () => {
    if (!window.confirm(`Delete the chart “${chartName}”? People's pages and their details stay.`)) return;
    setError('');
    try {
      if (saved._id) await backend.remove(saved);
      const rest = charts.filter((_, i) => i !== activeIdx);
      setCharts(rest.length ? rest : [{name: 'My team', people: []}]);
      if (activeIdx === 0) {
        // Index stays 0, so load the next chart by hand
        const next = rest[0] || {name: 'My team', people: []};
        setPeople(next.people);
        setChartName(next.name);
        setHistory([]);
        setSelectedId(null);
        setPanel(null);
      } else setActiveIdx(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the chart.');
    }
  };

  const runGemini = async () => {
    if (!geminiText.trim()) return;
    setGeminiState('loading');
    setGeminiError('');
    try {
      const res = await backend.build({text: geminiText, replace, chart: {...saved, people}});
      const changes = diffPeople(people, res.people);
      setProposal({people: res.people, changes, summary: res.summary});
      setGeminiState('idle');
    } catch (e) {
      setGeminiState('error');
      setGeminiError(e instanceof Error ? e.message : 'Gemini could not build the chart.');
    }
  };
  const acceptProposal = () => {
    if (!proposal) return;
    commit(proposal.people);
    setProposal(null);
    setGeminiText('');
    setPanel(null);
  };

  // ----- tree -----
  const renderCard = (p: OrgPerson) => {
    const kids = byManager.get(p.id) || [];
    return (
      <PersonCard
        collapsed={collapsed.has(p.id)}
        dropTarget={overId === p.id && dragId !== p.id}
        expanded={expanded.has(p.id)}
        highlight={highlight}
        mark={marks.get(p.id) === 'removed' ? undefined : marks.get(p.id)}
        mode={proposal ? 'view' : mode}
        onAddReport={() => startAdd(p.id)}
        onDragEnd={() => {
          setDragId(null);
          setOverId(null);
        }}
        onDragOver={e => {
          if (!dragId || dragId === p.id || isUnder(people, p.id, dragId)) return;
          e.preventDefault();
          if (overId !== p.id) setOverId(p.id);
        }}
        onDragStart={() => setDragId(p.id)}
        onDrop={() => {
          if (dragId) move(dragId, p.id);
          setDragId(null);
          setOverId(null);
        }}
        onRemove={() => remove(p.id)}
        onSelect={() => !proposal && select(p.id)}
        onToggleTeam={() => setCollapsed(c => (c.has(p.id) ? new Set([...c].filter(x => x !== p.id)) : new Set([...c, p.id])))}
        onToggleWorkload={() => setExpanded(c => (c.has(p.id) ? new Set([...c].filter(x => x !== p.id)) : new Set([...c, p.id])))}
        person={p}
        reports={kids.length}
        selected={selectedId === p.id && !proposal}
      />
    );
  };

  const renderNode = (p: OrgPerson): React.ReactNode => {
    const kids = collapsed.has(p.id) ? [] : byManager.get(p.id) || [];
    const leafTeam = kids.length >= 3 && kids.every(k => !(byManager.get(k.id) || []).length);
    return (
      <li key={p.id}>
        {renderCard(p)}
        {leafTeam ? (
          <div className={styles.stack}>
            {kids.map((k, i) => (
              <React.Fragment key={k.id}>
                <div className={i === 0 ? styles.stem : styles.stemShort} />
                {renderCard(k)}
              </React.Fragment>
            ))}
          </div>
        ) : (
          kids.length > 0 && <ul>{kids.map(renderNode)}</ul>
        )}
      </li>
    );
  };

  const roots = byManager.get(null) || [];
  const notebookOf = (p: OrgPerson) => staff.find(s => s._id === p.staffId)?.notebook;
  const q = addQuery.trim().toLowerCase();
  const matches = available.filter(s => !q || s.name.toLowerCase().includes(q) || (s.role || '').toLowerCase().includes(q));
  const addUnderName = addUnder ? people.find(p => p.id === addUnder)?.name : null;

  const body = (
    <div aria-label="Org chart" className="fixed inset-0 z-[240] flex flex-col bg-[#f7f6f2]" role="dialog">
      {/* header */}
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white">
          <GitBranch className="h-4 w-4" />
        </span>
        <div className="min-w-0 shrink">
          <div className="flex items-center gap-1">
            <select
              aria-label="Chart"
              className="rounded-lg border-0 bg-transparent py-0.5 pl-1 pr-7 text-[14px] font-bold text-slate-800 outline-none hover:bg-slate-100 focus:ring-0"
              onChange={e => {
                if (!confirmDiscard()) return;
                if (e.target.value === '__new') {
                  const name = window.prompt('Name the new chart', `Team ${charts.length + 1}`)?.trim();
                  if (!name) return;
                  setCharts(cs => [...cs, {name, people: []}]);
                  setActiveIdx(charts.length);
                  setMode('edit');
                } else setActiveIdx(Number(e.target.value));
              }}
              value={activeIdx}>
              {charts.map((c, i) => (
                <option key={c._id || i} value={i}>
                  {i === activeIdx ? chartName : c.name}
                </option>
              ))}
              <option value="__new">+ New chart…</option>
            </select>
            {mode === 'edit' && (
              <button
                aria-label="Rename chart"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={() => {
                  const name = window.prompt('Chart name', chartName)?.trim();
                  if (name) setChartName(name.slice(0, 120));
                }}
                title="Rename chart"
                type="button">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {mode === 'edit' && (
              <button aria-label="Delete chart" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={deleteChart} title="Delete this chart" type="button">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="truncate pl-1 text-[11px] text-slate-400">
            {shown.filter(p => !p.placeholder).length} people · {linkedCount} linked to People pages
            {placeholderCount > 0 && ` · ${placeholderCount} placeholder${placeholderCount === 1 ? '' : 's'}`}
            {rotationCount > 0 && ` · ${rotationCount} on rotation`}
          </p>
        </div>

        <div className="mx-auto flex shrink-0 rounded-xl bg-slate-100 p-0.5 text-[12px] font-semibold">
          {(['view', 'edit'] as Mode[]).map(m => (
            <button
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${mode === m ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              disabled={!!proposal}
              key={m}
              onClick={() => setMode(m)}
              type="button">
              {m === 'view' ? <Eye className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
              {m === 'view' ? 'View' : 'Edit'}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <button
            aria-label="Undo"
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            disabled={!history.length || !!proposal}
            onClick={undo}
            title="Undo"
            type="button">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          {mode === 'edit' && (
            <button className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50" onClick={() => startAdd(null)} type="button">
              <UserPlus className="h-3.5 w-3.5" /> Add person
            </button>
          )}
          <button
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold ${panel === 'coverage' ? 'border-slate-300 bg-slate-100 text-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            onClick={() => setPanel(panel === 'coverage' ? null : 'coverage')}
            type="button">
            <Layers className="h-3.5 w-3.5" /> Coverage
          </button>
          <button
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-bold text-white shadow-sm ${panel === 'gemini' ? 'bg-teal-700' : 'bg-teal-600 hover:bg-teal-500'}`}
            onClick={() => setPanel(panel === 'gemini' ? null : 'gemini')}
            type="button">
            <Sparkles className="h-3.5 w-3.5" /> Build with Gemini
          </button>
          <button
            className="ml-1 flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-slate-700 disabled:opacity-40"
            disabled={!dirty || saveState === 'saving' || !!proposal}
            onClick={save}
            type="button">
            {saveState === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : saveState === 'saved' ? <Check className="h-3.5 w-3.5" /> : null}
            {saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Retry save' : dirty ? 'Save' : 'Saved'}
          </button>
          <button aria-label="Close" className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={close} title="Close (Esc)" type="button">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* highlight bar */}
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200/70 bg-white/60 px-4 py-2 text-[11px]">
        <span className="shrink-0 font-bold uppercase tracking-widest text-slate-400">Highlight</span>
        {allBundles.map(b => (
          <button className={`shrink-0 rounded-md ${highlight?.value === b ? 'ring-2 ring-teal-400 ring-offset-1' : ''}`} key={`hb-${b}`} onClick={() => setHighlight(highlight?.value === b ? null : {kind: 'bundle', value: b})} type="button">
            <Chip tone="bundle">{b}</Chip>
          </button>
        ))}
        <span className="h-4 w-px shrink-0 bg-slate-200" />
        {allLobs.map(l => (
          <button className={`shrink-0 rounded-md ${highlight?.value === l ? 'ring-2 ring-violet-400 ring-offset-1' : ''}`} key={`hl-${l}`} onClick={() => setHighlight(highlight?.value === l ? null : {kind: 'lob', value: l})} type="button">
            <Chip tone="lob">{l}</Chip>
          </button>
        ))}
        {tagCounts.length > 0 && <span className="h-4 w-px shrink-0 bg-slate-200" />}
        {tagCounts.map(t => {
          const on = highlight?.kind === 'tag' && highlight.value === t.value;
          return (
            <button
              className={`shrink-0 rounded-full border px-2 py-[1px] text-[10.5px] font-semibold ${on ? 'border-slate-700 bg-slate-800 text-white' : t.value === 'placeholder' ? 'border-dashed border-slate-300 bg-white text-slate-500' : t.value === 'rotation' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
              key={`ht-${t.value}`}
              onClick={() => setHighlight(on ? null : {kind: 'tag', value: t.value})}
              type="button">
              {t.label} {t.count}
            </button>
          );
        })}
        {highlight && (
          <button className="shrink-0 text-slate-400 underline hover:text-slate-700" onClick={() => setHighlight(null)} type="button">
            clear
          </button>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1 text-slate-500">
          <button
            className="mr-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold hover:bg-slate-50"
            onClick={() => setExpanded(allExpanded ? new Set() : new Set(shown.map(p => p.id)))}
            type="button">
            {allExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            {allExpanded ? 'Minimize all workload' : 'Show all workload'}
          </button>
          <button aria-label="Zoom out" className="rounded p-1 hover:bg-slate-100" onClick={() => setZoom(z => Math.max(0.4, +(z - 0.1).toFixed(1)))} type="button">
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button className="w-11 rounded px-1 text-center font-semibold tabular-nums hover:bg-slate-100" onClick={() => setZoom(1)} title="Reset zoom" type="button">
            {Math.round(zoom * 100)}%
          </button>
          <button className="rounded px-1.5 font-semibold hover:bg-slate-100" onClick={fit} title="Fit the chart to the window" type="button">
            Fit
          </button>
          <button aria-label="Zoom in" className="rounded p-1 hover:bg-slate-100" onClick={() => setZoom(z => Math.min(1.6, +(z + 0.1).toFixed(1)))} type="button">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex shrink-0 items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-[12px] text-rose-700">
          <span className="flex-1">{error}</span>
          <button aria-label="Dismiss" className="rounded p-0.5 hover:bg-rose-100" onClick={() => setError('')} type="button">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* canvas */}
        <div className="relative min-w-0 flex-1">
          <div
            className="absolute inset-0 overflow-auto"
            onClick={e => {
              if (e.target === e.currentTarget) setSelectedId(null);
            }}
            onDragOver={e => {
              if (dragId) e.preventDefault();
            }}
            onDrop={e => {
              // Dropped on empty canvas: becomes a top-level box
              if (dragId && e.target === canvasRef.current) move(dragId, null);
              setDragId(null);
              setOverId(null);
            }}
            ref={canvasRef}
            style={{backgroundImage: 'radial-gradient(#e2e1da 1px, transparent 1px)', backgroundSize: '18px 18px'}}>
            {proposal && (
              <div className="sticky left-0 top-0 z-20 flex items-center gap-3 border-b border-amber-200 bg-amber-50/95 px-4 py-2 text-[12px] text-amber-800 backdrop-blur">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  <b>Preview of Gemini&apos;s draft.</b> {proposal.summary}
                </span>
                <button className="rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold hover:bg-amber-100" onClick={() => setProposal(null)} type="button">
                  Discard
                </button>
                <button className="rounded-lg bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-500" onClick={acceptProposal} type="button">
                  Apply
                </button>
              </div>
            )}
            {roots.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                <GitBranch className="mb-3 h-10 w-10 text-slate-300" />
                <p className="text-[14px] font-semibold text-slate-500">No one on this chart yet</p>
                <p className="mt-1 max-w-sm text-[12.5px]">Add people from your People notebooks, or paste a team list, notes or an email into Build with Gemini.</p>
                <div className="mt-4 flex gap-2">
                  <button className="rounded-xl bg-teal-600 px-3 py-2 text-[12px] font-bold text-white" onClick={() => setPanel('gemini')} type="button">
                    Build with Gemini
                  </button>
                  <button
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600"
                    onClick={() => {
                      setMode('edit');
                      startAdd(null);
                    }}
                    type="button">
                    Add people
                  </button>
                </div>
              </div>
            ) : (
              <div className="mx-auto w-fit p-10" ref={contentRef} style={{zoom}}>
                <ul className={styles.tree} style={{gap: 28}}>
                  {roots.map(renderNode)}
                </ul>
              </div>
            )}
          </div>
          {mode === 'edit' && !proposal && roots.length > 0 && (
            <p className="pointer-events-none absolute bottom-4 left-1/2 max-w-[90%] -translate-x-1/2 rounded-full bg-slate-800 px-3 py-1 text-center text-[11px] text-white shadow-lg">
              Drag a box onto someone to change who they report to · drop on empty space to make them top-level
            </p>
          )}
        </div>

        {/* side panel */}
        {panel && (
          <aside className="flex w-[350px] shrink-0 flex-col border-l border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              <h3 className="text-[13px] font-bold text-slate-800">
                {panel === 'person' ? 'Person' : panel === 'add' ? (addUnderName ? `Add a report to ${addUnderName.split(' ')[0]}` : 'Add person') : panel === 'gemini' ? 'Build with Gemini' : 'Coverage'}
              </h3>
              <button aria-label="Close panel" className="ml-auto rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => setPanel(null)} type="button">
                <X className="h-4 w-4" />
              </button>
            </div>

            {panel === 'person' && selected && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                {/* identity + link to People notebook */}
                <div className="flex items-center gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${selected.sectionId ? 'bg-slate-800 text-white' : 'border border-dashed border-slate-300 text-slate-400'}`}>
                    {selected.placeholder ? <UserRound className="h-5 w-5" /> : initialsOf(selected.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <input
                      className="w-full border-0 bg-transparent p-0 text-[15px] font-bold text-slate-800 shadow-none outline-none focus:ring-0 read-only:cursor-default"
                      onChange={e => update(selected.id, {name: e.target.value}, 'name')}
                      readOnly={!!selected.staffId}
                      title={selected.staffId ? 'Their name follows their People page; rename them in Notes' : undefined}
                      value={selected.name}
                    />
                    <input
                      className="w-full border-0 bg-transparent p-0 text-[12px] text-slate-500 shadow-none outline-none placeholder:text-slate-300 focus:ring-0"
                      onChange={e => update(selected.id, {role: e.target.value}, 'role')}
                      placeholder="Role"
                      value={selected.role}
                    />
                  </div>
                </div>
                <div>
                  <label className={label}>Type</label>
                  <div className="flex rounded-xl bg-slate-100 p-0.5 text-[12px] font-semibold">
                    {[{value: '' as Engagement, label: 'Not set'}, ...ENGAGEMENTS].map(o => (
                      <button
                        className={`flex-1 rounded-lg py-1.5 ${(selected.engagement || '') === o.value ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                        key={o.value || 'none'}
                        onClick={() => update(selected.id, {engagement: o.value})}
                        type="button">
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
                {selected.placeholder ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-[12px] text-slate-500">
                    <p className="mb-2">Placeholder for an open spot. Fill it with someone and its role, assignments and workload move to them.</p>
                    <div className="flex gap-2">
                      <select
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-teal-400"
                        onChange={e => {
                          const s = staff.find(x => x._id === e.target.value);
                          if (s) linkTo(selected.id, s);
                        }}
                        value="">
                        <option value="">Fill with someone…</option>
                        {available.map(s => (
                          <option key={s._id} value={s._id}>
                            {s.name}
                            {s.notebook ? ` (${s.notebook})` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-600 hover:bg-slate-100"
                        onClick={() => update(selected.id, {placeholder: false, name: selected.name === 'Open role' ? 'New person' : selected.name})}
                        title="Keep this box as a person who isn't in your People notebooks"
                        type="button">
                        Make a person
                      </button>
                    </div>
                  </div>
                ) : selected.sectionId ? (
                  <div className="flex items-center gap-2 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-2 text-[12px] text-teal-800">
                    <BookUser className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">
                      People{notebookOf(selected) ? ` › ${notebookOf(selected)}` : ''} › <b>{selected.name}</b>
                    </span>
                    <button className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 font-semibold text-teal-700 shadow-sm hover:bg-teal-100" onClick={() => {
                        if (!confirmDiscard()) return;
                        backend.openPage(selected);
                        onClose();
                      }} type="button">
                      Open <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 p-3 text-[12px] text-slate-500">
                    <p className="mb-2">Not linked to a People page. Link them so these details show on their page in Notes.</p>
                    <div className="flex gap-2">
                      <select
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-teal-400"
                        onChange={e => {
                          const s = staff.find(x => x._id === e.target.value);
                          if (s) linkTo(selected.id, s);
                        }}
                        value="">
                        <option value="">Link to someone…</option>
                        {available.map(s => (
                          <option key={s._id} value={s._id}>
                            {s.name}
                            {s.notebook ? ` (${s.notebook})` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        className="flex shrink-0 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1.5 font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-50"
                        disabled={linking}
                        onClick={() => createPageFor(selected)}
                        type="button">
                        {linking ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Create page
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className={label}>Workload</label>
                  <BulletEditor onChange={v => update(selected.id, {workload: v}, 'workload')} values={selected.workload} />
                </div>
                <ChipInput onChange={v => update(selected.id, {bundles: v})} suggestions={allBundles} title="Bundles" tone="bundle" values={selected.bundles} />
                <ChipInput onChange={v => update(selected.id, {lobs: v})} suggestions={allLobs} title="Lines of business" tone="lob" values={selected.lobs} />
                <div>
                  <label className={label}>Comments</label>
                  <textarea
                    className="min-h-[80px] w-full resize-y rounded-xl border border-slate-200 p-3 text-[12.5px] leading-relaxed outline-none focus:border-teal-400"
                    onChange={e => update(selected.id, {comments: e.target.value}, 'comments')}
                    placeholder="Anything worth remembering about them"
                    value={selected.comments}
                  />
                </div>
                <div>
                  <label className={label}>Reports to</label>
                  <select className={field} onChange={e => move(selected.id, e.target.value || null)} value={selected.managerId || ''}>
                    <option value="">— Nobody (top of chart)</option>
                    {people
                      .filter(p => !isUnder(people, p.id, selected.id))
                      .map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="mt-auto flex gap-2 pt-2">
                  <button className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-[12px] font-semibold text-teal-700 hover:bg-teal-50" onClick={() => startAdd(selected.id)} type="button">
                    <UserPlus className="h-3.5 w-3.5" /> Add report
                  </button>
                  <button className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-[12px] font-semibold text-rose-600 hover:bg-rose-50" onClick={() => remove(selected.id)} title="Their People page stays" type="button">
                    <Trash2 className="h-3.5 w-3.5" /> Remove from chart
                  </button>
                </div>
              </div>
            )}

            {panel === 'add' && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 focus-within:border-teal-400">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    autoFocus
                    className="flex-1 border-0 bg-transparent p-0 text-[13px] shadow-none outline-none focus:ring-0"
                    onChange={e => setAddQuery(e.target.value)}
                    placeholder="Search your People notebooks"
                    value={addQuery}
                  />
                </div>
                <button
                  className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => addPerson(addUnder, undefined, addQuery.trim() || undefined, true)}
                  type="button">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400">
                    <UserRound className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-semibold text-slate-700">Empty placeholder</span>
                    <span className="block text-[11px] text-slate-400">{addQuery.trim() ? `Named “${addQuery.trim()}”` : 'An open role or future hire; fill it later'}</span>
                  </span>
                  <Plus className="h-3.5 w-3.5 text-slate-500" />
                </button>
                <div className="flex flex-col gap-1">
                  <p className={label}>From People notebooks</p>
                  {matches.length === 0 && <p className="text-[12px] text-slate-400">{available.length ? 'No one matches.' : 'Everyone in your People notebooks is on this chart.'}</p>}
                  {matches.map(s => (
                    <button className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50" key={s._id} onClick={() => addPerson(addUnder, s)} type="button">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">{initialsOf(s.name)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-semibold text-slate-700">{s.name}</span>
                        <span className="block truncate text-[11px] text-slate-400">
                          {[s.role, s.notebook].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <Plus className="h-3.5 w-3.5 text-teal-600" />
                    </button>
                  ))}
                </div>
                {addQuery.trim() && (
                  <div className="rounded-xl border border-dashed border-slate-300 p-3">
                    <p className="mb-2 text-[12px] text-slate-600">
                      Someone new: <b>{addQuery.trim()}</b>
                    </p>
                    <label className="mb-2 flex items-center gap-2 text-[12px] text-slate-600">
                      <input checked={newPage} className="rounded text-teal-600 focus:ring-0" onChange={e => setNewPage(e.target.checked)} type="checkbox" />
                      Also create their People page
                    </label>
                    <button
                      className="w-full rounded-lg bg-teal-600 py-1.5 text-[12px] font-bold text-white hover:bg-teal-500"
                      onClick={async () => {
                        const person = addPerson(addUnder, undefined, addQuery.trim());
                        if (newPage) {
                          setError('');
                          try {
                            const s = await backend.createPage({name: person.name, role: ''});
                            setStaff(list => [...list, s]);
                            setPeople(ps => ps.map(p => (p.id === person.id ? {...p, staffId: s._id, sectionId: s.sectionId, categoryId: s.categoryId} : p)));
                          } catch (e) {
                            setError(e instanceof Error ? e.message : 'Could not create their People page.');
                          }
                        }
                      }}
                      type="button">
                      Add {addQuery.trim().split(' ')[0]}
                    </button>
                  </div>
                )}
              </div>
            )}

            {panel === 'gemini' && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                <p className="text-[12px] leading-relaxed text-slate-500">
                  Paste a team list, meeting notes or an email about who covers what. Gemini drafts the chart and matches names to your People notebooks; you review the changes before anything is applied.
                </p>
                <textarea
                  className="min-h-[200px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-[12.5px] leading-relaxed text-slate-700 outline-none placeholder:text-slate-300 focus:border-teal-400"
                  onChange={e => setGeminiText(e.target.value)}
                  placeholder={'e.g.\nJordan Kim joins Priya’s team on 6 Jan as a Buyer and takes Telecom from Hannah.\nSam hands Salesforce renewals to Jordan.\nHannah picks up Wealth LOB support for Cloud & SaaS.'}
                  value={geminiText}
                />
                <div className="flex rounded-xl bg-slate-100 p-0.5 text-[12px] font-semibold">
                  <button className={`flex-1 rounded-lg py-1.5 ${!replace ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`} onClick={() => setReplace(false)} type="button">
                    Update this chart
                  </button>
                  <button className={`flex-1 rounded-lg py-1.5 ${replace ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`} onClick={() => setReplace(true)} type="button">
                    Start from scratch
                  </button>
                </div>
                <button
                  className="flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={!geminiText.trim() || geminiState === 'loading'}
                  onClick={runGemini}
                  type="button">
                  {geminiState === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {geminiState === 'loading' ? 'Gemini is drafting…' : proposal ? 'Draft again' : 'Draft the chart'}
                </button>
                {geminiState === 'error' && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] text-rose-700">{geminiError}</p>}
                {proposal && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-amber-700">{proposal.changes.length} proposed changes</p>
                    <ul className="flex flex-col gap-1.5">
                      {proposal.changes.map(c => (
                        <li className="text-[12px] leading-snug text-slate-600" key={`${c.kind}-${c.id}`}>
                          <span className={`mr-1.5 rounded px-1 text-[10px] font-bold uppercase text-white ${c.kind === 'added' ? 'bg-emerald-500' : c.kind === 'removed' ? 'bg-rose-500' : 'bg-amber-500'}`}>{c.kind}</span>
                          <b className="text-slate-800">{c.name}</b> {c.detail && <span>— {c.detail}</span>}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex gap-2">
                      <button className="flex-1 rounded-lg border border-amber-300 bg-white py-1.5 text-[12px] font-semibold text-amber-800" onClick={() => setProposal(null)} type="button">
                        Discard
                      </button>
                      <button className="flex-1 rounded-lg bg-amber-600 py-1.5 text-[12px] font-bold text-white" onClick={acceptProposal} type="button">
                        Apply
                      </button>
                    </div>
                  </div>
                )}
                <p className="text-[10.5px] text-slate-400">Uses gemini-flash-latest.</p>
              </div>
            )}

            {panel === 'coverage' && (
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                {[
                  {title: 'Bundles', tone: 'bundle' as const, values: allBundles, of: (p: OrgPerson) => p.bundles},
                  {title: 'Lines of business', tone: 'lob' as const, values: allLobs, of: (p: OrgPerson) => p.lobs},
                ].map(group => (
                  <div key={group.title}>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">{group.title}</p>
                    <div className="flex flex-col gap-2">
                      {group.values.map(v => {
                        const owners = shown.filter(p => group.of(p).includes(v));
                        return (
                          <button
                            className={`rounded-xl border p-2.5 text-left hover:bg-slate-50 ${highlight?.value === v ? 'border-teal-300 bg-teal-50/40' : 'border-slate-200'}`}
                            key={v}
                            onClick={() => setHighlight(highlight?.value === v ? null : {kind: group.tone, value: v})}
                            type="button">
                            <div className="flex items-center gap-2">
                              <Chip tone={group.tone}>{v}</Chip>
                              <span className={`ml-auto text-[10.5px] font-semibold ${owners.length === 1 ? 'text-amber-600' : 'text-slate-400'}`}>{owners.length === 1 ? 'single owner' : `${owners.length} people`}</span>
                            </div>
                            <p className="mt-1.5 text-[11.5px] leading-snug text-slate-600">{owners.map(o => o.name).join(', ')}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );

  return mounted ? createPortal(body, document.body) : null;
}
