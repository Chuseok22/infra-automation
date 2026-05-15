#!/usr/bin/env bash
set -euo pipefail

CONTAINER_DATA_DIR="$HOME/ContainerData"
DOCKER_COMPOSE_ROOT="$CONTAINER_DATA_DIR/docker-compose"
VOLUME_ROOT="$CONTAINER_DATA_DIR/volumes"
BACKUP_TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
SELECTED_HOST_PORTS=""

SELECT_POSTGRES=false
SELECT_MONGODB=false
SELECT_REDIS=false
RUN_CONTAINERS=true

DOCKER_COMPOSE_COMMAND=()

print_line() {
  printf '%s\n' "$1" > /dev/tty
}

print_empty_line() {
  printf '\n' > /dev/tty
}

print_section() {
  print_empty_line
  print_line "============================================================"
  print_line "$1"
  print_line "============================================================"
}

fail() {
  print_empty_line
  print_line "ERROR: $1"
  exit 1
}

require_tty() {
  if [ ! -r /dev/tty ]; then
    fail "대화형 입력을 위해 /dev/tty가 필요합니다. 이 스크립트는 터미널에서 실행해야 합니다."
  fi
}

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    fail "$1 명령어를 찾을 수 없습니다. 먼저 설치 후 다시 실행하세요."
  fi
}

detect_docker_compose() {
  require_command docker

  if ! docker info >/dev/null 2>&1; then
    fail "Docker daemon에 접근할 수 없습니다. Docker Desktop 또는 Docker Engine이 실행 중인지 확인하세요."
  fi

  if docker compose version >/dev/null 2>&1; then
    DOCKER_COMPOSE_COMMAND=(docker compose)
    return 0
  fi

  if command -v docker-compose >/dev/null 2>&1 && docker-compose version >/dev/null 2>&1; then
    DOCKER_COMPOSE_COMMAND=(docker-compose)
    return 0
  fi

  fail "Docker Compose를 찾을 수 없습니다. docker compose 또는 docker-compose를 설치하세요."
}

ask_text() {
  prompt_message="$1"
  default_value="$2"
  input_value=""

  if [ -n "$default_value" ]; then
    printf '%s [%s]: ' "$prompt_message" "$default_value" > /dev/tty
  else
    printf '%s: ' "$prompt_message" > /dev/tty
  fi

  IFS= read -r input_value < /dev/tty || fail "입력을 읽지 못했습니다."

  if [ -z "$input_value" ]; then
    printf '%s' "$default_value"
  else
    printf '%s' "$input_value"
  fi
}

ask_required_text() {
  prompt_message="$1"
  default_value="$2"
  input_value=""

  while true; do
    input_value="$(ask_text "$prompt_message" "$default_value")"
    if [ -n "$input_value" ]; then
      printf '%s' "$input_value"
      return 0
    fi
    print_line "값을 비워둘 수 없습니다."
  done
}

ask_yes_no() {
  prompt_message="$1"
  default_value="$2"
  input_value=""
  normalized_value=""

  while true; do
    if [ "$default_value" = "y" ]; then
      printf '%s [Y/n]: ' "$prompt_message" > /dev/tty
    else
      printf '%s [y/N]: ' "$prompt_message" > /dev/tty
    fi

    IFS= read -r input_value < /dev/tty || fail "입력을 읽지 못했습니다."
    if [ -z "$input_value" ]; then
      input_value="$default_value"
    fi

    normalized_value="$(printf '%s' "$input_value" | tr '[:upper:]' '[:lower:]')"

    case "$normalized_value" in
      y|yes)
        return 0
        ;;
      n|no)
        return 1
        ;;
      *)
        print_line "y 또는 n으로 입력하세요."
        ;;
    esac
  done
}

validate_simple_identifier() {
  value="$1"
  printf '%s' "$value" | grep -Eq '^[A-Za-z_][A-Za-z0-9_]*$'
}

validate_container_name() {
  value="$1"
  printf '%s' "$value" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9_.-]*$'
}

validate_image_name() {
  value="$1"
  printf '%s' "$value" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9._:/-]*$'
}

validate_extension_name() {
  value="$1"
  printf '%s' "$value" | grep -Eq '^[A-Za-z_][A-Za-z0-9_-]*$'
}

validate_port_number() {
  value="$1"
  if ! printf '%s' "$value" | grep -Eq '^[0-9]+$'; then
    return 1
  fi

  if [ "$value" -lt 1 ] || [ "$value" -gt 65535 ]; then
    return 1
  fi

  return 0
}

