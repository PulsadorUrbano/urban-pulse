export interface ConfiguracionMetricas {
  readonly habilitado: boolean;
  readonly token: string;
}

export function configurarMetricas(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionMetricas {
  const activacion = entorno.AUDIT_METRICS_ENABLED ?? "false";
  if (!["true", "false"].includes(activacion))
    throw new Error("AUDIT_METRICS_ENABLED debe ser true o false.");
  if (activacion === "false") return { habilitado: false, token: "" };
  const token = entorno.AUDIT_METRICS_TOKEN ?? "";
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    Buffer.from(token, "base64url").length !== 32 ||
    Buffer.from(token, "base64url").toString("base64url") !== token
  ) {
    throw new Error(
      "AUDIT_METRICS_TOKEN debe contener 32 bytes aleatorios en base64url.",
    );
  }
  if (
    [
      "JWT_SECRET",
      "AUDIT_INTERNAL_TOKEN",
      "AUDIT_CURSOR_SECRET",
      "NOTIFICATIONS_INTERNAL_TOKEN",
    ].some((clave) => entorno[clave] === token)
  ) {
    throw new Error(
      "AUDIT_METRICS_TOKEN debe ser independiente de los otros secretos.",
    );
  }
  return { habilitado: true, token };
}
