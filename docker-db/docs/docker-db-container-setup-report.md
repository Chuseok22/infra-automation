# Docker 기반 로컬 DB 컨테이너 세팅 보고서

## 1. 문서 목적

이 문서는 로컬 및 다른 서버 환경에서 PostgreSQL, MongoDB, Redis를 Docker 컨테이너로 구성하기 위해 진행한 설계 내용을 정리한 보고서다.

목표는 단순히 현재 Mac 로컬 환경에서만 DB를 띄우는 것이 아니라, 추후 다른 서버에서도 동일한 구조를 빠르게 재현할 수 있도록 폴더 구조, Compose 구성 기준, 이미지 선택 기준, 데이터 영속화 방식, 자동화 스크립트 설계 기준을 명확히 정리하는 것이다.

본 문서는 코드 전문을 포함하지 않고, 외부 개발자가 해당 구성이 왜 이렇게 작성되었는지 이해할 수 있도록 설계 판단과 운영 기준을 중심으로 설명한다.

---

## 2. 전체 설계 방향

이번 DB 컨테이너 구성은 다음 기준을 따른다.

| 기준 | 내용 |
|---|---|
| 실행 방식 | Docker Compose 기반 |
| 구성 대상 | PostgreSQL, MongoDB, Redis |
| 설치 위치 | 사용자 홈 경로의 `ContainerData` |
| Compose 파일 위치 | `ContainerData/docker-compose` 하위 DB별 폴더 |
| 실제 데이터 위치 | `ContainerData/volumes` 하위 DB별 폴더 |
| Git 관리 여부 | 로컬 전용 사용 기준, `.env`와 `.gitignore`는 사용하지 않음 |
| 비밀번호 관리 | `docker-compose.yml`에 직접 작성 |
| 자동화 목표 | GitHub raw script를 `curl | bash` 방식으로 실행하여 자동 세팅 |
| DB별 독립성 | PostgreSQL, MongoDB, Redis를 각각 독립 Compose 파일로 관리 |

초기에는 `.env`를 분리하는 구조도 검토했으나, 최종적으로 사용자가 로컬 전용으로만 사용할 계획이므로 `.env`를 사용하지 않고 Compose 파일 내부에 값을 직접 작성하는 방식으로 결정했다.

---

## 3. 최종 폴더 구조

최종적으로 다음 구조를 기준으로 구성했다.

```text
~/ContainerData
├── docker-compose
│   ├── postgres
│   │   ├── docker-compose.yml
│   │   └── Dockerfile
│   ├── mongodb
│   │   └── docker-compose.yml
│   └── redis
│       └── docker-compose.yml
└── volumes
    ├── postgres
    ├── mongodb
    │   ├── db
    │   └── configdb
    └── redis
```

### 3.1 폴더 역할

| 경로 | 역할 |
|---|---|
| `~/ContainerData/docker-compose/postgres` | PostgreSQL Compose 파일 및 Dockerfile 저장 |
| `~/ContainerData/docker-compose/mongodb` | MongoDB Compose 파일 저장 |
| `~/ContainerData/docker-compose/redis` | Redis Compose 파일 저장 |
| `~/ContainerData/volumes/postgres` | PostgreSQL 실제 데이터 저장 |
| `~/ContainerData/volumes/mongodb/db` | MongoDB 실제 DB 데이터 저장 |
| `~/ContainerData/volumes/mongodb/configdb` | MongoDB 내부 config 데이터 저장 |
| `~/ContainerData/volumes/redis` | Redis AOF/RDB 데이터 저장 |

이 구조는 Compose 설정 파일과 실제 데이터 파일을 명확히 분리한다. 컨테이너를 삭제하거나 재생성해도 `volumes` 하위 데이터는 유지되며, DB별 설정 파일도 서로 독립적으로 관리할 수 있다.

---

## 4. DB별 Compose 분리 기준

DB를 하나의 통합 Compose 파일로 관리하는 방식도 가능하지만, 최종적으로 DB별 Compose 파일을 분리하는 방식을 선택했다.

### 4.1 분리 구성의 장점

| 장점 | 설명 |
|---|---|
| 독립 실행 가능 | PostgreSQL만 rebuild하거나 Redis만 재시작 가능 |
| 장애 범위 분리 | 특정 DB 설정 변경이 다른 DB에 영향을 주지 않음 |
| 구조 가독성 | DB별 파일이 작아져 관리가 쉬움 |
| 재사용성 | 필요한 DB만 선택적으로 다른 서버에 세팅 가능 |
| PostgreSQL 빌드 분리 | PostgreSQL만 Dockerfile build가 필요하므로 독립 관리가 유리 |

