# Infra Automation

`infra-automation`은 외부 서버 또는 로컬 개발 환경에서 Docker 기반 데이터베이스/메시지 브로커 컨테이너를 빠르게 구성하기 위한 자동화 스크립트 저장소입니다.

현재 제공하는 자동화는 다음을 대상으로 합니다.

- PostgreSQL
- MongoDB
- Redis
- RabbitMQ

이 스크립트는 실행 시 사용자에게 필요한 값을 입력받고, 선택한 설치 위치에 DB별 `docker-compose.yml` 파일을 자동 생성합니다. 최종 확인에서 선택하면 컨테이너 실행까지 진행합니다.

---

## 1. 주요 기능

- 설치 위치 선택 가능 (기본값: 사용자 홈 경로의 `ContainerData`)
- 화살표와 스페이스로 고르는 설치 화면, 파일 생성 전 최종 확인
- 기본값으로 빠르게 설정하거나 항목별로 직접 설정
- PostgreSQL, MongoDB, Redis, RabbitMQ 설치 대상 선택 가능
- 이미 설치된 항목은 선택할 수 없게 표시
- DB별 username, password, database, port, image name, container name 입력 가능
- Docker Compose v2 `docker compose` / v1 `docker-compose` 자동 감지
- 기존 compose 파일 존재 시 덮어쓰기 여부 확인
- 덮어쓰기 전 백업 여부 확인
- 기존 container name 충돌 검사
- host port 충돌 검사
- PostgreSQL custom image 자동 빌드
- PostgreSQL `pgvector`, `PostGIS` 사용 가능 이미지 생성
- PostgreSQL extension 생성 여부 선택
- MongoDB root 계정 생성
- Redis password 설정
- Redis localhost-only 바인딩 기본값 제공
- Redis AOF 영속성 설정 선택 가능
- RabbitMQ 관리 UI 포함, STOMP/Web-STOMP 사용 여부 선택 가능

---

## 2. 생성되는 폴더 구조

선택한 설치 위치에 아래 구조가 생성됩니다. 이 문서의 경로는 모두 기본 위치인 `~/ContainerData` 기준입니다.

```text
~/ContainerData
├── docker-compose
│   ├── postgres
│   │   ├── docker-compose.yml
│   │   └── Dockerfile
│   ├── mongodb
│   │   └── docker-compose.yml
│   ├── redis
│   │   └── docker-compose.yml
│   └── rabbitmq
│       ├── docker-compose.yml
│       └── enabled_plugins      # STOMP 사용 시에만 생성
└── volumes
    ├── postgres
    ├── mongodb
    │   ├── db
    │   └── configdb
    ├── redis
    └── rabbitmq
```

각 역할은 다음과 같습니다.

| 경로 | 역할 |
|---|---|
| `~/ContainerData/docker-compose/postgres` | PostgreSQL 실행 설정 및 custom image Dockerfile |
| `~/ContainerData/docker-compose/mongodb` | MongoDB 실행 설정 |
| `~/ContainerData/docker-compose/redis` | Redis 실행 설정 |
| `~/ContainerData/docker-compose/rabbitmq` | RabbitMQ 실행 설정 및 플러그인 목록 |
| `~/ContainerData/volumes/postgres` | PostgreSQL 실제 데이터 저장소 |
| `~/ContainerData/volumes/mongodb/db` | MongoDB 실제 데이터 저장소 |
| `~/ContainerData/volumes/mongodb/configdb` | MongoDB 내부 config 데이터 저장소 |
| `~/ContainerData/volumes/redis` | Redis AOF/RDB 데이터 저장소 |
| `~/ContainerData/volumes/rabbitmq` | RabbitMQ 큐, 메시지, 계정 데이터 저장소 |

---

## 3. 사전 요구사항

실행 대상 서버 또는 로컬 환경에 다음이 설치되어 있어야 합니다.

- Docker
- Docker Compose
- Node.js 18.18 이상 (npx 실행에 필요)

스크립트는 아래 명령어 중 사용 가능한 것을 자동으로 감지합니다.

```bash
docker compose
```

또는

```bash
docker-compose
```

Docker daemon이 실행 중이어야 합니다.

---

## 4. 실행 방법

Node.js와 Docker/Docker Compose가 설치되어 있다면 OS에 관계없이 동일한 명령으로 실행합니다.

