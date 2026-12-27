/* eslint-disable react-memo/require-memo */
import {
  Activity,
  AlertCircle,
  Archive,
  ArrowRight,
  Award,
  BarChart,
  Battery,
  Bell,
  Book,
  Bookmark,
  Box,
  Briefcase,
  Calculator,
  Calendar,
  Camera,
  CheckCircle,
  ChevronRight,
  Circle,
  Clipboard,
  Clock,
  Cloud,
  Code,
  Command,
  Compass,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Disc,
  DollarSign,
  Download,
  Droplet,
  Edit,
  Eye,
  File,
  FileText,
  Film,
  Filter,
  Flag,
  Folder,
  FolderOpen,
  Gift,
  Globe,
  Grid,
  HardDrive,
  Hash,
  Headphones,
  Heart,
  Home,
  Image,
  Inbox,
  Info,
  Key,
  Layers,
  Layout,
  LifeBuoy,
  Lightbulb,
  Link,
  List,
  Loader,
  Lock,
  Mail,
  Map,
  MapPin,
  Maximize,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  Minimize,
  Monitor,
  Moon,
  MoreHorizontal,
  Music,
  Package,
  Paperclip,
  Pause,
  PenTool,
  Phone,
  PieChart,
  Play,
  Plus,
  Power,
  Printer,
  Radio,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Settings,
  Share,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sidebar,
  Smartphone,
  Smile,
  Speaker,
  Star,
  Sun,
  Tablet,
  Tag,
  Target,
  Terminal,
  Thermometer,
  ThumbsDown,
  ThumbsUp,
  ToggleLeft,
  Trash,
  Trash2,
  TrendingUp,
  Truck,
  Tv,
  Type,
  Umbrella,
  Unlock,
  Upload,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Voicemail,
  Volume,
  Volume2,
  Watch,
  Wifi,
  Wind,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {logoUrl} from '@/lib/logoUrl';

import styles from './IconPicker.module.css';

const LucideIcons = {
  Activity,
  AlertCircle,
  Archive,
  ArrowRight,
  Award,
  BarChart,
  Battery,
  Bell,
  Book,
  Bookmark,
  Box,
  Briefcase,
  Calculator,
  Calendar,
  Camera,
  CheckCircle,
  ChevronRight,
  Circle,
  Clipboard,
  Clock,
  Cloud,
  Code,
  Command,
  Compass,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Disc,
  DollarSign,
  Download,
  Droplet,
  Edit,
  Eye,
  File,
  FileText,
  Film,
  Filter,
  Flag,
  Folder,
  FolderOpen,
  Gift,
  Globe,
  Grid,
  HardDrive,
  Hash,
  Headphones,
  Heart,
  Home,
  Image,
  Inbox,
  Info,
  Key,
  Layers,
  Layout,
  LifeBuoy,
  Lightbulb,
  Link,
  List,
  Loader,
  Lock,
  Mail,
  Map,
  MapPin,
  Maximize,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  Minimize,
  Monitor,
  Moon,
  MoreHorizontal,
  Music,
  Package,
  Paperclip,
  Pause,
  PenTool,
  Phone,
  PieChart,
  Play,
  Plus,
  Power,
  Printer,
  Radio,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Settings,
  Share,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sidebar,
  Smartphone,
  Smile,
  Speaker,
  Star,
  Sun,
  Tablet,
  Tag,
  Target,
  Terminal,
  Thermometer,
  ThumbsDown,
  ThumbsUp,
  ToggleLeft,
  Trash,
  Trash2,
  TrendingUp,
  Truck,
  Tv,
  Type,
  Umbrella,
  Unlock,
  Upload,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Voicemail,
  Volume,
  Volume2,
  Watch,
  Wifi,
  Wind,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
};

type IconComp = React.ComponentType<{className?: string; style?: React.CSSProperties}>;

/**
 * The Iconoir set is ~1,700 icons, so it is only downloaded when it's needed: when the picker
 * opens, or when a page/section uses one of its icons (stored as "Iconoir_<Name>").
 */
let iconoirMap: Record<string, IconComp> | null = null;
let iconoirPromise: Promise<Record<string, IconComp>> | null = null;
const iconoirListeners = new Set<() => void>();

function loadIconoir() {
  if (!iconoirPromise) {
    iconoirPromise = import('iconoir-react').then(mod => {
      iconoirMap = Object.fromEntries(
        Object.entries(mod)
          .filter(([key, val]) => /^[A-Z]/.test(key) && key !== 'IconoirProvider' && key !== 'IconoirContext' && (typeof val === 'function' || typeof val === 'object'))
          .map(([key, val]) => [`Iconoir_${key}`, val as IconComp]),
      );
      iconoirListeners.forEach(listener => listener());
      return iconoirMap;
    });
  }
  return iconoirPromise;
}

function useIconoirMap(needed: boolean) {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (!needed || iconoirMap) return;
    const listener = () => rerender(n => n + 1);
    iconoirListeners.add(listener);
    void loadIconoir();
    return () => {
      iconoirListeners.delete(listener);
    };
  }, [needed]);
  return iconoirMap;
}

// One stable stand-in component per Iconoir icon name (shows the fallback until the set has loaded)
// (a plain object: `Map` here is the Lucide icon of that name)
const lazyIcons: Record<string, IconComp> = {};
function lazyIconoir(name: string, Fallback: IconComp): IconComp {
  const key = `${name}|${Fallback.displayName || ''}`;
  const cached = lazyIcons[key];
  if (cached) return cached;
  const Icon: IconComp = props => {
    const map = useIconoirMap(true);
    const Real = map?.[name];
    return Real ? <Real {...props} /> : <Fallback {...props} />;
  };
  Icon.displayName = `Lazy${name}`;
  lazyIcons[key] = Icon;
  return Icon;
}

