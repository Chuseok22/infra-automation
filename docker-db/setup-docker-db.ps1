#!/usr/bin/env pwsh
param([switch]$TestMode)

$ErrorActionPreference = 'Stop'
# PowerShell 7.4+에서는 $PSNativeCommandUseErrorActionPreference 기본값이 $true라
# $ErrorActionPreference='Stop'과 결합되면 docker/docker-compose 같은 네이티브 명령의
# 비정상 종료가 즉시 종료성 예외로 throw된다. 그러면 아래 Get-DockerComposeCommand의
# $LASTEXITCODE 기반 분기(특히 docker compose v2 실패 시 docker-compose v1로 폴백하는
# 로직)에 도달하지 못하고 스크립트가 죽는다. 이를 막기 위해 명시적으로 끈다.
$PSNativeCommandUseErrorActionPreference = $false

$script:ContainerDataDir = Join-Path $HOME "ContainerData"
$script:DockerComposeRoot = Join-Path $script:ContainerDataDir "docker-compose"
$script:VolumeRoot = Join-Path $script:ContainerDataDir "volumes"
$script:BackupTimestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$script:SelectedHostPorts = @()

$script:SelectPostgres = $false
$script:SelectMongodb = $false
$script:SelectRedis = $false
$script:RunContainers = $true

$script:DockerComposeCommand = @()

function Write-Line {
    param([string]$Text)
    Write-Host $Text
}

function Write-EmptyLine {
    Write-Host ""
}

function Write-Section {
    param([string]$Title)
    Write-EmptyLine
    Write-Line ("=" * 60)
    Write-Line $Title
    Write-Line ("=" * 60)
}

function Invoke-Fail {
    param([string]$Message)
    Write-EmptyLine
    Write-Line "ERROR: $Message"
    exit 1
}

function Test-RequireCommand {
    param([string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Invoke-Fail "$Name 명령어를 찾을 수 없습니다. 먼저 설치 후 다시 실행하세요."
    }
}

function Get-DockerComposeCommand {
    Test-RequireCommand "docker"

    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Invoke-Fail "Docker daemon에 접근할 수 없습니다. Docker Desktop 또는 Docker Engine이 실행 중인지 확인하세요."
    }

    docker compose version *> $null
    if ($LASTEXITCODE -eq 0) {
        $script:DockerComposeCommand = @("docker", "compose")
        return
    }

    if (Get-Command "docker-compose" -ErrorAction SilentlyContinue) {
        docker-compose version *> $null
        if ($LASTEXITCODE -eq 0) {
            $script:DockerComposeCommand = @("docker-compose")
            return
        }
    }

    Invoke-Fail "Docker Compose를 찾을 수 없습니다. docker compose 또는 docker-compose를 설치하세요."
}

function Invoke-DockerCompose {
    param([string[]]$Arguments)
    if ($script:DockerComposeCommand.Length -gt 1) {
        $subArgs = $script:DockerComposeCommand[1..($script:DockerComposeCommand.Length - 1)]
    } else {
        $subArgs = @()
    }
    & $script:DockerComposeCommand[0] @subArgs @Arguments
}

function Read-Text {
    param([string]$Prompt, [string]$Default)
    if ($Default) {
        $value = Read-Host "$Prompt [$Default]"
    } else {
        $value = Read-Host "$Prompt"
    }
    if ([string]::IsNullOrEmpty($value)) { return $Default }
    return $value
}

function Read-RequiredText {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        $value = Read-Text -Prompt $Prompt -Default $Default
        if (-not [string]::IsNullOrEmpty($value)) { return $value }
        Write-Line "값을 비워둘 수 없습니다."
    }
}

function Read-YesNo {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        if ($Default -eq "y") {
            $raw = Read-Host "$Prompt [Y/n]"
        } else {
            $raw = Read-Host "$Prompt [y/N]"
        }
        if ([string]::IsNullOrEmpty($raw)) { $raw = $Default }
        $normalized = $raw.ToLower()
        switch ($normalized) {
            "y" { return $true }
            "yes" { return $true }
            "n" { return $false }
            "no" { return $false }
            default { Write-Line "y 또는 n으로 입력하세요." }
        }
    }
}

function Test-SimpleIdentifier {
    param([string]$Value)
    return $Value -match '^[A-Za-z_][A-Za-z0-9_]*$'
}

