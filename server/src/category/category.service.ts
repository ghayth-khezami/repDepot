import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { categoryKey } from "./category-name";
import { PrismaService } from "../prisma/prisma.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { CategoryQueryDto } from "./dto/category-query.dto";
import { PaginatedResponse } from "../common/dto/pagination.dto";

@Injectable()
export class CategoryService {
  constructor(private prisma: PrismaService) {}

  /** 409 with the existing category when the name already exists (ignoring case and accents). */
  private async assertUniqueName(name: string, exceptId?: string) {
    const key = categoryKey(name);
    const all = await this.prisma.category.findMany({ select: { id: true, categoryName: true } });
    const dup = all.find((c) => c.id !== exceptId && categoryKey(c.categoryName) === key);
    if (dup) {
      throw new ConflictException({
        statusCode: 409,
        code: "CATEGORY_EXISTS",
        message: `La catégorie « ${dup.categoryName} » existe déjà.`,
        existing: dup,
      });
    }
  }

  async create(createCategoryDto: CreateCategoryDto) {
    await this.assertUniqueName(createCategoryDto.categoryName);
    return this.prisma.category.create({
      data: { ...createCategoryDto, categoryName: createCategoryDto.categoryName.replace(/\s+/g, " ").trim() },
    });
  }

  async findAll(query: CategoryQueryDto): Promise<PaginatedResponse<any>> {
    const { page = 1, limit = 10, search } = query;
    const actualLimit = Math.min(limit || 10, 50); // Requests above 50 are clamped, never rejected
    const skip = (page - 1) * actualLimit;

    const where = search
      ? {
          OR: [
            {
              categoryName: { contains: search, mode: "insensitive" as const },
            },
            { description: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [data, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        skip,
        take: actualLimit,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        include: { _count: { select: { products: true } } },
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        limit: actualLimit,
        total,
        totalPages: Math.ceil(total / actualLimit),
      },
    };
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        subCategories: {
          orderBy: { title: "asc" },
          include: { _count: { select: { products: true } } },
        },
      },
    });

    if (!category) {
      throw new NotFoundException(`Category with ID ${id} not found`);
    }

    return category;
  }

  async update(id: string, updateCategoryDto: UpdateCategoryDto) {
    await this.findOne(id);
    if (updateCategoryDto.categoryName) await this.assertUniqueName(updateCategoryDto.categoryName, id);

    return this.prisma.category.update({
      where: { id },
      data: updateCategoryDto,
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    await this.prisma.category.delete({
      where: { id },
    });

    return { message: "Category deleted successfully" };
  }

  async getFullHierarchy() {
    return this.prisma.category.findMany({
      orderBy: { categoryName: "asc" },
      include: {
        subCategories: {
          orderBy: { title: "asc" },
          include: {
            subSubCategories1: {
              orderBy: { title: "asc" },
              include: {
                subSubCategories2: {
                  orderBy: { title: "asc" },
                  include: {
                    subSubCategories3: { orderBy: { title: "asc" } },
                  },
                },
              },
            },
          },
        },
      },
    });
  }
}
