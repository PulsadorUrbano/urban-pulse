import type { UrbanContextSummary } from '../types/incident';

interface UrbanContextListProps {
  context: UrbanContextSummary;
}

export function UrbanContextList({ context }: UrbanContextListProps) {
  const entries = [
    { label: 'Meteorología (AEMET)', value: context.weather },
    { label: 'Tráfico', value: context.traffic },
    { label: 'Barrio', value: context.mobility },
    { label: 'Entorno', value: context.environment },
    { label: 'Población del barrio', value: context.demography?.toLocaleString('es-ES') ?? null },
  ].filter(({ value }) => value);

  if (entries.length === 0) {
    return <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">No se guardaron datos del entorno.</p>;
  }
  return (
    <dl className="mt-2 grid gap-x-5 gap-y-2 text-xs sm:grid-cols-2">
      {entries.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="font-medium text-zinc-500 dark:text-zinc-400">{label}</dt>
          <dd className="break-words text-zinc-900 dark:text-zinc-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