### 4.2 통합 Compose를 선택하지 않은 이유

통합 Compose는 `docker compose up -d` 한 번으로 전체 DB를 올릴 수 있다는 장점이 있다. 그러나 현재 목표는 DB별 설정을 명확히 나누고, 다른 서버에서도 필요한 DB만 선택적으로 설치할 수 있게 하는 것이다. 따라서 독립 Compose 구조가 더 적합하다고 판단했다.

---

## 5. PostgreSQL 구성 기준

## 5.1 PostgreSQL 버전 선택

PostgreSQL은 `17` 버전을 기준으로 구성했다.

선택 기준은 다음과 같다.

| 기준 | 판단 |
|---|---|
| 최신성 | PostgreSQL 17은 충분히 최신 major version |
| 안정성 | PostgreSQL 18보다 검증 기간이 길고 extension 호환성이 안정적 |
| 지원 기간 | 장기적으로 로컬 개발에 충분한 지원 기간 확보 |
| extension 호환성 | pgvector, PostGIS와 조합하기 적합 |
| 운영 유사성 | 일반적인 Spring Boot 백엔드 개발 환경에서 무난한 선택 |

최신 major인 PostgreSQL 18도 검토 대상이었지만, 현재 목적은 최신 기능 실험이 아니라 안정적인 로컬 개발 DB 구성이므로 PostgreSQL 17을 유지하는 것이 적절하다고 판단했다.

---

## 5.2 Dockerfile을 사용하는 이유

PostgreSQL은 MongoDB, Redis와 달리 별도 Dockerfile을 사용한다.

이유는 다음 extension과 라이브러리를 이미지에 포함해야 하기 때문이다.

| 항목 | 목적 |
|---|---|
| `pgvector` | embedding vector 저장 및 유사도 검색 |
| `PostGIS` | 위치 기반 데이터 처리, 공간 index, 거리 계산 |
| `postgis` CLI | `shp2pgsql`, `raster2pgsql` 등 유틸리티 사용 가능 |

즉, Dockerfile은 PostgreSQL 서버 자체를 실행하기 위한 것이 아니라, PostgreSQL 공식 이미지를 기반으로 필요한 extension 파일을 이미지 안에 설치하기 위한 목적이다.

---

## 5.3 PostgreSQL base image

PostgreSQL base image는 다음 기준으로 결정했다.

```text
postgres:17-bookworm
```

선택 이유는 다음과 같다.

| 기준 | 설명 |
|---|---|
| PostgreSQL major 고정 | `17` 계열로 고정하여 예측 가능성 확보 |
| OS 계열 고정 | `bookworm`을 명시하여 Debian 계열 변경으로 인한 패키지 호환 문제 방지 |
| extension 설치 안정성 | Debian 패키지 기반으로 PostGIS 설치 가능 |

`postgres:17`처럼 OS 계열을 생략하면 추후 underlying Debian 버전이 바뀔 수 있다. extension 설치가 포함된 이미지에서는 OS 계열을 명확히 고정하는 것이 더 안정적이다.

---

## 5.4 pgvector 설치 기준

pgvector는 패키지 설치가 아니라 소스 빌드 방식으로 설치한다.

선택 기준은 다음과 같다.

| 항목 | 내용 |
|---|---|
| 버전 | `v0.8.2` |
| 설치 방식 | GitHub source clone 후 `make`, `make install` |
| 빌드 옵션 | `make OPTFLAGS=""` |

`OPTFLAGS=""`를 사용하는 이유는 CPU instruction 호환성 문제를 줄이기 위해서다. 특정 CPU에 최적화된 instruction으로 빌드되면 다른 환경에서 실행 시 문제가 발생할 수 있으므로, 재사용 가능한 Docker 이미지 관점에서 더 안전한 빌드 옵션을 선택했다.

---

## 5.5 PostGIS 설치 기준

PostGIS는 PostgreSQL 17에 맞는 Debian 패키지를 설치한다.

설치 대상은 다음이다.

