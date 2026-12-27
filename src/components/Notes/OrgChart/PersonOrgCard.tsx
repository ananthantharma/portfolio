'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small card */
import React, {useEffect, useState} from 'react';

import {Block} from '../Vendor/parts';
import {Chip} from './bits';
import styles from './bits.module.css';
import {CHARTS_CHANGED, plural} from './people';
import {type Engagement, engagementLabel} from './types';

interface Details {
  bundles: string[];
  charts: {_id: string; manager: string; name: string; reports: number}[];
  comments: string;
  engagement?: Engagement;
  lobs: string[];
  workload: string[];
}

/** Where someone is on your org charts, on their page in a People notebook. Not there while they aren't on any chart. */
export default function PersonOrgCard({sectionId}: {sectionId: string}) {
  const [details, setDetails] = useState<Details | null>(null);
  useEffect(() => {
    let isGone = false;
    const load = async () => {
      const res = await fetch(`/api/org-charts/person?sectionId=${encodeURIComponent(sectionId)}`).catch(() => null);
      const body = res?.ok ? ((await res.json().catch(() => null)) as {data?: Details} | null) : null;
      if (!isGone && body) setDetails(body.data || null);
    };
    setDetails(null);
    void load();
    window.addEventListener(CHARTS_CHANGED, load);
    return () => {
      isGone = true;
      window.removeEventListener(CHARTS_CHANGED, load);
    };
  }, [sectionId]);

  if (!details?.charts.length) return null;
  const {bundles, charts, comments, engagement, lobs, workload} = details;
  return (
    <Block title="Org chart">
      <div className={styles.about}>
        {charts.map(({_id, manager, name, reports}) => (
          <p key={_id}>
            <b>{name}</b>
            {manager && <> · reports to {manager}</>}
            {reports > 0 && <> · {plural(reports, 'report')}</>}
          </p>
        ))}
        {(!!engagement || bundles.length + lobs.length > 0) && (
          <div>
            {engagement && <Chip kind={engagement}>{engagementLabel(engagement)}</Chip>}
            {bundles.map(bundle => (
              <Chip key={`b ${bundle}`} kind="bundle">
                {bundle}
              </Chip>
            ))}
            {lobs.map(lob => (
              <Chip key={`l ${lob}`} kind="lob">
                {lob}
              </Chip>
            ))}
          </div>
        )}
        {workload.length > 0 && (
          <section>
            <h4>Workload</h4>
            <ul>
              {workload.map((point, i) => (
                <li key={i}>{point}</li>
              ))}
            </ul>
          </section>
        )}
        {comments && <p>{comments}</p>}
        <small>Change these in Org charts, under Tools.</small>
      </div>
    </Block>
  );
}
