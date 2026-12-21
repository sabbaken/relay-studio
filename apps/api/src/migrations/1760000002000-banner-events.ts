import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BannerEvents1760000002000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE banners ADD COLUMN impressions integer NOT NULL DEFAULT 0');
    await queryRunner.query('ALTER TABLE banners ADD COLUMN clicks integer NOT NULL DEFAULT 0');
    await queryRunner.query('CREATE TABLE banner_clients (id text PRIMARY KEY, lastUsedAt integer NOT NULL)');
    await queryRunner.query('CREATE INDEX banner_clients_last_used ON banner_clients (lastUsedAt)');
    await queryRunner.query(`CREATE TABLE banner_history (
      clientId text NOT NULL REFERENCES banner_clients(id) ON DELETE CASCADE,
      bannerId text NOT NULL REFERENCES banners(id) ON DELETE CASCADE,
      impressions integer NOT NULL, lastShownAt integer NOT NULL,
      PRIMARY KEY (clientId, bannerId)
    )`);
    await queryRunner.query(`CREATE TABLE banner_deliveries (
      id text PRIMARY KEY,
      clientId text NOT NULL REFERENCES banner_clients(id) ON DELETE CASCADE,
      bannerId text NOT NULL REFERENCES banners(id) ON DELETE CASCADE,
      impressions integer NOT NULL DEFAULT 0,
      clicks integer NOT NULL DEFAULT 0
    )`);
    await queryRunner.query('CREATE INDEX banner_deliveries_client ON banner_deliveries (clientId)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE banner_deliveries');
    await queryRunner.query('DROP TABLE banner_history');
    await queryRunner.query('DROP TABLE banner_clients');
    await queryRunner.query('ALTER TABLE banners DROP COLUMN clicks');
    await queryRunner.query('ALTER TABLE banners DROP COLUMN impressions');
  }
}
