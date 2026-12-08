import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { GeoService } from "./geo.service";

/**
 * Gives a déposant a map position from the address that was typed, when the form could not find one
 * (bad connection on the phone, search still loading, place unknown to the picker…).
 * Runs on the server after the save, so the admin never waits for it; the dashboard map then uses
 * the stored position. A position chosen on the map is never overwritten.
 */
@Injectable()
export class CoClientGeocoder {
  private readonly logger = new Logger(CoClientGeocoder.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly geo: GeoService,
    private readonly prisma: PrismaService,
  ) {}

  /** Fire and forget (never throws, never blocks the request). */
  locateLater(...ids: Array<string | null | undefined>) {
    for (const id of new Set(ids)) {
      if (!id || this.running.has(id)) continue;
      this.running.add(id);
      void this.locate(id)
        .catch((e) => this.logger.warn(`déposant ${id}: ${(e as Error).message}`))
        .finally(() => this.running.delete(id));
    }
  }

  /** Geocodes the déposant's address if it has no position yet. Returns true when one was saved. */
  async locate(id: string): Promise<boolean> {
    const c = await this.prisma.coClient.findUnique({ where: { id }, select: { address: true, lat: true, lng: true } });
    const address = c?.address?.trim();
    if (!c || !address || address.length < 3 || (c.lat != null && c.lng != null)) return false;
    const [hit] = await this.geo.search(address);
    if (!hit) return false;
    // Only if nothing changed meanwhile (same address, still no position).
    const { count } = await this.prisma.coClient.updateMany({
      where: { id, address: c.address, OR: [{ lat: null }, { lng: null }] },
      data: { lat: hit.lat, lng: hit.lng },
    });
    return count > 0;
  }
}
