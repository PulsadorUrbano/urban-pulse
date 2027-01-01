#!/usr/bin/env bash

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
REPO_DIR="$(cd -- "$BACKEND_DIR/.." && pwd)"
SQL_DIR="$SCRIPT_DIR/sql"
OUTPUT_ROOT="$SCRIPT_DIR/resultados"
WORK_DIR=""

K6_ADMIN_USER="${K6_ADMIN_USER:-k6_admin}"
K6_ADMIN_PASS="${K6_ADMIN_PASS:-K6PerfPass123!}"
K6_CITIZEN_USER="${K6_CITIZEN_USER:-k6_citizen}"
K6_CITIZEN_PASS="${K6_CITIZEN_PASS:-K6PerfPass123!}"
K6_FIXED_INCIDENT_ID="a6000000-0000-4000-8000-000000000101"
DB_CONTAINER="${DB_CONTAINER:-urbanpulse_db}"

limpiar_temporales() {
  if [[ -n "$WORK_DIR" && -d "$WORK_DIR" ]]; then
    rm -rf -- "$WORK_DIR"
  fi
}
trap limpiar_temporales EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for dependencia in k6 curl; do
  if ! command -v "$dependencia" >/dev/null 2>&1; then
    printf 'Error: no se encuentra "%s" en PATH. Instalalo antes de continuar.\n' "$dependencia" >&2
    exit 1
  fi
done

