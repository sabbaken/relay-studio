import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Logger, NotFoundException, Param, Patch, Post, Put, Res,
  StreamableFile, UploadedFile, UseGuards, UseInterceptors, ConflictException, Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, open, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';
import { Asset } from './entities/asset.entity';
import { StudioGuard } from '../auth/studio.guard';
import { dataDir } from '../database/database.options';
import { StudioWrites } from '../database/studio-writes.service';

const mediaDir = join(dataDir, 'media');
const imageUpload = FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } });
const defaultMediaCacheMaxAge = 2592000;
const configuredMediaCacheMaxAge = Number(process.env.RELAY_MEDIA_CACHE_MAX_AGE?.trim() || defaultMediaCacheMaxAge);
const mediaCacheMaxAge = Number.isSafeInteger(configuredMediaCacheMaxAge) && configuredMediaCacheMaxAge >= 0
  ? configuredMediaCacheMaxAge
  : defaultMediaCacheMaxAge;

function storedPath(asset: Asset) {
  return join(mediaDir, asset.revision ?? asset.id);
}

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))) return 'image/gif';
  throw new BadRequestException('Upload a PNG, JPEG, WebP or GIF image');
}

@Controller()
export class AssetsController {
  private readonly logger = new Logger(AssetsController.name);

  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    private readonly writes: StudioWrites,
  ) {}

  @Get('studio/assets')
  @UseGuards(StudioGuard)
  list() {
    return this.assets.find({ order: { name: 'ASC', id: 'ASC' } });
  }

  @Post('studio/assets')
  @UseGuards(StudioGuard)
  @UseInterceptors(imageUpload)
  async upload(@UploadedFile() file: { buffer: Buffer; originalname: string } | undefined) {
    if (!file) throw new BadRequestException('Choose an image to upload');
    const mimeType = imageType(file.buffer);
    const id = randomUUID();
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255);
    const path = join(mediaDir, id);
    await mkdir(mediaDir, { recursive: true });
    await writeFile(path, file.buffer, { flag: 'wx' });
    try {
      await this.writes.run(() => this.assets.insert({ id, name, mimeType }));
    } catch (error) {
      await unlink(path);
      throw error;
    }
    return { id, name, mimeType, revision: null };
  }

  @Patch('studio/assets/:id')
  @UseGuards(StudioGuard)
  async rename(@Param('id') id: string, @Body('name') value: unknown) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > 255) throw new BadRequestException('Enter an image name of up to 255 characters');

    return this.writes.run(async () => {
      const current = await this.assets.findOneBy({ id });
      if (!current) throw new NotFoundException('Image not found');
      await this.assets.update(id, { name });
      return { ...current, name };
    });
  }

  @Put('studio/assets/:id')
  @UseGuards(StudioGuard)
  @UseInterceptors(imageUpload)
  async replace(@Param('id') id: string, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file) throw new BadRequestException('Choose an image to upload');
    const mimeType = imageType(file.buffer);

    return this.writes.run(async () => {
      const current = await this.assets.findOneBy({ id });
      if (!current) throw new NotFoundException('Image not found');
      const revision = randomUUID();
      const path = join(mediaDir, revision);
      await writeFile(path, file.buffer, { flag: 'wx' });
      try {
        await this.assets.update(id, { mimeType, revision });
      } catch (error) {
        await this.removeFile(path);
        throw error;
      }
      await this.removeFile(storedPath(current));
      return { id, name: current.name, mimeType, revision };
    });
  }

  @Delete('studio/assets/:id')
  @UseGuards(StudioGuard)
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.writes.run(async () => {
      const asset = await this.assets.findOneBy({ id });
      if (!asset) throw new NotFoundException('Image not found');
      if (await this.assets.manager.existsBy(Product, { logoId: id })) {
        throw new ConflictException('This image is used as a product logo');
      }
      const result = await this.assets.createQueryBuilder().delete()
        .where('id = :id', { id })
        .andWhere(`NOT EXISTS (
          SELECT 1 FROM banners
          WHERE json_extract(draft, '$.imageId') = :id OR json_extract(draft, '$.logoId') = :id
             OR json_extract(published, '$.imageId') = :id OR json_extract(published, '$.logoId') = :id
             OR EXISTS (SELECT 1 FROM json_each(draft, '$.layers') WHERE json_extract(value, '$.assetId') = :id)
             OR EXISTS (SELECT 1 FROM json_each(published, '$.layers') WHERE json_extract(value, '$.assetId') = :id)
        )`)
        .execute();
      if (!result.affected) throw new ConflictException('This image is used by a draft or published banner');
      await this.removeFile(storedPath(asset));
    });
  }

  private async removeFile(path: string) {
    await unlink(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') this.logger.warn(`Could not remove unused image file: ${error.code}`);
    });
  }

  @Get('media/:id')
  async media(
    @Param('id') id: string,
    @Query('v') version: unknown,
    @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void },
  ) {
    const { handle, mimeType, currentVersion } = await this.writes.run(async () => {
      const asset = await this.assets.findOneBy({ id });
      if (!asset) throw new NotFoundException('Image not found');
      // Open the file before a replacement can unlink this revision.
      const handle = await open(storedPath(asset), 'r');
      return { handle, mimeType: asset.mimeType, currentVersion: asset.revision ?? asset.id };
    });
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', version === currentVersion && mediaCacheMaxAge > 0
      ? `private, max-age=${mediaCacheMaxAge}`
      : 'no-cache');
    return new StreamableFile(handle.createReadStream(), { type: mimeType });
  }
}
