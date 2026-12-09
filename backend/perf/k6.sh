#!/usr/bin/env bash

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$BACKEND_DIR/.env"
OUTPUT_ROOT="$SCRIPT_DIR/resultados"
WORK_DIR=""

limpiar_temporales() {
  if [[ -n "$WORK_DIR" && -d "$WORK_DIR" ]]; then
    rm -rf -- "$WORK_DIR"
  fi
}
trap limpiar_temporales EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if ! command -v k6 >/dev/null 2>&1; then
  printf 'Error: no se encuentra k6 en PATH. Instálalo antes de continuar.\n' >&2
  exit 1
fi

leer_env() {
  local nombre="$1" linea clave valor
  [[ -f "$ENV_FILE" ]] || return 0

  while IFS= read -r linea || [[ -n "$linea" ]]; do
    linea="${linea#"${linea%%[![:space:]]*}"}"
    [[ -z "$linea" || "$linea" == \#* ]] && continue
    [[ "$linea" == export\ * ]] && linea="${linea#export }"
    [[ "$linea" == *=* ]] || continue

    clave="${linea%%=*}"
    clave="${clave%"${clave##*[![:space:]]}"}"
    [[ "$clave" == "$nombre" ]] || continue

    valor="${linea#*=}"
    valor="${valor#"${valor%%[![:space:]]*}"}"
    valor="${valor%"${valor##*[![:space:]]}"}"
    if [[ ${#valor} -ge 2 ]]; then
      if [[ "${valor:0:1}" == '"' && "${valor: -1}" == '"' ]] ||
        [[ "${valor:0:1}" == "'" && "${valor: -1}" == "'" ]]; then
        valor="${valor:1:${#valor}-2}"
      fi
    fi
    printf '%s' "$valor"
    return 0
  done < "$ENV_FILE"
}

valor_configurado() {
  local nombre="$1" valor
  valor="${!nombre:-}"
  [[ -n "$valor" ]] || valor="$(leer_env "$nombre")"
  [[ -n "$valor" ]]
}

recortar() {
  local valor="$1"
  valor="${valor#"${valor%%[![:space:]]*}"}"
  valor="${valor%"${valor##*[![:space:]]}"}"
  printf '%s' "$valor"
}

preguntar() {
  local texto="$1" defecto="$2" respuesta
  read -r -p "$texto [$defecto]: " respuesta
  printf '%s' "${respuesta:-$defecto}"
}

pedir_secreto() {
  local texto="$1" respuesta
  read -r -s -p "$texto: " respuesta
  printf '\n' >&2
  printf '%s' "$respuesta"
}

confirmar() {
  local texto="$1" respuesta
  read -r -p "$texto [s/N]: " respuesta
  [[ "$respuesta" =~ ^([sS]|[sS][iI]|[yY]|[yY][eE][sS])$ ]]
}

contiene() {
  local buscado="$1" elemento
  shift
  for elemento in "$@"; do
    [[ "$elemento" == "$buscado" ]] && return 0
  done
  return 1
}

pedir_entero() {
  local texto="$1" defecto="$2" minimo="$3" maximo="${4:-}" respuesta
  while true; do
    respuesta="$(preguntar "$texto" "$defecto")"
    if [[ "$respuesta" =~ ^[0-9]+$ ]] && (( 10#$respuesta >= minimo )); then
      if [[ -z "$maximo" ]] || (( 10#$respuesta <= maximo )); then
        printf '%d' "$((10#$respuesta))"
        return 0
      fi
    fi
    if [[ -n "$maximo" ]]; then
      printf 'Introduce un entero entre %s y %s.\n' "$minimo" "$maximo" >&2
    else
      printf 'Introduce un entero igual o mayor que %s.\n' "$minimo" >&2
    fi
  done
}

pedir_decimal() {
  local texto="$1" defecto="$2" minimo="$3" maximo="$4" respuesta
  while true; do
    respuesta="$(preguntar "$texto" "$defecto")"
    if [[ "$respuesta" =~ ^[0-9]+([.][0-9]+)?$ ]] &&
      awk -v valor="$respuesta" -v minimo="$minimo" -v maximo="$maximo" \
        'BEGIN { exit !(valor >= minimo && valor <= maximo) }'; then
      printf '%s' "$respuesta"
      return 0
    fi
    printf 'Introduce un número entre %s y %s.\n' "$minimo" "$maximo" >&2
  done
}

uuid_valido() {
  [[ "$1" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ ]]
}

PUERTO="${PORT:-$(leer_env PORT)}"
PUERTO="${PUERTO:-3000}"
BASE_URL="${BASE_URL:-$(leer_env BASE_URL)}"
BASE_URL="${BASE_URL:-http://localhost:$PUERTO}"
BASE_URL="${BASE_URL%/}"

printf '\nPruebas k6 de Urban Pulse\n'
printf 'Swagger local: http://localhost:%s (si el backend está en local)\n\n' "$PUERTO"
printf '  1) Línea base: endpoints GET seleccionables\n'
printf '  2) Estrés: carga mixta configurable (puede crear incidencias)\n'
printf '  3) Escalabilidad: listado con dataset preparado\n'
printf '  4) Comprobación puntual de una ruta HTTP (una petición)\n'
pruebas_solicitadas="$(preguntar 'Pruebas a ejecutar (números separados por coma o all)' '1')"
pruebas_solicitadas="$(recortar "$pruebas_solicitadas")"

pruebas=()
modo_stress_defecto=mixed
if [[ "$pruebas_solicitadas" == all ]]; then
  pruebas=(baseline stress scale)
  modo_stress_defecto=map
else
  IFS=',' read -r -a opciones <<< "$pruebas_solicitadas"
  for opcion in "${opciones[@]}"; do
    opcion="$(recortar "$opcion")"
    case "$opcion" in
      1) prueba=baseline ;;
      2) prueba=stress ;;
      3) prueba=scale ;;
      4) prueba=route ;;
      *) printf 'Opción no válida: %s\n' "$opcion" >&2; exit 1 ;;
    esac
    if contiene "$prueba" "${pruebas[@]}"; then
      printf 'Prueba repetida: %s\n' "$prueba" >&2
      exit 1
    fi
    pruebas+=("$prueba")
  done
fi
if (( ${#pruebas[@]} == 0 )); then
  printf 'Selecciona al menos una prueba.\n' >&2
  exit 1
fi
if [[ "$pruebas_solicitadas" == all ]]; then
  unset MODE
  printf 'La opción all usa MODE=map en stress para evitar escrituras y compartir JWT administrativo con scale.\n'
fi

ejecutar_baseline=false
ejecutar_stress=false
ejecutar_scale=false
ejecutar_route=false
contiene baseline "${pruebas[@]}" && ejecutar_baseline=true
contiene stress "${pruebas[@]}" && ejecutar_stress=true
contiene scale "${pruebas[@]}" && ejecutar_scale=true
contiene route "${pruebas[@]}" && ejecutar_route=true

if [[ "$ejecutar_route" == true ]] && (( ${#pruebas[@]} != 1 )); then
  printf 'Ejecuta la comprobación puntual de ruta por separado para no mezclar sus precondiciones y efectos con otra carga.\n' >&2
  exit 1
fi

BASE_URL="$(preguntar 'URL base del backend' "$BASE_URL")"
BASE_URL="${BASE_URL%/}"
if [[ ! "$BASE_URL" =~ ^https?://[^[:space:]]+$ ]]; then
  printf 'Error: BASE_URL debe comenzar por http:// o https:// y no contener espacios.\n' >&2
  exit 1
fi

ids_disponibles=(health categories incidents assignment_options auth_me)
INCIDENT_ID="${INCIDENT_ID:-}"
if [[ "$ejecutar_baseline" == true && -z "$INCIDENT_ID" ]]; then
  INCIDENT_ID="$(preguntar 'ID UUID de incidencia (opcional; habilita detalle e historial)' '')"
fi
INCIDENT_ID="$(recortar "$INCIDENT_ID")"
if [[ -n "$INCIDENT_ID" ]]; then
  if ! uuid_valido "$INCIDENT_ID"; then
    printf 'Error: INCIDENT_ID no parece un UUID válido.\n' >&2
    exit 1
  fi
  ids_disponibles+=(incident_detail incident_assignments)
fi

ROUTE="${ROUTE:-}"
if [[ "$ejecutar_route" == true ]]; then
  routes_disponibles=(
    health categories incidents assignment_options incident_map auth_me
    incident_detail incident_assignments auth_login auth_register
    incident_create incident_images incident_status incident_priority
    incident_assignment
  )
  printf '\nRutas disponibles: %s\n' "${routes_disponibles[*]}"
  ROUTE="$(preguntar 'Ruta a comprobar (una petición)' "${ROUTE:-health}")"
  if ! contiene "$ROUTE" "${routes_disponibles[@]}"; then
    printf 'Ruta desconocida: %s\n' "$ROUTE" >&2
    exit 1
  fi
  if [[ "$ROUTE" == incident_detail || "$ROUTE" == incident_assignments ||
    "$ROUTE" == incident_images || "$ROUTE" == incident_status ||
    "$ROUTE" == incident_priority || "$ROUTE" == incident_assignment ]]; then
    if [[ -z "$INCIDENT_ID" ]]; then
      INCIDENT_ID="$(preguntar 'UUID de la incidencia existente' '')"
      INCIDENT_ID="$(recortar "$INCIDENT_ID")"
    fi
    if ! uuid_valido "$INCIDENT_ID"; then
      printf 'Esta ruta necesita un INCIDENT_ID UUID válido.\n' >&2
      exit 1
    fi
  fi
fi

endpoint_baseline=()
if [[ "$ejecutar_baseline" == true ]]; then
  printf '\nEndpoints de línea base: %s\n' "${ids_disponibles[*]}"
  seleccion="$(preguntar 'Endpoints separados por comas, o all' 'all')"
  seleccion="$(recortar "$seleccion")"
  if [[ "$seleccion" == all || -z "$seleccion" ]]; then
    endpoint_baseline=("${ids_disponibles[@]}")
  else
    IFS=',' read -r -a solicitados <<< "$seleccion"
    for id in "${solicitados[@]}"; do
      id="$(recortar "$id")"
      if ! contiene "$id" "${ids_disponibles[@]}"; then
        printf 'Endpoint desconocido o no disponible: %s\n' "$id" >&2
        exit 1
      fi
      if contiene "$id" "${endpoint_baseline[@]}"; then
        printf 'Endpoint repetido: %s\n' "$id" >&2
        exit 1
      fi
      endpoint_baseline+=("$id")
    done
  fi
fi

CIVIC_ID="${CIVIC_ID:-}"
if { [[ "$ejecutar_baseline" == true ]] && contiene incidents "${endpoint_baseline[@]}"; } ||
  [[ "$ejecutar_route" == true && "$ROUTE" == incidents ]]; then
  CIVIC_ID="$(preguntar 'CIVIC_ID propio (necesario para token ciudadano; opcional para admin)' "$CIVIC_ID")"
  CIVIC_ID="$(recortar "$CIVIC_ID")"
  if [[ -n "$CIVIC_ID" ]] && ! uuid_valido "$CIVIC_ID"; then
    printf 'Error: CIVIC_ID no parece un UUID válido.\n' >&2
    exit 1
  fi
fi

LOGIN_USERNAME="${LOGIN_USERNAME:-}"
LOGIN_PASSWORD="${LOGIN_PASSWORD:-}"
REGISTER_USERNAME_PREFIX="${REGISTER_USERNAME_PREFIX:-k6}"
REGISTER_EMAIL_DOMAIN="${REGISTER_EMAIL_DOMAIN:-example.com}"
REGISTER_PASSWORD="${REGISTER_PASSWORD:-}"
REGISTER_PHONE="${REGISTER_PHONE:-}"
PHOTO_PATH="${PHOTO_PATH:-}"
PHOTO_MIME="${PHOTO_MIME:-}"
PHOTO_FILENAME="${PHOTO_FILENAME:-}"
STATUS="${STATUS:-validated}"
STATUS_CAUSE="${STATUS_CAUSE:-Comprobación de ruta k6}"
PRIORITY="${PRIORITY:-high}"
PRIORITY_CAUSE="${PRIORITY_CAUSE:-Comprobación de ruta k6}"
DEPARTMENT_ID="${DEPARTMENT_ID:-}"
TEAM_ID="${TEAM_ID:-}"
TECHNICIAN_ID="${TECHNICIAN_ID:-}"
ASSIGNMENT_CAUSE="${ASSIGNMENT_CAUSE:-Comprobación de ruta k6}"
ALLOW_MUTATIONS="${ALLOW_MUTATIONS:-}"

if [[ "$ejecutar_route" == true ]]; then
  case "$ROUTE" in
    auth_login)
      LOGIN_USERNAME="$(preguntar 'Usuario o correo de login' "$LOGIN_USERNAME")"
      if [[ -z "$LOGIN_PASSWORD" ]]; then
        LOGIN_PASSWORD="$(pedir_secreto 'Contraseña de login')"
      fi
      [[ -n "$LOGIN_USERNAME" && -n "$LOGIN_PASSWORD" ]] || {
        printf 'auth_login necesita usuario y contraseña.\n' >&2
        exit 1
      }
      ;;
    auth_register)
      REGISTER_USERNAME_PREFIX="$(preguntar 'Prefijo del usuario de prueba' "$REGISTER_USERNAME_PREFIX")"
      REGISTER_EMAIL_DOMAIN="$(preguntar 'Dominio del email de prueba' "$REGISTER_EMAIL_DOMAIN")"
      if [[ -z "$REGISTER_PASSWORD" ]]; then
        REGISTER_PASSWORD="$(pedir_secreto 'Contraseña nueva (8-72 bytes)')"
      fi
      REGISTER_PHONE="$(preguntar 'Teléfono opcional (Enter para omitir)' "$REGISTER_PHONE")"
      [[ -n "$REGISTER_PASSWORD" ]] || { printf 'auth_register necesita REGISTER_PASSWORD.\n' >&2; exit 1; }
      ;;
    incident_images)
      PHOTO_PATH="$(preguntar 'Ruta a imagen JPEG, PNG o WebP válida' "$PHOTO_PATH")"
      if [[ "$PHOTO_PATH" == '~/'* ]]; then PHOTO_PATH="$HOME/${PHOTO_PATH:2}"; fi
      if [[ "$PHOTO_PATH" != /* ]]; then PHOTO_PATH="$PWD/$PHOTO_PATH"; fi
      if [[ ! -f "$PHOTO_PATH" ]]; then
        printf 'No se encuentra el archivo de imagen: %s\n' "$PHOTO_PATH" >&2
        exit 1
      fi
      photo_size="$(wc -c < "$PHOTO_PATH")"
      photo_size="$(recortar "$photo_size")"
      if [[ ! "$photo_size" =~ ^[0-9]+$ ]] || (( photo_size < 1 || photo_size > 5242880 )); then
        printf 'La imagen debe tener entre 1 byte y 5 MiB.\n' >&2
        exit 1
      fi
      PHOTO_FILENAME="$(preguntar 'Nombre del archivo enviado' "${PHOTO_FILENAME:-$(basename -- "$PHOTO_PATH")}")"
      extension="${PHOTO_PATH##*.}"
      extension="${extension,,}"
      case "$extension" in
        jpg|jpeg) mime_defecto=image/jpeg ;;
        png) mime_defecto=image/png ;;
        webp) mime_defecto=image/webp ;;
        *) mime_defecto=image/jpeg ;;
      esac
      PHOTO_MIME="$(preguntar 'MIME del archivo' "${PHOTO_MIME:-$mime_defecto}")"
      case "$PHOTO_MIME" in image/jpeg|image/png|image/webp) ;; *) printf 'MIME no admitido.\n' >&2; exit 1 ;; esac
      ;;
    incident_status)
      STATUS="$(preguntar 'Estado destino (validated/rejected/in_progress/resolved/reopened/closed)' "$STATUS")"
      case "$STATUS" in validated|rejected|in_progress|resolved|reopened|closed) ;; *) printf 'Estado no válido.\n' >&2; exit 1 ;; esac
      STATUS_CAUSE="$(preguntar 'Motivo del cambio' "$STATUS_CAUSE")"
      ;;
    incident_priority)
      PRIORITY="$(preguntar 'Prioridad (low/medium/high)' "$PRIORITY")"
      case "$PRIORITY" in low|medium|high) ;; *) printf 'Prioridad no válida.\n' >&2; exit 1 ;; esac
      PRIORITY_CAUSE="$(preguntar 'Motivo del cambio' "$PRIORITY_CAUSE")"
      ;;
    incident_assignment)
      DEPARTMENT_ID="$(preguntar 'UUID de departamento activo' "$DEPARTMENT_ID")"
      TEAM_ID="$(preguntar 'UUID de equipo del departamento' "$TEAM_ID")"
      TECHNICIAN_ID="$(preguntar 'UUID de técnico opcional (Enter para omitir)' "$TECHNICIAN_ID")"
      if ! uuid_valido "$DEPARTMENT_ID" || ! uuid_valido "$TEAM_ID" ||
        { [[ -n "$TECHNICIAN_ID" ]] && ! uuid_valido "$TECHNICIAN_ID"; }; then
        printf 'Departamento, equipo y técnico deben ser UUID válidos.\n' >&2
        exit 1
      fi
      ASSIGNMENT_CAUSE="$(preguntar 'Motivo/comentarios' "$ASSIGNMENT_CAUSE")"
      ;;
  esac
fi

VUS_BASELINE="${VUS:-10}"
DURATION_BASELINE="${DURATION_S:-120}"
GAP_BASELINE="${GAP_S:-10}"
if [[ "$ejecutar_baseline" == true ]]; then
  printf '\nLínea base (Enter conserva los valores habituales).\n'
  VUS_BASELINE="$(pedir_entero 'Usuarios virtuales (VUS)' "$VUS_BASELINE" 1)"
  DURATION_BASELINE="$(pedir_entero 'Duración por endpoint, segundos' "$DURATION_BASELINE" 1)"
  GAP_BASELINE="$(pedir_entero 'Pausa entre endpoints, segundos' "$GAP_BASELINE" 0)"
fi

MODE="${MODE:-$modo_stress_defecto}"
BASE_CREATE="${BASE_CREATE:-4}"
BASE_MAP="${BASE_MAP:-20}"
FACTOR="${FACTOR:-10}"
NORMAL_S="${NORMAL_S:-120}"
SURGE_S="${SURGE_S:-10}"
PEAK_S="${PEAK_S:-120}"
FALL_S="${FALL_S:-10}"
RECOVERY_S="${RECOVERY_S:-180}"
PREALLOCATED_VUS="${PREALLOCATED_VUS:-100}"
MAX_VUS="${MAX_VUS:-1000}"
MAP_LIMIT="${MAP_LIMIT:-100}"
SLO_P95="${SLO_P95:-500}"
SLO_ERR="${SLO_ERR:-0.01}"
CIVIC_ID="${CIVIC_ID:-}"
if [[ "$ejecutar_stress" == true ]]; then
  printf '\nModos de stress.js: create (escritura), map (solo lectura), mixed (ambos).\n'
  MODE="$(preguntar 'Modo de estrés' "$MODE")"
  case "$MODE" in
    create|map|mixed) ;;
    *) printf 'Modo no válido.\n' >&2; exit 1 ;;
  esac

  if [[ "$MODE" == mixed || "$MODE" == map ]]; then
    CIVIC_ID="$(preguntar 'CIVIC_ID propio (necesario para token ciudadano; opcional para admin)' "$CIVIC_ID")"
    CIVIC_ID="$(recortar "$CIVIC_ID")"
    if [[ -n "$CIVIC_ID" ]] && ! uuid_valido "$CIVIC_ID"; then
      printf 'Error: CIVIC_ID no parece un UUID válido.\n' >&2
      exit 1
    fi
  fi
  if [[ "$MODE" == mixed && -z "$CIVIC_ID" ]]; then
    printf 'El modo mixed necesita CIVIC_ID propio para la consulta de un ciudadano.\n' >&2
    exit 1
  fi
  if [[ "$ejecutar_scale" == true && ( "$MODE" == create || "$MODE" == mixed ) ]]; then
    printf 'No se pueden combinar stress create/mixed y scale: requieren JWT de roles distintos (ciudadano y administración). Ejecútalos por separado.\n' >&2
    exit 1
  fi

  [[ "$MODE" == create || "$MODE" == mixed ]] && BASE_CREATE="$(pedir_entero 'Tasa base de creación (BASE_CREATE)' "$BASE_CREATE" 1)"
  [[ "$MODE" == map || "$MODE" == mixed ]] && BASE_MAP="$(pedir_entero 'Tasa base de lectura (BASE_MAP)' "$BASE_MAP" 1)"
  [[ "$MODE" == create ]] && BASE_MAP=20
  [[ "$MODE" == create ]] && MAP_LIMIT=100
  [[ "$MODE" == map ]] && BASE_CREATE=4
  FACTOR="$(pedir_entero 'Factor del pico' "$FACTOR" 1)"
  NORMAL_S="$(pedir_entero 'Duración normal, segundos' "$NORMAL_S" 1)"
  SURGE_S="$(pedir_entero 'Subida, segundos' "$SURGE_S" 1)"
  PEAK_S="$(pedir_entero 'Duración del pico, segundos' "$PEAK_S" 1)"
  FALL_S="$(pedir_entero 'Bajada, segundos' "$FALL_S" 1)"
  RECOVERY_S="$(pedir_entero 'Recuperación, segundos' "$RECOVERY_S" 1)"
  [[ "$MODE" == map || "$MODE" == mixed ]] && MAP_LIMIT="$(pedir_entero 'Límite de lectura (MAP_LIMIT)' "$MAP_LIMIT" 1 100)"
  PREALLOCATED_VUS="$(pedir_entero 'VUs preasignados' "$PREALLOCATED_VUS" 1)"
  MAX_VUS="$(pedir_entero 'VUs máximos' "$MAX_VUS" "$PREALLOCATED_VUS")"
  SLO_P95="$(pedir_entero 'SLO p95, milisegundos' "$SLO_P95" 1)"
  SLO_ERR="$(pedir_decimal 'SLO de error (0 a 1)' "$SLO_ERR" 0 1)"
fi

DATASET_SIZE="${DATASET_SIZE:-}"
INDEX_VARIANT="${INDEX_VARIANT:-actual}"
FILTER_CIVIC_ID="${FILTER_CIVIC_ID:-}"
PAGE_SIZE="${PAGE_SIZE:-100}"
VUS_SCALE="${VUS:-10}"
DURATION_SCALE="${DURATION_S:-60}"
GAP_SCALE="${GAP_S:-5}"
BENCHMARK_HOST="${BENCHMARK_HOST:-$(hostname)}"
REVISION="${REVISION:-$(git -C "$BACKEND_DIR" rev-parse --short HEAD 2>/dev/null || printf 'sin-especificar')}"
if [[ "$ejecutar_scale" == true ]]; then
  printf '\nEscalabilidad: prepara previamente el dataset indicado; este escenario no crea ni cuenta incidencias.\n'
  DATASET_SIZE="$(pedir_entero 'Número de incidencias del dataset (DATASET_SIZE)' "${DATASET_SIZE:-1000}" 1)"
  INDEX_VARIANT="$(preguntar 'Etiqueta de variante de índice (INDEX_VARIANT)' "$INDEX_VARIANT")"
  if [[ ! "$INDEX_VARIANT" =~ ^[a-zA-Z0-9_-]+$ ]]; then
    printf 'INDEX_VARIANT solo admite letras, números, guiones y guion bajo.\n' >&2
    exit 1
  fi
  FILTER_CIVIC_ID="$(preguntar 'UUID de ciudadano con incidencias (FILTER_CIVIC_ID)' "$FILTER_CIVIC_ID")"
  FILTER_CIVIC_ID="$(recortar "$FILTER_CIVIC_ID")"
  if [[ ! "$FILTER_CIVIC_ID" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[1-8][[:xdigit:]]{3}-[89aAbB][[:xdigit:]]{3}-[[:xdigit:]]{12}$ ]]; then
    printf 'FILTER_CIVIC_ID debe ser un UUID válido.\n' >&2
    exit 1
  fi
  PAGE_SIZE="$(pedir_entero 'Tamaño de página (PAGE_SIZE)' "$PAGE_SIZE" 1 100)"
  VUS_SCALE="$(pedir_entero 'Usuarios virtuales (VUS)' "$VUS_SCALE" 1)"
  DURATION_SCALE="$(pedir_entero 'Duración por operación, segundos' "$DURATION_SCALE" 1)"
  GAP_SCALE="$(pedir_entero 'Pausa entre operaciones, segundos' "$GAP_SCALE" 0)"
  BENCHMARK_HOST="$(preguntar 'Nombre del equipo de benchmark' "$BENCHMARK_HOST")"
  REVISION="$(preguntar 'Revisión de código' "$REVISION")"
  PREALLOCATED_VUS="${PREALLOCATED_VUS:-100}"
fi

if [[ "$ejecutar_stress" == true && ( "$MODE" == create || "$MODE" == mixed ) ]]; then
  if contiene assignment_options "${endpoint_baseline[@]}" || contiene incident_assignments "${endpoint_baseline[@]}"; then
    printf 'Los endpoints de asignación requieren rol operador y no son compatibles con el JWT ciudadano de stress create/mixed. Ejecútalos por separado.\n' >&2
    exit 1
  fi
  if contiene incidents "${endpoint_baseline[@]}" && [[ -z "$CIVIC_ID" ]]; then
    printf 'Al combinar baseline incidents con stress create/mixed, indica el CIVIC_ID propio para el listado ciudadano.\n' >&2
    exit 1
  fi
fi

necesita_token=false
necesita_bd=false
if [[ "$ejecutar_stress" == true || "$ejecutar_scale" == true ]]; then
  necesita_token=true
  necesita_bd=true
fi
if [[ "$ejecutar_route" == true ]]; then
  [[ "$ROUTE" != health ]] && necesita_bd=true
  if [[ "$ROUTE" != health && "$ROUTE" != categories &&
    "$ROUTE" != auth_login && "$ROUTE" != auth_register ]]; then
    necesita_token=true
  fi
fi
for id in "${endpoint_baseline[@]}"; do
  [[ "$id" != health ]] && necesita_bd=true
  [[ "$id" != health && "$id" != categories ]] && necesita_token=true
done

TOKEN="${TOKEN:-}"
if [[ "$necesita_token" == true && -z "$TOKEN" ]]; then
  printf '\nLos escenarios seleccionados requieren un JWT.\n'
  printf 'Abre Swagger en %s, usa POST /auth/login y copia el campo accessToken.\n' "$BASE_URL"
  if [[ "$ejecutar_scale" == true ]]; then
    printf 'La prueba scale requiere un usuario admin o administrative.\n'
  elif [[ "$ejecutar_stress" == true && ( "$MODE" == create || "$MODE" == mixed ) ]]; then
    printf 'Los modos create y mixed requieren un ciudadano activo; mixed también requiere CIVIC_ID propio.\n'
  elif [[ "$ejecutar_route" == true ]]; then
    case "$ROUTE" in
      incident_create|incident_images) printf 'Esta ruta requiere un ciudadano activo y la incidencia debe pertenecerle.\n' ;;
      incident_priority) printf 'Esta ruta requiere admin/administrative y una incidencia validada.\n' ;;
      incident_assignment) printf 'Esta ruta requiere admin/administrative/department y una asignación válida.\n' ;;
      incident_status) printf 'El rol y el estado de origen deben permitir la transición solicitada.\n' ;;
      *) printf 'Comprueba que el rol del JWT puede acceder a la ruta elegida.\n' ;;
    esac
  else
    printf 'Comprueba que el rol del JWT puede acceder a todos los endpoints elegidos.\n'
  fi
  read -r -s -p 'Pega el JWT (entrada oculta): ' TOKEN
  printf '\n'
fi
TOKEN="$(recortar "${TOKEN#Bearer }")"
if [[ "$necesita_token" == true && -z "$TOKEN" ]]; then
  printf 'No se proporcionó TOKEN; no se ejecutó ninguna prueba.\n' >&2
  exit 1
fi

faltantes=()
if [[ ! -f "$ENV_FILE" ]]; then
  faltantes+=("backend/.env no existe")
fi
if [[ "$necesita_bd" == true ]] && ! valor_configurado DATABASE_URL; then
  faltantes+=(DATABASE_URL)
fi
if [[ "$necesita_bd" == true ]]; then
  valor_configurado JWT_SECRET || faltantes+=(JWT_SECRET)
  valor_configurado JWT_EXPIRES_IN || faltantes+=(JWT_EXPIRES_IN)
fi
if contiene incident_detail "${endpoint_baseline[@]}" ||
  [[ "$ROUTE" == incident_detail || "$ROUTE" == incident_images || "$ROUTE" == incident_status ||
    "$ROUTE" == incident_priority || "$ROUTE" == incident_assignment ]]; then
  valor_configurado S3_BUCKET || faltantes+=("S3_BUCKET (si hay fotos)")
  valor_configurado S3_REGION || faltantes+=("S3_REGION (si hay fotos)")
  cf_configurada=false
  for variable_cf in CLOUDFRONT_DOMAIN CLOUDFRONT_KEY_PAIR_ID CLOUDFRONT_PRIVATE_KEY_BASE64; do
    valor_configurado "$variable_cf" && cf_configurada=true
  done
  if [[ "$cf_configurada" == true ]]; then
    for variable_cf in CLOUDFRONT_DOMAIN CLOUDFRONT_KEY_PAIR_ID CLOUDFRONT_PRIVATE_KEY_BASE64; do
      valor_configurado "$variable_cf" || faltantes+=("$variable_cf (CloudFront incompleto)")
    done
  fi
fi

if (( ${#faltantes[@]} > 0 )); then
  printf '\nAviso: falta configuración local: %s\n' "${faltantes[*]}"
  printf 'La comprobación de backend/.env puede no corresponder al servidor indicado por BASE_URL.\n'
  if ! confirmar '¿Continuar de todos modos?'; then
    printf 'Cancelado; no se ejecutó ninguna prueba.\n'
    exit 0
  fi
fi

if contiene incident_map "${endpoint_baseline[@]}" || [[ "$ROUTE" == incident_map ]]; then
  printf '\nAviso: GET /incidents/map requiere PostgreSQL/PostGIS y la migración espacial aplicada.\n'
fi

if [[ "$ejecutar_scale" == true ]] && (( DATASET_SIZE <= PAGE_SIZE )); then
  printf '\nAviso: el dataset debe tener más filas que PAGE_SIZE para obtener cursor de paginación.\n'
  if ! confirmar '¿Continuar con este tamaño de dataset?'; then
    printf 'Cancelado; no se ejecutó ninguna prueba.\n'
    exit 0
  fi
fi

if [[ "$ejecutar_stress" == true && ( "$MODE" == create || "$MODE" == mixed ) ]]; then
  printf '\nADVERTENCIA: este modo enviará POST /incidents y las incidencias quedarán persistidas.\n'
  printf 'El script no las elimina. La configuración predeterminada de mixed puede crear miles.\n'
  if ! confirmar '¿Confirmas que es un entorno de pruebas y aceptas conservar esos datos?'; then
    printf 'Cancelado antes de ejecutar.\n'
    exit 0
  fi
fi

if [[ "$ejecutar_route" == true ]]; then
  case "$ROUTE" in
    auth_register|incident_create|incident_images|incident_status|incident_priority|incident_assignment)
      printf '\nADVERTENCIA: %s modifica datos persistentes o almacenamiento de fotos; no hay limpieza automática.\n' "$ROUTE"
      if ! confirmar '¿Confirmas que es un entorno de pruebas y aceptas conservar los cambios?'; then
        printf 'Cancelado antes de ejecutar.\n'
        exit 0
      fi
      ALLOW_MUTATIONS=true
      ;;
  esac
fi

guardar_salida=false
if confirmar '¿Guardar la salida como .txt en perf/resultados (ignorado por Git)?'; then
  guardar_salida=true
fi

printf '\nResumen\n  Destino: %s\n  Pruebas: %s\n' "$BASE_URL" "${pruebas[*]}"
if [[ "$ejecutar_baseline" == true ]]; then
  printf '  Endpoints: %s\n' "$(IFS=,; printf '%s' "${endpoint_baseline[*]}")"
fi
if [[ "$ejecutar_stress" == true ]]; then
  printf '  Stress: MODE=%s, factor x%s\n' "$MODE" "$FACTOR"
fi
if [[ "$ejecutar_scale" == true ]]; then
  printf '  Escala: %s incidencias, variante %s\n' "$DATASET_SIZE" "$INDEX_VARIANT"
fi
if [[ "$ejecutar_route" == true ]]; then
  printf '  Ruta puntual: %s (1 iteración)\n' "$ROUTE"
fi
if ! confirmar 'La prueba generará carga. ¿Confirmas que tienes autorización para continuar?'; then
  printf 'Cancelado; no se ejecutó ninguna prueba.\n'
  exit 0
fi

mkdir -p -- "$OUTPUT_ROOT"
marca_tiempo="$(date '+%Y%m%d-%H%M%S')"
directorio_salida="$OUTPUT_ROOT/$marca_tiempo"
if [[ "$guardar_salida" == true ]]; then
  sufijo=1
  while [[ -e "$directorio_salida" ]]; do
    directorio_salida="$OUTPUT_ROOT/$marca_tiempo-$sufijo"
    ((sufijo += 1))
  done
  mkdir -p -- "$directorio_salida"
fi

export BASE_URL TOKEN INCIDENT_ID CIVIC_ID FILTER_CIVIC_ID ROUTE
export LOGIN_USERNAME LOGIN_PASSWORD REGISTER_USERNAME_PREFIX REGISTER_EMAIL_DOMAIN
export REGISTER_PASSWORD REGISTER_PHONE PHOTO_PATH PHOTO_MIME PHOTO_FILENAME
export STATUS STATUS_CAUSE PRIORITY PRIORITY_CAUSE
export DEPARTMENT_ID TEAM_ID TECHNICIAN_ID ASSIGNMENT_CAUSE
export ALLOW_MUTATIONS
export MODE BASE_CREATE BASE_MAP FACTOR NORMAL_S SURGE_S PEAK_S FALL_S RECOVERY_S
export PREALLOCATED_VUS MAX_VUS MAP_LIMIT SLO_P95 SLO_ERR
export DATASET_SIZE INDEX_VARIANT PAGE_SIZE BENCHMARK_HOST REVISION

ejecutar_k6() {
  local archivo="$1" nombre="$2" estado=0 generado nombre_archivo destino
  shift 2
  WORK_DIR="$(mktemp -d "$OUTPUT_ROOT/.k6-temporal.XXXXXX")"

  printf '\nEjecutando %s...\n' "$nombre"
  if [[ "$guardar_salida" == true ]]; then
    local archivo_consola="$directorio_salida/$marca_tiempo-$nombre-consola.txt"
    (cd -- "$WORK_DIR" && k6 run --include-system-env-vars "$@" "$archivo") 2>&1 | tee "$archivo_consola"
    estado=${PIPESTATUS[0]}
  else
    (cd -- "$WORK_DIR" && k6 run --include-system-env-vars "$@" "$archivo")
    estado=$?
  fi

  if [[ "$guardar_salida" == true ]]; then
    shopt -s nullglob
    for generado in "$WORK_DIR"/*; do
      [[ -f "$generado" ]] || continue
      nombre_archivo="$(basename -- "$generado")"
      case "$nombre_archivo" in
        baseline_resultados.md) destino="$marca_tiempo-baseline-resultados.txt" ;;
        baseline_raw.json) destino="$marca_tiempo-baseline-raw.txt" ;;
        spike_*.md) destino="$marca_tiempo-${nombre_archivo%.md}.txt" ;;
        spike_*.json) destino="$marca_tiempo-${nombre_archivo%.json}-raw.txt" ;;
        scale_*.md) destino="$marca_tiempo-${nombre_archivo%.md}.txt" ;;
        scale_*.json) destino="$marca_tiempo-${nombre_archivo%.json}-raw.txt" ;;
        *) destino="$marca_tiempo-$nombre-${nombre_archivo%.*}.txt" ;;
      esac
      mv -- "$generado" "$directorio_salida/$destino"
    done
    shopt -u nullglob
    printf 'Archivos: %s\n' "$directorio_salida"
  fi

  rm -rf -- "$WORK_DIR"
  WORK_DIR=""
  return "$estado"
}

resultado=0
if [[ "$ejecutar_baseline" == true ]]; then
  VUS="$VUS_BASELINE"
  DURATION_S="$DURATION_BASELINE"
  GAP_S="$GAP_BASELINE"
  export VUS DURATION_S GAP_S
  endpoint_csv="$(IFS=,; printf '%s' "${endpoint_baseline[*]}")"
  if ! ejecutar_k6 "$SCRIPT_DIR/baseline.js" baseline -e "ENDPOINTS=$endpoint_csv"; then
    printf 'La línea base terminó con errores.\n' >&2
    resultado=1
  fi
fi

if [[ "$ejecutar_stress" == true ]]; then
  nombre_stress="stress-$MODE"
  if ! ejecutar_k6 "$SCRIPT_DIR/stress.js" "$nombre_stress" -e "MODE=$MODE"; then
    printf 'La prueba de estrés terminó con errores.\n' >&2
    resultado=1
  fi
fi

if [[ "$ejecutar_scale" == true ]]; then
  VUS="$VUS_SCALE"
  DURATION_S="$DURATION_SCALE"
  GAP_S="$GAP_SCALE"
  export VUS DURATION_S GAP_S
  nombre_scale="scale-$DATASET_SIZE-$INDEX_VARIANT"
  if ! ejecutar_k6 "$SCRIPT_DIR/scale.js" "$nombre_scale"; then
    printf 'La prueba de escalabilidad terminó con errores.\n' >&2
    resultado=1
  fi
fi

if [[ "$ejecutar_route" == true ]]; then
  nombre_route="route-$ROUTE"
  if ! ejecutar_k6 "$SCRIPT_DIR/routes.js" "$nombre_route" -e "ROUTE=$ROUTE"; then
    printf 'La comprobación de ruta terminó con errores.\n' >&2
    resultado=1
  fi
fi

if [[ "$resultado" == 0 ]]; then
  printf '\nPruebas finalizadas.\n'
else
  printf '\nUna o más pruebas fallaron; revisa la salida y los umbrales de k6.\n' >&2
fi
exit "$resultado"
