import { Body, Controller, Get, Header, Param, Post, Res, UseGuards } from "@nestjs/common";
import { Response } from "express";
import { DepotService } from "../depot/depot.service";
import { DeposantPushService } from "./deposant-push.service";
import { DeposantPushDto, DeposantUnsubscribeDto } from "./dto/deposant-push.dto";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { PublicSuiviService } from "./public-suivi.service";
import { SuiviRateLimitGuard } from "./suivi-rate-limit.guard";
import { PaymentRequestService } from "./payment-request.service";
import { CreatePaymentRequestDto } from "./dto/payment-request.dto";

@ApiTags("public")
@Controller("public/suivi")
@UseGuards(SuiviRateLimitGuard)
export class PublicSuiviController {
  constructor(
    private readonly suivi: PublicSuiviService,
    private readonly push: DeposantPushService,
    private readonly payments: PaymentRequestService,
    private readonly depots: DepotService,
  ) {}

  @Get(":token/contrat.pdf")
  @ApiOperation({ summary: "The déposant's contract PDF (link sent on WhatsApp; the tracking token is the key)" })
  async contractPdf(@Param("token") token: string, @Res() res: Response) {
    const { buffer, filename } = await this.depots.contractPdfByToken(token);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename.replace(/[^\w.-]/g, "")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.send(buffer);
  }

  @Get(":token/payment-requests")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Demandes de paiement de ce contrat" })
  paymentRequests(@Param("token") token: string) {
    return this.payments.listForToken(token);
  }

  @Post(":token/payment-request")
  @ApiOperation({ summary: "Demande de paiement : articles vendus + jour de passage (48 h min, pas le dimanche)" })
  requestPayment(@Param("token") token: string, @Body() dto: CreatePaymentRequestDto) {
    return this.payments.create(token, dto);
  }

  @Get("push/key")
  @ApiOperation({ summary: "VAPID public key for the déposant tracking app" })
  pushKey() {
    return this.push.publicKey();
  }

  @Post(":token/push")
  @ApiOperation({ summary: "Subscribe this device to 'article vendu' notifications" })
  subscribe(@Param("token") token: string, @Body() dto: DeposantPushDto) {
    return this.push.subscribe(token, dto);
  }

  @Post(":token/push/unsubscribe")
  @ApiOperation({ summary: "Stop notifications on this device" })
  unsubscribe(@Param("token") token: string, @Body() dto: DeposantUnsubscribeDto) {
    return this.push.unsubscribeDevice(token, dto.endpoint);
  }

  @Get(":token")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Robots-Tag", "noindex, nofollow")
  @ApiOperation({ summary: "Public, read-only déposant tracking (no personal contact data)" })
  get(@Param("token") token: string) {
    return this.suivi.getByToken(token);
  }
}
