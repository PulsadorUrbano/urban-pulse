# 2026-12-04 — Especificación: rediseñar la interfaz de frontend-mobile

- Desarrollador responsable: Sofía Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.5 (`claude-opus-5-5`).

- Rama: `feature/redisenar-interfaz-mobile` (creada desde `fix/mapa-superpuestas-y-categoria`, PR #287).
- Última actualización: 2026-12-04.
- Estado: fase 1 implementada, pendiente de la prueba en iPhone; fases 2–6 pendientes.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: petición de la usuaria del 2026-12-04 (rediseño por fases, con aprobación entre fases).

## Objetivo y decisiones vigentes

La interfaz era sosa (blanco y negro puros, botones grises) y mezclaba tres formas de dar estilo (`className`, `style={{…}}` en 24 archivos y `StyleSheet` en 4). El objetivo es un estilo limpio y moderno: fondo claro, tarjetas con sombra suave, esquinas redondeadas y un color de marca para las acciones, con un modo oscuro equivalente.

- Alcance confirmado: solo aspecto visual, por fases: 1 tema y componentes base · 2 acceso · 3 inicio y Mis incidencias · 4 crear incidencia · 5 detalle y seguimiento · 6 mapa.
- Decisiones confirmadas:
  - Se mantienen la fuente serif y la animación typewriter de «Bienvenido, ciudadano» (`TypewriterText`).
  - Se mantienen los colores por estado de incidencia (`IncidentStatusColors`) y por fortaleza de contraseña.
  - Sin cambios de funcionamiento ni dependencias nuevas, salvo `@react-native-masked-view/masked-view`, aprobada por la usuaria el 2026-12-05 para el brillo del título del login.
  - Estilos con la convención de NativeWind (ver abajo).
  - Color de marca: verde azulado (`#0F766E` en claro, `#2DD4BF` en oscuro), que no choca con ningún color de estado.
- Suposiciones por validar: que NativeWind aplique en el iPhone el bloque `@media (prefers-color-scheme: dark)` de las variables. Si no lo hace, la alternativa documentada es `vars()` según `useColorScheme()` en el layout raíz.
- Fuera de alcance: lógica, servicios, hooks, datos mock y backend.

## Convención de estilos (NativeWind v4)

1. **Paleta única** en `src/constants/palette.js`, con un objeto `light` y otro `dark`.
2. **Variables CSS**: un plugin `addBase` de `tailwind.config.js` define `--color-<token>` (canales «R G B») en `:root` y las sobrescribe en `@media (prefers-color-scheme: dark)`.
3. **Colores semánticos de Tailwind**: cada token es `rgb(var(--color-<token>) / <alpha-value>)`, así que admite opacidad (`bg-brand/10`).
4. **En los componentes, solo clases semánticas**. El modo oscuro lo resuelven las variables, así que **no se usan variantes `dark:`** ni colores de Tailwind sueltos (`bg-white`, `text-gray-500`…).

| Clase | Uso |
| --- | --- |
| `bg-background` | fondo de pantalla |
| `bg-surface` | tarjetas, hojas |
| `bg-element` | campos, chips, botones secundarios |
| `bg-selected` | elemento seleccionado |
| `border-border` | bordes finos |
| `text-foreground` | texto principal |
| `text-muted` | texto secundario |
| `bg-brand` / `text-brand` | acciones principales, elementos activos |
| `text-brand-foreground` | texto sobre `bg-brand` |
| `text-danger` | errores |
| `rounded-card` (20px) / `rounded-control` (14px) | esquinas de tarjetas / botones y campos |

5. **`style` y `StyleSheet` solo para lo que NativeWind no cubre**: valores dinámicos (color de estado, insets de safe area, medidas calculadas) y fuentes por plataforma (`Fonts.serif`).
6. **`Colors` (`src/constants/theme.ts`) solo para props que no admiten `className`**: `NativeTabs`, `ActivityIndicator`, color de iconos, marcadores del mapa. Se construye desde la misma paleta.
7. **Componentes base para reutilizar**: `ThemedView` (`type` = fondo), `ThemedText` (`type` = tipografía, `themeColor` = color), `Card`, `PrimaryButton` (`variant="primary" | "secondary"`).

## Contexto verificado

- NativeWind 4.2.7, Tailwind 3.4, React Native 0.88, Expo SDK 58.
- `react-native-css-interop` admite `prefers-color-scheme` en los selectores (`normalize-selectors.js`).
- La compilación de Tailwind genera las variables de `:root`, el bloque oscuro y las clases (`bg-surface` → `rgb(var(--color-surface) / …)`).
- En Jest, NativeWind no resuelve las clases: el `className` llega tal cual al componente nativo, así que los tests comprueban las clases, no los colores.

## Contrato de datos (backend real + mock)

No aplica: el rediseño es solo visual y no consume ni simula ningún endpoint nuevo.

## Contrato de UI y navegación

- Fase 1: componentes base (`themed-text`, `themed-view`, `card` (nuevo), `primary-button`, `fallback-notice-card`, `route-error-fallback`, `incident-status-badge`, `app-tabs`). Sin cambios de rutas.
- Fases 2–6: las pantallas de cada fase y sus componentes, migrando `style={{…}}` y `useTheme()` a clases semánticas.

## Criterios de aceptación

1. Las pantallas usan el fondo, el texto y el color de marca nuevos, en modo claro y oscuro.
2. Los componentes de cada fase usan clases semánticas, sin `dark:` ni colores sueltos, y `style` solo para los casos permitidos.
3. Los colores de `Colors` y los de las clases salen de la misma paleta (test de sincronización).
4. No cambia el comportamiento: los tests existentes siguen pasando (salvo los que comprobaban colores, que se adaptan a las clases).
5. Se mantienen la fuente y la animación typewriter del saludo.

## Estrategia de verificación

`pnpm test`, `pnpm tsc --noEmit` y `pnpm expo lint` en cada fase, más la prueba de la usuaria en iPhone (modo claro y oscuro) antes de pasar a la fase siguiente.

Los resultados reales se registran en [el plan](./plan.md#confirmación-de-implementación).