| 패키지 | 목적 |
|---|---|
| `postgresql-17-postgis-3` | PostgreSQL 17용 PostGIS extension library |
| `postgresql-17-postgis-3-scripts` | `CREATE EXTENSION postgis`에 필요한 SQL/control 파일 |
| `postgis` | PostGIS 관련 CLI 도구 |

PostGIS는 모든 프로젝트에 반드시 필요한 것은 아니지만, 위치 기반 서비스나 지도, 거리 계산, 좌표 검색을 사용할 가능성이 있다면 로컬 이미지에 포함해두는 것이 유용하다.

---

## 5.6 `postgresql-contrib` 제거 결정

초기에는 `pgcrypto`, `uuid-ossp`, `citext`, `pg_trgm`, `btree_gin`, `btree_gist`, `unaccent` 등을 고려하여 `postgresql-contrib` 패키지를 포함하는 안을 검토했다.

하지만 최종 Dockerfile에서는 `postgresql-contrib`를 제거했다.

이유는 Debian `bookworm` 기준에서 `postgresql-contrib`가 특정 PostgreSQL 기본 버전의 메타 패키지로 연결될 수 있어 PostgreSQL 17 이미지에서 버전 혼동 가능성이 있기 때문이다.

현재 구성에서는 다음 원칙을 따른다.

```text
Dockerfile은 pgvector와 PostGIS 설치에 집중한다.
기타 extension은 컨테이너 실행 후 pg_available_extensions로 확인하고 필요한 DB에서 직접 CREATE EXTENSION 한다.
```

---

## 5.7 init.sql 제거 결정

초기에는 `init.sql`을 통해 `CREATE EXTENSION`을 자동 실행하는 구조도 검토했다.

그러나 최종적으로는 `init.sql`을 사용하지 않는 방식으로 결정했다.

이유는 다음과 같다.

| 이유 | 설명 |
|---|---|
| init script는 최초 1회만 실행 | PostgreSQL data directory가 비어 있을 때만 실행됨 |
| 새 DB에는 자동 적용되지 않음 | 나중에 생성하는 database에는 extension이 자동 생성되지 않음 |
| DB별 명시성이 낮아짐 | 어떤 DB에 어떤 extension이 들어갔는지 추적이 어려워질 수 있음 |
| 운영 유사성 | 운영 환경에서도 DB별 migration이나 명시적 SQL로 extension을 생성하는 경우가 많음 |

따라서 최종 기준은 다음이다.

```text
Dockerfile: extension 파일 설치
DB별 SQL: 필요한 database에서 직접 CREATE EXTENSION
```

자동화 스크립트에서는 PostgreSQL 컨테이너 실행 후 사용자가 원할 경우 기본 DB에 extension을 생성할 수 있도록 선택지를 제공한다.

---

## 5.8 PostgreSQL image 이름

커스텀 이미지 이름은 다음을 기본값으로 설정했다.

```text
postgres-chuseok22:17-pgvector-postgis
```

`postgres:17` 같은 이름은 공식 PostgreSQL 이미지와 혼동될 수 있으므로 사용하지 않는 것이 좋다.

이미지명에 다음 정보를 포함했다.

| 요소 | 의미 |
|---|---|
| `postgres-chuseok22` | 사용자 커스텀 PostgreSQL 이미지 |
| `17` | PostgreSQL major version |
| `pgvector-postgis` | 포함된 주요 extension |

이렇게 하면 `docker images` 조회 시 공식 이미지와 커스텀 이미지를 쉽게 구분할 수 있다.

---

## 5.9 PostgreSQL PGDATA 설정

PostgreSQL Compose에는 다음 환경 변수를 사용한다.

```text
PGDATA=/var/lib/postgresql/data/pgdata
```

이 값을 넣는 이유는 bind mount root와 실제 PostgreSQL data directory를 분리하기 위해서다.

### PGDATA 미사용 시

```text
~/ContainerData/volumes/postgres
├── base
├── global
├── pg_wal
├── postgresql.conf
└── ...
```

### PGDATA 사용 시

```text
~/ContainerData/volumes/postgres
└── pgdata
    ├── base
    ├── global
    ├── pg_wal
    ├── postgresql.conf
    └── ...
```

이 구조가 더 깔끔하고, mount root와 실제 DB 파일 영역이 명확히 분리된다.

---

## 5.10 PostgreSQL 포트와 컨테이너명

기본값은 다음으로 설정했다.