/** The icon component for a stored icon name (Lucide right away, Iconoir once loaded). */
export function getNoteIcon(name: string | undefined | null, fallback: keyof typeof LucideIcons = 'FileText'): IconComp {
  const Fallback = LucideIcons[fallback] as IconComp;
  if (!name) return Fallback;
  if (name in LucideIcons) return LucideIcons[name as keyof typeof LucideIcons] as IconComp;
  if (name.startsWith('Iconoir_')) return lazyIconoir(name, Fallback);
  return Fallback;
}

/** The always-available (Lucide) icons. */
export const ICON_options = LucideIcons;

interface IconPickerProps {
  onSelectIcon: (iconName: string, image?: string | null) => void;
  selectedIcon: string;
  selectedImage?: string | null;
}

export const IconPicker: React.FC<IconPickerProps> = React.memo(({onSelectIcon, selectedIcon, selectedImage}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'icons' | 'brand'>('icons');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState({top: 0, left: 0});
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Brand Logo State
  const [brandDomain, setBrandDomain] = useState(selectedImage || '');
  const [previewError, setPreviewError] = useState(false);

  // Iconoir joins the list once the picker opens
  const iconoir = useIconoirMap(isOpen);
  const allIcons = useMemo<Record<string, IconComp>>(() => ({...(LucideIcons as Record<string, IconComp>), ...(iconoir || {})}), [iconoir]);
  const filteredIcons = useMemo(() => {
    const all = Object.keys(allIcons).filter(name => name.toLowerCase().includes(searchTerm.toLowerCase()));
    // Optimization: Limit to 200 items if search is short to improve render perf
    if (searchTerm.length < 2) return all.slice(0, 200);
    return all;
  }, [searchTerm, allIcons]);

  const SelectedIconComponent = getNoteIcon(selectedIcon, 'Folder');

  // Handle click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Below the button, or above it when there is no room; always inside the window
  useEffect(() => {
    if (!isOpen || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const height = 330;
    const top = rect.bottom + height + 8 > window.innerHeight ? Math.max(8, rect.top - 8 - height) : rect.bottom + 8;
    setDropdownPosition({top, left: Math.max(8, Math.min(rect.left, window.innerWidth - 296))});
  }, [isOpen]);

  const handleSelectBrand = () => {
    if (brandDomain && !previewError) {
      onSelectIcon('Globe', brandDomain);
      setIsOpen(false);
    }
  };

  return (
    <div className={styles.picker}>
      <button
        aria-expanded={isOpen}
        aria-label={`Icon: ${selectedImage || selectedIcon}. Change it`}
        className={styles.current}
        onClick={() => setIsOpen(!isOpen)}
        ref={buttonRef}
        title="Change the icon"
        type="button">
        {selectedImage ? (
          <img
            alt=""
            onError={e => {
              e.currentTarget.style.display = 'none';
            }}
            src={logoUrl(selectedImage)}
          />
        ) : (
          <SelectedIconComponent />
        )}
      </button>

      {mounted &&
        isOpen &&
        (createPortal(
          <div className={styles.panel} data-n-pop ref={dropdownRef} style={dropdownPosition}>
            <div className={styles.tabs} role="tablist">
              <button aria-selected={activeTab === 'icons'} onClick={() => setActiveTab('icons')} role="tab" type="button">
                Icons
              </button>
              <button aria-selected={activeTab === 'brand'} onClick={() => setActiveTab('brand')} role="tab" type="button">
                Company logo
              </button>
            </div>

            {activeTab === 'icons' ? (
              <>
                <input
                  aria-label="Search icons"
                  autoFocus
                  className={styles.input}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Search icons"
                  type="text"
                  value={searchTerm}
                />
                <div className={styles.icons}>
                  {filteredIcons.map(iconName => {
                    const IconComponent = allIcons[iconName];
                    return (
                      <button
                        aria-label={iconName.replace('Iconoir_', '')}
                        aria-pressed={selectedIcon === iconName && !selectedImage}
                        key={iconName}
                        onClick={() => {
                          onSelectIcon(iconName, null); // Clear image
                          setIsOpen(false);
                          setBrandDomain('');
                        }}
                        title={iconName.replace('Iconoir_', '')}
                        type="button">
                        <IconComponent />
                      </button>
                    );
                  })}
                  {!filteredIcons.length && <p>No icon by that name.</p>}
                </div>
              </>
            ) : (
              <div className={styles.brand}>
                <input
                  aria-label="Company website"
                  autoFocus
                  className={styles.input}
                  onChange={e => {
                    setBrandDomain(e.target.value.trim());
                    setPreviewError(false);
                  }}
                  onKeyDown={e => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    handleSelectBrand();
                  }}
                  placeholder="company.com"
                  type="text"
                  value={brandDomain}
                />
                <div className={styles.preview}>
                  {!brandDomain ? (
                    <span>Type a website address to use its logo.</span>
                  ) : previewError ? (
                    <span>No logo found for that address.</span>
                  ) : (
                    <img alt="Logo preview" onError={() => setPreviewError(true)} src={logoUrl(brandDomain)} />
                  )}
                </div>
                <button className={styles.use} disabled={!brandDomain || previewError} onClick={handleSelectBrand} type="button">
                  Use this logo
                </button>
              </div>
            )}
          </div>,
          document.body,
        ) as React.ReactNode)}
    </div>
  );
});

IconPicker.displayName = 'IconPicker';
