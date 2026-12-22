import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AssetRevisions1760000003000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE assets ADD COLUMN revision TEXT');
  }

  async down(queryRunner: QueryRunner) {
    const updatedAssets = await queryRunner.query('SELECT id FROM assets WHERE revision IS NOT NULL LIMIT 1');
    if (updatedAssets.length) throw new Error('Cannot remove asset revisions while replaced images use them');
    await queryRunner.query('ALTER TABLE assets DROP COLUMN revision');
  }
}
