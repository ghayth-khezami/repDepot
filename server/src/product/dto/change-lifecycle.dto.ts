import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsIn, IsOptional } from "class-validator";
import { ProductStage, STAGES } from "../lifecycle";

export class ChangeLifecycleDto {
  @ApiProperty({ enum: STAGES, example: "PAYE" })
  @IsIn(STAGES, { message: "Statut inconnu (EN_VENTE, VENDU, PAYE ou RETIRE)." })
  to: ProductStage;

  @ApiPropertyOptional({ description: "Date de vente (passage à « Vendu ») — défaut : maintenant", example: "2026-12-05T12:00:00.000Z" })
  @IsOptional()
  @IsDateString({}, { message: "Date de vente invalide." })
  soldAt?: string;
}

export class UpdateSoldAtDto {
  @ApiProperty({ description: "Nouvelle date de vente", example: "2026-12-05T12:00:00.000Z" })
  @IsDateString({}, { message: "Date de vente invalide." })
  soldAt: string;
}
