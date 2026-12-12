import type { ToolSlug } from '@/lib/tool-routes';

export type ToolCopy = {
  title: string;
  description: string;
  guide: string;
  faq: readonly (readonly [question: string, answer: string])[];
};

export type ToolDictionary = {
  pages: Record<ToolSlug, ToolCopy>;
  ui: Record<string, string>;
};
