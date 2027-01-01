export interface PostgresConfig {
  user: string;
  password: string;
  database: string;
  hostPort: number;
  imageName: string;
  containerName: string;
}

export interface MongoConfig {
  rootUsername: string;
  rootPassword: string;
  hostPort: number;
  imageName: string;
  containerName: string;
}

export interface RedisConfig {
  password: string;
  hostPort: number;
  imageName: string;
  containerName: string;
  bindMode: 'local' | 'external';
  aofEnabled: boolean;
}

export interface RabbitmqStompConfig {
  stompPort: number;
  webStompPort: number;
}

export interface RabbitmqConfig {
  user: string;
  password: string;
  amqpPort: number;
  managementPort: number;
  stomp?: RabbitmqStompConfig;
  imageName: string;
  containerName: string;
}

export type ComposeCommand = string[];

export interface DbSelection {
  postgres: boolean;
  mongodb: boolean;
  redis: boolean;
  rabbitmq: boolean;
}

export type ServiceName = keyof DbSelection;

// quick: 비밀번호만 묻고 나머지는 기본값을 쓴다. 기본값을 쓸 수 없는 항목만 다시 묻는다.
export type SetupMode = 'quick' | 'custom';

export interface InstallPaths {
  root: string;
  composeRoot: string;
  volumeRoot: string;
}