| 항목 | 기본값 |
|---|---|
| container name | `postgres` |
| host port | `5432` |
| container port | `5432` |
| default database | `postgres` |
| username | `root` |

단, 자동화 스크립트에서는 사용자가 직접 변경할 수 있도록 구성했다. 또한 포트가 이미 사용 중이면 다른 포트를 입력하도록 검사한다.

---

## 6. MongoDB 구성 기준

## 6.1 MongoDB 버전 선택

MongoDB는 다음 이미지를 기본값으로 사용한다.

```text
mongo:8.0
```

선택 이유는 다음과 같다.

| 기준 | 설명 |
|---|---|
| 공식 이미지 | Docker Official Image 사용 |
| 최신성 | MongoDB 8.0 계열 사용 |
| 단순성 | 별도 Dockerfile 없이 바로 실행 가능 |
| 초기 root 계정 지원 | `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD` 사용 가능 |

MongoDB는 PostgreSQL처럼 extension을 빌드할 필요가 없으므로 Dockerfile을 사용하지 않는다.

---

## 6.2 MongoDB Dockerfile을 사용하지 않는 이유

MongoDB는 현재 요구사항 기준에서 별도의 native extension이나 system package를 추가할 필요가 없다.

따라서 다음 구성이 가장 적합하다.

```text
공식 mongo 이미지 + docker-compose.yml + bind mount volume
```

Dockerfile을 추가하면 오히려 관리 포인트만 늘어난다.

---

## 6.3 MongoDB 계정 구성

최종 구성에서는 root 계정만 생성한다.

사용자에게 입력받는 값은 다음이다.

| 항목 | 설명 |
|---|---|
| root username | MongoDB admin DB에 생성되는 관리자 계정 |
| root password | 관리자 계정 비밀번호 |
| host port | 외부에서 접근할 host port |
| image name | 기본값 `mongo:8.0` |
| container name | 기본값 `mongodb` |

애플리케이션 전용 user와 database를 별도로 생성하는 구조도 검토했지만, 사용자는 root 계정만 생성하는 방향을 선택했다.

---

## 6.4 MongoDB volume 분리

MongoDB는 다음 두 경로를 host에 bind mount한다.

```text
/data/db
/data/configdb
```

Host 경로 기준으로는 다음과 같다.

```text
~/ContainerData/volumes/mongodb/db
~/ContainerData/volumes/mongodb/configdb
```

### `/data/db`

실제 MongoDB database 파일이 저장되는 기본 경로다. 일반적인 collection, index, user 정보 등이 이 경로에 저장된다.

### `/data/configdb`

MongoDB 내부 config 데이터가 저장되는 경로다. 단일 로컬 MongoDB에서는 적극적으로 사용할 일이 많지 않지만, 공식 이미지의 기본 경로를 명확히 보존하고 향후 replica set이나 sharding 실험 가능성을 고려하여 별도로 mount한다.

---

## 6.5 MongoDB 초기화 주의점

MongoDB의 root 계정 생성은 `/data/db`가 비어 있는 최초 실행 시점에만 적용된다.

즉, 이미 volume에 데이터가 존재하는 상태에서 `MONGO_INITDB_ROOT_PASSWORD`를 변경해도 기존 root 비밀번호가 자동으로 변경되지 않는다.

비밀번호나 초기 계정 설정을 완전히 다시 적용하려면 기존 MongoDB volume을 삭제한 뒤 컨테이너를 다시 올려야 한다.

---

## 7. Redis 구성 기준

## 7.1 Redis 버전 선택

Redis는 다음 이미지를 기본값으로 사용한다.

```text
redis:8.0-alpine
```

선택 이유는 다음과 같다.

| 기준 | 설명 |
|---|---|
| 공식 이미지 | Redis Official Image 사용 |
| 경량성 | Alpine 기반 이미지 사용 |
| 단순성 | Dockerfile 없이 Compose만으로 실행 가능 |
| 최신성 | Redis 8.0 계열 사용 |

단순 cache, session, token, rate limit 용도에는 Redis Stack이 아니라 기본 Redis 이미지가 적합하다.

---

## 7.2 Redis password 설정 판단

Redis는 인메모리 DB지만 비밀번호를 설정하는 쪽으로 결정했다.

이유는 다음과 같다.

