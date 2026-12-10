import { getLegacyServerLang } from '@/lib/server-lang';
import { getArticleStaticParams, getArticleMetadata, renderArticle } from './article-view';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getArticleStaticParams('en');
}

export async function generateMetadata(props: Props) {
  return getArticleMetadata({ ...props, lang: await getLegacyServerLang() });
}

export default async function ArticlePage(props: Props) {
  return renderArticle({ ...props, lang: await getLegacyServerLang() });
}