recortar() {
  local valor="$1"
  valor="${valor#"${valor%%[![:space:]]*}"}"
  valor="${valor%"${valor##*[![:space:]]}"}"
  printf '%s' "$valor"
}

leer_env_de_archivo() {
  local archivo="$1" nombre="$2" linea clave valor
  [[ -f "$archivo" ]] || return 1

  while IFS= read -r linea || [[ -n "$linea" ]]; do
    linea="${linea%$'\r'}"
    linea="${linea#"${linea%%[![:space:]]*}"}"
    [[ -z "$linea" || "$linea" == \#* ]] && continue
    [[ "$linea" == export\ * ]] && linea="${linea#export }"
    [[ "$linea" == *=* ]] || continue

    clave="$(recortar "${linea%%=*}")"
    [[ "$clave" == "$nombre" ]] || continue

    valor="$(recortar "${linea#*=}")"
    if [[ ${#valor} -ge 2 ]]; then
      if [[ "${valor:0:1}" == '"' && "${valor: -1}" == '"' ]] ||
        [[ "${valor:0:1}" == "'" && "${valor: -1}" == "'" ]]; then
        valor="${valor:1:${#valor}-2}"
      fi
    fi
    printf '%s' "$valor"
    return 0
  done < "$archivo"
  return 1
}

preguntar() {
  local texto="$1" defecto="$2" respuesta
  read -r -p "$texto [$defecto]: " respuesta
  respuesta="$(recortar "$respuesta")"
  printf '%s' "${respuesta:-$defecto}"
}

confirmar() {
  local texto="$1" respuesta
  if [[ "${AUTO_CONFIRM:-false}" == "true" ]]; then
    return 0
  fi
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

extraer_campo_json() {
  local json="$1" campo="$2"
  if command -v node >/dev/null 2>&1; then
    node -e '
      const data = JSON.parse(process.argv[1]);
      const val = data[process.argv[2]];
      if (typeof val === "string") process.stdout.write(val);
    ' "$json" "$campo" 2>/dev/null && return 0
  fi
  printf '%s' "$json" | sed -n "s/.*\"$campo\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" | head -n 1
}

detectar_acceso_bd() {
  DB_MODE="none"
  DATABASE_URL_RESUELTA=""
  DOCKER_CMD_RESUELTO="docker"

  if [[ "${SKIP_DB_BOOTSTRAP:-false}" == "true" ]]; then
    return 0
  fi

  local db_url="${DATABASE_URL:-}"
  if [[ -z "$db_url" ]]; then
    db_url="$(leer_env_de_archivo "$BACKEND_DIR/.env" DATABASE_URL 2>/dev/null || true)"
  fi
  if [[ -z "$db_url" ]]; then
    db_url="$(leer_env_de_archivo "$REPO_DIR/.env" DATABASE_URL 2>/dev/null || true)"
  fi

  if [[ -z "$db_url" ]]; then
    local db_user="${DB_USER:-$(leer_env_de_archivo "$REPO_DIR/.env" DB_USER 2>/dev/null || leer_env_de_archivo "$BACKEND_DIR/.env" DB_USER 2>/dev/null || true)}"
    local db_pass="${DB_PASSWORD:-$(leer_env_de_archivo "$REPO_DIR/.env" DB_PASSWORD 2>/dev/null || leer_env_de_archivo "$BACKEND_DIR/.env" DB_PASSWORD 2>/dev/null || true)}"
    local db_name="${DB_NAME:-$(leer_env_de_archivo "$REPO_DIR/.env" DB_NAME 2>/dev/null || leer_env_de_archivo "$BACKEND_DIR/.env" DB_NAME 2>/dev/null || true)}"
    local db_port="${DB_PORT:-$(leer_env_de_archivo "$REPO_DIR/.env" DB_PORT 2>/dev/null || printf '5432')}"
    if [[ -n "$db_user" && -n "$db_pass" && -n "$db_name" ]]; then
      db_url="postgres://${db_user}:${db_pass}@127.0.0.1:${db_port}/${db_name}"
    fi
  fi

  if [[ -n "$db_url" ]] && command -v psql >/dev/null 2>&1; then
    DATABASE_URL_RESUELTA="$db_url"
    DB_MODE="psql"
    return 0
  fi

  if command -v docker >/dev/null 2>&1; then
    local docker_cmd="docker"
    local lista_contenedores=""
    if lista_contenedores="$(docker ps --format '{{.Names}}\t{{.Image}}' 2>/dev/null)"; then
      docker_cmd="docker"
    elif command -v sudo >/dev/null 2>&1 && lista_contenedores="$(sudo -n docker ps --format '{{.Names}}\t{{.Image}}' 2>/dev/null)"; then
      docker_cmd="sudo docker"
    fi

    if [[ -n "$lista_contenedores" ]]; then
      if printf '%s\n' "$lista_contenedores" | cut -f1 | grep -qx "$DB_CONTAINER"; then
        DOCKER_CMD_RESUELTO="$docker_cmd"
        DB_MODE="docker"
        return 0
      fi
      local detectado
      detectado="$(printf '%s\n' "$lista_contenedores" | awk -F'\t' 'tolower($2) ~ /postgis|postgres/ || tolower($1) ~ /(db|postgres)/ { print $1; exit }')"
      if [[ -n "$detectado" ]]; then
        DB_CONTAINER="$detectado"
        DOCKER_CMD_RESUELTO="$docker_cmd"
        DB_MODE="docker"
        return 0
      fi
    fi
  fi
}

ejecutar_sql_stdin() {
  case "$DB_MODE" in
    psql)
      psql "$DATABASE_URL_RESUELTA" -v ON_ERROR_STOP=1 -q
      ;;
    docker)
      $DOCKER_CMD_RESUELTO exec -i "$DB_CONTAINER" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q'
      ;;
    *)
      return 1
      ;;
  esac
}

ejecutar_sql_archivo() {
  local archivo="$1"
  ejecutar_sql_stdin < "$archivo"
}

consultar_sql_escalar() {
  local consulta="$1"
  case "$DB_MODE" in
    psql)
      psql "$DATABASE_URL_RESUELTA" -t -A -v ON_ERROR_STOP=1 -c "$consulta" 2>/dev/null | tr -d '[:space:]'
      ;;
    docker)
      $DOCKER_CMD_RESUELTO exec -i "$DB_CONTAINER" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -v ON_ERROR_STOP=1 -c "$1"' -- "$consulta" 2>/dev/null | tr -d '[:space:]'
      ;;
    *)
      return 1
      ;;
  esac
}

listar_indices_incident() {
  local consulta="SELECT indexname FROM pg_indexes WHERE tablename = 'Incident' ORDER BY indexname;"
  case "$DB_MODE" in
    psql)
      psql "$DATABASE_URL_RESUELTA" -t -A -c "$consulta" 2>/dev/null || true
      ;;
    docker)
      $DOCKER_CMD_RESUELTO exec -i "$DB_CONTAINER" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "$1"' -- "$consulta" 2>/dev/null || true
      ;;
    *)
      printf 'sin-acceso-bd\n'
      ;;
  esac
}

