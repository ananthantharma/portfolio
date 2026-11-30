/* eslint-disable react/jsx-sort-props, simple-import-sort/imports, react-memo/require-usememo, react-memo/require-memo */
import React, {Fragment, useEffect, useMemo, useRef, useState} from 'react';
import {Dialog, Transition} from '@headlessui/react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardPaste,
  Copy,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';

import {CONTACT_DEPARTMENTS, CONTACT_POSITIONS, IContactBase as IContact} from '@/lib/contact-constants';
import ContactFormModal, {contactColor, ContactFormData, contactInitials} from './ContactFormModal';

interface ContactListModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SortField = 'name' | 'company' | 'recent';
// 'all' | 'internal' | 'external' | 'co:<company key>'
type View = string;

interface Company {
  key: string;
  name: string;
  count: number;
  internal: number;
  external: number;
  logo?: string;
}

const VIEW_KEY = 'CONTACTS_VIEW_V1';
const SORT_KEY = 'CONTACTS_SORT_V1';
const SORTS: {id: SortField; label: string}[] = [
  {id: 'name', label: 'Name'},
  {id: 'company', label: 'Company'},
  {id: 'recent', label: 'Recent'},
];

const companyKey = (name?: string) => (name || '').trim().toLowerCase();
const isUrl = (v: string) => /^(https?:|data:image\/)/.test(v);

function readStored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable: the choice still applies for this visit
  }
}

// Company logo from its domain (or a saved picture), falling back to a coloured initial tile
function CompanyLogo({name, logo, size = 32, rounded = 'rounded-lg'}: {name: string; logo?: string; size?: number; rounded?: string}) {
  const [step, setStep] = useState(0);
  useEffect(() => setStep(0), [logo]);
  const sources = !logo ? [] : isUrl(logo) ? [logo] : [`https://www.google.com/s2/favicons?domain=${encodeURIComponent(logo)}&sz=128`];
  const src = sources[step];
  const box = {width: size, height: size};
  if (src) {
    return (
      <span className={`flex flex-shrink-0 items-center justify-center overflow-hidden border border-black/5 bg-white ${rounded}`} style={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" className="h-[72%] w-[72%] object-contain" src={src} onError={() => setStep(s => s + 1)} />
      </span>
    );
  }
  return (
    <span
      className={`flex flex-shrink-0 items-center justify-center font-semibold ${rounded} ${contactColor(name)}`}
      style={{...box, fontSize: Math.max(11, Math.round(size * 0.38))}}>
      {(name.trim().charAt(0) || '?').toUpperCase()}
    </span>
  );
}

function PersonAvatar({contact, size = 36}: {contact: Pick<IContact, 'name' | 'photo'>; size?: number}) {
  const box = {width: size, height: size};
  if (contact.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" className="flex-shrink-0 rounded-full object-cover object-top ring-1 ring-black/5" src={contact.photo} style={box} />;
  }
  return (
    <span
      className={`flex flex-shrink-0 items-center justify-center rounded-full font-semibold ${contactColor(contact.name)}`}
      style={{...box, fontSize: Math.max(11, Math.round(size * 0.34))}}>
      {contactInitials(contact.name)}
    </span>
  );
}

function TypeBadge({type}: {type?: string}) {
  const internal = type === 'Internal';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
        internal ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100' : 'bg-sky-50 text-sky-700 ring-1 ring-sky-100'
      }`}>
      <span className={`h-1.5 w-1.5 rounded-full ${internal ? 'bg-emerald-500' : 'bg-sky-500'}`} />
      {internal ? 'Internal' : 'External'}
    </span>
  );
}

function Highlight({text, query}: {text: string; query: string}) {
  const q = query.trim();
  if (!q || !text) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-amber-100 px-0.5 text-amber-900">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function SideItem({active, onClick, icon, label, count}: {active: boolean; onClick: () => void; icon: React.ReactNode; label: string; count: number}) {
  return (
    <button
      type="button"
      aria-current={active ? 'true' : undefined}
      onClick={onClick}
      className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition-colors ${
        active ? 'bg-white font-semibold text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/5' : 'text-[#4a4a48] hover:bg-black/[0.04]'
      }`}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={`text-[11px] tabular-nums ${active ? 'text-[#6b6b68]' : 'text-[#9a9a95]'}`}>{count}</span>
    </button>
  );
}

