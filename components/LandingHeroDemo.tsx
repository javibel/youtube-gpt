'use client';

import { useEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';
import { incomingCampaign, toolCampaign } from '@/lib/tool-routes';
import { rememberTitleTopic, trackTitleTrial, warmTitleTrial } from '@/lib/public-title-client';

const titleKeys = ['demoTitleOne', 'demoTitleTwo', 'demoTitleThree'] as const;

export default function LandingHeroDemo({ lang = 'en' }: { lang?: Lang }) {
  const [topic, setTopic] = useState('');

  return (
    <div className="yv-glass yv-glass--lift mt-8 max-w-2xl mx-auto p-4 sm:p-6 [overflow-wrap:anywhere]">
      <label htmlFor="trial-topic" className="block font-display text-white mb-3">{t(lang, 'newVideoTopic')}</label>
      <input id="trial-topic" form="title-trial" type="text" autoComplete="off" minLength={3} maxLength={200} required
        data-clarity-mask="true" className="yv-input min-w-0" placeholder={t(lang, 'demoTopic')}
        value={topic} onFocus={warmTitleTrial} onChange={event => setTopic(event.target.value)} />
      <TitleTrial key={topic.trim()} topic={topic.trim()} lang={lang} source="landing" />
    </div>
  );
}

type Source = 'landing' | 'title-analyzer';
type TrialState = 'idle' | 'pending' | 'demoInvalid' | 'demoLimit' | 'demoError' | { titles: string[]; signup: string };

function signupLink(lang: Lang, source: Source) {
  const incoming = incomingCampaign(Object.fromEntries(new URLSearchParams(window.location.search)));
  const campaign = source === 'title-analyzer' ? toolCampaign(lang, source, incoming) : incoming;
  return `/signup?lang=${lang}${campaign ? '&' + campaign : ''}`;
}

// Both callers key this component by the draft. Editing it discards stale results
// and cancels any in-flight request, without replacing the input or losing focus.
export function TitleTrial({ topic, lang, source }: { topic: string; lang: Lang; source: Source }) {
  const [state, setState] = useState<TrialState>('idle');
  const valid = topic.length >= 3 && topic.length <= 200;
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (typeof state === 'object') void trackTitleTrial('title_result_shown', source);
  }, [state, source]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || active.current || state === 'demoLimit') return;
    const request = new AbortController();
    active.current = request;
    const timer = setTimeout(() => request.abort(), 50_000);
    setState('pending');
    void trackTitleTrial('title_trial_used', source);
    try {
      const response = await fetch('/api/public/titles', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, lang }), signal: request.signal, credentials: 'omit',
      });
      if (!response.ok) {
        setState(response.status === 400 ? 'demoInvalid' : response.status === 429 ? 'demoLimit' : 'demoError');
        return;
      }
      const { titles } = await response.json();
      if (!Array.isArray(titles) || titles.length !== 3 ||
          !titles.every(title => typeof title === 'string' && title.trim())) {
        setState('demoError');
        return;
      }
      setState({ titles, signup: signupLink(lang, source) });
    } catch {
      setState('demoError');
    } finally {
      clearTimeout(timer);
      active.current = null;
    }
  }

  const result = typeof state === 'object' ? state : null;
  const error = state === 'demoError' || state === 'demoLimit' ? state : null;
  return (
    <form id="title-trial" onSubmit={submit} className="min-w-0 [overflow-wrap:anywhere]">
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!valid || state === 'pending' || state === 'demoLimit'}
          className="btn-offset btn-offset-white w-full sm:w-auto max-w-full px-5 py-3 text-sm font-display">
          {t(lang, state === 'pending' ? 'generating' : source === 'landing' ? 'demoShow' : 'demoAlternatives')}
        </button>
        <span className="text-sm text-zinc-300">{t(lang, 'demoNoAccount')}</span>
      </div>
      <div aria-live="polite" aria-busy={state === 'pending'}>
        {(state === 'demoInvalid' || (topic && !valid)) && (
          <p className="mt-3 text-sm text-zinc-200">{t(lang, 'demoInvalid')}</p>
        )}
        {(result || error) && (
          <aside data-tool-result={source} className="mt-5 space-y-3">
            {error && <p className="text-sm text-zinc-300">{t(lang, error)}</p>}
            <p className="font-display font-bold text-white">
              {result ? t(lang, 'aiTitles') : `${t(lang, 'generationExamples')} · ${t(lang, 'demoTopic')}`}
            </p>
            <ol className="space-y-2" data-clarity-mask="true">
              {(result?.titles ?? titleKeys.map(key => t(lang, key))).map((title, index) => (
                <li key={index} className="yv-glass p-3 text-[15px] text-white" dir="auto">{title}</li>
              ))}
            </ol>
            {result && <>
              <p className="text-sm text-zinc-200">{t(lang, 'demoSave')}</p>
              <a className="btn-offset max-w-full px-5 py-3 text-sm font-bold" href={result.signup} onClick={() => {
                rememberTitleTopic(topic);
                void trackTitleTrial('title_signup_clicked', source);
              }}>{t(lang, 'signup')}</a>
            </>}
          </aside>
        )}
      </div>
    </form>
  );
}