ask_identifier() {
  prompt_message="$1"
  default_value="$2"
  value=""

  while true; do
    value="$(ask_required_text "$prompt_message" "$default_value")"
    if validate_simple_identifier "$value"; then
      printf '%s' "$value"
      return 0
    fi
    print_line "영문, 숫자, underscore만 사용할 수 있으며 첫 글자는 숫자가 될 수 없습니다."
  done
}

ask_container_name() {
  prompt_message="$1"
  default_value="$2"
  value=""

  while true; do
    value="$(ask_required_text "$prompt_message" "$default_value")"
    if validate_container_name "$value"; then
      if docker ps -a --format '{{.Names}}' | grep -Fx "$value" >/dev/null 2>&1; then
        fail "이미 '$value' 컨테이너가 존재합니다. 기존 컨테이너를 삭제하거나 다른 이름으로 다시 실행하세요."
      fi
      printf '%s' "$value"
      return 0
    fi
    print_line "컨테이너 이름은 영문/숫자로 시작하고 영문, 숫자, dot, underscore, hyphen만 사용할 수 있습니다."
  done
}

ask_image_name() {
  prompt_message="$1"
  default_value="$2"
  value=""

  while true; do
    value="$(ask_required_text "$prompt_message" "$default_value")"
    if validate_image_name "$value"; then
      printf '%s' "$value"
      return 0
    fi
    print_line "이미지 이름 형식이 올바르지 않습니다. 예: postgres-chuseok22:17-pgvector-postgis"
  done
}

is_port_available() {
  port="$1"

  if command -v lsof >/dev/null 2>&1; then
    ! lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi

  if command -v ss >/dev/null 2>&1; then
    ! ss -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "(^|:|\.)${port}$"
    return $?
  fi

  if command -v netstat >/dev/null 2>&1; then
    ! netstat -an 2>/dev/null | grep -i 'listen' | grep -Eq "[.:]${port}[[:space:]]"
    return $?
  fi

  print_line "포트 검사 도구(lsof, ss, netstat)를 찾지 못했습니다. 포트 충돌 검사를 건너뜁니다."
  return 0
}

is_port_already_selected() {
  port="$1"
  case " $SELECTED_HOST_PORTS " in
    *" $port "*) return 0 ;;
    *) return 1 ;;
  esac
}

remember_port() {
  port="$1"
  SELECTED_HOST_PORTS="$SELECTED_HOST_PORTS $port"
}

ask_host_port() {
  prompt_message="$1"
  default_value="$2"
  value=""

  while true; do
    value="$(ask_required_text "$prompt_message" "$default_value")"

    if ! validate_port_number "$value"; then
      print_line "포트는 1부터 65535 사이의 숫자여야 합니다."
      continue
    fi

    if is_port_already_selected "$value"; then
      print_line "이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요."
      continue
    fi

    if ! is_port_available "$value"; then
      print_line "포트 $value 는 이미 사용 중입니다. 다른 포트를 입력하세요."
      continue
    fi

    remember_port "$value"
    printf '%s' "$value"
    return 0
  done
}

yaml_single_quote() {
  value="$1"
  escaped_value="$(printf '%s' "$value" | sed "s/'/''/g")"
  printf "'%s'" "$escaped_value"
}


prepare_file_for_write() {
  target_file="$1"
  target_directory="$(dirname "$target_file")"

  mkdir -p "$target_directory"

  if [ ! -e "$target_file" ]; then
    return 0
  fi

  print_empty_line
  print_line "이미 파일이 존재합니다: $target_file"

  if ! ask_yes_no "이 파일을 덮어쓸까요?" "n"; then
    print_line "파일 생성을 건너뜁니다: $target_file"
    return 1
  fi

  if ask_yes_no "덮어쓰기 전에 백업할까요?" "y"; then
    backup_file="${target_file}.bak.${BACKUP_TIMESTAMP}"
    cp "$target_file" "$backup_file"
    print_line "백업 생성: $backup_file"
  fi

  return 0
}

