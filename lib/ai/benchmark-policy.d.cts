export type ModelSelection = { providerId: string; model: string };
export type BenchmarkAdmission = ModelSelection & { revision: string; remainingMicros: number };
export declare const benchmarkService: string;
export declare const benchmarkCapMicros: number;
export declare const benchmarkTasks: readonly ['public.seo-tip', 'public.thumbnail-review', 'youtube.thumbnail-review'];
export type BenchmarkTask = (typeof benchmarkTasks)[number];
export declare function candidatesFor(task: string): ModelSelection[];
export declare function sameModel(left: ModelSelection | undefined | null, right: ModelSelection | undefined | null): boolean;
export declare function judgeFor(task: BenchmarkTask, evaluated: ModelSelection, baseline?: ModelSelection): ModelSelection | undefined;
