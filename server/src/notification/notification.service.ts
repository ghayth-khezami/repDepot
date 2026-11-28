import { Injectable, Logger } from "@nestjs/common";
import { Command, DepositRequest, NotificationType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsGateway } from "./notifications.gateway";
import { PushService } from "./push.service";
import { EmailService } from "./email.service";
import { WhatsappService } from "./whatsapp.service";

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
    private readonly pushService: PushService,
    private readonly emailService: EmailService,
    private readonly whatsapp: WhatsappService,
  ) {}

  onModuleInit() {
    // Checks every 5 min; an order notification still unread after 2 h is pushed to the admins' phones.
    const timer = setInterval(() => void this.sendOverdueOrderReminders(), 5 * 60 * 1000);
    timer.unref();
  }

  async notifyCommandCreated(command: Command & { commandDetails?: Array<{ product?: { productName: string; photos?: Array<{ photoDoc: string }> }; client?: { firstName: string; lastName: string; phoneNumber: string } }> }) {
    const title = "🛍️ Nouvelle commande";
    const detail = command.commandDetails?.find((d) => d.client) ?? command.commandDetails?.[0];
    const clientName = detail?.client ? `${detail.client.firstName} ${detail.client.lastName}`.trim() : "Client";
    const names = (command.commandDetails ?? []).map((d) => d.product?.productName).filter(Boolean) as string[];
    const productName = names.length ? names.join(", ") : `${command.productsNumber} article(s)`;
    const productImage = command.commandDetails?.find((d) => d.product?.photos?.[0])?.product?.photos?.[0]?.photoDoc;
    const phone = detail?.client?.phoneNumber ? ` (${detail.client.phoneNumber})` : "";
    const body =
      `${clientName}${phone} a commandé ${names.length > 1 ? `${names.length} articles : ` : ""}${productName} — ` +
      `${command.PrixVente.toFixed(3)} TND · Livraison : ${command.adresseLivraison}`;
    await this.dispatch({
      type: NotificationType.COMMAND_CREATED,
      title,
      body,
      linkPath: `/commands?id=${command.id}`,
      entityId: command.id,
      clientName,
      clientPhone: detail?.client?.phoneNumber,
      orderAddress: command.adresseLivraison,
      productName,
      productImage,
      orderPrice: command.PrixVente,
      createdAt: command.createdAt,
    });
    await this.emailService.sendOrderNotification({ clientName, productName, price: command.PrixVente, address: command.adresseLivraison, orderId: command.id, productImage, createdAt: command.createdAt });
  }

  /**
   * A déposant asked (suivi page) to collect his money: bell + phone push now, email to
   * ADMIN_NOTIFICATION_EMAIL and WhatsApp to the owner's number.
   */
  async notifyPaymentRequest(input: { id: string; deposant: string; phone: string; amountMillimes: number; pickupDate: Date; articles: string[] }) {
    const amount = `${(input.amountMillimes / 1000).toFixed(3)} TND`;
    const day = input.pickupDate.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Tunis" });
    const title = "💰 Demande de paiement";
    const body = `${input.deposant} (${input.phone}) viendra récupérer ${amount} le ${day} — ${input.articles.length} article(s) : ${input.articles.join(", ")}`;
    await this.dispatch({
      type: NotificationType.PAYMENT_REQUEST,
      title,
      body,
      linkPath: `/?paiement=${input.id}`,
      entityId: input.id,
      clientName: input.deposant,
      clientPhone: input.phone,
      productName: input.articles.join(", "),
      orderPrice: input.amountMillimes / 1000,
    });
    const to = process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || "bebedepot.admin@gmail.com";
    if (this.emailService.isConfigured()) {
      await this.emailService
        .sendText({
          to,
          subject: `💰 Demande de paiement — ${input.deposant} · ${amount} · ${day}`,
          text: `Bonjour,

${input.deposant} (tél. ${input.phone}) demande à récupérer son paiement.

Montant : ${amount}
Date choisie : ${day}
Articles : ${input.articles.join(", ")}

Ouvrez le backoffice pour préparer le paiement.

BebeDepot`,
        })
        .catch((e) => this.logger.warn(`Payment request email failed: ${(e as Error).message}`));
    } else this.logger.warn("SMTP non configuré — email de demande de paiement ignoré.");
    await this.whatsapp.sendToAdmin(`💰 Demande de paiement BebeDepot
${input.deposant} (${input.phone})
${amount} — le ${day}
${input.articles.length} article(s) : ${input.articles.join(", ")}`);
  }

  /** Email only (orders created in the backoffice / sur place: no bell, you made them yourself). */
  async emailCommandCreated(command: Parameters<NotificationService["notifyCommandCreated"]>[0], label?: string) {
    const detail = command.commandDetails?.find((d) => d.client) ?? command.commandDetails?.[0];
    const clientName = label ?? (detail?.client ? `${detail.client.firstName} ${detail.client.lastName}`.trim() : "Client");
    const names = (command.commandDetails ?? []).map((d) => d.product?.productName).filter(Boolean) as string[];
    const productImage = command.commandDetails?.find((d) => d.product?.photos?.[0])?.product?.photos?.[0]?.photoDoc;
    await this.emailService
      .sendOrderNotification({
        clientName,
        productName: names.length ? names.join(", ") : `${command.productsNumber} article(s)`,
        price: command.PrixVente,
        address: command.adresseLivraison,
        orderId: command.id,
        productImage,
        createdAt: command.createdAt,
      })
      .catch((e) => this.logger.warn(`Order email failed: ${(e as Error).message}`));
  }

  async notifyDepositRequestCreated(request: DepositRequest) {
    const title = "Nouvelle demande de dépôt";
    const body = `${request.fullName} · ${request.proposedPrice.toFixed(3)} TND`;
    await this.dispatch({
      type: NotificationType.DEPOSIT_REQUEST_CREATED,
      title,
      body,
      // The « Demandes de dépôt » page was removed: the notification opens the déposants.
      linkPath: "/depots/nouveau",
      entityId: request.id,
    });
  }

  private async dispatch(input: {
    type: NotificationType;
    title: string;
    body: string;
    linkPath: string;
    entityId: string;
    clientName?: string;
    clientPhone?: string;
    orderAddress?: string;
    productName?: string;
    productImage?: string;
    orderPrice?: number;
    createdAt?: Date;
  }) {
    try {
      const notification = await this.prisma.notification.create({
        data: {
          type: input.type,
          title: input.title,
          body: input.body,
          linkPath: input.linkPath,
          entityId: input.entityId,
          clientName: input.clientName,
          clientPhone: input.clientPhone,
          orderAddress: input.orderAddress,
          productName: input.productName,
          productImage: input.productImage,
          orderPrice: input.orderPrice,
        },
      });

      const payload = {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        linkPath: notification.linkPath,
        entityId: notification.entityId,
        clientName: notification.clientName,
        clientPhone: notification.clientPhone,
        orderAddress: notification.orderAddress,
        productName: notification.productName,
        productImage: notification.productImage,
        orderPrice: notification.orderPrice,
        read: notification.read,
        createdAt: notification.createdAt.toISOString(),
      };

      this.gateway.emitNotification(payload);

      // Orders: in-app at once; the phone push comes as a reminder if still unread after 2 h.
      if (input.type !== NotificationType.COMMAND_CREATED) {
        await this.pushService.sendToAdmins({
          title: input.title,
          body: input.body,
          linkPath: input.linkPath,
          entityId: input.entityId,
        });
      }
    } catch (err) {
      this.logger.error(`Failed to dispatch notification: ${String(err)}`);
    }
  }

  async list(page = 1, limit = 20) {
    const take = Math.min(Math.max(limit, 1), 50);
    const skip = (page - 1) * take;
    const [data, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        skip,
        take,
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.notification.count(),
      this.prisma.notification.count({ where: { read: false } }),
    ]);
    return {
      data,
      meta: { total, page, limit: take, totalPages: Math.ceil(total / take) || 1, unreadCount },
    };
  }

  async unreadCount() {
    return this.prisma.notification.count({ where: { read: false } });
  }

  async markRead(id: string) {
    return this.prisma.notification.update({ where: { id }, data: { read: true } });
  }

  async markAllRead() {
    await this.prisma.notification.updateMany({ where: { read: false }, data: { read: true } });
    return { ok: true };
  }

  /** Order notifications not opened ("vu") within 2 h → push to the admins' phones (+ email), once. */
  private async sendOverdueOrderReminders() {
    const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const overdue = await this.prisma.notification.findMany({
      where: { type: NotificationType.COMMAND_CREATED, read: false, reminderSentAt: null, createdAt: { lte: cutoff } },
      take: 25,
    });
    for (const n of overdue) {
      // Claim first so two instances never remind twice.
      const claimed = await this.prisma.notification.updateMany({ where: { id: n.id, reminderSentAt: null }, data: { reminderSentAt: new Date() } });
      if (!claimed.count) continue;
      try {
        await this.pushService.sendToAdmins({
          title: "⏰ Commande non traitée",
          body: `Depuis 2 h : ${n.body}`,
          linkPath: n.linkPath ?? (n.entityId ? `/commands?id=${n.entityId}` : "/commands"),
          entityId: n.entityId ?? undefined,
        });
        if (n.clientName && n.productName && n.orderPrice != null) {
          await this.emailService.sendOrderNotification({ clientName: n.clientName, productName: n.productName, price: n.orderPrice, address: n.orderAddress || "", orderId: n.entityId || "", productImage: n.productImage, reminder: true, createdAt: n.createdAt });
        }
      } catch (e) {
        this.logger.warn(`Order reminder failed for ${n.id}: ${(e as Error).message}`);
      }
    }
  }
}
