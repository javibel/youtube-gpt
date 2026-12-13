'use client';

import ToolNextStep from '@/components/ToolNextStep';
import { useEffect, useState } from 'react';
import { toolText } from '@/lib/i18n/tools';
import type { Lang } from '@/lib/language';

export default function LocalThumbnailPreview({ lang }: { lang: Lang }) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [compact, setCompact] = useState(true);

  useEffect(() => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return (
    <div className="yv-card space-y-4 p-5">
      <label className="block space-y-2 text-sm">
        <span className="block">{toolText(lang, 'chooseImage')}</span>
        <input type="file" accept="image/*" className="w-full"
          onChange={event => {
            setUrl('');
            const selected = event.target.files?.[0];
            setFile(selected?.type.startsWith('image/') ? selected : null);
          }} />
      </label>
      {url && <>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="yv-chip px-3 py-2 text-sm" aria-pressed={compact}
            onClick={() => setCompact(true)}>{toolText(lang, 'compact')}</button>
          <button type="button" className="yv-chip px-3 py-2 text-sm" aria-pressed={!compact}
            onClick={() => setCompact(false)}>{toolText(lang, 'large')}</button>
        </div>
        <img src={url} alt={file?.name ?? ''} width={480} height={270}
          className={`aspect-video rounded-lg object-cover ${compact ? 'w-40' : 'w-full max-w-[30rem]'}`} />
        <ToolNextStep lang={lang} slug="thumbnail-preview" />
      </>}
    </div>
  );
}