```bash
npx @chuseok22/infra-automation docker-db
```

특정 버전을 고정해서 실행하려면 다음과 같이 버전을 명시합니다.

```bash
npx @chuseok22/infra-automation@1.0.0 docker-db
```

macOS, Linux, Windows(PowerShell/cmd), WSL2, Git Bash 모두 동일한 명령으로 동작합니다.

---

## 5. 설치 과정

### 설치 위치

```text
? 어디에 설치할까요? (↑↓ 이동, 엔터 선택)
❯ ~/ContainerData (기본)
  직접 입력
```

직접 입력할 때는 `/volume1/docker`처럼 절대 경로를 쓰거나 `~/my-data`처럼 `~`로 시작하는 경로를 입력합니다. 쓰기 권한이 없으면 이유를 알려주고 다시 묻습니다.

- 설치 위치를 바꿔도 같은 항목을 하나 더 설치할 수는 없습니다.
- 기존에 설치한 데이터는 새 위치로 옮기지 않습니다.
- macOS와 Windows에서는 Docker Desktop의 파일 공유 설정에 포함된 위치여야 합니다.

### 설치할 항목

```text
? 설치할 항목을 선택하세요 (↑↓ 이동, 스페이스 선택/해제, a 전체, 엔터 다음)
❯◉ MongoDB
 ◉ RabbitMQ
 - PostgreSQL (이미 설치됨)
 - Redis (이미 설치됨)
```

설치할 수 있는 항목은 처음부터 모두 선택되어 있습니다. 필요 없는 항목은 스페이스로 해제합니다.

### 설정 방식

항목마다 다음 중에서 고릅니다.

- **기본값으로 빠르게:** 비밀번호만 입력합니다. 포트나 컨테이너 이름의 기본값을 이미 쓰고 있으면 그 항목만 다시 묻습니다.
- **직접 설정:** 모든 값을 하나씩 입력합니다.

### 최종 확인

입력한 내용을 보여준 뒤 진행 방법을 묻습니다. 여기서 진행을 선택하기 전에는 폴더나 파일을 만들지 않습니다.

```text
? 이대로 진행할까요? (↑↓ 이동, 엔터 선택)
❯ 파일 생성 후 컨테이너 실행
  파일만 생성
  처음부터 다시 입력
  취소
```

---

## 6. PostgreSQL 설정

PostgreSQL 선택 시 다음 값을 입력받습니다.

| 항목 | 기본값 | 설명 |
|---|---:|---|
| username | `root` | PostgreSQL 기본 사용자 |
| password | `postgres_password` | PostgreSQL 비밀번호 |
| database | `postgres` | 최초 생성할 기본 DB |
| host port | `5432` | host에서 접근할 포트 |
| image name | `postgres-chuseok22:17-pgvector-postgis` | custom PostgreSQL image 이름 |
| container name | `postgres` | 컨테이너 이름 |

생성되는 PostgreSQL 이미지는 다음 기준으로 구성됩니다.

- `postgres:17-bookworm` 기반
- PostgreSQL 17 사용
- Debian `bookworm` 계열 고정
- `pgvector v0.8.2` 소스 빌드 설치
- `PostGIS` PostgreSQL 17용 패키지 설치
- `shp2pgsql`, `raster2pgsql` 등 PostGIS CLI 유틸리티 포함
- `PGDATA=/var/lib/postgresql/data/pgdata` 적용

PostgreSQL 데이터는 아래 경로에 저장됩니다.

```text
~/ContainerData/volumes/postgres/pgdata
```

### PostgreSQL extension 생성

컨테이너 실행 후 기본 DB에 extension을 생성할지 선택할 수 있습니다.

```text
기본 DB에 PostgreSQL extension을 생성할까요? [y/N]:
```

기본값은 `N`입니다.

생성할 extension 목록도 입력할 수 있습니다.

```text
생성할 extension 목록(comma 구분) [vector,postgis]:
```

예시:

```text
vector,postgis,pgcrypto,uuid-ossp,pg_trgm
```

extension 이름은 안전을 위해 다음 형식만 허용됩니다.

```text
영문, 숫자, underscore, hyphen
```

---

## 7. MongoDB 설정

MongoDB 선택 시 다음 값을 입력받습니다.