function Test-ContainerNameFormat {
    param([string]$Value)
    return $Value -match '^[A-Za-z0-9][A-Za-z0-9_.-]*$'
}

function Test-ImageNameFormat {
    param([string]$Value)
    return $Value -match '^[A-Za-z0-9][A-Za-z0-9._:/-]*$'
}

function Test-ExtensionNameFormat {
    param([string]$Value)
    return $Value -match '^[A-Za-z_][A-Za-z0-9_-]*$'
}

function Test-PortNumberFormat {
    param([string]$Value)
    if ($Value -notmatch '^[0-9]+$') { return $false }
    # [int]$Value 직접 캐스팅은 Int32.MaxValue(2147483647)를 초과하는 all-digit
    # 문자열(예: 11자리 이상 숫자)에서 처리되지 않은 예외를 던져 스크립트 전체를
    # 크래시시킨다. bash의 [ "$value" -gt 65535 ] 는 이런 입력에서도 크래시 없이
    # 거부하므로, TryParse로 오버플로 시 예외 없이 $false를 반환하도록 한다
    # (Task 4 리뷰에서 발견된 plan-mandated 버그 수정).
    $n = 0
    if (-not [int]::TryParse($Value, [ref]$n)) { return $false }
    return ($n -ge 1 -and $n -le 65535)
}

function Test-PortAvailable {
    param([int]$Port)
    # bash 버전은 lsof/ss/netstat가 모두 없으면 경고 후 "사용 가능"으로 간주하고 계속
    # 진행한다. 이 함수는 Get-NetTCPConnection(Windows 전용 cmdlet) 하나만 사용하며,
    # 이 cmdlet 자체가 없는 비-Windows pwsh 환경에서는 -ErrorAction SilentlyContinue가
    # command-not-found 예외를 막지 못해 스크립트 전체가 예외로 종료된다(경고 후
    # 계속 진행하지 않음). 실제 타깃인 Windows에서는 cmdlet이 항상 존재하므로 무해하다.
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return (-not $conn)
}

function Test-PortAlreadySelected {
    param([int]$Port)
    return $script:SelectedHostPorts -contains $Port
}

function Add-SelectedPort {
    param([int]$Port)
    $script:SelectedHostPorts += $Port
}

function Read-HostPort {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        $value = Read-RequiredText -Prompt $Prompt -Default $Default

        if (-not (Test-PortNumberFormat $value)) {
            Write-Line "포트는 1부터 65535 사이의 숫자여야 합니다."
            continue
        }

        $portInt = [int]$value

        if (Test-PortAlreadySelected $portInt) {
            Write-Line "이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요."
            continue
        }

        if (-not (Test-PortAvailable $portInt)) {
            Write-Line "포트 $value 는 이미 사용 중입니다. 다른 포트를 입력하세요."
            continue
        }

        Add-SelectedPort $portInt
        return $value
    }
}

function Format-YamlSingleQuote {
    param([string]$Value)
    $escaped = $Value -replace "'", "''"
    return "'$escaped'"
}

function Initialize-FileForWrite {
    param([string]$TargetFile)

    $dir = Split-Path $TargetFile -Parent
    New-Item -ItemType Directory -Force -Path $dir | Out-Null

    if (-not (Test-Path $TargetFile)) { return $true }

    Write-EmptyLine
    Write-Line "이미 파일이 존재합니다: $TargetFile"

    if (-not (Read-YesNo -Prompt "이 파일을 덮어쓸까요?" -Default "n")) {
        Write-Line "파일 생성을 건너뜁니다: $TargetFile"
        return $false
    }

    if (Read-YesNo -Prompt "덮어쓰기 전에 백업할까요?" -Default "y") {
        $backupFile = "$TargetFile.bak.$($script:BackupTimestamp)"
        Copy-Item $TargetFile $backupFile
        Write-Line "백업 생성: $backupFile"
    }

    return $true
}

function Write-PostgresDockerfile {
    $targetFile = Join-Path $script:DockerComposeRoot "postgres/Dockerfile"
    if (-not (Initialize-FileForWrite $targetFile)) { return }

    $content = @'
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
'@

    [System.IO.File]::WriteAllText($targetFile, $content + "`n")
    Write-Line "생성 완료: $targetFile"
}

