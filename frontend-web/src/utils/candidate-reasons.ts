import type { CandidateReasons } from '../types/incident-group';

function describeTime(hours: number): string {
  if (hours < 1) return 'Menos de 1 hora de diferencia';
  const rounded = Math.round(hours);
  if (rounded < 48) return `${rounded} ${rounded === 1 ? 'hora' : 'horas'} de diferencia`;
  return `${Math.round(hours / 24)} días de diferencia`;
}

// Explica en lenguaje corriente por qué se sugiere la pareja. Omite las señales sin datos.
export function describeReasons(reasons: CandidateReasons): string[] {
  const { sameUrbanAsset, sameCategory, distanceMeters, hoursApart, textSimilarity } = reasons;
  return [
    ...(sameUrbanAsset ? ['Mismo elemento urbano'] : []),
    `A ${Math.round(distanceMeters)} m`,
    describeTime(hoursApart),
    ...(sameCategory === null ? [] : [sameCategory ? 'Misma categoría' : 'Categoría distinta']),
    `Texto parecido al ${Math.round(textSimilarity * 100)} %`,
  ];
}
