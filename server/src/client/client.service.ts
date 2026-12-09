import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateClientDto } from "./dto/create-client.dto";
import { UpdateClientDto } from "./dto/update-client.dto";

const emailTaken = (e: unknown) => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    return new ConflictException("Cet email est déjà utilisé par un autre client.");
  }
  return e;
};
import { ClientQueryDto } from "./dto/client-query.dto";
import { PaginatedResponse } from "../common/dto/pagination.dto";

@Injectable()
export class ClientService {
  constructor(private prisma: PrismaService) {}

  async create(createClientDto: CreateClientDto) {
    return this.prisma.client.create({ data: createClientDto }).catch((e) => {
      throw emailTaken(e);
    });
  }

  async update(id: string, dto: UpdateClientDto) {
    await this.findOne(id);
    return this.prisma.client.update({ where: { id }, data: dto }).catch((e) => {
      throw emailTaken(e);
    });
  }

  async findAll(query: ClientQueryDto): Promise<PaginatedResponse<any>> {
    const { page = 1, limit = 10, search } = query;
    const actualLimit = Math.min(limit || 10, 50); // Requests above 50 are clamped, never rejected
    const skip = (page - 1) * actualLimit;

    // The shared "Client sur place" (in-shop sales) is internal: never listed as a customer.
    const notWalkIn = { NOT: { email: "sur-place@bebedepot.local" } };
    const where = search
      ? {
          ...notWalkIn,
          OR: [
            { firstName: { contains: search, mode: "insensitive" as const } },
            { lastName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { phoneNumber: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : notWalkIn;

    const [data, total] = await Promise.all([
      this.prisma.client.findMany({
        where,
        skip,
        take: actualLimit,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
      this.prisma.client.count({ where }),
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
    const client = await this.prisma.client.findUnique({
      where: { id },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID ${id} not found`);
    }

    return client;
  }

  async getCommandHistory(clientId: string) {
    // ensure client exists
    await this.findOne(clientId);

    const commands = await this.prisma.command.findMany({
      where: {
        commandDetails: {
          some: { clientId },
        },
      },
      include: {
        commandDetails: {
          where: { clientId },
          include: {
            product: {
              select: {
                id: true,
                productName: true,
                PrixVente: true,
                PrixAchat: true,
                isDepot: true,
                photos: {
                  take: 1,
                  orderBy: { createdAt: "asc" },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return commands.map((cmd) => ({
      id: cmd.id,
      createdAt: cmd.createdAt,
      dateLivraison: cmd.dateLivraison,
      status: cmd.status,
      adresseLivraison: cmd.adresseLivraison,
      PrixVente: cmd.PrixVente,
      PrixAchat: cmd.PrixAchat,
      products: cmd.commandDetails.map((d) => d.product),
    }));
  }

  async remove(id: string) {
    await this.findOne(id);

    await this.prisma.client.delete({
      where: { id },
    });

    return { message: "Client deleted successfully" };
  }
}
