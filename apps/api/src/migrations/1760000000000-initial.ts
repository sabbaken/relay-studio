import { MigrationInterface, QueryRunner } from 'typeorm';

export class Initial1760000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('CREATE TABLE "products" ("id" TEXT PRIMARY KEY NOT NULL, "name" TEXT NOT NULL, "url" TEXT NOT NULL)');
    await queryRunner.query(`CREATE TABLE "banners" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "targetProductId" TEXT NOT NULL REFERENCES "products" ("id") ON DELETE RESTRICT,
      "format" TEXT NOT NULL CHECK ("format" IN ('square', 'wide', 'strip')),
      "draft" TEXT NOT NULL,
      "published" TEXT,
      "publishedFormat" TEXT,
      "publishedTargetProductId" TEXT REFERENCES "products" ("id") ON DELETE RESTRICT
    )`);
    await queryRunner.query('CREATE INDEX "banners_published_format" ON "banners" ("publishedFormat")');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE "banners"');
    await queryRunner.query('DROP TABLE "products"');
  }
}
