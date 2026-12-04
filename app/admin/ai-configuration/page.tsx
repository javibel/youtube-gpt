import Link from 'next/link';
import { connection } from 'next/server';
import DashboardShell from '@/components/DashboardShell';
import { requireAdmin } from '@/lib/auth-guards';
import ConfigurationPanel from './configuration-panel';
import ProfitabilityPanel from './profitability-panel';
import { benchmarkTasks, candidatesFor } from '@/lib/ai/benchmark-policy.cjs';
import { readProposal } from '@/lib/ai/profitability-recommendation';

export default async function ConfigurationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Resolve this request's permissions; never cache the build-time denial.
  await connection();
  const gate = await requireAdmin();
  if (!gate.ok) return <p className="p-8">Necesitas acceso de administración para abrir esta página.</p>;
  return <DashboardShell><div className="mx-auto max-w-5xl p-6 space-y-6">
    <Link href="/admin" className="text-sm underline">Volver a administración</Link>
    <header><h1 className="text-2xl font-bold">Perfiles de inteligencia artificial</h1>
      <p className="mt-2" style={{ color: 'var(--text-dim)' }}>Revisa qué proveedor y modelo utiliza cada tarea antes de cambiar el perfil activo.</p></header>
    <ConfigurationPanel proposal={readProposal(await searchParams)} />
    {process.env.AI_PROFITABILITY_MANUAL_ENABLED === 'true' &&
      <ProfitabilityPanel tasks={benchmarkTasks.map(task => ({ task, models: candidatesFor(task) }))} />}
  </div></DashboardShell>;
}
