import { cookies, headers } from 'next/headers';
import { LANG_COOKIE, LANG_HEADER, isLang, legacyLang, requestLanguage } from '@/lib/language';
export type { Lang } from '@/lib/language';

export async function getServerLang() {
  const requestHeaders = await headers();
  const rendered = requestHeaders.get(LANG_HEADER);
  if (isLang(rendered)) return rendered;
  return requestLanguage(requestHeaders, (await cookies()).get(LANG_COOKIE)?.value);
}

export async function getLegacyServerLang() {
  return legacyLang(await getServerLang());
}