import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductLogos1760000004000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE products ADD COLUMN logoId TEXT REFERENCES assets(id)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE products DROP COLUMN logoId');
  }
}