function Write-PostgresCompose {
    param(
        [string]$PostgresUser,
        [string]$PostgresPassword,
        [string]$PostgresDatabase,
        [string]$PostgresHostPort,
        [string]$PostgresImageName,
        [string]$PostgresContainerName
    )

    $targetFile = Join-Path $script:DockerComposeRoot "postgres/docker-compose.yml"
    if (-not (Initialize-FileForWrite $targetFile)) { return }

    $passwordYaml = Format-YamlSingleQuote $PostgresPassword

    $template = @'
services:
  postgres:
    build:
      context: .
      dockerfile: Dockerfile

    image: __IMAGE__
    container_name: __CONTAINER__
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      POSTGRES_USER: __USER__
      POSTGRES_PASSWORD: __PASSWORD__
      POSTGRES_DB: __DATABASE__
      PGDATA: /var/lib/postgresql/data/pgdata

    ports:
      - "__PORT__:5432"

    volumes:
      - ../../volumes/postgres:/var/lib/postgresql/data

    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U __USER__ -d __DATABASE__"]
      interval: 10s
      timeout: 5s
      retries: 5
'@

    $replacements = [ordered]@{
        '__IMAGE__'     = $PostgresImageName
        '__CONTAINER__' = $PostgresContainerName
        '__USER__'      = $PostgresUser
        '__PASSWORD__'  = $passwordYaml
        '__DATABASE__'  = $PostgresDatabase
        '__PORT__'      = $PostgresHostPort
    }
    $content = [regex]::Replace($template, '__[A-Z_]+__', { param($m) [string]$replacements[$m.Value] })

    [System.IO.File]::WriteAllText($targetFile, $content + "`n")
    Write-Line "생성 완료: $targetFile"
}

function Write-MongodbCompose {
    param(
        [string]$MongoRootUsername,
        [string]$MongoRootPassword,
        [string]$MongoHostPort,
        [string]$MongoImageName,
        [string]$MongoContainerName
    )

    $targetFile = Join-Path $script:DockerComposeRoot "mongodb/docker-compose.yml"
    if (-not (Initialize-FileForWrite $targetFile)) { return }

    $passwordYaml = Format-YamlSingleQuote $MongoRootPassword

    $template = @'
services:
  mongodb:
    image: __IMAGE__
    container_name: __CONTAINER__
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      MONGO_INITDB_ROOT_USERNAME: __USER__
      MONGO_INITDB_ROOT_PASSWORD: __PASSWORD__

    ports:
      - "__PORT__:27017"

    volumes:
      - ../../volumes/mongodb/db:/data/db
      - ../../volumes/mongodb/configdb:/data/configdb

    healthcheck:
      test:
        [
          "CMD-SHELL",
          "mongosh --quiet --username \"$${MONGO_INITDB_ROOT_USERNAME}\" --password \"$${MONGO_INITDB_ROOT_PASSWORD}\" --authenticationDatabase admin --eval 'db.adminCommand({ ping: 1 }).ok' | grep -x 1"
        ]
      interval: 10s
      timeout: 5s
      retries: 5
'@

    $replacements = [ordered]@{
        '__IMAGE__'     = $MongoImageName
        '__CONTAINER__' = $MongoContainerName
        '__USER__'      = $MongoRootUsername
        '__PASSWORD__'  = $passwordYaml
        '__PORT__'      = $MongoHostPort
    }
    $content = [regex]::Replace($template, '__[A-Z_]+__', { param($m) [string]$replacements[$m.Value] })

    [System.IO.File]::WriteAllText($targetFile, $content + "`n")
    Write-Line "생성 완료: $targetFile"
}

