import 'dotenv/config';
import { DataSource, DataSourceOptions } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { SystemHeartbeat } from '../monitoring/entities/system-heartbeat.entity';

const databaseUrl = process.env.DATABASE_URL?.trim();
const useSsl =
  process.env.DB_SSL === 'true' ||
  Boolean(databaseUrl && databaseUrl.includes('sslmode=require')) ||
  (Boolean(databaseUrl) && process.env.NODE_ENV === 'production');

/**
 * Shared TypeORM configuration used by both NestJS and the TypeORM migration CLI.
 * Supports either DATABASE_URL (Neon / Render cloud PostgreSQL with SSL)
 * or individual DB_HOST / DB_PORT / DB_USERNAME / DB_PASSWORD / DB_NAME variables locally.
 * synchronize is intentionally false so all schema changes go through explicit migrations.
 */
export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  ...(databaseUrl
    ? { url: databaseUrl }
    : {
        host: process.env.DB_HOST || '127.0.0.1',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        username: process.env.DB_USERNAME || 'postgres',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'webwatch',
      }),
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  entities: [User, MonitoredTarget, MonitoringCheck, Incident, SystemHeartbeat],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: false,
};

const dataSource = new DataSource(dataSourceOptions);

export default dataSource;
