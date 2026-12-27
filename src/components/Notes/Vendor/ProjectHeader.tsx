'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one header on the page */
import React from 'react';

import {timeAgo} from '../shell/time';
import styles from './page.module.css';
import {ChipMenu, InlineField, Look, PageSearch} from './parts';
import {dateInputToIso, daysUntil, formatDate, isoToDateInput, PROJECT_HEALTH, PROJECT_PHASES, PROJECT_STATUSES, ProjectHealth, VendorStatus} from './vendorApi';
import type {HeaderProps} from './VendorHeader';

const STATUS_LOOKS: Partial<Record<VendorStatus, Look>> = {Active: 'good', 'On hold': 'warn', Planning: 'info'};
const HEALTH_LOOKS: Record<ProjectHealth, Look> = {'At Risk': 'warn', Complete: 'plain', Critical: 'bad', 'On Track': 'good'};

/** "in 26 days", "3 days past target". */
export function targetLabel(targetDate?: string | null) {
  const days = daysUntil(targetDate);
  if (days === null) return '';
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} past target`;
  if (days === 0) return 'due today';
  if (days < 45) return `in ${days} day${days === 1 ? '' : 's'}`;
  return `in ${Math.round(days / 30)} months`;
}

/** What a project is and how it is going: state, health, phase, dates, owner, what it is about right now. */
export default function ProjectHeader({lastUpdated, name, onEnter, onQuery, onSave, profile, query}: HeaderProps) {
  const health = profile.health || 'On Track';
  return (
    <header className={styles.head}>
      <div className={styles.who}>
        <div className={styles.names}>
          <h1>{name}</h1>
          <ChipMenu label="Project status" look={STATUS_LOOKS[profile.status]} onChange={status => onSave({status})} options={PROJECT_STATUSES} value={profile.status as (typeof PROJECT_STATUSES)[number]} />
          <ChipMenu hasDot label="Project health" look={HEALTH_LOOKS[health]} onChange={next => onSave({health: next})} options={PROJECT_HEALTH} value={health} />
          <ChipMenu empty="Set phase" label="Project phase" onChange={phase => onSave({phase})} options={[...(profile.phase ? [{id: '', label: 'No phase'}] : []), ...PROJECT_PHASES]} value={profile.phase || ''} />
        </div>
        <div className={styles.about}>
          <InlineField label="Project description" maxLength={400} onSave={summary => onSave({summary})} placeholder="Add a short description of the project" value={profile.summary || ''} />
        </div>
        <div className={styles.facts}>
          <span className={styles.fact}>
            Start
            <b>
              <InlineField display={formatDate(profile.startDate)} label="Start date" onSave={v => onSave({startDate: dateInputToIso(v)})} placeholder="Add" type="date" value={isoToDateInput(profile.startDate)} />
            </b>
          </span>
          <span className={styles.fact}>
            Target
            <b>
              <InlineField
                display={
                  <>
                    {formatDate(profile.targetDate)} <small>{targetLabel(profile.targetDate)}</small>
                  </>
                }
                label="Target completion date"
                onSave={v => onSave({targetDate: dateInputToIso(v)})}
                placeholder="Add"
                type="date"
                value={isoToDateInput(profile.targetDate)}
              />
            </b>
          </span>
          <span className={styles.fact}>
            Owner
            <b>
              <InlineField label="Project owner" maxLength={80} onSave={owner => onSave({owner})} placeholder="Add" value={profile.owner || ''} />
            </b>
          </span>
          {lastUpdated && <span className={`${styles.fact} ${styles.wide}`}>Updated {timeAgo(lastUpdated)}</span>}
        </div>
        <div className={styles.focus}>
          <b>Current focus</b>
          <InlineField label="Current focus" maxLength={240} onSave={currentFocus => onSave({currentFocus})} placeholder="What is happening on this project right now?" value={profile.currentFocus || ''} />
        </div>
      </div>
      <PageSearch hint="Notes, tasks, decisions, documents and more" label="Search this project" onEnter={onEnter} onQuery={onQuery} query={query} />
    </header>
  );
}
