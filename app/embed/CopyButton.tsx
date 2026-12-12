'use client';

import { useState } from 'react';
import { toolText } from '@/lib/i18n/tools';
import type { Lang } from '@/lib/language';
import { useLocale } from '@/components/LangProvider';
import { CheckIcon } from '@/components/icons';

export default function CopyButton({ snippet, lang }: { snippet: string; lang?: Lang }) {
  const locale = useLocale();
  const [copied, setCopied] = useState(false);

  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(snippet);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch { setCopied(false); }
      }}
      className="font-mono-jb text-[13px] px-3 py-1 rounded-lg transition"
      style={{
        background: copied ? 'rgba(0,255,163,0.1)' : 'rgba(255,255,255,0.05)',
        border: copied ? '1px solid rgba(0,255,163,0.3)' : '1px solid var(--yv-border)',
        color: copied ? '#00FFA3' : 'var(--yv-text-2)',
      }}
    >
      {copied ? <span className="inline-flex items-center gap-1">{toolText(lang ?? locale, 'copied')} <CheckIcon size={12} /></span> : toolText(lang ?? locale, 'copy')}
    </button>
  );
}
