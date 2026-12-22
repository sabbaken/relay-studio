import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('assets')
export class Asset {
  @PrimaryColumn('text')
  id!: string;

  @Column('text')
  name!: string;

  @Column('text')
  mimeType!: string;

  @Column('text', { nullable: true })
  revision!: string | null;
}
