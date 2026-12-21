import {
  BadRequestException, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Res,
  StreamableFile, UploadedFile, UseGuards, UseInterceptors, ConflictException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Asset } from './entities';
import { StudioGuard } from './studio-auth';
import { dataDir } from './database';
import { StudioWrites } from './studio-writes';

const mediaDir = join(dataDir, 'media');

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))) return 'image/gif';
  throw new BadRequestException('Upload a PNG, JPEG, WebP or GIF image');
}

@Controller()
export class AssetsController {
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
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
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
    return { id, name, mimeType };
  }

  @Delete('studio/assets/:id')
  @UseGuards(StudioGuard)
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.writes.run(async () => {
      const result = await this.assets.createQueryBuilder().delete()
        .where('id = :id', { id })
        .andWhere(`NOT EXISTS (
          SELECT 1 FROM banners
          WHERE json_extract(draft, '$.imageId') = :id OR json_extract(draft, '$.logoId') = :id
             OR json_extract(published, '$.imageId') = :id OR json_extract(published, '$.logoId') = :id
        )`)
        .execute();
      if (!result.affected) {
        if (await this.assets.existsBy({ id })) throw new ConflictException('This image is used by a draft or published banner');
        throw new NotFoundException('Image not found');
      }
      await unlink(join(mediaDir, id)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    });
  }

  @Get('media/:id')
  async media(@Param('id') id: string, @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void }) {
    const asset = await this.assets.findOneBy({ id });
    if (!asset) throw new NotFoundException('Image not found');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=3600');
    return new StreamableFile(createReadStream(join(mediaDir, asset.id)), { type: asset.mimeType });
  }
}
