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
