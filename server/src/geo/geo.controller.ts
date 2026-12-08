import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { GeoService } from "./geo.service";

class GeoSearchQuery {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  q: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;
}

class GeoReverseQuery {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;
}

@ApiTags("geo")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("geo")
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Get("search")
  @ApiOperation({ summary: "Search places in Tunisia (address picker)" })
  search(@Query() query: GeoSearchQuery) {
    return this.geo.search(query.q, { lat: query.lat, lng: query.lng });
  }

  @Get("reverse")
  @ApiOperation({ summary: "Address of a map position" })
  reverse(@Query() query: GeoReverseQuery) {
    return this.geo.reverse(query.lat, query.lng);
  }
}
