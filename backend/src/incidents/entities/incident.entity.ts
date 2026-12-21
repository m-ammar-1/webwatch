import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { MonitoredTarget } from '../../targets/entities/monitored-target.entity';

export enum IncidentStatus {
  ONGOING = 'ONGOING',
  RESOLVED = 'RESOLVED',
}

/**
 * Tracks a downtime incident from when a target becomes DOWN until it recovers.
 * Only one ONGOING incident should exist per target at any time.
 */
@Entity({ name: 'incidents' })
@Index('IDX_incidents_target_status', ['targetId', 'status'])
@Index('IDX_incidents_started_at', ['startedAt'])
export class Incident {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'target_id', type: 'uuid' })
  targetId: string;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({
    type: 'enum',
    enum: IncidentStatus,
    enumName: 'incidents_status_enum',
    default: IncidentStatus.ONGOING,
  })
  status: IncidentStatus;

  @Column({ type: 'text' })
  description: string;

  @Column({ name: 'down_notified_at', type: 'timestamptz', nullable: true })
  downNotifiedAt: Date | null;

  @Column({ name: 'recovery_notified_at', type: 'timestamptz', nullable: true })
  recoveryNotifiedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  // Cascade delete: deleting a target removes all of its incidents
  @ManyToOne(() => MonitoredTarget, (target) => target.incidents, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'target_id' })
  target: MonitoredTarget;
}