| 항목 | 기본값 | 설명 |
|---|---:|---|
| root username | `root` | MongoDB root 사용자 |
| root password | `mongodb_password` | MongoDB root 비밀번호 |
| host port | `27017` | host에서 접근할 포트 |
| image name | `mongo:8.0` | MongoDB image |
| container name | `mongodb` | 컨테이너 이름 |

MongoDB root 계정은 `admin` database에 생성됩니다.

접속 URI 예시:

```text
mongodb://root:mongodb_password@localhost:27017/admin?authSource=admin
```

Spring Boot에서 특정 app database에 root 계정으로 접근하려면 다음 형식을 사용할 수 있습니다.

```yaml
spring:
  data:
    mongodb:
      uri: mongodb://root:mongodb_password@localhost:27017/app_db?authSource=admin
```

MongoDB 데이터는 아래 경로에 저장됩니다.

```text
~/ContainerData/volumes/mongodb/db
~/ContainerData/volumes/mongodb/configdb
```

---

## 8. Redis 설정

Redis 선택 시 다음 값을 입력받습니다.

| 항목 | 기본값 | 설명 |
|---|---:|---|
| password | `redis_password` | Redis 비밀번호 |
| host port | `6379` | host에서 접근할 포트 |
| image name | `redis:8.0-alpine` | Redis image |
| container name | `redis` | 컨테이너 이름 |
| external access | `no` | 외부 접근 허용 여부 |
| AOF persistence | `yes` | AOF 영속성 활성화 여부 |

Redis는 공식 이미지 기준으로 `REDIS_PASSWORD` 환경변수만으로 비밀번호가 자동 적용되지 않습니다.  
따라서 스크립트는 `redis-server --requirepass` 명령을 사용해 password를 설정합니다.

기본 포트 바인딩은 localhost-only입니다.

```yaml
127.0.0.1:6379:6379
```

외부 접근을 허용하면 다음과 같이 설정됩니다.

```yaml
6379:6379
```

Redis 데이터는 아래 경로에 저장됩니다.

```text
~/ContainerData/volumes/redis
```

---

## 9. RabbitMQ 설정

RabbitMQ 선택 시 다음 값을 입력받습니다.

| 항목 | 기본값 | 설명 |
|---|---:|---|
| username | `root` | 관리자 계정 |
| password | `rabbitmq_password` | 관리자 비밀번호 |
| AMQP host port | `5672` | 애플리케이션 접속 포트 |
| 관리 UI host port | `15672` | 브라우저 관리 화면 포트 |
| STOMP/Web-STOMP | `yes` | STOMP 플러그인 사용 여부 |
| STOMP host port | `61613` | STOMP 사용 시에만 입력 |
| Web-STOMP host port | `15674` | STOMP 사용 시에만 입력 |
| image name | `rabbitmq:3.13-management-alpine` | RabbitMQ image |
| container name | `rabbitmq` | 컨테이너 이름 |

RabbitMQ 데이터는 아래 경로에 저장됩니다.

```text
~/ContainerData/volumes/rabbitmq
```

주의할 점:

- RabbitMQ는 hostname별로 데이터 폴더를 구분합니다. compose의 `hostname: rabbitmq`를 바꾸거나 지우면 기존 큐와 메시지가 보이지 않습니다.
- username과 password는 데이터 폴더가 비어 있는 첫 실행에만 적용됩니다. 이후 비밀번호는 관리 UI나 아래 명령으로 변경합니다.

```bash
docker exec -it rabbitmq rabbitmqctl change_password root {new_password}
```

- 재시작 후에도 메시지를 유지하려면 durable 큐에 persistent 메시지로 발행해야 합니다.

---

## 10. 기존 파일 처리 방식

이미 대상 compose 파일이 존재하면 스크립트가 덮어쓰기 여부를 물어봅니다.

```text
이미 파일이 존재합니다: /home/user/ContainerData/docker-compose/postgres/docker-compose.yml
이 파일을 덮어쓸까요? [y/N]:
```

`docker-compose.yml` 덮어쓰기를 거부하면 기존 파일로 실행하며, 이번에 입력한 값은 적용되지 않습니다. 완료 요약에도 이 사실을 표시합니다. PostgreSQL의 `Dockerfile`과 RabbitMQ의 `enabled_plugins`는 덮어쓰기 여부를 따로 물어봅니다.