hacer_login() {
  local usuario="$1" password="$2" respuesta codigo cuerpo token
  respuesta="$(curl -sS -w '\n%{http_code}' -X POST "$BASE_URL/auth/login" \
    -H 'Content-Type: application/json' \
    -H 'Accept: application/json' \
    -d "{\"usernameOrEmail\":\"$usuario\",\"password\":\"$password\"}" 2>/dev/null)" || return 1

  codigo="${respuesta##*$'\n'}"
  cuerpo="${respuesta%$'\n'*}"
  if [[ "$codigo" != "200" ]]; then
    printf 'Error en POST /auth/login para %s (HTTP %s).\n' "$usuario" "$codigo" >&2
    return 1
  fi
  token="$(extraer_campo_json "$cuerpo" accessToken)"
  if [[ -z "$token" ]]; then
    printf 'POST /auth/login no devolvio accessToken para %s.\n' "$usuario" >&2
    return 1
  fi
  printf '%s' "$token"
}

obtener_user_id() {
  local token="$1" respuesta codigo cuerpo
  respuesta="$(curl -sS -w '\n%{http_code}' -X GET "$BASE_URL/auth/me" \
    -H 'Accept: application/json' \
    -H "Authorization: Bearer $token" 2>/dev/null)" || return 1
  codigo="${respuesta##*$'\n'}"
  cuerpo="${respuesta%$'\n'*}"
  [[ "$codigo" == "200" ]] || return 1
  extraer_campo_json "$cuerpo" userId
}

# ---------------------------------------------------------------------------
# Presentacion y aviso inicial
# ---------------------------------------------------------------------------
printf '\n====================================================================\n'
printf '  UrbanPulse - Lanzador de benchmarks k6 (arquitectura monolito)\n'
printf '====================================================================\n'
printf 'AVISO: pensado para ejecutarse en un entorno controlado (VM/snapshot).\n'
printf '  - Inyecta/repara usuarios fijos (k6_admin, k6_citizen) e incidencias\n'
printf '    de prueba y crea registros nuevos en PostgreSQL.\n'
printf '  - NO sube ni modifica archivos en S3 (solo lecturas via API).\n'
printf '  - Cada prueba descarta 1 peticion inicial de arranque en frio,\n'
printf '    registra su latencia aparte y espera 2 s antes de medir.\n\n'

printf 'Suites disponibles (correspondencia directa con las issues):\n'
printf '  1) Linea base (#186)          - Latencia y throughput por endpoint\n'
printf '  2) Saturacion (#187)          - Escalones VUs, tasa constante y rampa\n'
printf '  3) Pico de incidencias (#207) - Altas concurrentes + mapa (lluvias)\n'
printf '  4) Escalabilidad (#208)       - Lecturas, agregacion y escritura por tamano BD\n'
printf '  all) Ejecutar las 4 suites en orden (#186 -> #187 -> #207 -> #208)\n\n'

seleccion_suites="$(preguntar 'Elige suite(s) (numero, separados por coma, o all)' '1')"

pruebas=()
if [[ "$seleccion_suites" == "all" ]]; then
  pruebas=(baseline saturacion stress scale)
else
  IFS=',' read -r -a opciones <<< "$seleccion_suites"
  for opcion in "${opciones[@]}"; do
    opcion="$(recortar "$opcion")"
    case "$opcion" in
      1) prueba=baseline ;;
      2) prueba=saturacion ;;
      3) prueba=stress ;;
      4) prueba=scale ;;
      *)
        printf 'Opcion no valida: %s\n' "$opcion" >&2
        exit 1
        ;;
    esac
    if ! contiene "$prueba" "${pruebas[@]}"; then
      pruebas+=("$prueba")
    fi
  done
fi