write_postgres_dockerfile() {
  target_file="$DOCKER_COMPOSE_ROOT/postgres/Dockerfile"

  if ! prepare_file_for_write "$target_file"; then
    return 0
  fi

  cat > "$target_file" <<'EOF'
FROM postgres:17-bookworm

ENV TZ=Asia/Seoul

ARG PGVECTOR_VERSION=v0.8.2

# PostgreSQL 17 기반 로컬 개발용 이미지
# - pgvector: 소스 빌드 방식으로 설치
# - PostGIS: PostgreSQL 17용 Debian 패키지로 설치
# - postgis: shp2pgsql, raster2pgsql 등 CLI 도구 사용 목적
# - make OPTFLAGS="": 다른 CPU 환경에서 Illegal instruction 가능성 감소
# - 빌드 후 불필요한 빌드 도구 제거
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        git \
        build-essential \
        postgresql-server-dev-17 \
        postgresql-17-postgis-3 \
        postgresql-17-postgis-3-scripts \
        postgis && \
    update-ca-certificates && \
    git clone --depth 1 --branch "${PGVECTOR_VERSION}" https://github.com/pgvector/pgvector.git /tmp/pgvector && \
    cd /tmp/pgvector && \
    make OPTFLAGS="" && \
    make install && \
    rm -rf /tmp/pgvector && \
    apt-get remove --purge -y \
        build-essential \
        git \
        postgresql-server-dev-17 && \
    apt-get autoremove -y && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*
EOF

  print_line "생성 완료: $target_file"
}

write_postgres_compose() {
  postgres_user="$1"
  postgres_password="$2"
  postgres_database="$3"
  postgres_host_port="$4"
  postgres_image_name="$5"
  postgres_container_name="$6"

  target_file="$DOCKER_COMPOSE_ROOT/postgres/docker-compose.yml"

  if ! prepare_file_for_write "$target_file"; then
    return 0
  fi

  postgres_password_yaml="$(yaml_single_quote "$postgres_password")"

  cat > "$target_file" <<EOF
services:
  postgres:
    build:
      context: .
      dockerfile: Dockerfile

    image: ${postgres_image_name}
    container_name: ${postgres_container_name}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      POSTGRES_USER: ${postgres_user}
      POSTGRES_PASSWORD: ${postgres_password_yaml}
      POSTGRES_DB: ${postgres_database}
      PGDATA: /var/lib/postgresql/data/pgdata

    ports:
      - "${postgres_host_port}:5432"

    volumes:
      - ../../volumes/postgres:/var/lib/postgresql/data

    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${postgres_user} -d ${postgres_database}"]
      interval: 10s
      timeout: 5s
      retries: 5
EOF

  print_line "생성 완료: $target_file"
}

write_mongodb_compose() {
  mongo_root_username="$1"
  mongo_root_password="$2"
  mongo_host_port="$3"
  mongo_image_name="$4"
  mongo_container_name="$5"

  target_file="$DOCKER_COMPOSE_ROOT/mongodb/docker-compose.yml"

  if ! prepare_file_for_write "$target_file"; then
    return 0
  fi

  mongo_root_password_yaml="$(yaml_single_quote "$mongo_root_password")"

  cat > "$target_file" <<EOF
services:
  mongodb:
    image: ${mongo_image_name}
    container_name: ${mongo_container_name}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      MONGO_INITDB_ROOT_USERNAME: ${mongo_root_username}
      MONGO_INITDB_ROOT_PASSWORD: ${mongo_root_password_yaml}

    ports:
      - "${mongo_host_port}:27017"

    volumes:
      - ../../volumes/mongodb/db:/data/db
      - ../../volumes/mongodb/configdb:/data/configdb

    healthcheck:
      test:
        [
          "CMD-SHELL",
          "mongosh --quiet --username \"\$\${MONGO_INITDB_ROOT_USERNAME}\" --password \"\$\${MONGO_INITDB_ROOT_PASSWORD}\" --authenticationDatabase admin --eval 'db.adminCommand({ ping: 1 }).ok' | grep -x 1"
        ]
      interval: 10s
      timeout: 5s
      retries: 5
EOF

  print_line "생성 완료: $target_file"
}