function CopyButton({value, label}: {value: string; label: string}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 1400);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      title={done ? 'Copied' : `Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setDone(true));
      }}
      className="rounded-lg p-1.5 text-[#9a9a95] transition-colors hover:bg-black/[0.05] hover:text-[#141414]">
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

const ContactListModal: React.FC<ContactListModalProps> = React.memo(({isOpen, onClose}) => {
  const [contacts, setContacts] = useState<IContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [view, setViewState] = useState<View>('all');
  const [companyQuery, setCompanyQuery] = useState('');
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('All');
  const [sort, setSortState] = useState<SortField>('name');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Create / edit
  const [isContactFormOpen, setIsContactFormOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<IContact | null>(null);
  const [newDefaults, setNewDefaults] = useState<Partial<IContact> | undefined>(undefined);

  // AI paste
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [aiPrefillData, setAiPrefillData] = useState<Partial<IContact> | undefined>(undefined);
  const pasteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Remember the last company and sort between visits
  useEffect(() => {
    const v = readStored(VIEW_KEY);
    if (v) setViewState(v);
    const s = readStored(SORT_KEY) as SortField | null;
    if (s && SORTS.some(o => o.id === s)) setSortState(s);
  }, []);

  const setView = (v: View, keepSearch = false) => {
    setViewState(v);
    setSelectedId(null);
    if (!keepSearch) setQuery('');
    store(VIEW_KEY, v);
  };
  const setSort = (s: SortField) => {
    setSortState(s);
    store(SORT_KEY, s);
  };

  const fetchContacts = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/contacts');
      const data = await response.json();
      if (data.success) setContacts(data.data);
      else setError(data.error || 'Failed to fetch contacts');
    } catch (err) {
      console.error('Error fetching contacts:', err);
      setError('Error connecting to server');
    } finally {
      setLoading(false);
    }
  };

  // Start in the search box (set after Headless UI's own initial focus)
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => searchRef.current?.focus(), 120);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) void fetchContacts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Focus the paste box when it opens (Headless UI focus trap workaround)
  useEffect(() => {
    if (!isPasteModalOpen) return undefined;
    const timer = setTimeout(() => pasteTextareaRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [isPasteModalOpen]);

  // Every company, A–Z. Spellings that differ only in case are merged under the most used one.
  const companies = useMemo(() => {
    const byKey = new Map<string, Company & {spellings: Map<string, number>}>();
    contacts.forEach(c => {
      const name = (c.company || '').trim();
      if (!name) return;
      const key = companyKey(name);
      const entry = byKey.get(key) || {key, name, count: 0, internal: 0, external: 0, spellings: new Map<string, number>()};
      entry.count += 1;
      if (c.type === 'Internal') entry.internal += 1;
      else entry.external += 1;
      if (!entry.logo && c.image) entry.logo = c.image;
      entry.spellings.set(name, (entry.spellings.get(name) || 0) + 1);
      byKey.set(key, entry);
    });
    return [...byKey.values()]
      .map(({spellings, ...rest}) => ({...rest, name: [...spellings.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || rest.name}))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [contacts]);

  // A remembered company that no longer has anyone falls back to everyone
  const activeView: View = view.startsWith('co:') && contacts.length && !companies.some(c => `co:${c.key}` === view) ? 'all' : view;
  const activeCompany = activeView.startsWith('co:') ? companies.find(c => `co:${c.key}` === activeView) : undefined;

  const inView = (c: IContact) => {
    if (activeView === 'internal') return c.type === 'Internal';
    if (activeView === 'external') return c.type !== 'Internal';
    if (activeCompany) return companyKey(c.company) === activeCompany.key;
    return true;
  };
  const viewContacts = contacts.filter(inView);

  const departments = useMemo(
    () => [...new Set(viewContacts.map(c => c.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contacts, activeView],
  );
  const activeDepartment = department !== 'All' && departments.includes(department) ? department : 'All';

  const matchesQuery = (c: IContact) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [c.name, c.company, c.email, c.phone, c.notes, c.position, c.department].some(v => (v || '').toLowerCase().includes(q));
  };

  const shown = useMemo(() => {
    const list = viewContacts.filter(c => matchesQuery(c) && (activeDepartment === 'All' || c.department === activeDepartment));
    list.sort((a, b) => {
      if (sort === 'company') return (a.company || '').localeCompare(b.company || '') || (a.name || '').localeCompare(b.name || '');
      if (sort === 'recent') return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      return (a.name || '').localeCompare(b.name || '');
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts, activeView, query, activeDepartment, sort]);

  // People who match the search but sit in another company
  const elsewhere = query.trim() ? contacts.filter(c => !inView(c) && matchesQuery(c)).length : 0;

  // Section headings: first letter by name, the company by company, none for recent
  const groups = useMemo(() => {
    if (sort === 'recent') return [{label: '', items: shown}];
    const out: {label: string; items: IContact[]}[] = [];
    shown.forEach(c => {
      const label = sort === 'company' ? (c.company || '').trim() || 'No company' : (c.name || '?').trim().charAt(0).toUpperCase() || '#';
      const last = out[out.length - 1];
      if (last && last.label.toLowerCase() === label.toLowerCase()) last.items.push(c);
      else out.push({label, items: [c]});
    });
    return out;
  }, [shown, sort]);

  const selected = selectedId ? contacts.find(c => c._id === selectedId) || null : null;
  const colleagues = selected
    ? contacts.filter(c => c._id !== selected._id && companyKey(c.company) === companyKey(selected.company)).sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const selectedCompany = selected ? companies.find(c => c.key === companyKey(selected.company)) : undefined;

  const internalCount = contacts.filter(c => c.type === 'Internal').length;
  const visibleCompanies = companyQuery.trim() ? companies.filter(c => c.name.toLowerCase().includes(companyQuery.trim().toLowerCase())) : companies;

  const viewTitle = activeCompany ? activeCompany.name : activeView === 'internal' ? 'Internal' : activeView === 'external' ? 'External' : 'All contacts';
  const viewSubtitle = (() => {
    const n = viewContacts.length;
    const people = `${n} ${n === 1 ? 'person' : 'people'}`;
    if (activeCompany) {
      const parts = [people];
      if (activeCompany.internal) parts.push(`${activeCompany.internal} internal`);
      if (activeCompany.external && activeCompany.internal) parts.push(`${activeCompany.external} external`);
      return parts.join(' · ');
    }
    if (activeView === 'all') return `${people} · ${companies.length} ${companies.length === 1 ? 'company' : 'companies'}`;
    return people;
  })();

  // ↑ / ↓ move through the list
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (!shown.length) return;
    e.preventDefault();
    const idx = shown.findIndex(c => c._id === selectedId);
    const next = e.key === 'ArrowDown' ? Math.min(shown.length - 1, idx + 1) : Math.max(0, idx < 0 ? 0 : idx - 1);
    const id = shown[next]?._id;
    if (!id) return;
    setSelectedId(id);
    listRef.current?.querySelector<HTMLElement>(`[data-contact="${id}"]`)?.scrollIntoView({block: 'nearest'});
  };

  const handleDelete = async (contact: IContact) => {
    if (!confirm(`Delete ${contact.name}? This can't be undone.`)) return;
    setContacts(prev => prev.filter(c => c._id !== contact._id));
    setSelectedId(null);
    try {
      const res = await fetch(`/api/contacts/${contact._id}`, {method: 'DELETE'});
      if (!res.ok) throw new Error('Delete failed');
    } catch (err) {
      console.error('Error deleting contact:', err);
      alert('Could not delete the contact.');
      void fetchContacts();
    }
  };

  const handleSaveContact = async (data: ContactFormData) => {
    try {
      const res = editingContact
        ? await fetch(`/api/contacts/${editingContact._id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)})
        : await fetch('/api/contacts', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        alert(`Could not save the contact${body?.error ? `: ${body.error}` : '.'}`);
        return;
      }
      setIsContactFormOpen(false);
      setEditingContact(null);
      setAiPrefillData(undefined);
      setNewDefaults(undefined);
      const saved = body?.data as IContact | undefined;
      // Keep the saved person in sight: switch to their company if they moved out of this one
      if (saved?._id) {
        if (activeCompany && companyKey(saved.company) !== activeCompany.key) {
          setViewState(`co:${companyKey(saved.company)}`);
          store(VIEW_KEY, `co:${companyKey(saved.company)}`);
        }
        setSelectedId(saved._id);
      }
      void fetchContacts();
    } catch (err) {
      console.error('Error saving contact:', err);
      alert('Could not save the contact.');
    }
  };

  // New people start at the company you're looking at
  const defaultsForView = (): Partial<IContact> | undefined => {
    if (activeCompany) {
      return {company: activeCompany.name, image: activeCompany.logo, type: activeCompany.internal > activeCompany.external ? 'Internal' : 'External'};
    }
    if (activeView === 'internal') {
      const tally = new Map<string, number>();
      contacts.filter(c => c.type === 'Internal' && c.company).forEach(c => tally.set(c.company.trim(), (tally.get(c.company.trim()) || 0) + 1));
      return {type: 'Internal', company: [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''};
    }
    if (activeView === 'external') return {type: 'External'};
    return undefined;
  };

  const handleCreate = () => {
    setEditingContact(null);
    setAiPrefillData(undefined);
    setNewDefaults(defaultsForView());
    setIsContactFormOpen(true);
  };

  const handleEdit = (contact: IContact) => {
    setAiPrefillData(undefined);
    setNewDefaults(undefined);
    setEditingContact(contact);
    setIsContactFormOpen(true);
  };

  const handleAIPaste = async () => {
    if (!pasteText.trim()) return;
    setIsParsing(true);
    try {
      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          apiKey: 'GEMINI_SCOPED',
          prompt: `Extract contact information from the following text and return ONLY a JSON object with these fields (use empty string if not found): name, company, phone, email, notes, position (MUST be one of: ${CONTACT_POSITIONS.join(
            ', ',
          )}), department (MUST be one of: ${CONTACT_DEPARTMENTS.join(
            ', ',
          )}), type ("Internal" or "External"). Pick the closest matching position and department from those lists. Do NOT wrap in markdown code blocks. Return ONLY the raw JSON object, nothing else.\n\nText:\n${pasteText}`,
        }),
      });
      const data = await res.json();
      const text = data.text || data.result || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        alert('Couldn’t find contact details in that text. Try pasting a bit more, like a signature block.');
        return;
      }
      const parsed = JSON.parse(jsonMatch[0]);
      const defaults = defaultsForView() || {};
      // Fill gaps from the company you're looking at
      setAiPrefillData({...parsed, company: parsed.company || defaults.company || '', image: defaults.company && !parsed.company ? defaults.image : undefined});
      setIsPasteModalOpen(false);
      setPasteText('');
      setEditingContact(null);
      setNewDefaults(undefined);
      setIsContactFormOpen(true);
    } catch (err) {
      console.error('AI parse error:', err);
      alert('Failed to read the contact details. Please try again.');
    } finally {
      setIsParsing(false);
    }
  };

  const companyNav = (
    <>
      <div className="space-y-0.5 px-2">
        <SideItem active={activeView === 'all'} onClick={() => setView('all')} icon={<UsersRound className="h-4 w-4 text-[#6b6b68]" />} label="All contacts" count={contacts.length} />
        <SideItem
          active={activeView === 'internal'}
          onClick={() => setView('internal')}
          icon={<span className="mx-[5px] h-2 w-2 rounded-full bg-emerald-500" />}
          label="Internal"
          count={internalCount}
        />
        <SideItem
          active={activeView === 'external'}
          onClick={() => setView('external')}
          icon={<span className="mx-[5px] h-2 w-2 rounded-full bg-sky-500" />}
          label="External"
          count={contacts.length - internalCount}
        />
      </div>

      <div className="mt-5 flex items-center justify-between px-4 pb-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a95]">Companies</span>
        <span className="text-[10.5px] tabular-nums text-[#b0b0aa]">{companies.length}</span>
      </div>
      {companies.length > 6 && (
        <div className="relative mx-3 mb-1.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9a9a95]" />
          <input
            aria-label="Find a company"
            value={companyQuery}
            onChange={e => setCompanyQuery(e.target.value)}
            placeholder="Find a company"
            className="w-full rounded-lg border border-black/[0.06] bg-white/70 py-1.5 pl-8 pr-2 text-[12.5px] text-[#141414] outline-none placeholder:text-[#a6a6a0] focus:border-black/20 focus:bg-white"
          />
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {visibleCompanies.map(c => (
          <SideItem
            key={c.key}
            active={activeView === `co:${c.key}`}
            onClick={() => setView(`co:${c.key}`)}
            icon={<CompanyLogo name={c.name} logo={c.logo} size={22} rounded="rounded-md" />}
            label={c.name}
            count={c.count}
          />
        ))}
        {!visibleCompanies.length && <p className="px-3 py-2 text-[12px] text-[#9a9a95]">{companies.length ? 'No company matches.' : 'Companies appear here as you add people.'}</p>}
      </div>
    </>
  );

  const detail = selected ? (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-[#6b6b68] hover:bg-black/[0.05] hover:text-[#141414] xl:invisible">
          <ChevronLeft className="h-4 w-4" />
          Back
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleEdit(selected)}
            className="flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#141414] hover:bg-[#f6f6f3]">
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${selected.name}`}
            title="Delete contact"
            onClick={() => handleDelete(selected)}
            className="rounded-lg p-1.5 text-[#9a9a95] hover:bg-rose-50 hover:text-rose-600">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <div className="flex flex-col items-center pb-5 pt-3 text-center">
          <PersonAvatar contact={selected} size={92} />
          <h3 className="mt-3 text-[19px] font-bold leading-tight tracking-[-0.01em] text-[#141414]">{selected.name}</h3>
          {selected.position && <p className="mt-0.5 text-[13px] text-[#6b6b68]">{selected.position}</p>}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {selected.company && (
              <button
                type="button"
                title={`Show everyone at ${selected.company}`}
                onClick={() => {
                  const key = companyKey(selected.company);
                  setViewState(`co:${key}`);
                  store(VIEW_KEY, `co:${key}`);
                }}
                className="flex max-w-[220px] items-center gap-1.5 rounded-full bg-[#f3f3ef] py-0.5 pl-0.5 pr-2.5 text-[12px] font-medium text-[#3d3d3a] ring-1 ring-black/[0.04] hover:bg-[#ebebe6]">
                <CompanyLogo name={selected.company} logo={selectedCompany?.logo || selected.image} size={20} rounded="rounded-full" />
                <span className="truncate">{selected.company}</span>
              </button>
            )}
            <TypeBadge type={selected.type} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {selected.email ? (
            <a href={`mailto:${selected.email}`} className="flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white py-2 text-[12.5px] font-semibold text-[#141414] hover:bg-[#f6f6f3]">
              <Mail className="h-4 w-4" />
              Email
            </a>
          ) : (
            <span className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-black/[0.1] py-2 text-[12.5px] text-[#a6a6a0]">
              <Mail className="h-4 w-4" />
              No email
            </span>
          )}
          {selected.phone ? (
            <a href={`tel:${selected.phone}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#141414] py-2 text-[12.5px] font-semibold text-white hover:bg-[#2a2a2a]">
              <Phone className="h-4 w-4" />
              Call
            </a>
          ) : (
            <span className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-black/[0.1] py-2 text-[12.5px] text-[#a6a6a0]">
              <Phone className="h-4 w-4" />
              No phone
            </span>
          )}
        </div>

        <dl className="mt-4 divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-black/[0.06] bg-white">
          {[
            {label: 'Email', value: selected.email, copy: true},
            {label: 'Phone', value: selected.phone, copy: true},
            {label: 'Department', value: selected.department},
            {label: 'Title', value: selected.position},
          ].map(row => (
            <div key={row.label} className="flex items-center gap-3 px-3.5 py-2.5">
              <dt className="w-[78px] flex-shrink-0 text-[11.5px] font-medium text-[#9a9a95]">{row.label}</dt>
              <dd className={`min-w-0 flex-1 break-words text-[13px] ${row.value ? 'text-[#141414]' : 'text-[#c0c0ba]'}`}>{row.value || '—'}</dd>
              {row.copy && row.value && <CopyButton value={row.value} label={row.label.toLowerCase()} />}
            </div>
          ))}
        </dl>

        <section className="mt-4">
          <h4 className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a95]">Notes</h4>
          {selected.notes ? (
            <p className="whitespace-pre-wrap rounded-2xl border border-black/[0.06] bg-[#fbfbf9] px-3.5 py-3 text-[13px] leading-relaxed text-[#3d3d3a]">{selected.notes}</p>
          ) : (
            <button
              type="button"
              onClick={() => handleEdit(selected)}
              className="w-full rounded-2xl border border-dashed border-black/[0.1] px-3.5 py-3 text-left text-[12.5px] text-[#a6a6a0] hover:border-black/20 hover:text-[#6b6b68]">
              Add a note about {selected.name.split(' ')[0]}…
            </button>
          )}
        </section>

        {colleagues.length > 0 && (
          <section className="mt-5">
            <h4 className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a95]">Also at {selected.company}</h4>
            <div className="space-y-0.5">
              {colleagues.slice(0, 8).map(c => (
                <button
                  key={c._id}
                  type="button"
                  onClick={() => setSelectedId(c._id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-black/[0.04]">
                  <PersonAvatar contact={c} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-[#141414]">{c.name}</span>
                    {c.position && <span className="block truncate text-[11.5px] text-[#8a8a85]">{c.position}</span>}
                  </span>
                </button>
              ))}
              {colleagues.length > 8 && <p className="px-2 pt-1 text-[11.5px] text-[#9a9a95]">and {colleagues.length - 8} more</p>}
            </div>
          </section>
        )}

        {selected.updatedAt && (
          <p className="mt-6 text-center text-[11px] text-[#b0b0aa]">
            Updated {new Date(selected.updatedAt).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}
          </p>
        )}
      </div>
    </div>
  ) : activeCompany ? (
    <div className="flex h-full flex-col items-center overflow-y-auto px-6 pb-6 pt-12 text-center">
      <CompanyLogo name={activeCompany.name} logo={activeCompany.logo} size={72} rounded="rounded-2xl" />
      <h3 className="mt-4 text-[19px] font-bold tracking-[-0.01em] text-[#141414]">{activeCompany.name}</h3>
      <p className="mt-1 text-[12.5px] text-[#8a8a85]">{viewSubtitle}</p>
      {departments.length > 0 && (
        <div className="mt-5 w-full text-left">
          <h4 className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a95]">Departments</h4>
          <div className="flex flex-wrap gap-1.5">
            {departments.map(d => (
              <button
                key={d}
                type="button"
                onClick={() => setDepartment(activeDepartment === d ? 'All' : d)}
                className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 transition-colors ${
                  activeDepartment === d ? 'bg-[#141414] text-white ring-[#141414]' : 'bg-white text-[#4a4a48] ring-black/[0.08] hover:bg-[#f6f6f3]'
                }`}>
                {d}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={handleCreate}
        className="mt-6 flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#141414] hover:bg-[#f6f6f3]">
        <Plus className="h-4 w-4" />
        Add someone at {activeCompany.name}
      </button>
      <p className="mt-auto pt-8 text-[11.5px] text-[#b0b0aa]">Pick a person to see their details.</p>
    </div>
  ) : (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f3f3ef] text-[#9a9a95]">
        <UserRound className="h-6 w-6" />
      </span>
      <p className="mt-3 text-[13.5px] font-semibold text-[#3d3d3a]">No one selected</p>
      <p className="mt-1 text-[12px] text-[#9a9a95]">Pick a person to see their details, or a company on the left to see everyone there.</p>
    </div>
  );

  return (
    <>
      <Transition appear={true} as={Fragment} show={isOpen}>
        <Dialog
          as="div"
          className="relative z-50"
          onClose={() => {
            if (!isContactFormOpen && !isPasteModalOpen) onClose();
          }}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0">
            <div className="fixed inset-0 bg-[#141414]/25 backdrop-blur-[3px]" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-200"
                enterFrom="opacity-0 scale-[0.98] translate-y-2"
                enterTo="opacity-100 scale-100 translate-y-0"
                leave="ease-in duration-150"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-[0.98]">
                <Dialog.Panel className="relative flex h-[94vh] w-full max-w-[1480px] overflow-hidden rounded-[22px] bg-white text-left shadow-[0_30px_80px_-20px_rgba(0,0,0,0.35)] ring-1 ring-black/[0.06]">
                  {/* Companies */}
                  <aside className="hidden w-[256px] flex-shrink-0 flex-col border-r border-black/[0.06] bg-[#f7f7f4] md:flex">
                    <div className="flex items-center gap-2.5 px-4 pb-4 pt-5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#141414] text-white">
                        <UsersRound className="h-4 w-4" />
                      </span>
                      <div>
                        <Dialog.Title className="text-[15px] font-bold leading-tight text-[#141414]">Contacts</Dialog.Title>
                        <p className="text-[11px] text-[#9a9a95]">{loading && !contacts.length ? 'Loading…' : `${contacts.length} people`}</p>
                      </div>
                    </div>
                    {companyNav}
                  </aside>

                  {/* People */}
                  <section className="flex min-w-0 flex-1 flex-col">
                    <header className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3 sm:px-5">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {activeCompany ? (
                          <CompanyLogo name={activeCompany.name} logo={activeCompany.logo} size={36} rounded="rounded-xl" />
                        ) : (
                          <span className="hidden h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#f3f3ef] text-[#6b6b68] sm:flex">
                            {activeView === 'all' ? <UsersRound className="h-4 w-4" /> : <span className={`h-2.5 w-2.5 rounded-full ${activeView === 'internal' ? 'bg-emerald-500' : 'bg-sky-500'}`} />}
                          </span>
                        )}
                        <div className="min-w-0">
                          {/* Small screens pick the company here */}
                          <label className="relative block md:hidden">
                            <span className="sr-only">Show</span>
                            <select
                              value={activeView}
                              onChange={e => setView(e.target.value)}
                              className="max-w-full appearance-none truncate border-0 bg-transparent py-0 pl-0 pr-5 text-[16px] font-bold text-[#141414] outline-none">
                              <option value="all">All contacts ({contacts.length})</option>
                              <option value="internal">Internal ({internalCount})</option>
                              <option value="external">External ({contacts.length - internalCount})</option>
                              {companies.map(c => (
                                <option key={c.key} value={`co:${c.key}`}>
                                  {c.name} ({c.count})
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a9a95]" />
                          </label>
                          <h2 className="hidden truncate text-[16px] font-bold leading-tight tracking-[-0.01em] text-[#141414] md:block">{viewTitle}</h2>
                          <p className="truncate text-[11.5px] text-[#8a8a85]">{viewSubtitle}</p>
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsPasteModalOpen(true)}
                          title="Paste a signature or any text and AI fills in the contact"
                          className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12.5px] font-semibold text-violet-700 hover:bg-violet-50">
                          <Sparkles className="h-4 w-4" />
                          <span className="hidden sm:inline">AI paste</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCreate}
                          title={activeCompany ? `Add someone at ${activeCompany.name}` : 'Add a contact'}
                          className="flex items-center gap-1.5 rounded-xl bg-[#141414] px-3 py-1.5 text-[12.5px] font-semibold text-white shadow-sm hover:bg-[#2a2a2a]">
                          <Plus className="h-4 w-4" />
                          <span className="hidden sm:inline">New contact</span>
                        </button>
                        <span className="mx-1 h-6 w-px bg-black/[0.08]" />
                        <button type="button" aria-label="Close contacts" onClick={onClose} className="rounded-xl p-1.5 text-[#9a9a95] hover:bg-black/[0.05] hover:text-[#141414]">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </header>

                    {/* Search, department, sort */}
                    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
                      <div className="relative min-w-[180px] flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a9a95]" />
                        <input
                          ref={searchRef}
                          type="text"
                          aria-label="Search contacts"
                          value={query}
                          onChange={e => setQuery(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              listRef.current?.focus();
                              const first = shown[0]?._id;
                              if (first && !selectedId) setSelectedId(first);
                            }
                          }}
                          placeholder={activeCompany ? `Search ${activeCompany.name}` : 'Search name, email, phone, notes…'}
                          className="w-full rounded-xl border border-black/[0.07] bg-[#f7f7f4] py-2 pl-9 pr-8 text-[13px] text-[#141414] outline-none transition-colors placeholder:text-[#a6a6a0] focus:border-black/20 focus:bg-white"
                        />
                        {query && (
                          <button
                            type="button"
                            aria-label="Clear search"
                            onClick={() => {
                              setQuery('');
                              searchRef.current?.focus();
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-[#9a9a95] hover:text-[#141414]">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {departments.length > 1 && (
                        <select
                          aria-label="Filter by department"
                          value={activeDepartment}
                          onChange={e => setDepartment(e.target.value)}
                          className={`max-w-[220px] rounded-xl border py-2 pl-3 pr-8 text-[12.5px] font-medium outline-none transition-colors ${
                            activeDepartment === 'All' ? 'border-black/[0.07] bg-white text-[#4a4a48]' : 'border-[#141414] bg-[#141414] text-white'
                          }`}>
                          <option value="All">All departments</option>
                          {departments.map(d => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="flex items-center rounded-xl bg-[#f3f3ef] p-0.5" role="group" aria-label="Sort by">
                        {SORTS.map(s => (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={sort === s.id}
                            onClick={() => setSort(s.id)}
                            className={`rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium transition-all ${
                              sort === s.id ? 'bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-[#7a7a75] hover:text-[#141414]'
                            }`}>
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* List */}
                    <div
                      ref={listRef}
                      tabIndex={-1}
                      onKeyDown={onListKey}
                      aria-label="Contacts"
                      className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 outline-none sm:px-3">
                      {loading && !contacts.length ? (
                        <div className="space-y-1 px-2 pt-2">
                          {Array.from({length: 7}).map((_, i) => (
                            <div key={i} className="flex animate-pulse items-center gap-3 rounded-xl px-2 py-2.5">
                              <span className="h-9 w-9 rounded-full bg-[#efefeb]" />
                              <span className="flex-1 space-y-1.5">
                                <span className="block h-3 w-1/3 rounded bg-[#efefeb]" />
                                <span className="block h-2.5 w-1/4 rounded bg-[#f4f4f1]" />
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : error ? (
                        <div className="mx-3 mt-4 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-6 text-center">
                          <p className="text-[13.5px] font-semibold text-rose-700">Unable to load contacts</p>
                          <p className="mt-1 text-[12.5px] text-rose-600">{error}</p>
                          <button
                            type="button"
                            onClick={() => void fetchContacts()}
                            className="mt-3 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-rose-700 hover:bg-rose-50">
                            Try again
                          </button>
                        </div>
                      ) : shown.length === 0 ? (
                        <div className="flex flex-col items-center px-6 py-16 text-center">
                          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f3f3ef] text-[#9a9a95]">
                            {query ? <Search className="h-6 w-6" /> : <UsersRound className="h-6 w-6" />}
                          </span>
                          <p className="mt-3 text-[13.5px] font-semibold text-[#3d3d3a]">
                            {query ? `No one here matches “${query.trim()}”` : contacts.length ? 'No one in this view' : 'No contacts yet'}
                          </p>
                          <p className="mt-1 text-[12px] text-[#9a9a95]">
                            {query ? 'Try another spelling, or search every company.' : 'Add someone, or paste a signature with AI paste.'}
                          </p>
                          {elsewhere > 0 ? (
                            <button
                              type="button"
                              onClick={() => setView('all', true)}
                              className="mt-4 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#141414] hover:bg-[#f6f6f3]">
                              Show {elsewhere} {elsewhere === 1 ? 'match' : 'matches'} in other companies
                            </button>
                          ) : (
                            !query && (
                              <button
                                type="button"
                                onClick={handleCreate}
                                className="mt-4 flex items-center gap-1.5 rounded-xl bg-[#141414] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2a2a2a]">
                                <Plus className="h-4 w-4" />
                                Add contact
                              </button>
                            )
                          )}
                        </div>
                      ) : (
                        <>
                          {groups.map(group => (
                            <div key={group.label || 'all'}>
                              {group.label && (
                                <div className="sticky top-0 z-[1] bg-white/95 px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a95] backdrop-blur-sm">
                                  {group.label}
                                </div>
                              )}
                              {group.items.map(c => {
                                const active = c._id === selectedId;
                                return (
                                  <div
                                    key={c._id}
                                   
                                    data-contact={c._id}
                                    className={`group relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                                      active ? 'bg-[#f1f1ec] ring-1 ring-black/[0.06]' : 'hover:bg-[#f7f7f4]'
                                    }`}>
                                    <button
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => setSelectedId(active ? null : c._id)}
                                      className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#141414]/30">
                                      <span className="sr-only">Show {c.name}</span>
                                    </button>
                                    <PersonAvatar contact={c} size={38} />
                                    <div className="pointer-events-none min-w-0 flex-1">
                                      <div className="flex items-center gap-2">
                                        <span className="truncate text-[13.5px] font-semibold text-[#141414]">
                                          <Highlight text={c.name} query={query} />
                                        </span>
                                        {activeView === 'all' && c.type === 'Internal' && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-emerald-500" title="Internal" />}
                                      </div>
                                      <div className="truncate text-[12px] text-[#8a8a85]">
                                        {[c.position, !activeCompany && sort !== 'company' ? c.company : '', c.department].filter(Boolean).join(' · ') || (
                                          <span className="text-[#b8b8b2]">No title yet</span>
                                        )}
                                      </div>
                                    </div>
                                    {c.email && (
                                      <span className="pointer-events-none hidden min-w-0 max-w-[34%] truncate text-[12px] text-[#8a8a85] lg:block">
                                        <Highlight text={c.email} query={query} />
                                      </span>
                                    )}
                                    {/* Quick actions on hover */}
                                    <div className="relative flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                                      {c.email && (
                                        <a href={`mailto:${c.email}`} title={`Email ${c.email}`} aria-label={`Email ${c.name}`} className="rounded-lg p-1.5 text-[#7a7a75] hover:bg-white hover:text-[#141414]">
                                          <Mail className="h-4 w-4" />
                                        </a>
                                      )}
                                      {c.phone && (
                                        <a href={`tel:${c.phone}`} title={`Call ${c.phone}`} aria-label={`Call ${c.name}`} className="rounded-lg p-1.5 text-[#7a7a75] hover:bg-white hover:text-[#141414]">
                                          <Phone className="h-4 w-4" />
                                        </a>
                                      )}
                                      <button type="button" title="Edit" aria-label={`Edit ${c.name}`} onClick={() => handleEdit(c)} className="rounded-lg p-1.5 text-[#7a7a75] hover:bg-white hover:text-[#141414]">
                                        <Pencil className="h-4 w-4" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                          {elsewhere > 0 && activeView !== 'all' && (
                            <button
                              type="button"
                              onClick={() => setView('all', true)}
                              className="mx-auto mt-3 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium text-[#6b6b68] hover:bg-[#f3f3ef] hover:text-[#141414]">
                              <Building2 className="h-3.5 w-3.5" />
                              {elsewhere} more {elsewhere === 1 ? 'match' : 'matches'} in other companies
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </section>

                  {/* Details: a column on wide screens, a sheet over the list on smaller ones */}
                  <aside
                    className={`${
                      selected ? 'absolute inset-y-0 right-0 z-10 flex w-full shadow-[-20px_0_40px_-20px_rgba(0,0,0,0.25)] sm:w-[400px]' : 'hidden'
                    } flex-col border-l border-black/[0.06] bg-[#fcfcfa] xl:static xl:z-auto xl:flex xl:w-[380px] xl:flex-shrink-0 xl:shadow-none`}
                    aria-label="Contact details">
                    {detail}
                  </aside>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>

          {/* Nested so the window's focus trap lets you type in them */}
          <div className="relative z-[60]">
            <ContactFormModal
              isOpen={isContactFormOpen}
              onClose={() => setIsContactFormOpen(false)}
              onSave={handleSaveContact}
              initialData={aiPrefillData || editingContact || newDefaults}
              title={aiPrefillData ? 'Confirm AI contact' : editingContact ? 'Edit contact' : 'New contact'}
            />
          </div>

          {/* AI paste */}
          <Transition appear={true} as={Fragment} show={isPasteModalOpen}>
            <Dialog as="div" className="relative z-[60]" onClose={() => setIsPasteModalOpen(false)}>
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-150"
                enterFrom="opacity-0"
                enterTo="opacity-100"
                leave="ease-in duration-100"
                leaveFrom="opacity-100"
                leaveTo="opacity-0">
                <div className="fixed inset-0 bg-black/10 backdrop-blur-[2px]" />
              </Transition.Child>
              <div className="fixed inset-0 overflow-y-auto">
                <div className="flex min-h-full items-center justify-center p-4">
                  <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-150"
                    enterFrom="opacity-0 scale-[0.98]"
                    enterTo="opacity-100 scale-100"
                    leave="ease-in duration-100"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0 scale-95">
                    <Dialog.Panel className="w-full max-w-md overflow-hidden rounded-[20px] bg-white text-left shadow-2xl ring-1 ring-black/5">
                      <div className="px-5 pb-4 pt-5">
                        <div className="mb-3 flex items-center gap-2.5">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                            <ClipboardPaste className="h-[18px] w-[18px]" />
                          </span>
                          <div>
                            <Dialog.Title className="text-[14px] font-semibold text-[#141414]">AI paste</Dialog.Title>
                            <p className="text-[11.5px] text-[#9a9a95]">
                              Paste a signature or any text. AI fills in the contact{activeCompany ? ` (at ${activeCompany.name} if no company is found)` : ''}.
                            </p>
                          </div>
                        </div>
                        <textarea
                          ref={pasteTextareaRef}
                          className="relative z-10 h-36 w-full resize-none rounded-xl border border-black/[0.08] bg-[#f7f7f4] px-3 py-2.5 text-[13px] text-[#141414] outline-none transition-all placeholder:text-[#a6a6a0] focus:border-violet-300 focus:bg-white focus:ring-2 focus:ring-violet-100"
                          placeholder={`Paste contact details here…\n\nExample:\nJohn Doe\nSenior Manager at Acme Corp\njohn@acme.com | (555) 123-4567\nProcurement Department`}
                          value={pasteText}
                          onChange={e => setPasteText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void handleAIPaste();
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 px-5 pb-4">
                        <span className="text-[11px] text-[#b0b0aa]">Ctrl + Enter to fill in</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#4a4a48] hover:bg-[#f6f6f3]"
                            onClick={() => {
                              setIsPasteModalOpen(false);
                              setPasteText('');
                            }}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={`flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-violet-700 disabled:opacity-60 ${isParsing ? 'cursor-wait' : ''}`}
                            disabled={isParsing || !pasteText.trim()}
                            onClick={() => void handleAIPaste()}>
                            <Sparkles className={`h-4 w-4 ${isParsing ? 'animate-spin' : ''}`} />
                            {isParsing ? 'Reading…' : 'Fill in contact'}
                          </button>
                        </div>
                      </div>
                    </Dialog.Panel>
                  </Transition.Child>
                </div>
              </div>
            </Dialog>
          </Transition>
        </Dialog>
      </Transition>
    </>
  );
});

ContactListModal.displayName = 'ContactListModal';
export default ContactListModal;