if (( ${#pruebas[@]} == 0 )); then
  printf 'Debes seleccionar al menos una suite.\n' >&2
  exit 1
fi

ejecutar_baseline=false
ejecutar_saturacion=false
ejecutar_stress=false
ejecutar_scale=false
contiene baseline "${pruebas[@]}" && ejecutar_baseline=true
contiene saturacion "${pruebas[@]}" && ejecutar_saturacion=true
contiene stress "${pruebas[@]}" && ejecutar_stress=true
contiene scale "${pruebas[@]}" && ejecutar_scale=true

# ---------------------------------------------------------------------------
# Configuracion minima
# ---------------------------------------------------------------------------
puerto_defecto="${API_PORT:-${PORT:-3000}}"
url_defecto="${BASE_URL:-http://localhost:$puerto_defecto}"
BASE_URL="$(preguntar 'URL base del backend' "$url_defecto")"
BASE_URL="${BASE_URL%/}"
if [[ ! "$BASE_URL" =~ ^https?://[^[:space:]]+$ ]]; then
  printf 'Error: BASE_URL debe comenzar por http:// o https:// y no tener espacios.\n' >&2
  exit 1
fi

printf '\nPerfil de carga:\n'
printf '  1) Estandar - Duraciones completas para conclusiones finales\n'
printf '  2) Rapido   - Verificacion corta (15-20 s por escenario)\n'
perfil_opcion="$(preguntar 'Perfil de carga' '1')"
case "$perfil_opcion" in
  1|estandar|standard) PERFIL="estandar" ;;
  2|rapido|quick) PERFIL="rapido" ;;
  *)
    printf 'Perfil no valido: %s\n' "$perfil_opcion" >&2
    exit 1
    ;;
esac

# Opciones minimas solo cuando se elige una suite con variantes concretas.
SAT_MODOS=(steps constant ramping)
SAT_ENDPOINT="${ENDPOINT:-incidents}"
if [[ "$ejecutar_saturacion" == true && "$seleccion_suites" != "all" ]]; then
  printf '\nConfiguracion de saturacion (#187):\n'
  printf '  Endpoints: incidents, incident_map, categories, auth_login, auth_register,\n'
  printf '             incident_create, assignment_options, auth_me, incident_detail,\n'
  printf '             incident_assignments, health\n'
  SAT_ENDPOINT="$(preguntar 'Endpoint a saturar' "$SAT_ENDPOINT")"
  printf '  Modos: 1) Todos (steps + constant + ramping)  2) steps  3) constant  4) ramping\n'
  sat_modo_op="$(preguntar 'Modo de saturacion' '1')"
  case "$sat_modo_op" in
    1|all|todos) SAT_MODOS=(steps constant ramping) ;;
    2|steps) SAT_MODOS=(steps) ;;
    3|constant) SAT_MODOS=(constant) ;;
    4|ramping) SAT_MODOS=(ramping) ;;
    *) printf 'Modo de saturacion no valido: %s\n' "$sat_modo_op" >&2; exit 1 ;;
  esac
fi

STRESS_MODOS=(mixed)
if [[ "$ejecutar_stress" == true && "$seleccion_suites" != "all" ]]; then
  printf '\nConfiguracion de pico (#207):\n'
  printf '  1) Mixto: crear incidencias + consultar mapa (recomendado)\n'
  printf '  2) Comparativa: solo crear vs mixto (responde pregunta arquitectonica)\n'
  printf '  3) Solo crear incidencias\n'
  printf '  4) Solo consultar mapa\n'
  stress_op="$(preguntar 'Modo de pico' '1')"
  case "$stress_op" in
    1|mixed) STRESS_MODOS=(mixed) ;;
    2|comparativa) STRESS_MODOS=(create mixed) ;;
    3|create) STRESS_MODOS=(create) ;;
    4|map) STRESS_MODOS=(map) ;;
    *) printf 'Modo de pico no valido: %s\n' "$stress_op" >&2; exit 1 ;;
  esac
fi

