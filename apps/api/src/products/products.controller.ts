import { randomUUID } from 'node:crypto';
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Post, Put, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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
    try {
      await this.writes.run(() => this.products.insert(product));
    } catch (error) {
      if ((error as { driverError?: { code?: string } }).driverError?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
        throw new ConflictException('This product ID already exists');
      }
      throw error;
    }
    return product;
  }

  @Put(':id')
  async updateProduct(@Param('id') id: string, @Body() body: unknown) {
    const input = record(body);
    const product = { id, name: string(input.name, 'Product name', 120), url: webUrl(input.url, 'Product URL') };
    if (!(await this.writes.run(() => this.products.update(id, product))).affected) throw new NotFoundException('Product not found');
    return product;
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