| 이유 | 설명 |
|---|---|
| 네트워크 서비스 | Redis는 TCP 포트를 열고 접근하는 서버이므로 인증이 필요함 |
| 로컬 실수 방지 | 다른 프로세스나 로컬 네트워크에서 무인증 접근하는 상황 방지 |
| 운영 환경 유사성 | 운영 환경에서 Redis password를 사용하는 설정을 로컬에서 미리 검증 가능 |
| 설정 누락 방지 | Spring Boot Redis 설정에 password가 빠지는 문제를 조기에 발견 가능 |

---

## 7.3 Redis password 적용 방식

공식 `redis` 이미지는 `REDIS_PASSWORD` 환경변수만 넣는다고 자동으로 비밀번호가 적용되는 구조가 아니다.

따라서 최종 구성에서는 다음 방식을 사용한다.

```text
redis-server --requirepass <password>
```

자동화 스크립트에서는 Compose 내부에 `REDIS_PASSWORD` 환경변수를 두고, command에서 해당 값을 사용하도록 구성했다.

이 방식은 password 값을 command에 직접 하드코딩하는 것보다 관리가 명확하다.

---

## 7.4 Redis AOF 설정

Redis는 기본적으로 인메모리 DB지만, 컨테이너 재시작 후 데이터가 유지되어야 할 수 있으므로 AOF 영속성을 기본 활성화한다.

기본값은 다음이다.

```text
appendonly yes
```

AOF를 켜면 Redis에 기록되는 변경 명령이 `/data` 아래 파일로 저장된다. 컨테이너 재시작 이후에도 데이터를 복구할 수 있다.

다만 순수 cache 용도로만 사용하고, 재시작 시 데이터가 삭제되어도 상관없다면 AOF를 비활성화할 수도 있다. 자동화 스크립트에서는 AOF 활성화 여부를 사용자에게 물어본다.

---

## 7.5 Redis port bind 기준

Redis는 기본적으로 localhost only bind를 추천한다.

기본 포트 매핑은 다음 구조다.

```text
127.0.0.1:<host-port>:6379
```

이렇게 하면 같은 서버 내부에서만 Redis에 접근할 수 있고, 외부 네트워크에서는 접근할 수 없다.

사용자가 외부 접근을 허용한다고 선택하면 다음 구조로 변경된다.

```text
<host-port>:6379
```

즉, Redis는 기본적으로 보수적인 노출 정책을 적용하고, 필요한 경우에만 외부 접근을 허용하도록 설계했다.

---

## 8. Healthcheck 구성 기준

각 DB에는 healthcheck를 추가했다.

| DB | Healthcheck 기준 |
|---|---|
| PostgreSQL | `pg_isready` |
| MongoDB | `mongosh`를 통한 `db.adminCommand({ ping: 1 })` |
| Redis | `redis-cli ping` |

Healthcheck는 단순히 컨테이너 프로세스가 떠 있는지만 확인하는 것이 아니라, 실제 DB가 응답 가능한 상태인지 확인하는 데 목적이 있다.

자동화 스크립트에서도 컨테이너 실행 이후 PostgreSQL extension 생성을 진행할 경우 컨테이너 health 상태를 확인한 뒤 SQL을 실행하도록 설계했다.

---

## 9. 자동화 스크립트 설계

## 9.1 자동화 목표

최종 목표는 GitHub repository에 Bash script를 올려두고, 사용자가 다음처럼 외부에서 실행하면 DB 세팅이 자동으로 진행되는 것이다.

```bash
curl -fsSL https://raw.githubusercontent.com/{OWNER}/{REPO}/main/setup-docker-db.sh | bash
```

스크립트는 다음 작업을 수행한다.

1. `~/ContainerData` 폴더 생성
2. DB별 `docker-compose.yml` 및 PostgreSQL `Dockerfile` 생성
3. 사용자 입력 기반으로 username, password, port, image, container name 반영
4. 기존 파일이 있으면 덮어쓰기 여부 질문
5. 백업 진행 여부 질문
6. 포트 충돌 검사
7. 컨테이너 이름 충돌 검사
8. Docker Compose 명령어 자동 감지
9. 사용자가 동의하면 `docker compose up -d` 실행
10. PostgreSQL extension 생성 여부 선택 제공

---

## 9.2 Bash 단일 파일을 선택한 이유

자동화 스크립트는 Bash 단일 파일로 구현했다.

선택 이유는 다음과 같다.

