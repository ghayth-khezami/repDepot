import { Global, Module } from "@nestjs/common";
import { CoClientGeocoder } from "./co-client-geocoder";
import { GeoController } from "./geo.controller";
import { GeoService } from "./geo.service";

@Global()
@Module({
  controllers: [GeoController],
  providers: [GeoService, CoClientGeocoder],
  exports: [GeoService, CoClientGeocoder],
})
export class GeoModule {}
