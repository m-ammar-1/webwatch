import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { MonitoringCheck } from '../../checks/entities/monitoring-check.entity';
import { Incident } from '../../incidents/entities/incident.entity';

/**
 * Represents a website or API endpoint registered by a user for monitoring.
 * Belongs to one User and has many MonitoringChecks and Incidents.
 */
@Entity({ name: 'monitored_targets' })
@Unique('UQ_targets_user_url', ['userId', 'url'])
@Index('IDX_targets_user_id', ['userId'])
@Index('IDX_targets_is_active', ['isActive'])
export class MonitoredTarget {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text' })
  url: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'is_public', type: 'boolean', default: false })
  isPublic: boolean;

  @Column({
    name: 'public_slug',
    type: 'varchar',
    length: 120,
    unique: true,
    nullable: true,
  })
  publicSlug: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  // Cascade delete: deleting a user removes all of their targets
  @ManyToOne(() => User, (user) => user.targets, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => MonitoringCheck, (check) => check.target)
  checks: MonitoringCheck[];

  @OneToMany(() => Incident, (incident) => incident.target)
  incidents: Incident[];
}