| 기준 | 설명 |
|---|---|
| 추가 런타임 불필요 | Python, Node.js 같은 별도 런타임 없이 실행 가능 |
| macOS/Linux 호환성 | 대부분의 서버 환경에서 Bash 사용 가능 |
| `curl | bash` 적합 | GitHub raw URL로 바로 실행 가능 |
| Docker CLI와 연동 쉬움 | `docker`, `docker compose` 명령 호출에 적합 |

---

## 9.3 `/dev/tty` 입력 처리

`curl | bash` 방식에서는 표준입력이 스크립트 내용으로 사용된다. 따라서 일반적인 `read`는 사용자 입력을 제대로 받을 수 없다.

이를 해결하기 위해 모든 사용자 입력은 `/dev/tty`에서 직접 읽도록 설계했다.

이 결정은 `curl | bash` 방식에서 대화형 입력을 안정적으로 받기 위한 핵심 구현 포인트다.

---

## 9.4 Docker Compose 자동 감지

서버 환경에 따라 Docker Compose 명령어는 둘 중 하나일 수 있다.

```bash
docker compose
```

또는

```bash
docker-compose
```

스크립트는 다음 순서로 자동 감지한다.

1. `docker compose` 사용 가능 여부 확인
2. 불가능하면 `docker-compose` 사용 가능 여부 확인
3. 둘 다 없으면 에러 출력 후 종료

이렇게 하면 Docker Compose v2와 구버전 `docker-compose` 환경을 모두 지원할 수 있다.

---

## 9.5 설치 대상 선택

기본값은 전체 설치다.

```text
all
```

사용자는 필요에 따라 다음처럼 일부 DB만 선택할 수 있다.

```text
postgres
mongodb
redis
postgres,redis
```

이 기능을 통해 다른 서버에서 필요한 DB만 빠르게 구성할 수 있다.

---

## 9.6 기존 파일 처리 정책

기존 파일이 있는 경우 스크립트는 즉시 덮어쓰지 않는다.

처리 순서는 다음이다.

1. 기존 파일 존재 여부 확인
2. 덮어쓸지 질문
3. 사용자가 동의하면 백업 여부 질문
4. 백업 동의 시 `.bak.<timestamp>` 파일 생성
5. 새 파일 작성

이 정책은 기존 사용자의 설정을 실수로 덮어쓰는 것을 방지한다.

---

## 9.7 기존 컨테이너 충돌 처리

스크립트는 입력받은 container name이 이미 존재하는지 검사한다.

동일한 이름의 컨테이너가 이미 존재하면 자동 삭제하지 않고 중단한다.

자동 삭제를 하지 않는 이유는 기존 컨테이너가 사용 중인 데이터나 설정을 임의로 변경할 위험이 있기 때문이다.

따라서 사용자는 기존 컨테이너를 직접 삭제하거나, 다른 container name을 입력한 뒤 다시 실행해야 한다.

---

## 9.8 포트 충돌 검사

스크립트는 입력받은 host port가 이미 사용 중인지 검사한다.

가능한 경우 다음 명령어 중 사용 가능한 도구를 활용한다.

| 도구 | 사용 환경 |
|---|---|
| `lsof` | macOS, Linux |
| `ss` | Linux |
| `netstat` | 일부 Linux, macOS |

이미 사용 중인 포트라면 다른 포트를 입력하도록 요구한다.

또한 동일 실행 과정에서 PostgreSQL, MongoDB, Redis가 같은 host port를 선택하지 못하도록 내부 선택 포트도 검사한다.

---

## 9.9 PostgreSQL extension 자동 생성 옵션

PostgreSQL은 `init.sql`을 사용하지 않는 구조지만, 사용자가 원할 경우 컨테이너 실행 이후 기본 DB에 extension을 생성할 수 있도록 옵션을 제공한다.

기본값은 생성하지 않는 것이다.

사용자가 동의하면 기본 extension 목록은 다음이다.

```text
vector,postgis
```

필요하면 사용자가 comma 구분으로 extension 목록을 수정할 수 있다.

이 방식은 `init.sql`보다 유연하다. 이미 DB가 초기화된 이후에도 컨테이너 상태만 정상이라면 extension 생성을 명시적으로 수행할 수 있기 때문이다.

---

## 10. 실행 흐름

자동화 스크립트의 전체 실행 흐름은 다음과 같다.

