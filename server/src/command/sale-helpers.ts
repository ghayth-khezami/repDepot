import { BadRequestException } from "@nestjs/common";
import { CommandStatus, Prisma } from "@prisma/client";

/** Shared client used for in-shop sales ("Achat sur place"). */
export const WALK_IN_EMAIL = "sur-place@bebedepot.local";

/** A sale / order date chosen in the backoffice: valid, and not in the future (1 day of slack for time zones). */
export function saleDate(input: string): Date {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T12:00:00+01:00`) : new Date(input);
  if (Number.isNaN(d.getTime())) throw new BadRequestException("Date de vente invalide.");
  if (d.getTime() > Date.now() + 86_400_000) throw new BadRequestException("La date de vente ne peut pas être dans le futur.");
  return d;
}

type Tx = Prisma.TransactionClient;

/**
 * Takes articles out of their (non-cancelled) orders: used when an article is put back on sale or withdrawn,
 * so it can be sold again later (new order or in-shop sale). The order keeps its other articles and its totals
 * are recomputed; an order left empty is deleted (in-shop sale) or cancelled (customer order).
 */
export async function detachFromOrders(tx: Tx, productIds: string[]) {
  if (!productIds.length) return;
  const details = await tx.commandDetail.findMany({
    where: { productId: { in: productIds }, command: { status: { not: CommandStatus.CANCELLED } } },
    select: { id: true, commandId: true },
  });
  if (!details.length) return;
  await tx.commandDetail.deleteMany({ where: { id: { in: details.map((d) => d.id) } } });
  for (const commandId of [...new Set(details.map((d) => d.commandId))]) {
    const rest = await tx.commandDetail.findMany({
      where: { commandId },
      select: { client: { select: { email: true } }, product: { select: { PrixVente: true, PrixAchat: true, isDepot: true } } },
    });
    if (rest.length) {
      await tx.command.update({
        where: { id: commandId },
        data: {
          productsNumber: rest.length,
          PrixVente: rest.reduce((t, r) => t + r.product.PrixVente, 0),
          PrixAchat: rest.reduce((t, r) => t + (r.product.isDepot ? 0 : r.product.PrixAchat || 0), 0),
        },
      });
      continue;
    }
    const walkIn = await tx.command.findFirst({ where: { id: commandId, adresseLivraison: { startsWith: "Achat sur place" } }, select: { id: true } });
    if (walkIn) await tx.command.delete({ where: { id: commandId } });
    else await tx.command.update({ where: { id: commandId }, data: { status: CommandStatus.CANCELLED, cancelledAt: new Date(), productsNumber: 0, PrixVente: 0, PrixAchat: 0 } });
  }
}