write_redis_compose() {
  redis_password="$1"
  redis_host_port="$2"
  redis_image_name="$3"
  redis_container_name="$4"
  redis_bind_mode="$5"
  redis_aof_enabled="$6"

  target_file="$DOCKER_COMPOSE_ROOT/redis/docker-compose.yml"

  if ! prepare_file_for_write "$target_file"; then
    return 0
  fi

  redis_password_yaml="$(yaml_single_quote "$redis_password")"

  if [ "$redis_bind_mode" = "external" ]; then
    redis_port_mapping="${redis_host_port}:6379"
  else
    redis_port_mapping="127.0.0.1:${redis_host_port}:6379"
  fi

  if [ "$redis_aof_enabled" = "yes" ]; then
    redis_appendonly_value="yes"
  else
    redis_appendonly_value="no"
  fi

  cat > "$target_file" <<EOF
services:
  redis:
    image: ${redis_image_name}
    container_name: ${redis_container_name}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      REDIS_PASSWORD: ${redis_password_yaml}

    command:
      - sh
      - -c
      - exec redis-server --requirepass "\$\${REDIS_PASSWORD}" --appendonly ${redis_appendonly_value} --dir /data

    ports:
      - "${redis_port_mapping}"

    volumes:
      - ../../volumes/redis:/data

    healthcheck:
      test: ["CMD-SHELL", "REDISCLI_AUTH=\"\$\${REDIS_PASSWORD}\" redis-cli ping | grep PONG"]
      interval: 10s
      timeout: 5s
      retries: 5
EOF

  print_line "생성 완료: $target_file"
}

create_directories() {
  if [ "$SELECT_POSTGRES" = true ]; then
    mkdir -p "$DOCKER_COMPOSE_ROOT/postgres"
    mkdir -p "$VOLUME_ROOT/postgres"
  fi

  if [ "$SELECT_MONGODB" = true ]; then
    mkdir -p "$DOCKER_COMPOSE_ROOT/mongodb"
    mkdir -p "$VOLUME_ROOT/mongodb/db"
    mkdir -p "$VOLUME_ROOT/mongodb/configdb"
  fi

  if [ "$SELECT_REDIS" = true ]; then
    mkdir -p "$DOCKER_COMPOSE_ROOT/redis"
    mkdir -p "$VOLUME_ROOT/redis"
  fi
}

select_databases() {
  selected_value=""
  normalized_value=""

  print_section "설치 대상 선택"
  print_line "선택 가능 값: all, postgres, mongodb, redis"
  print_line "여러 개는 comma로 구분할 수 있습니다. 예: postgres,redis"

  selected_value="$(ask_text "설치할 DB" "all")"
  normalized_value="$(printf '%s' "$selected_value" | tr '[:upper:]' '[:lower:]' | tr -d ' ')"

  if [ -z "$normalized_value" ]; then
    normalized_value="all"
  fi

  case ",$normalized_value," in
    *,all,*)
      SELECT_POSTGRES=true
      SELECT_MONGODB=true
      SELECT_REDIS=true
      return 0
      ;;
  esac

  case ",$normalized_value," in
    *,postgres,*) SELECT_POSTGRES=true ;;
  esac

  case ",$normalized_value," in
    *,mongodb,*) SELECT_MONGODB=true ;;
  esac

  case ",$normalized_value," in
    *,redis,*) SELECT_REDIS=true ;;
  esac

  if [ "$SELECT_POSTGRES" = false ] && [ "$SELECT_MONGODB" = false ] && [ "$SELECT_REDIS" = false ]; then
    fail "설치할 DB 선택값이 올바르지 않습니다."
  fi
}

collect_postgres_inputs() {
  print_section "PostgreSQL 설정"

  POSTGRES_USER_VALUE="$(ask_identifier "PostgreSQL username" "root")"
  POSTGRES_PASSWORD_VALUE="$(ask_required_text "PostgreSQL password" "postgres_password")"
  POSTGRES_DATABASE_VALUE="$(ask_identifier "PostgreSQL database" "postgres")"
  POSTGRES_HOST_PORT_VALUE="$(ask_host_port "PostgreSQL host port" "5432")"
  POSTGRES_IMAGE_NAME_VALUE="$(ask_image_name "PostgreSQL image name" "postgres-chuseok22:17-pgvector-postgis")"
  POSTGRES_CONTAINER_NAME_VALUE="$(ask_container_name "PostgreSQL container name" "postgres")"

  write_postgres_dockerfile
  write_postgres_compose \
    "$POSTGRES_USER_VALUE" \
    "$POSTGRES_PASSWORD_VALUE" \
    "$POSTGRES_DATABASE_VALUE" \
    "$POSTGRES_HOST_PORT_VALUE" \
    "$POSTGRES_IMAGE_NAME_VALUE" \
    "$POSTGRES_CONTAINER_NAME_VALUE"
}