function Write-RedisCompose {
    param(
        [string]$RedisPassword,
        [string]$RedisHostPort,
        [string]$RedisImageName,
        [string]$RedisContainerName,
        [string]$RedisBindMode,
        [string]$RedisAofEnabled
    )

    $targetFile = Join-Path $script:DockerComposeRoot "redis/docker-compose.yml"
    if (-not (Initialize-FileForWrite $targetFile)) { return }

    $passwordYaml = Format-YamlSingleQuote $RedisPassword

    if ($RedisBindMode -eq "external") {
        $portMapping = "$($RedisHostPort):6379"
    } else {
        $portMapping = "127.0.0.1:$($RedisHostPort):6379"
    }

    if ($RedisAofEnabled -eq "yes") { $appendonlyValue = "yes" } else { $appendonlyValue = "no" }

    $template = @'
services:
  redis:
    image: __IMAGE__
    container_name: __CONTAINER__
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      REDIS_PASSWORD: __PASSWORD__

    command:
      - sh
      - -c
      - exec redis-server --requirepass "$${REDIS_PASSWORD}" --appendonly __AOF__ --dir /data

    ports:
      - "__PORT_MAPPING__"

    volumes:
      - ../../volumes/redis:/data

    healthcheck:
      test: ["CMD-SHELL", "REDISCLI_AUTH=\"$${REDIS_PASSWORD}\" redis-cli ping | grep PONG"]
      interval: 10s
      timeout: 5s
      retries: 5
'@

    $replacements = [ordered]@{
        '__IMAGE__'        = $RedisImageName
        '__CONTAINER__'    = $RedisContainerName
        '__PASSWORD__'     = $passwordYaml
        '__AOF__'          = $appendonlyValue
        '__PORT_MAPPING__' = $portMapping
    }
    $content = [regex]::Replace($template, '__[A-Z_]+__', { param($m) [string]$replacements[$m.Value] })

    [System.IO.File]::WriteAllText($targetFile, $content + "`n")
    Write-Line "생성 완료: $targetFile"
}

function Read-Identifier {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        $value = Read-RequiredText -Prompt $Prompt -Default $Default
        if (Test-SimpleIdentifier $value) { return $value }
        Write-Line "영문, 숫자, underscore만 사용할 수 있으며 첫 글자는 숫자가 될 수 없습니다."
    }
}

function Read-ContainerName {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        $value = Read-RequiredText -Prompt $Prompt -Default $Default
        if (Test-ContainerNameFormat $value) {
            # bash 버전은 grep -Fx(대소문자 구분)로 비교하므로, PowerShell 기본 비교 연산자(대소문자 무시)인
            # -eq 대신 대소문자 구분 -ceq를 사용해 동일한 의미론을 유지한다 (Opus 3차 검토 LOW 이슈).
            $existing = docker ps -a --format '{{.Names}}' | Where-Object { $_ -ceq $value }
            if ($existing) {
                Invoke-Fail "이미 '$value' 컨테이너가 존재합니다. 기존 컨테이너를 삭제하거나 다른 이름으로 다시 실행하세요."
            }
            return $value
        }
        Write-Line "컨테이너 이름은 영문/숫자로 시작하고 영문, 숫자, dot, underscore, hyphen만 사용할 수 있습니다."
    }
}

function Read-ImageName {
    param([string]$Prompt, [string]$Default)
    while ($true) {
        $value = Read-RequiredText -Prompt $Prompt -Default $Default
        if (Test-ImageNameFormat $value) { return $value }
        Write-Line "이미지 이름 형식이 올바르지 않습니다. 예: postgres-chuseok22:17-pgvector-postgis"
    }
}

function New-TargetDirectories {
    if ($script:SelectPostgres) {
        New-Item -ItemType Directory -Force -Path (Join-Path $script:DockerComposeRoot "postgres") | Out-Null
        New-Item -ItemType Directory -Force -Path (Join-Path $script:VolumeRoot "postgres") | Out-Null
    }
    if ($script:SelectMongodb) {
        New-Item -ItemType Directory -Force -Path (Join-Path $script:DockerComposeRoot "mongodb") | Out-Null
        New-Item -ItemType Directory -Force -Path (Join-Path $script:VolumeRoot "mongodb/db") | Out-Null
        New-Item -ItemType Directory -Force -Path (Join-Path $script:VolumeRoot "mongodb/configdb") | Out-Null
    }
    if ($script:SelectRedis) {
        New-Item -ItemType Directory -Force -Path (Join-Path $script:DockerComposeRoot "redis") | Out-Null
        New-Item -ItemType Directory -Force -Path (Join-Path $script:VolumeRoot "redis") | Out-Null
    }
}

