'use client';

import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';

import type {Sent} from '@/lib/notes/preload';
import {server} from '@/lib/notes/server';

export interface BadgeSettings {
  thresholds: {
    critical: number;
    urgent: number;
    upcoming: number;
    planned: number;
  };
  colors: {
    critical: string;
    urgent: string;
    upcoming: string;
    planned: string;
    longTerm: string;
  };
  animations: {
    critical: string;
    urgent: string;
  };
}

const DEFAULT_SETTINGS: BadgeSettings = {
  thresholds: {critical: 3, urgent: 7, upcoming: 14, planned: 21},
  colors: {
    critical: 'bg-rose-400',
    urgent: 'bg-orange-400',
    upcoming: 'bg-amber-400',
    planned: 'bg-violet-400',
    longTerm: 'bg-emerald-400',
  },
  animations: {critical: '1s', urgent: '3s'},
};

/** The site's yellow has no shades: dots saved as bg-yellow-500 couldn't be seen. */
const withYellow = (saved: BadgeSettings): BadgeSettings =>
  saved.colors
    ? {...saved, colors: Object.fromEntries(Object.entries(saved.colors).map(([when, colour]) => [when, colour === 'bg-yellow-500' ? 'bg-yellow' : colour])) as BadgeSettings['colors']}
    : saved;

interface BadgeSettingsContextProps {
  settings: BadgeSettings;
  /** Saves them and then shows them; says whether that worked */
  updateSettings: (newSettings: BadgeSettings) => Promise<boolean>;
  loading: boolean;
  getBadgeStyle: (minDays: number | null) => {className: string; style?: React.CSSProperties};
}

const BadgeSettingsContext = createContext<BadgeSettingsContextProps | undefined>(undefined);

export const BadgeSettingsProvider: React.FC<{
  children: React.ReactNode;
  /** The settings, when they came with the page */
  early?: Sent<BadgeSettings>;
}> = ({children, early}) => {
  const [sent] = useState(early);
  const [settings, setSettings] = useState<BadgeSettings>(sent?.here ? withYellow(sent.here) : DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(!sent?.here);

  const fetchSettings = useCallback(async () => {
    if (sent?.here) return;
    try {
      const saved = (await sent?.later) || (await server.get<BadgeSettings | undefined>('/api/user/settings'));
      if (saved) setSettings(withYellow(saved));
    } catch (error) {
      console.error('Failed to fetch badge settings:', error);
    } finally {
      setLoading(false);
    }
  }, [sent]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const updateSettings = useCallback(async (newSettings: BadgeSettings) => {
    try {
      await server.put('/api/user/settings', {badgeSettings: newSettings}, {patience: 20_000});
      setSettings(newSettings);
      return true;
    } catch (error) {
      console.error('Failed to update settings:', error);
      return false;
    }
  }, []);

  const getBadgeStyle = useCallback(
    (minDays: number | null) => {
      let className = 'bg-purple-500'; // Default
      let style: React.CSSProperties = {};

      // No Date -> use Planned or separate? Current logic used Purple default.
      // User plan: "No Date: Purple". So default matches.

      if (minDays !== null) {
        if (minDays <= settings.thresholds.critical) {
          className = `${settings.colors.critical} animate-pulse`;
          style = {animationDuration: settings.animations.critical};
        } else if (minDays <= settings.thresholds.urgent) {
          className = `${settings.colors.urgent} animate-pulse`;
          style = {animationDuration: settings.animations.urgent};
        } else if (minDays <= settings.thresholds.upcoming) {
          className = settings.colors.upcoming;
        } else if (minDays <= settings.thresholds.planned) {
          className = settings.colors.planned;
        } else {
          className = settings.colors.longTerm;
        }
      }

      return {className, style};
    },
    [settings],
  );

  // A stable value, so every badge doesn't re-render whenever the notes page does
  const value = useMemo(() => ({settings, updateSettings, loading, getBadgeStyle}), [settings, updateSettings, loading, getBadgeStyle]);
  return (
    <BadgeSettingsContext.Provider value={value}>
      {children}
    </BadgeSettingsContext.Provider>
  );
};

export const useBadgeSettings = () => {
  const context = useContext(BadgeSettingsContext);
  if (!context) {
    throw new Error('useBadgeSettings must be used within a BadgeSettingsProvider');
  }
  return context;
};
