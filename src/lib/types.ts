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

export type ComposeCommand = string[];

export interface DbSelection {
  postgres: boolean;
  mongodb: boolean;
  redis: boolean;
}