function Select-Databases {
    Write-Section "설치 대상 선택"
    Write-Line "선택 가능 값: all, postgres, mongodb, redis"
    Write-Line "여러 개는 comma로 구분할 수 있습니다. 예: postgres,redis"

    $selected = Read-Text -Prompt "설치할 DB" -Default "all"
    # bash 버전은 tr -d ' '로 스페이스 문자만 제거한다. -replace '\s','' 는 탭 등
    # 모든 공백류를 제거해 의미가 미세하게 달라지므로, .Replace(' ','')로 범위를 맞춘다
    # (Opus 3차 검토 LOW 이슈).
    $normalized = ($selected.ToLower()).Replace(' ', '')
    if ([string]::IsNullOrEmpty($normalized)) { $normalized = "all" }
    $wrapped = ",$normalized,"

    if ($wrapped -like "*,all,*") {
        $script:SelectPostgres = $true
        $script:SelectMongodb = $true
        $script:SelectRedis = $true
        return
    }

    if ($wrapped -like "*,postgres,*") { $script:SelectPostgres = $true }
    if ($wrapped -like "*,mongodb,*") { $script:SelectMongodb = $true }
    if ($wrapped -like "*,redis,*") { $script:SelectRedis = $true }

    if (-not $script:SelectPostgres -and -not $script:SelectMongodb -and -not $script:SelectRedis) {
        Invoke-Fail "설치할 DB 선택값이 올바르지 않습니다."
    }
}

function Get-PostgresInputs {
    Write-Section "PostgreSQL 설정"

    $script:PostgresUserValue = Read-Identifier -Prompt "PostgreSQL username" -Default "root"
    $script:PostgresPasswordValue = Read-RequiredText -Prompt "PostgreSQL password" -Default "postgres_password"
    $script:PostgresDatabaseValue = Read-Identifier -Prompt "PostgreSQL database" -Default "postgres"
    $script:PostgresHostPortValue = Read-HostPort -Prompt "PostgreSQL host port" -Default "5432"
    $script:PostgresImageNameValue = Read-ImageName -Prompt "PostgreSQL image name" -Default "postgres-chuseok22:17-pgvector-postgis"
    $script:PostgresContainerNameValue = Read-ContainerName -Prompt "PostgreSQL container name" -Default "postgres"

    Write-PostgresDockerfile
    Write-PostgresCompose `
        -PostgresUser $script:PostgresUserValue `
        -PostgresPassword $script:PostgresPasswordValue `
        -PostgresDatabase $script:PostgresDatabaseValue `
        -PostgresHostPort $script:PostgresHostPortValue `
        -PostgresImageName $script:PostgresImageNameValue `
        -PostgresContainerName $script:PostgresContainerNameValue
}