덮어쓰기를 선택하면 백업 여부를 추가로 물어봅니다.

```text
덮어쓰기 전에 백업할까요? [Y/n]:
```

백업을 선택하면 다음 형식으로 백업 파일이 생성됩니다.

```text
docker-compose.yml.bak.YYYYMMDD_HHMMSS
```

---

## 11. 기존 컨테이너 충돌 처리

### 같은 Compose 프로젝트

Docker Compose는 폴더 이름과 서비스 이름이 같으면, 다른 위치에서 만든 컨테이너도 같은 것으로 보고 교체합니다.
그래서 이런 컨테이너가 있는 항목은 `이미 설치됨`으로 표시하고 선택할 수 없게 합니다. 모든 항목이 설치되어 있으면 안내 후 종료합니다.

### 같은 컨테이너 이름

입력한 `container_name`과 같은 이름의 컨테이너가 이미 있으면 다른 이름을 입력하도록 다시 묻습니다.

기존 컨테이너를 자동 삭제하지 않는 이유는 데이터 손실이나 예상하지 못한 서비스 중단을 막기 위해서입니다.

기존 컨테이너를 삭제하려면 직접 확인 후 제거합니다.

```bash
docker ps -a
docker rm {container_name}
```

---

## 12. 포트 충돌 검사

스크립트는 host port 입력 시 사용 중인 포트인지 검사합니다.

지원하는 검사 도구:

- `lsof`
- `ss`
- `netstat`

이미 사용 중인 포트를 입력하면 다른 포트 입력을 요구합니다.

---

## 13. 컨테이너 실행

최종 확인에서 `파일 생성 후 컨테이너 실행`을 선택하면 컨테이너까지 실행합니다. `파일만 생성`을 선택하면 나중에 직접 실행할 수 있습니다.

PostgreSQL은 Dockerfile 빌드가 필요하므로 아래와 같이 실행됩니다.

```bash
docker compose up -d --build
```

MongoDB, Redis, RabbitMQ는 공식 이미지를 사용하므로 아래와 같이 실행됩니다.

```bash
docker compose up -d
```

---

## 14. 수동 실행 명령어

자동 실행을 건너뛴 경우 아래 명령어로 직접 실행할 수 있습니다.

### PostgreSQL

```bash
cd ~/ContainerData/docker-compose/postgres
docker compose up -d --build
```

### MongoDB

```bash
cd ~/ContainerData/docker-compose/mongodb
docker compose up -d
```

### Redis

```bash
cd ~/ContainerData/docker-compose/redis
docker compose up -d
```

### RabbitMQ

```bash
cd ~/ContainerData/docker-compose/rabbitmq
docker compose up -d
```

Docker Compose v1 환경에서는 `docker compose` 대신 `docker-compose`를 사용합니다.

---

## 15. 접속 확인

### PostgreSQL

```bash
docker exec -it postgres psql -U root -d postgres
```

사용 가능한 extension 확인:

```bash
docker exec -it postgres psql -U root -d postgres -c "SELECT name, default_version FROM pg_available_extensions ORDER BY name;"
```

현재 DB에 생성된 extension 확인:

```bash
docker exec -it postgres psql -U root -d postgres -c "SELECT extname, extversion FROM pg_extension ORDER BY extname;"
```

### MongoDB

```bash
docker exec -it mongodb mongosh "mongodb://root:mongodb_password@localhost:27017/admin?authSource=admin"
```

접속 후:

```javascript
db.adminCommand({ ping: 1 })
```

### Redis

비밀번호 없이 접근하면 실패해야 정상입니다.

```bash
docker exec -it redis redis-cli ping
```

비밀번호 포함 접근:

```bash
docker exec -it redis redis-cli -a redis_password ping
```

정상 응답:

```text
PONG
```

### RabbitMQ

```bash
docker exec -it rabbitmq rabbitmq-diagnostics check_port_connectivity
```

관리 UI는 `http://localhost:15672`에서 접속합니다.

---

## 16. 데이터 초기화

컨테이너만 제거하려면 각 DB compose 폴더에서 다음 명령을 실행합니다.

```bash
docker compose down
```

데이터까지 삭제하려면 `~/ContainerData/volumes` 아래의 해당 DB 폴더를 삭제해야 합니다.

### PostgreSQL 데이터 초기화