SCALE_TARGET="${DATASET_SIZE:-actual}"
SCALE_INDEX_PLAN="actual"
if [[ "$ejecutar_scale" == true && "$seleccion_suites" != "all" ]]; then
  printf '\nConfiguracion de escalabilidad (#208):\n'
  printf '  Tamano BD: indica "actual" (sin rellenar) o un objetivo (1000, 10000, 100000, 1000000)\n'
  SCALE_TARGET="$(preguntar 'Tamano objetivo de incidencias' "$SCALE_TARGET")"
  if [[ "$SCALE_TARGET" != "actual" && ! "$SCALE_TARGET" =~ ^[1-9][0-9]*$ ]]; then
    printf 'Error: tamano objetivo debe ser "actual" o un entero positivo.\n' >&2
    exit 1
  fi
  printf '  Indices PostgreSQL:\n'
  printf '    1) Mantener estado actual\n'
  printf '    2) Aplicar indices experimentales antes de medir\n'
  printf '    3) Eliminar indices experimentales antes de medir\n'
  printf '    4) Comparativa automatica (sin indices -> crear indices -> con indices)\n'
  idx_op="$(preguntar 'Variante de indices' '1')"
  case "$idx_op" in
    1) SCALE_INDEX_PLAN="actual" ;;
    2) SCALE_INDEX_PLAN="crear" ;;
    3) SCALE_INDEX_PLAN="eliminar" ;;
    4) SCALE_INDEX_PLAN="comparativa" ;;
    *) printf 'Opcion de indices no valida: %s\n' "$idx_op" >&2; exit 1 ;;
  esac
fi

# ---------------------------------------------------------------------------
# Resumen y unica confirmacion
# ---------------------------------------------------------------------------
detectar_acceso_bd

printf '\nResumen de ejecucion:\n'
printf '  Destino : %s\n' "$BASE_URL"
printf '  Suites  : %s\n' "${pruebas[*]}"
printf '  Perfil  : %s\n' "$PERFIL"
if [[ "$DB_MODE" == "docker" ]]; then
  printf '  Acceso BD: docker (%s)\n' "$DB_CONTAINER"
else
  printf '  Acceso BD: %s\n' "$DB_MODE"
fi
[[ "$ejecutar_saturacion" == true ]] && printf '  #187    : endpoint=%s, modos=%s\n' "$SAT_ENDPOINT" "${SAT_MODOS[*]}"
[[ "$ejecutar_stress" == true ]] && printf '  #207    : modos=%s\n' "${STRESS_MODOS[*]}"
[[ "$ejecutar_scale" == true ]] && printf '  #208    : tamano=%s, indices=%s\n' "$SCALE_TARGET" "$SCALE_INDEX_PLAN"
printf '\n'

if ! confirmar 'Confirmas que es un entorno controlado y deseas iniciar las pruebas?'; then
  printf 'Cancelado; no se modifico la BD ni se lanzo ninguna prueba.\n'
  exit 0
fi

# ---------------------------------------------------------------------------
# Bootstrap SQL idempotente y obtencion automatica de tokens
# ---------------------------------------------------------------------------
BOOTSTRAP_APLICADO=false
if [[ "$DB_MODE" != "none" ]]; then
  printf '\nAplicando bootstrap idempotente (k6_admin, k6_citizen e incidencias fijas)...\n'
  if ! ejecutar_sql_archivo "$SQL_DIR/bootstrap-k6.sql"; then
    printf 'Error al ejecutar bootstrap-k6.sql.\n' >&2
    exit 1
  fi
  BOOTSTRAP_APLICADO=true
else
  printf '\nAviso: no se detecto acceso local a PostgreSQL ni contenedor "%s".\n' "$DB_CONTAINER"
  printf 'Se omite el bootstrap SQL y se intentara login directo contra %s.\n' "$BASE_URL"
fi

if [[ "$ejecutar_scale" == true && "$SCALE_TARGET" != "actual" ]]; then
  if [[ "$DB_MODE" != "none" ]]; then
    printf '\nPreparando dataset incremental hasta %s incidencias (sin tocar S3)...\n' "$SCALE_TARGET"
    if ! {
      printf "SELECT set_config('k6.target_size', '%s', false);\n" "$SCALE_TARGET"
      cat "$SQL_DIR/preparar-dataset.sql"
    } | ejecutar_sql_stdin; then
      printf 'Error al ejecutar preparar-dataset.sql.\n' >&2
      exit 1
    fi
  else
    printf 'Aviso: sin acceso a BD no se puede rellenar hasta %s; se usara como etiqueta DATASET_SIZE.\n' "$SCALE_TARGET"
  fi
