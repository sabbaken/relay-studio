import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Assets1760000001000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('CREATE TABLE assets (id text PRIMARY KEY NOT NULL, name text NOT NULL, mimeType text NOT NULL)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE assets');
  }
}
