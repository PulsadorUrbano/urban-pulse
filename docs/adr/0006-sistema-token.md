# ADR 0006: Estrategia de autenticación (JWT de acceso único)

- Estado: Aceptado. Actualizado el 2027-01-01: la entrega usa un solo JWT y el doble token queda como mejora futura.
- Fecha de registro: 2026-10-27.
- Relacionados: [ADR 0002 - Dos frontends separados](0002-two-frontend.md), [ADR 0003 - Stack del backend](0003-backend-stack.md).

## Contexto

La aplicación móvil y el panel web comparten un backend y una base de datos PostgreSQL. Hace falta un sistema de autenticación seguro que funcione en los dos.

La primera versión de este ADR eligió el doble token: uno de acceso, de corta duración, y otro de renovación (*refresh token*). La [implementación](../../backend/docs/spec/features/26-10-25-auth-ciudadania/spec.md) dejó la renovación fuera del alcance y usa un único JWT. El ADR se actualiza para recoger lo que hace el código.

## Decisión

Usar **un único JWT de acceso**, sin token de renovación:

- El backend lo firma con HS256 al iniciar sesión y comprueba la firma y la caducidad en cada petición protegida.
- `JWT_EXPIRES_IN` fija su duración. Los archivos de ejemplo usan 24 horas.
- La app lo guarda en el almacenamiento seguro del dispositivo (`expo-secure-store`). La web usa `localStorage` si se marca «recordarme» y `sessionStorage` si no.
- Al caducar, hay que volver a iniciar sesión.

## Alternativas consideradas

- **Doble token (acceso y renovación).** Permite tokens de acceso de unos 15 minutos, sesiones largas y un cierre de sesión real en el servidor. Era la elección inicial. Exige una tabla de tokens en el backend y la renovación automática en los dos clientes, por lo que se deja como mejora futura.
- **JWT único de larga duración, por ejemplo 30 días.** Evita iniciar sesión a menudo, pero quien robe el token puede usarlo hasta que caduque. Se descarta por seguridad.
- **Sesiones clásicas con cookies.** Permiten cerrar la sesión en el servidor, pero obligan a guardar su estado y encajan peor con React Native.
- **Un proveedor externo, como Supabase.** Ahorra desarrollo, pero cambia el stack y crea dependencia del proveedor.

## Consecuencias

Positivas:

- El backend no guarda sesiones ni consulta la base para validar el token.
- Hay menos piezas que mantener en el backend y en los clientes.

Negativas y riesgos:

- Cerrar sesión borra el token del cliente, pero no lo invalida: una copia robada sirve hasta que caduque.
- La duración es un equilibrio entre seguridad y comodidad: cuanto más corta, más veces hay que iniciar sesión.
- Para revocar sesiones o alargarlas sin perder seguridad habrá que implementar el doble token.
