import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BannerSources1760000006000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`CREATE TABLE banner_source_impressions (
      bannerId text NOT NULL REFERENCES banners(id) ON DELETE CASCADE,
      source text NOT NULL,
      impressions integer NOT NULL,
      PRIMARY KEY (bannerId, source)
    ) WITHOUT ROWID`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE banner_source_impressions');
  }
}
