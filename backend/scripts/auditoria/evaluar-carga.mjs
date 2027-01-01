export const RUTAS_CARGA = [
  'global',
  'filtrado',
  'cursor',
  'detalle',
  'indicadores',
];

/** No elimina fallos del denominador ni acredita un ensayo de humo. */
export function evaluarCarga({
  humo,
  programadas,
  muestras,
  rutas,
  pendientes,
  integridad,
  recursosEstables,
  lecturasCompletas,
}) {
  const confirmadas = muestras.filter((m) => m.confirmada);
  const visibles = confirmadas.filter((m) =>
    Number.isFinite(m.disponibilidadMs),
  );
  const antesDe5s = visibles.filter((m) => m.disponibilidadMs < 5000).length;
  const errores = muestras.filter(
    (m) => m.error || m.descartada || m.erroresSondeo > 0,
  ).length;
  const produccionCompleta =
    muestras.length === programadas &&
    confirmadas.length === programadas &&
    confirmadas.every((m) => m.confirmadaEnVentana) &&
    errores === 0;
  const disponibilidad =
    confirmadas.length > 0 &&
    antesDe5s / confirmadas.length >= 0.95 &&
    visibles.length === confirmadas.length;
  const consultas = RUTAS_CARGA.every((nombre) => {
    const r = rutas[nombre];
    return (
      r &&
      Number.isFinite(r.p95) &&
      r.p95 < 500 &&
      r.peticiones > 0 &&
      r.errores === 0
    );
  });
  const valido =
    produccionCompleta &&
    lecturasCompletas &&
    recursosEstables &&
    integridad &&
    pendientes === 0;
  const lecturasValidas = RUTAS_CARGA.every(
    (nombre) => rutas[nombre]?.peticiones > 0 && rutas[nombre].errores === 0,
  );
  return {
    dictamen: humo
      ? valido && lecturasValidas && visibles.length === confirmadas.length
        ? 'HUMO_NO_ACREDITA'
        : 'INCOMPLETO'
      : valido
        ? disponibilidad && consultas
          ? 'CUMPLIDO'
          : 'INCUMPLIDO'
        : 'INCOMPLETO',
    programadas,
    confirmadas: confirmadas.length,
    visibles: visibles.length,
    antesDe5s,
    proporcionAntesDe5s: confirmadas.length
      ? antesDe5s / confirmadas.length
      : null,
    errores,
    produccionCompleta,
    disponibilidad,
    consultas,
    lecturasCompletas,
    recursosEstables,
    integridad,
    pendientes,
  };
}
