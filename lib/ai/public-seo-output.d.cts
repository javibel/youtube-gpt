import type { OutputSchema } from '@/contracts/ai/v1/core.cjs';
export const publicSeoSchema: OutputSchema;
export const titleTrialVersion: string;
export const publicThumbnailSchema: OutputSchema;
export function parseModelJson(text: string): unknown;
export function parsePublicSeoJson(text: string, schema: OutputSchema): { es: string; en: string; rating?: string };
