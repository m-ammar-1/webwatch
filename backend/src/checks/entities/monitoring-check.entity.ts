import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { MonitoredTarget } from '../../targets/entities/monitored-target.entity';

export enum CheckStatus {
  UP = 'UP',
  DOWN = 'DOWN',
}

/**
 * Records the result of a single HTTP availability check (scheduled or manual).
 * All checkedAt timestamps are stored in UTC (timestamptz).
 */
@Entity({ name: 'monitoring_checks' })
@Index('IDX_checks_target_checked_at', ['targetId', 'checkedAt'])
export class MonitoringCheck {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'target_id', type: 'uuid' })
  targetId: string;

  @Column({
    type: 'enum',
    enum: CheckStatus,
    enumName: 'monitoring_checks_status_enum',
  })
  status: CheckStatus;

  @Column({ name: 'response_time', type: 'integer', nullable: true })
  responseTime: number | null;

  @Column({ name: 'http_status_code', type: 'integer', nullable: true })
  httpStatusCode: number | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({
    name: 'checked_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  checkedAt: Date;

  // Cascade delete: deleting a target removes all of its check history
  @ManyToOne(() => MonitoredTarget, (target) => target.checks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'target_id' })
  target: MonitoredTarget;
}