fi

printf '\nAutenticando cuentas fijas contra %s...\n' "$BASE_URL"
ADMIN_TOKEN="${ADMIN_TOKEN:-$(hacer_login "$K6_ADMIN_USER" "$K6_ADMIN_PASS")}" || exit 1
CITIZEN_TOKEN="${CITIZEN_TOKEN:-$(hacer_login "$K6_CITIZEN_USER" "$K6_CITIZEN_PASS")}" || exit 1
FILTER_CIVIC_ID="${FILTER_CIVIC_ID:-$(obtener_user_id "$CITIZEN_TOKEN" 2>/dev/null || true)}"

if [[ "$BOOTSTRAP_APLICADO" == true && -z "${INCIDENT_ID:-}" ]]; then
  INCIDENT_ID="$K6_FIXED_INCIDENT_ID"
fi

FILAS_ACTUALES=""
if [[ "$DB_MODE" != "none" ]]; then
  FILAS_ACTUALES="$(consultar_sql_escalar 'SELECT count(*) FROM "Incident";' || true)"
fi

BENCHMARK_HOST="${BENCHMARK_HOST:-$(hostname 2>/dev/null || printf 'desconocido')}"
REVISION="${REVISION:-$(git -C "$REPO_DIR" rev-parse --short HEAD 2>/dev/null || printf 'sin-especificar')}"

# ---------------------------------------------------------------------------
# Carpeta de resultados (.md, .json y logs preservados automaticamente)
# ---------------------------------------------------------------------------
mkdir -p -- "$OUTPUT_ROOT"
marca_tiempo="$(date '+%Y%m%d-%H%M%S')"
directorio_salida="$OUTPUT_ROOT/$marca_tiempo"
sufijo=1
while [[ -e "$directorio_salida" ]]; do
  directorio_salida="$OUTPUT_ROOT/$marca_tiempo-$sufijo"
  ((sufijo += 1))
done
mkdir -p -- "$directorio_salida"

{
  printf 'fecha=%s\n' "$(date -Iseconds 2>/dev/null || date)"
  printf 'base_url=%s\n' "$BASE_URL"
  printf 'perfil=%s\n' "$PERFIL"
  printf 'suites=%s\n' "${pruebas[*]}"
  printf 'host=%s\n' "$BENCHMARK_HOST"
  printf 'revision=%s\n' "$REVISION"
  printf 'acceso_bd=%s\n' "$DB_MODE"
  printf 'incidencias_iniciales=%s\n' "${FILAS_ACTUALES:-desconocido}"
  printf 'indices_iniciales:\n'
  listar_indices_incident | sed 's/^/  - /'
} > "$directorio_salida/metadata.txt"

export BASE_URL ADMIN_TOKEN CITIZEN_TOKEN INCIDENT_ID FILTER_CIVIC_ID
export K6_ADMIN_USER K6_ADMIN_PASS K6_CITIZEN_USER K6_CITIZEN_PASS
export BENCHMARK_HOST REVISION
export WARMUP_WAIT_S="${WARMUP_WAIT_S:-2}"

