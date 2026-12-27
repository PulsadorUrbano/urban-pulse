# 2026-12-27 — Plan de implementación: avisos push en la app

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `feature/326-push-app-movil`, creada desde `dev` en `0c5ead17`.
- Estado: código y compilación terminados; prueba en Android pendiente.

## Tareas

- [x] Revisar e instalar `expo-notifications` 58.1.12. `expo-constants` pasa a 58.0.16 para no duplicar un módulo nativo.
- [x] Configurar el identificador de Android y el plugin en `app.json`.
- [x] Registrar y eliminar el móvil según la sesión. Criterios 1, 2, 3 y 4.
- [x] Abrir la incidencia al tocar el aviso. Criterio 5.
- [x] Dejar el resto de entornos sin cambios. Criterio 6.
- [x] Añadir pruebas unitarias.
- [x] Crear el proyecto `@soviji13/urbanpulse` en Expo y añadir su identificador a `app.json`.
- [x] Registrar la app de Android en Firebase y subir la clave privada a Expo, nunca al repositorio.
- [x] Preparar la compilación de desarrollo (`expo-dev-client`, `eas.json` y `google-services.json`).
- [x] Compilar la app en Expo.
- [ ] Probar en un móvil Android: permiso, registro, aviso real, toque y cierre de sesión.

## Comprobaciones

| Comprobación | Resultado real |
| --- | --- |
| `pnpm test --ci` | 107 suites y 1404 pruebas correctas |
| `pnpm tsc --noEmit` y `pnpm expo lint` | Correctos, sin avisos |
| Empaquetado para Android con `expo export` | Correcto |
| `expo prebuild` para Android, en una copia temporal | Correcto: identificador, Firebase, canal y permiso |
| `eas build:inspect` | No se suben `.env` ni claves privadas |
| `expo-doctor` | Sin duplicados; avisa de parches pendientes de otras librerías, anteriores a este cambio |

La compilación de desarrollo en Expo terminó correctamente el 2026-12-27.

Pendiente: no se ha probado en un móvil.

## Decisiones

- Se guarda si ya se pidió el permiso, porque Android 13 o superior responde «denegado» también cuando nunca se ha preguntado.
- Las altas y bajas se ejecutan en orden, para que una baja lenta no borre el alta siguiente.
- La librería se carga solo donde se usa: importarla en Expo Go ya muestra avisos de error.
- `google-services.json` se versiona: solo contiene identificadores públicos, según la [guía de Expo](https://docs.expo.dev/push-notifications/fcm-credentials/). La clave privada está solo en Expo.
- `pnpm start` usa `--go`: con `expo-dev-client` instalado, Expo dejaría de abrir Expo Go por defecto.
- No se actualizan las demás librerías de Expo: queda fuera de esta tarea.
