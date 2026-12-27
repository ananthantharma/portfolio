'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one header on the page */
import {Globe} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {logoUrl} from '@/lib/logoUrl';

import {notify} from '../shell/feedback';
import {timeAgo} from '../shell/time';
import styles from './page.module.css';
import {ChipMenu, InlineField, Look, PageSearch} from './parts';
import {hostOf, initials, normalizeUrl, VENDOR_STATUSES, VendorPatch, VendorProfile, VendorStatus} from './vendorApi';

function Logo({domain, name}: {domain: string; name: string}) {
  const [hasFailed, setHasFailed] = useState(false);
  useEffect(() => setHasFailed(false), [domain]);
  return (
    <div aria-hidden="true" className={styles.logo}>
      {domain && !hasFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" onError={() => setHasFailed(true)} src={logoUrl(domain)} />
      ) : (
        initials(name)
      )}
    </div>
  );
}

const LOOKS: Partial<Record<VendorStatus, Look>> = {Active: 'good', Onboarding: 'info', 'Under review': 'warn'};

export interface HeaderProps {
  image?: string | null;
  lastUpdated?: string | null;
  name: string;
  onEnter: () => void;
  onQuery: (q: string) => void;
  /** Saves it, and says so when that doesn't work */
  onSave: (patch: VendorPatch) => void;
  profile: VendorProfile;
  query: string;
}

/** What a vendor is: name, state, description, website. */
export default function VendorHeader({image, lastUpdated, name, onEnter, onQuery, onSave, profile, query}: HeaderProps) {
  const {website} = profile;
  return (
    <header className={styles.head}>
      <Logo domain={website ? hostOf(website) : image || ''} name={name} />
      <div className={styles.who}>
        <div className={styles.names}>
          <h1>{name}</h1>
          <ChipMenu label="Vendor status" look={LOOKS[profile.status]} onChange={status => onSave({status})} options={VENDOR_STATUSES} value={profile.status as (typeof VENDOR_STATUSES)[number]} />
        </div>
        <div className={styles.about}>
          <InlineField label="Vendor description" maxLength={400} onSave={summary => onSave({summary})} placeholder="Add a short description, like what they provide and since when" value={profile.summary || ''} />
        </div>
        <div className={styles.facts}>
          <span className={styles.fact}>
            <Globe />
            <InlineField
              display={hostOf(website)}
              href={website}
              label="Vendor website"
              maxLength={300}
              onSave={typed => {
                const url = typed ? normalizeUrl(typed) : '';
                if (url === null) notify('That isn’t a web address. It looks like example.com.', {tone: 'error'});
                else onSave({website: url});
              }}
              placeholder="Add website"
              value={website || ''}
            />
          </span>
          {lastUpdated && <span className={`${styles.fact} ${styles.wide}`}>Updated {timeAgo(lastUpdated)}</span>}
        </div>
      </div>
      <PageSearch hint="Notes, tasks, documents, contacts and more" label="Search this vendor" onEnter={onEnter} onQuery={onQuery} query={query} />
    </header>
  );
}