function Get-MongodbInputs {
    Write-Section "MongoDB 설정"

    $script:MongodbRootUsernameValue = Read-Identifier -Prompt "MongoDB root username" -Default "root"
    $script:MongodbRootPasswordValue = Read-RequiredText -Prompt "MongoDB root password" -Default "mongodb_password"
    $script:MongodbHostPortValue = Read-HostPort -Prompt "MongoDB host port" -Default "27017"
    $script:MongodbImageNameValue = Read-ImageName -Prompt "MongoDB image name" -Default "mongo:8.0"
    $script:MongodbContainerNameValue = Read-ContainerName -Prompt "MongoDB container name" -Default "mongodb"

    Write-MongodbCompose `
        -MongoRootUsername $script:MongodbRootUsernameValue `
        -MongoRootPassword $script:MongodbRootPasswordValue `
        -MongoHostPort $script:MongodbHostPortValue `
        -MongoImageName $script:MongodbImageNameValue `
        -MongoContainerName $script:MongodbContainerNameValue
}

function Get-RedisInputs {
    Write-Section "Redis 설정"

    $script:RedisPasswordValue = Read-RequiredText -Prompt "Redis password" -Default "redis_password"
    $script:RedisHostPortValue = Read-HostPort -Prompt "Redis host port" -Default "6379"
    $script:RedisImageNameValue = Read-ImageName -Prompt "Redis image name" -Default "redis:8.0-alpine"
    $script:RedisContainerNameValue = Read-ContainerName -Prompt "Redis container name" -Default "redis"

    if (Read-YesNo -Prompt "Redis 외부 접근을 허용할까요? localhost only가 기본값입니다." -Default "n") {
        $script:RedisBindModeValue = "external"
    } else {
        $script:RedisBindModeValue = "local"
    }

    if (Read-YesNo -Prompt "Redis AOF 영속성을 활성화할까요?" -Default "y") {
        $script:RedisAofEnabledValue = "yes"
    } else {
        $script:RedisAofEnabledValue = "no"
    }

    Write-RedisCompose `
        -RedisPassword $script:RedisPasswordValue `
        -RedisHostPort $script:RedisHostPortValue `
        -RedisImageName $script:RedisImageNameValue `
        -RedisContainerName $script:RedisContainerNameValue `
        -RedisBindMode $script:RedisBindModeValue `
        -RedisAofEnabled $script:RedisAofEnabledValue
}

function Invoke-ComposeForService {
    param([string]$ServiceName, [string]$BuildOption)

    $serviceDirectory = Join-Path $script:DockerComposeRoot $ServiceName
    $composeFile = Join-Path $serviceDirectory "docker-compose.yml"

    if (-not (Test-Path $composeFile)) {
        Invoke-Fail "$ServiceName docker-compose.yml 파일이 없습니다: $composeFile"
    }

    Write-Section "$ServiceName 컨테이너 실행"

    Push-Location $serviceDirectory
    try {
        if ($BuildOption -eq "build") {
            Invoke-DockerCompose -Arguments @("up", "-d", "--build")
        } else {
            Invoke-DockerCompose -Arguments @("up", "-d")
        }
        # $PSNativeCommandUseErrorActionPreference=$false 설정 때문에 docker compose
        # 실패가 예외로 전파되지 않는다. bash 원본은 set -euo pipefail로 up -d 실패 시
        # 즉시 중단되므로, 동일한 패리티를 위해 종료 코드를 직접 확인한다.
        if ($LASTEXITCODE -ne 0) {
            Invoke-Fail "$ServiceName 컨테이너 실행에 실패했습니다 (exit code: $LASTEXITCODE)"
        }
    } finally {
        Pop-Location
    }
}

function Wait-ContainerHealth {
    param([string]$ContainerName)

    $maxAttempts = 30
    $attempt = 1

    Write-Line "컨테이너 상태 확인 중: $ContainerName"

    while ($attempt -le $maxAttempts) {
        $healthStatus = docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck:{{.State.Status}}{{end}}' $ContainerName 2>$null

        switch -Regex ($healthStatus) {
            '^healthy$' {
                Write-Line "컨테이너 준비 완료: $ContainerName"
                return
            }
            '^(unhealthy|exited|dead|no-healthcheck:exited|no-healthcheck:dead)$' {
                Invoke-Fail "$ContainerName 상태가 비정상입니다: $healthStatus"
            }
            '^no-healthcheck:running$' {
                Invoke-Fail "$ContainerName 에는 healthcheck가 정의되어 있지 않아 준비 완료 상태를 판단할 수 없습니다."
            }
        }

        Start-Sleep -Seconds 2
        $attempt++
    }

    Invoke-Fail "$ContainerName 컨테이너가 제한 시간 내에 준비되지 않았습니다."
}

function New-PostgresExtensionsIfRequested {
    if (-not $script:SelectPostgres -or -not $script:RunContainers) { return }

    Write-Section "PostgreSQL extension 생성"

    if (-not (Read-YesNo -Prompt "기본 DB에 PostgreSQL extension을 생성할까요?" -Default "n")) {
        Write-Line "PostgreSQL extension 생성을 건너뜁니다."
        return
    }

    $extensionsValue = Read-Text -Prompt "생성할 extension 목록(comma 구분)" -Default "vector,postgis"
    # bash tr -d ' '와 동일하게 스페이스 문자만 제거 (Opus 3차 검토 LOW 이슈)
    $normalizedExtensions = $extensionsValue.Replace(' ', '')

    if ([string]::IsNullOrEmpty($normalizedExtensions)) {
        Write-Line "extension 목록이 비어 있어 생성을 건너뜁니다."
        return
    }

    Wait-ContainerHealth -ContainerName $script:PostgresContainerNameValue

    $extensionNames = $normalizedExtensions -split ','

    foreach ($extensionName in $extensionNames) {
        if ([string]::IsNullOrEmpty($extensionName)) { continue }

        if (-not (Test-ExtensionNameFormat $extensionName)) {
            Write-Line "유효하지 않은 extension 이름이라 건너뜁니다: $extensionName"
            continue
        }

        $quotedExtensionName = $extensionName -replace '"', '""'
        Write-Line "CREATE EXTENSION: $extensionName"

        docker exec `
            -e "PGPASSWORD=$($script:PostgresPasswordValue)" `
            $script:PostgresContainerNameValue `
            psql `
            -U $script:PostgresUserValue `
            -d $script:PostgresDatabaseValue `
            -v ON_ERROR_STOP=1 `
            -c "CREATE EXTENSION IF NOT EXISTS `"$quotedExtensionName`";"

        # bash 원본은 set -euo pipefail로 이 psql 실패 시 스크립트 전체가 즉시
        # 중단된다. 동일한 패리티를 위해 경고만 남기고 계속 진행하지 않고 중단한다.
        if ($LASTEXITCODE -ne 0) {
            Invoke-Fail "extension 생성 실패: $extensionName (exit code: $LASTEXITCODE)"
        }
    }
}

function Invoke-SelectedContainers {
    if (-not (Read-YesNo -Prompt "파일 생성 후 docker compose up -d까지 실행할까요?" -Default "y")) {
        $script:RunContainers = $false
        Write-Line "컨테이너 자동 실행을 건너뜁니다."
        return
    }

    $script:RunContainers = $true

    if ($script:SelectPostgres) { Invoke-ComposeForService -ServiceName "postgres" -BuildOption "build" }
    if ($script:SelectMongodb) { Invoke-ComposeForService -ServiceName "mongodb" -BuildOption "no-build" }
    if ($script:SelectRedis) { Invoke-ComposeForService -ServiceName "redis" -BuildOption "no-build" }
}

function Write-Summary {
    Write-Section "완료"
    Write-Line "생성 위치: $script:ContainerDataDir"

    if ($script:SelectPostgres) {
        Write-EmptyLine
        Write-Line "PostgreSQL"
        Write-Line "- compose: $(Join-Path $script:DockerComposeRoot 'postgres/docker-compose.yml')"
        Write-Line "- Dockerfile: $(Join-Path $script:DockerComposeRoot 'postgres/Dockerfile')"
        Write-Line "- volume: $(Join-Path $script:VolumeRoot 'postgres')"
        Write-Line "- host: localhost"
        Write-Line "- port: $script:PostgresHostPortValue"
        Write-Line "- database: $script:PostgresDatabaseValue"
        Write-Line "- username: $script:PostgresUserValue"
    }

    if ($script:SelectMongodb) {
        Write-EmptyLine
        Write-Line "MongoDB"
        Write-Line "- compose: $(Join-Path $script:DockerComposeRoot 'mongodb/docker-compose.yml')"
        Write-Line "- volume db: $(Join-Path $script:VolumeRoot 'mongodb/db')"
        Write-Line "- volume configdb: $(Join-Path $script:VolumeRoot 'mongodb/configdb')"
        Write-Line "- host: localhost"
        Write-Line "- port: $script:MongodbHostPortValue"
        Write-Line "- username: $script:MongodbRootUsernameValue"
        Write-Line "- authSource: admin"
    }

    if ($script:SelectRedis) {
        Write-EmptyLine
        Write-Line "Redis"
        Write-Line "- compose: $(Join-Path $script:DockerComposeRoot 'redis/docker-compose.yml')"
        Write-Line "- volume: $(Join-Path $script:VolumeRoot 'redis')"
        if ($script:RedisBindModeValue -eq "external") {
            Write-Line "- bind: 0.0.0.0"
        } else {
            Write-Line "- bind: 127.0.0.1"
        }
        Write-Line "- port: $script:RedisHostPortValue"
    }

    Write-EmptyLine
    Write-Line "Docker Compose 명령어: $($script:DockerComposeCommand -join ' ')"
}

function Main {
    Get-DockerComposeCommand

    Write-Section "Docker DB 자동 세팅"
    Write-Line "설치 경로: $script:ContainerDataDir"
    Write-Line "사용 Compose 명령어: $($script:DockerComposeCommand -join ' ')"

    Select-Databases
    New-TargetDirectories

    if ($script:SelectPostgres) { Get-PostgresInputs }
    if ($script:SelectMongodb) { Get-MongodbInputs }
    if ($script:SelectRedis) { Get-RedisInputs }

    Invoke-SelectedContainers
    New-PostgresExtensionsIfRequested
    Write-Summary
}

if (-not $TestMode) {
    Main
}