collect_mongodb_inputs() {
  print_section "MongoDB 설정"

  MONGODB_ROOT_USERNAME_VALUE="$(ask_identifier "MongoDB root username" "root")"
  MONGODB_ROOT_PASSWORD_VALUE="$(ask_required_text "MongoDB root password" "mongodb_password")"
  MONGODB_HOST_PORT_VALUE="$(ask_host_port "MongoDB host port" "27017")"
  MONGODB_IMAGE_NAME_VALUE="$(ask_image_name "MongoDB image name" "mongo:8.0")"
  MONGODB_CONTAINER_NAME_VALUE="$(ask_container_name "MongoDB container name" "mongodb")"

  write_mongodb_compose \
    "$MONGODB_ROOT_USERNAME_VALUE" \
    "$MONGODB_ROOT_PASSWORD_VALUE" \
    "$MONGODB_HOST_PORT_VALUE" \
    "$MONGODB_IMAGE_NAME_VALUE" \
    "$MONGODB_CONTAINER_NAME_VALUE"
}

collect_redis_inputs() {
  print_section "Redis 설정"

  REDIS_PASSWORD_VALUE="$(ask_required_text "Redis password" "redis_password")"
  REDIS_HOST_PORT_VALUE="$(ask_host_port "Redis host port" "6379")"
  REDIS_IMAGE_NAME_VALUE="$(ask_image_name "Redis image name" "redis:8.0-alpine")"
  REDIS_CONTAINER_NAME_VALUE="$(ask_container_name "Redis container name" "redis")"

  if ask_yes_no "Redis 외부 접근을 허용할까요? localhost only가 기본값입니다." "n"; then
    REDIS_BIND_MODE_VALUE="external"
  else
    REDIS_BIND_MODE_VALUE="local"
  fi

  if ask_yes_no "Redis AOF 영속성을 활성화할까요?" "y"; then
    REDIS_AOF_ENABLED_VALUE="yes"
  else
    REDIS_AOF_ENABLED_VALUE="no"
  fi

  write_redis_compose \
    "$REDIS_PASSWORD_VALUE" \
    "$REDIS_HOST_PORT_VALUE" \
    "$REDIS_IMAGE_NAME_VALUE" \
    "$REDIS_CONTAINER_NAME_VALUE" \
    "$REDIS_BIND_MODE_VALUE" \
    "$REDIS_AOF_ENABLED_VALUE"
}

run_compose_for_service() {
  service_name="$1"
  service_directory="$DOCKER_COMPOSE_ROOT/$service_name"
  build_option="$2"

  if [ ! -f "$service_directory/docker-compose.yml" ]; then
    fail "$service_name docker-compose.yml 파일이 없습니다: $service_directory/docker-compose.yml"
  fi

  print_section "$service_name 컨테이너 실행"

  if [ "$build_option" = "build" ]; then
    (
      cd "$service_directory"
      "${DOCKER_COMPOSE_COMMAND[@]}" up -d --build
    )
  else
    (
      cd "$service_directory"
      "${DOCKER_COMPOSE_COMMAND[@]}" up -d
    )
  fi
}

wait_for_container_health() {
  container_name="$1"
  max_attempts=30
  attempt=1

  print_line "컨테이너 상태 확인 중: $container_name"

  while [ "$attempt" -le "$max_attempts" ]; do
    health_status="$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck:{{.State.Status}}{{end}}' "$container_name" 2>/dev/null || true)"

    case "$health_status" in
      healthy)
        print_line "컨테이너 준비 완료: $container_name"
        return 0
        ;;
      unhealthy|exited|dead|no-healthcheck:exited|no-healthcheck:dead)
        fail "$container_name 상태가 비정상입니다: $health_status"
        ;;
      no-healthcheck:running)
        fail "$container_name에는 healthcheck가 정의되어 있지 않아 준비 완료 상태를 판단할 수 없습니다."
        ;;
    esac

    sleep 2
    attempt=$((attempt + 1))
  done

  fail "$container_name 컨테이너가 제한 시간 내에 준비되지 않았습니다."
}

