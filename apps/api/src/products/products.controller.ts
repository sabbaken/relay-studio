import { randomUUID } from 'node:crypto';
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Post, Put, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { Banner } from '../banners/entities/banner.entity';
import { StudioGuard } from '../auth/studio.guard';
import { record, string, webUrl } from '../common/validation';
import { StudioWrites } from '../database/studio-writes.service';
import { Product } from './entities/product.entity';

@Controller('studio/products')
@UseGuards(StudioGuard)
export class ProductsController {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly writes: StudioWrites,
  ) {}

  @Get()
  listProducts() {
    return this.products.find({ order: { name: 'ASC', id: 'ASC' } });
  }

  @Post()
  async createProduct(@Body() body: unknown) {
    const input = record(body);
    const id = input.id === undefined ? randomUUID() : string(input.id, 'Product ID', 100);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) throw new BadRequestException('Use letters, numbers, hyphens or underscores for the product ID');
    const product = { id, name: string(input.name, 'Product name', 120), url: webUrl(input.url, 'Product URL') };
    return this.writes.run(async () => {
      const saved = { ...product, logoId: await this.validateLogo(input.logoId) };
      try {
        await this.products.insert(saved);
      } catch (error) {
        if ((error as { driverError?: { code?: string } }).driverError?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
          throw new ConflictException('This product ID already exists');
        }
        throw error;
      }
      return saved;
    });
  }

  @Put(':id')
  async updateProduct(@Param('id') id: string, @Body() body: unknown) {
    const input = record(body);
    const fields = { name: string(input.name, 'Product name', 120), url: webUrl(input.url, 'Product URL') };
    return this.writes.run(async () => {
      const current = await this.products.findOneBy({ id });
      if (!current) throw new NotFoundException('Product not found');
      const logoId = input.logoId === undefined ? current.logoId : await this.validateLogo(input.logoId);
      const product = { id, ...fields, logoId };
      await this.products.update(id, product);
      return product;
    });
  }

  private async validateLogo(value: unknown) {
    if (value == null) return null;
    const id = string(value, 'Logo image ID', 100);
    if (!await this.products.manager.existsBy(Asset, { id })) {
      throw new BadRequestException('Choose an existing image for the product logo');
    }
    return id;
  }

  @Delete(':id')
  @HttpCode(204)
  async deleteProduct(@Param('id') id: string) {
    await this.writes.run(() => this.products.manager.transaction(async (manager) => {
      await manager.createQueryBuilder().delete().from(Banner)
        .where('targetProductId = :id OR publishedTargetProductId = :id', { id })
        .execute();
      if (!(await manager.delete(Product, id)).affected) throw new NotFoundException('Product not found');
    }));
  }
}