ejecutar_k6() {
  local archivo="$1" nombre="$2" estado=0 generado nombre_archivo
  shift 2
  WORK_DIR="$(mktemp -d "$OUTPUT_ROOT/.k6-tmp.XXXXXX")"

  printf '\n>>> Ejecutando %s...\n' "$nombre"
  local archivo_log="$directorio_salida/$nombre-consola.log"
  (cd -- "$WORK_DIR" && k6 run --include-system-env-vars "$@" "$archivo") 2>&1 | tee "$archivo_log"
  estado=${PIPESTATUS[0]}

  shopt -s nullglob
  for generado in "$WORK_DIR"/*; do
    [[ -f "$generado" ]] || continue
    nombre_archivo="$(basename -- "$generado")"
    mv -- "$generado" "$directorio_salida/$nombre_archivo"
  done
  shopt -u nullglob

  rm -rf -- "$WORK_DIR"
  WORK_DIR=""
  return "$estado"
}

# ---------------------------------------------------------------------------
# Ejecucion de suites segun perfil
# ---------------------------------------------------------------------------
resultado=0

if [[ "$ejecutar_baseline" == true ]]; then
  if [[ "$PERFIL" == "rapido" ]]; then
    b_vus="${VUS:-4}"
    b_dur="${DURATION_S:-15}"
    b_gap="${GAP_S:-2}"
  else
    b_vus="${VUS:-10}"
    b_dur="${DURATION_S:-120}"
    b_gap="${GAP_S:-10}"
  fi
  if ! ejecutar_k6 "$SCRIPT_DIR/baseline.js" "186-baseline" \
    -e "VUS=$b_vus" -e "DURATION_S=$b_dur" -e "GAP_S=$b_gap"; then
    printf 'La suite #186 (baseline) termino con errores o umbrales incumplidos.\n' >&2
    resultado=1
  fi
fi

if [[ "$ejecutar_saturacion" == true ]]; then
  if [[ "$PERFIL" == "rapido" ]]; then
    s_vus_steps="${VUS_STEPS:-5,15,30}"
    s_rates="${RATES:-15,30}"
    s_start="${START_RATE:-5}"
    s_ramp="${RAMP_STAGES:-15,30,60}"
    s_dur="${DURATION_S:-15}"
    s_stage="${STAGE_DURATION_S:-15}"
    s_gap="${GAP_S:-2}"
  else
    s_vus_steps="${VUS_STEPS:-10,25,50,100}"
    s_rates="${RATES:-25,50,100,150}"
    s_start="${START_RATE:-10}"
    s_ramp="${RAMP_STAGES:-25,50,100,150,200,300,400,500}"
    s_dur="${DURATION_S:-120}"
    s_stage="${STAGE_DURATION_S:-60}"
    s_gap="${GAP_S:-10}"
  fi

  for sat_modo in "${SAT_MODOS[@]}"; do
    if ! ejecutar_k6 "$SCRIPT_DIR/saturacion.js" "187-saturacion-$sat_modo-$SAT_ENDPOINT" \
      -e "ENDPOINT=$SAT_ENDPOINT" \
      -e "MODE=$sat_modo" \
      -e "VUS_STEPS=$s_vus_steps" \
      -e "RATES=$s_rates" \
      -e "START_RATE=$s_start" \
      -e "RAMP_STAGES=$s_ramp" \
      -e "DURATION_S=$s_dur" \
      -e "STAGE_DURATION_S=$s_stage" \
      -e "GAP_S=$s_gap"; then
      printf 'La suite #187 (%s) termino con SLO incumplido o error (revisa informe).\n' "$sat_modo" >&2
      resultado=1
    fi
  done
fi

if [[ "$ejecutar_stress" == true ]]; then
  if [[ "$PERFIL" == "rapido" ]]; then
    st_bc="${BASE_CREATE:-2}"
    st_bm="${BASE_MAP:-8}"
    st_fac="${FACTOR:-3}"
    st_norm="${NORMAL_S:-15}"
    st_surg="${SURGE_S:-5}"
    st_peak="${PEAK_S:-15}"
    st_fall="${FALL_S:-5}"
    st_rec="${RECOVERY_S:-20}"
    st_pre="${PREALLOCATED_VUS:-20}"
    st_max="${MAX_VUS:-120}"
  else
    st_bc="${BASE_CREATE:-4}"
    st_bm="${BASE_MAP:-20}"
    st_fac="${FACTOR:-10}"
    st_norm="${NORMAL_S:-120}"
    st_surg="${SURGE_S:-10}"
    st_peak="${PEAK_S:-120}"
    st_fall="${FALL_S:-10}"
    st_rec="${RECOVERY_S:-180}"
    st_pre="${PREALLOCATED_VUS:-100}"
    st_max="${MAX_VUS:-1000}"
  fi

  for stress_modo in "${STRESS_MODOS[@]}"; do
    if ! ejecutar_k6 "$SCRIPT_DIR/stress.js" "207-stress-$stress_modo" \
      -e "MODE=$stress_modo" \
      -e "BASE_CREATE=$st_bc" \
      -e "BASE_MAP=$st_bm" \
      -e "FACTOR=$st_fac" \
      -e "NORMAL_S=$st_norm" \
      -e "SURGE_S=$st_surg" \
      -e "PEAK_S=$st_peak" \
      -e "FALL_S=$st_fall" \
      -e "RECOVERY_S=$st_rec" \
      -e "PREALLOCATED_VUS=$st_pre" \
      -e "MAX_VUS=$st_max"; then
      printf 'La suite #207 (%s) termino con SLO incumplido o error (revisa informe).\n' "$stress_modo" >&2
      resultado=1
    fi
  done
fi

if [[ "$ejecutar_scale" == true ]]; then
  if [[ "$PERFIL" == "rapido" ]]; then
    sc_vus="${VUS:-4}"
    sc_dur="${DURATION_S:-15}"
    sc_gap="${GAP_S:-2}"
  else
    sc_vus="${VUS:-10}"
    sc_dur="${DURATION_S:-60}"
    sc_gap="${GAP_S:-5}"
  fi
  sc_page="${PAGE_SIZE:-100}"

  filas_scale=""
  if [[ "$DB_MODE" != "none" ]]; then
    filas_scale="$(consultar_sql_escalar 'SELECT count(*) FROM "Incident";' || true)"
  fi
  if [[ -z "$filas_scale" && "$SCALE_TARGET" != "actual" ]]; then
    filas_scale="$SCALE_TARGET"
  fi

  lanzar_scale() {
    local variante="$1"
    ejecutar_k6 "$SCRIPT_DIR/scale.js" "208-scale-${filas_scale:-actual}-$variante" \
      -e "DATASET_SIZE=$filas_scale" \
      -e "INDEX_VARIANT=$variante" \
      -e "PAGE_SIZE=$sc_page" \
      -e "VUS=$sc_vus" \
      -e "DURATION_S=$sc_dur" \
      -e "GAP_S=$sc_gap"
  }

  case "$SCALE_INDEX_PLAN" in
    actual)
      lanzar_scale "${INDEX_VARIANT:-actual}" || resultado=1
      ;;
    crear)
      if [[ "$DB_MODE" != "none" ]]; then
        printf '\nAplicando indices experimentales...\n'
        ejecutar_sql_archivo "$SQL_DIR/indices-experimento-crear.sql" || exit 1
      fi
      lanzar_scale "con_indices" || resultado=1
      ;;
    eliminar)
      if [[ "$DB_MODE" != "none" ]]; then
        printf '\nEliminando indices experimentales...\n'
        ejecutar_sql_archivo "$SQL_DIR/indices-experimento-eliminar.sql" || exit 1
      fi
      lanzar_scale "sin_indices" || resultado=1
      ;;
    comparativa)
      if [[ "$DB_MODE" == "none" ]]; then
        printf 'Error: la comparativa automatica de indices requiere acceso local a PostgreSQL o Docker.\n' >&2
        resultado=1
      else
        printf '\n[1/2] Eliminando indices experimentales y midiendo sin_indices...\n'
        ejecutar_sql_archivo "$SQL_DIR/indices-experimento-eliminar.sql" || exit 1
        lanzar_scale "sin_indices" || resultado=1

        filas_scale="$(consultar_sql_escalar 'SELECT count(*) FROM "Incident";' || printf '%s' "$filas_scale")"
        printf '\n[2/2] Creando indices experimentales y midiendo con_indices...\n'
        ejecutar_sql_archivo "$SQL_DIR/indices-experimento-crear.sql" || exit 1
        lanzar_scale "con_indices" || resultado=1
      fi
      ;;
  esac
fi

printf '\n====================================================================\n'
printf 'Resultados guardados en: %s\n' "$directorio_salida"
if [[ "$resultado" == 0 ]]; then
  printf 'Ejecucion finalizada correctamente.\n'
else
  printf 'Una o mas pruebas finalizaron con umbrales incumplidos o errores.\n' >&2
fi
printf '====================================================================\n'
exit "$resultado"
