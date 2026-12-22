import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueImpressions1760000005000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE banners ADD COLUMN uniqueImpressions integer NOT NULL DEFAULT 0');
    // Keep distinct viewers even after their delivery and rotation history expires.
    await queryRunner.query(`CREATE TABLE banner_viewers (
      bannerId text NOT NULL REFERENCES banners(id) ON DELETE CASCADE,
      clientId text NOT NULL,
      PRIMARY KEY (bannerId, clientId)
    ) WITHOUT ROWID`);
    await queryRunner.query(`INSERT INTO banner_viewers (bannerId, clientId)
      SELECT bannerId, clientId FROM banner_history WHERE impressions > 0`);
    await queryRunner.query(`UPDATE banners SET uniqueImpressions = (
      SELECT COUNT(*) FROM banner_viewers WHERE bannerId = banners.id
    )`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE banner_viewers');
    await queryRunner.query('ALTER TABLE banners DROP COLUMN uniqueImpressions');
  }
}
