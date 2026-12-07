import type { BenchmarkReport } from './profitability-benchmark';
import type { Recommendation } from './profitability-recommendation';

export const profitabilityContractHeader = 'X-YTubViral-Profitability-Contract';
export const profitabilityContractVersion = '2';
export const profitabilityReloadMessage = 'La versión del panel y la del banco son incompatibles. Recarga la página.';

export type ProfitabilityResponse = {
  contractVersion: typeof profitabilityContractVersion;
  benchmark: BenchmarkReport;
  recommendation: Recommendation;
  fresh: boolean;
  proposal: string | null;
  email: 'sent' | 'error';
  emailReason: string | null;
};

export function readProfitabilityResponse(value: unknown): ProfitabilityResponse {
  const result = value as Partial<ProfitabilityResponse> | null;
  if (result?.contractVersion !== profitabilityContractVersion || !result.benchmark ||
      !result.recommendation?.current || !Array.isArray(result.recommendation.comparisons) ||
      typeof result.fresh !== 'boolean' || (result.proposal !== null && typeof result.proposal !== 'string') ||
      !((result.email === 'sent' && result.emailReason === null) ||
        (result.email === 'error' && typeof result.emailReason === 'string' && result.emailReason.length > 0))) {
    throw Error(profitabilityReloadMessage + ' Comprueba el resultado de esta ejecución antes de volver a lanzarla.');
  }
  return result as ProfitabilityResponse;
}
