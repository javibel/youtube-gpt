'use client';

import { useState, useEffect, useRef } from 'react';
import { CheckIcon } from '@/components/icons';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';
import { trackWebUpgrade } from '@/lib/monetization-funnel-client';

export default function ReferralCard({ lang }: { lang: Lang }) {
  const [data, setData] = useState<{ url: string; referrals: number; bonusDays: number }>();
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (location.hash === '#invite-creator') card.current?.scrollIntoView();
    fetch('/api/user/referral')
      .then(r => r.json())
      .then(data => {
        if (data.url) setData(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleCopy = async () => {
    if (!data) return;
    await navigator.clipboard.writeText(data.url);
    trackWebUpgrade('invite_clicked', 'invite');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div id="invite-creator" ref={card} className="yv-card p-6 scroll-mt-24">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <h3 className="font-display font-bold text-lg mb-1">
            {t(lang, 'inviteCreator')}
          </h3>
          <p className="font-mono-jb text-[13px] leading-relaxed" style={{ color: 'var(--yv-text-3)' }}>
            {t(lang, 'inviteDetails')}
          </p>
        </div>
        {data && <div className="px-4 py-2 rounded-lg" style={{ background: 'rgba(255,138,0,0.08)', border: '1px solid rgba(255,138,0,0.3)' }}>
          <strong className="font-display" style={{ color: '#FF8A00' }}>{t(lang, 'inviteBonusDays', { count: data.bonusDays })}</strong>
          <div className="font-mono-jb text-[13px]">{t(lang, 'inviteCount', { count: data.referrals })}</div>
        </div>}
      </div>

      {data ? <div className="mt-4 flex items-center gap-2">
        <input
          aria-label={t(lang, 'inviteLink')}
          className="flex-1 min-w-0 px-4 py-2.5 rounded-lg font-mono-jb text-[13px]"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)', color: 'var(--yv-text-2)' }}
          value={data.url}
          readOnly
          onFocus={event => event.currentTarget.select()}
        />
        <button
          onClick={() => void handleCopy().catch(() => {})}
          className="flex-shrink-0 px-4 py-2.5 rounded-lg font-mono-jb text-[13px] font-medium transition"
          style={{
            background: copied ? 'rgba(0,255,163,0.1)' : 'rgba(255,138,0,0.1)',
            border: copied ? '1px solid rgba(0,255,163,0.4)' : '1px solid rgba(255,138,0,0.4)',
            color: copied ? '#00FFA3' : '#FF8A00',
          }}
        >
          {copied ? <span className="inline-flex items-center gap-1">{t(lang, 'copied')} <CheckIcon size={12} /></span> : t(lang, 'copy')}
        </button>
      </div> : <p className="mt-4" role="status">{loading
        ? t(lang, 'inviteLoading')
        : t(lang, 'inviteError')}</p>}
    </div>
  );
}