```text
1. /dev/tty 사용 가능 여부 확인
2. Docker daemon 접근 가능 여부 확인
3. Docker Compose 명령어 자동 감지
4. 설치 대상 DB 선택
5. ContainerData 기본 폴더 생성
6. 선택한 DB별 사용자 입력 수집
7. 기존 파일 덮어쓰기 여부 확인
8. 백업 여부 확인
9. docker-compose.yml 및 Dockerfile 생성
10. 포트 충돌 검사
11. 컨테이너 이름 충돌 검사
12. docker compose up -d 실행 여부 질문
13. 선택한 DB 컨테이너 실행
14. PostgreSQL extension 생성 여부 질문
15. 최종 요약 출력
```

---

## 11. 보안 및 운영상 주의사항

## 11.1 비밀번호 입력 방식

비밀번호 입력은 숨김 처리하지 않기로 결정했다.

이유는 사용자가 명시적으로 숨김 입력을 원하지 않았기 때문이다.

다만 터미널 화면에 비밀번호가 그대로 노출되므로, 다른 사람이 화면을 볼 수 있는 환경에서는 주의가 필요하다.

---

## 11.2 Compose 파일에 비밀번호 직접 저장

현재 구성은 `.env`를 사용하지 않고 Compose 파일에 비밀번호를 직접 저장한다.

이 방식은 로컬 전용 사용에는 단순하고 편하다. 그러나 다음 상황에서는 주의해야 한다.

| 상황 | 위험 |
|---|---|
| Git에 업로드 | 비밀번호 노출 |
| 화면 공유 | Compose 파일에 비밀번호 노출 |
| 파일 백업 공유 | 민감 정보 포함 가능 |
| 서버 다중 사용자 환경 | 다른 사용자가 파일을 읽을 수 있음 |

다른 팀원이나 외부 서버에 배포할 목적이 커지면 `.env` 분리 또는 secret 관리 방식을 재검토하는 것이 좋다.

---

## 11.3 Redis 외부 노출 주의

Redis는 기본적으로 localhost only bind를 권장한다.

외부 접근을 허용하면 같은 네트워크 또는 서버 외부에서 접근 가능해질 수 있다. Redis password를 설정하더라도 외부 노출은 최소화하는 것이 좋다.

---

## 11.4 Volume 삭제 주의

컨테이너를 삭제해도 volume 데이터는 유지된다.

하지만 `~/ContainerData/volumes` 하위 폴더를 삭제하면 실제 DB 데이터가 삭제된다.

특히 다음 경로는 주의가 필요하다.

```text
~/ContainerData/volumes/postgres
~/ContainerData/volumes/mongodb
~/ContainerData/volumes/redis
```

---

## 12. 최종 구성 요약

| DB | Image | Dockerfile | Volume | Password | 기본 포트 |
|---|---|---:|---|---:|---:|
| PostgreSQL | `postgres-chuseok22:17-pgvector-postgis` | 사용 | `volumes/postgres` | 사용 | `5432` |
| MongoDB | `mongo:8.0` | 미사용 | `volumes/mongodb/db`, `volumes/mongodb/configdb` | 사용 | `27017` |
| Redis | `redis:8.0-alpine` | 미사용 | `volumes/redis` | 사용 | `6379` |

---

## 13. 최종 판단

이번 구성은 로컬 개발 환경과 다른 서버 환경 모두에서 재사용 가능한 DB 컨테이너 세팅을 목표로 한다.

핵심 설계 방향은 다음과 같다.

```text
1. DB 설정 파일과 실제 데이터 파일을 분리한다.
2. PostgreSQL은 extension 설치가 필요하므로 Dockerfile을 사용한다.
3. MongoDB와 Redis는 공식 이미지와 Compose만 사용한다.
4. DB별 Compose 파일을 분리하여 독립 실행 가능하게 한다.
5. 비밀번호, 포트, 이미지명, 컨테이너명은 사용자 입력으로 받는다.
6. 기존 파일과 컨테이너를 임의로 덮어쓰거나 삭제하지 않는다.
7. 포트 충돌과 컨테이너 이름 충돌을 사전에 검사한다.
8. GitHub raw script를 통해 외부 서버에서도 빠르게 동일 구조를 생성할 수 있게 한다.
```

이 구조는 단순한 로컬 DB 실행 환경을 넘어서, 반복 가능한 개발 인프라 세팅의 기본 형태로 사용할 수 있다.