create_postgres_extensions_if_requested() {
  if [ "$SELECT_POSTGRES" != true ] || [ "$RUN_CONTAINERS" != true ]; then
    return 0
  fi

  print_section "PostgreSQL extension 생성"

  if ! ask_yes_no "기본 DB에 PostgreSQL extension을 생성할까요?" "n"; then
    print_line "PostgreSQL extension 생성을 건너뜁니다."
    return 0
  fi

  extensions_value="$(ask_text "생성할 extension 목록(comma 구분)" "vector,postgis")"
  normalized_extensions="$(printf '%s' "$extensions_value" | tr -d ' ')"

  if [ -z "$normalized_extensions" ]; then
    print_line "extension 목록이 비어 있어 생성을 건너뜁니다."
    return 0
  fi

  wait_for_container_health "$POSTGRES_CONTAINER_NAME_VALUE"

  old_ifs="$IFS"
  IFS=','
  read -r -a extension_names <<< "$normalized_extensions"
  IFS="$old_ifs"

  for extension_name in "${extension_names[@]}"; do
    if [ -z "$extension_name" ]; then
      continue
    fi

    if ! validate_extension_name "$extension_name"; then
      print_line "유효하지 않은 extension 이름이라 건너뜁니다: $extension_name"
      continue
    fi

    quoted_extension_name="$(printf '%s' "$extension_name" | sed 's/"/""/g')"
    print_line "CREATE EXTENSION: $extension_name"

    docker exec \
      -e PGPASSWORD="$POSTGRES_PASSWORD_VALUE" \
      "$POSTGRES_CONTAINER_NAME_VALUE" \
      psql \
      -U "$POSTGRES_USER_VALUE" \
      -d "$POSTGRES_DATABASE_VALUE" \
      -v ON_ERROR_STOP=1 \
      -c "CREATE EXTENSION IF NOT EXISTS \"${quoted_extension_name}\";"
  done
}

run_selected_containers() {
  if ! ask_yes_no "파일 생성 후 docker compose up -d까지 실행할까요?" "y"; then
    RUN_CONTAINERS=false
    print_line "컨테이너 자동 실행을 건너뜁니다."
    return 0
  fi

  RUN_CONTAINERS=true

  if [ "$SELECT_POSTGRES" = true ]; then
    run_compose_for_service "postgres" "build"
  fi

  if [ "$SELECT_MONGODB" = true ]; then
    run_compose_for_service "mongodb" "no-build"
  fi

  if [ "$SELECT_REDIS" = true ]; then
    run_compose_for_service "redis" "no-build"
  fi
}

print_summary() {
  print_section "완료"
  print_line "생성 위치: $CONTAINER_DATA_DIR"

  if [ "$SELECT_POSTGRES" = true ]; then
    print_empty_line
    print_line "PostgreSQL"
    print_line "- compose: $DOCKER_COMPOSE_ROOT/postgres/docker-compose.yml"
    print_line "- Dockerfile: $DOCKER_COMPOSE_ROOT/postgres/Dockerfile"
    print_line "- volume: $VOLUME_ROOT/postgres"
    print_line "- host: localhost"
    print_line "- port: $POSTGRES_HOST_PORT_VALUE"
    print_line "- database: $POSTGRES_DATABASE_VALUE"
    print_line "- username: $POSTGRES_USER_VALUE"
  fi

  if [ "$SELECT_MONGODB" = true ]; then
    print_empty_line
    print_line "MongoDB"
    print_line "- compose: $DOCKER_COMPOSE_ROOT/mongodb/docker-compose.yml"
    print_line "- volume db: $VOLUME_ROOT/mongodb/db"
    print_line "- volume configdb: $VOLUME_ROOT/mongodb/configdb"
    print_line "- host: localhost"
    print_line "- port: $MONGODB_HOST_PORT_VALUE"
    print_line "- username: $MONGODB_ROOT_USERNAME_VALUE"
    print_line "- authSource: admin"
  fi

  if [ "$SELECT_REDIS" = true ]; then
    print_empty_line
    print_line "Redis"
    print_line "- compose: $DOCKER_COMPOSE_ROOT/redis/docker-compose.yml"
    print_line "- volume: $VOLUME_ROOT/redis"
    if [ "$REDIS_BIND_MODE_VALUE" = "external" ]; then
      print_line "- bind: 0.0.0.0"
    else
      print_line "- bind: 127.0.0.1"
    fi
    print_line "- port: $REDIS_HOST_PORT_VALUE"
  fi

  print_empty_line
  print_line "Docker Compose 명령어: ${DOCKER_COMPOSE_COMMAND[*]}"
}

main() {
  require_tty
  detect_docker_compose

  print_section "Docker DB 자동 세팅"
  print_line "설치 경로: $CONTAINER_DATA_DIR"
  print_line "사용 Compose 명령어: ${DOCKER_COMPOSE_COMMAND[*]}"

  select_databases
  create_directories

  if [ "$SELECT_POSTGRES" = true ]; then
    collect_postgres_inputs
  fi

  if [ "$SELECT_MONGODB" = true ]; then
    collect_mongodb_inputs
  fi

  if [ "$SELECT_REDIS" = true ]; then
    collect_redis_inputs
  fi

  run_selected_containers
  create_postgres_extensions_if_requested
  print_summary
}

main "$@"