```bash
cd ~/ContainerData/docker-compose/postgres
docker compose down
rm -rf ~/ContainerData/volumes/postgres
mkdir -p ~/ContainerData/volumes/postgres
docker compose up -d --build
```

### MongoDB 데이터 초기화

```bash
cd ~/ContainerData/docker-compose/mongodb
docker compose down
rm -rf ~/ContainerData/volumes/mongodb/db
rm -rf ~/ContainerData/volumes/mongodb/configdb
mkdir -p ~/ContainerData/volumes/mongodb/db
mkdir -p ~/ContainerData/volumes/mongodb/configdb
docker compose up -d
```

### Redis 데이터 초기화

```bash
cd ~/ContainerData/docker-compose/redis
docker compose down
rm -rf ~/ContainerData/volumes/redis
mkdir -p ~/ContainerData/volumes/redis
docker compose up -d
```

### RabbitMQ 데이터 초기화

```bash
cd ~/ContainerData/docker-compose/rabbitmq
docker compose down
rm -rf ~/ContainerData/volumes/rabbitmq
mkdir -p ~/ContainerData/volumes/rabbitmq
docker compose up -d
```

> 데이터 삭제 명령은 되돌릴 수 없습니다. 실행 전에 반드시 필요한 데이터인지 확인해야 합니다.

---

## 17. 보안 주의사항

이 스크립트는 로컬 개발 환경 또는 개인 서버 초기 세팅 편의를 목적으로 합니다.

주의할 점:

- 비밀번호는 숨김 입력하지 않습니다.
- 생성된 `docker-compose.yml`에 비밀번호가 평문으로 저장됩니다.
- 외부에 repository나 compose 파일을 공유할 경우 비밀번호가 노출될 수 있습니다.
- Redis는 기본적으로 `127.0.0.1`에만 바인딩합니다.
- RabbitMQ의 AMQP, 관리 UI, STOMP 포트는 모든 네트워크 인터페이스에 열립니다.
- 외부 접근을 허용할 경우 방화벽, 보안 그룹, 네트워크 접근 제어를 별도로 설정해야 합니다.
- 운영 환경에서 그대로 사용하려면 secret 관리, 백업 정책, 네트워크 접근 정책을 별도로 설계해야 합니다.

---

## 18. 현재 설계 기준

이 자동화는 다음 기준으로 작성되었습니다.

| 기준 | 결정 |
|---|---|
| 설치 위치 | 직접 선택, 기본값 `~/ContainerData` |
| 스크립트 형태 | TypeScript 기반 npm CLI (`@chuseok22/infra-automation`) |
| 실행 방식 | `npx @chuseok22/infra-automation docker-db` |
| DB 구조 | PostgreSQL, MongoDB, Redis, RabbitMQ compose 분리 |
| volume 관리 | DB별 bind mount 사용 |
| PostgreSQL image | custom image build |
| MongoDB image | official `mongo:8.0` |
| Redis image | official `redis:8.0-alpine` |
| RabbitMQ image | official `rabbitmq:3.13-management-alpine` |
| Redis password | `redis-server --requirepass` |
| Redis network | localhost-only 기본 |
| 기존 파일 | 덮어쓰기 전 사용자 확인 |
| 기존 컨테이너 충돌 | 자동 삭제하지 않고 선택하지 못하게 표시 |
| 포트 충돌 | 사전 검사 |
| 자동 실행 | 최종 확인에서 선택, 기본값 실행 |

---

## 19. Repository 구조

이 저장소는 `@chuseok22/infra-automation`이라는 단일 npm CLI 패키지로 관리되며, 기능은 서브커맨드로 구분됩니다.

```text
infra-automation
├── src/
│   ├── index.ts
│   ├── commands/
│   │   └── docker-db/
│   └── lib/
├── tests/
├── package.json
└── README.md
```

향후 `server-init`, `deploy`, `backup` 등이 추가되면 동일 패키지의 서브커맨드로 확장됩니다.

```bash
npx @chuseok22/infra-automation docker-db
npx @chuseok22/infra-automation server-init   # 추후 추가
```

---

## 20. 라이선스

필요에 따라 repository에 라이선스를 추가할 수 있습니다.

개인/팀 내부용이면 라이선스를 생략할 수 있습니다.  
공개 repository로 배포할 계획이면 `MIT License` 같은 permissive license를 고려할 수 있습니다.
