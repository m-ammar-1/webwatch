import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Stores persistent health heartbeats for background subsystems
 * (e.g. 'monitoring_scheduler' and 'email_service') in PostgreSQL.
 */
@Entity({ name: 'system_heartbeats' })
export class SystemHeartbeat {
  @PrimaryColumn({ name: 'service_key', type: 'varchar', length: 64 })
  serviceKey: string;

  @Column({ name: 'last_run_at', type: 'timestamptz', nullable: true })
  lastRunAt: Date | null;

  @Column({ name: 'last_success_at', type: 'timestamptz', nullable: true })
  lastSuccessAt: Date | null;

  @Column({ name: 'last_status', type: 'varchar', length: 32, default: 'IDLE' })
  lastStatus: string;

  @Column({ name: 'targets_processed', type: 'integer', default: 0 })
  targetsProcessed: number;

  @Column({ name: 'successful_checks', type: 'integer', default: 0 })
  successfulChecks: number;

  @Column({ name: 'failed_checks', type: 'integer', default: 0 })
  failedChecks: number;

  @Column({ name: 'last_duration_ms', type: 'integer', nullable: true })
  lastDurationMs: number | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
