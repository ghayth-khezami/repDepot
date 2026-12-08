import { ServiceUnavailableException } from "@nestjs/common";
import { GeoService } from "./geo.service";

const nominatimHit = [{ lat: "36.879", lon: "10.327", name: "La Marsa", address: { city: "La Marsa", state: "Gouvernorat de Tunis" } }];
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

describe("GeoService", () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it("falls back to Nominatim when Photon fails, then skips Photon while it is down", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("photon")) throw new Error("timeout");
      return json(nominatimHit);
    });
    const geo = new GeoService();
    const first = await geo.search("La Marsa");
    expect(first[0]).toMatchObject({ label: "La Marsa, Tunis", lat: 36.879, lng: 10.327 });
    expect(fetchMock.mock.calls.map(([u]) => (u as string).includes("photon"))).toEqual([true, false]);

    fetchMock.mockClear();
    await geo.search("Carthage");
    expect(fetchMock.mock.calls.every(([u]) => !(u as string).includes("photon"))).toBe(true);
  });

  it("serves repeated searches from the cache", async () => {
    fetchMock.mockResolvedValue(json({ features: [{ geometry: { coordinates: [10.18, 36.8] }, properties: { name: "Tunis", city: "Tunis", countrycode: "TN" } }] }));
    const geo = new GeoService();
    await geo.search("Tunis");
    await geo.search("  tunis ");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a clear 503 when every provider is down (the client stops loading)", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(new GeoService().search("Sfax")).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe("CoClientGeocoder", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CoClientGeocoder } = require("./co-client-geocoder");
  const hit = { label: "Ariana", hint: "", lat: 36.86, lng: 10.19 };

  it("saves the position found for a typed address, only if none was chosen meanwhile", async () => {
    const prisma = {
      coClient: {
        findUnique: jest.fn().mockResolvedValue({ address: "Cité Ennasr, Ariana", lat: null, lng: null }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const geo = { search: jest.fn().mockResolvedValue([hit]) };
    expect(await new CoClientGeocoder(geo, prisma).locate("c1")).toBe(true);
    expect(geo.search).toHaveBeenCalledWith("Cité Ennasr, Ariana");
    expect(prisma.coClient.updateMany).toHaveBeenCalledWith({
      where: { id: "c1", address: "Cité Ennasr, Ariana", OR: [{ lat: null }, { lng: null }] },
      data: { lat: 36.86, lng: 10.19 },
    });
  });

  it("never overwrites a position picked on the map", async () => {
    const prisma = { coClient: { findUnique: jest.fn().mockResolvedValue({ address: "La Marsa", lat: 36.8, lng: 10.3 }), updateMany: jest.fn() } };
    const geo = { search: jest.fn() };
    expect(await new CoClientGeocoder(geo, prisma).locate("c1")).toBe(false);
    expect(geo.search).not.toHaveBeenCalled();
    expect(prisma.coClient.updateMany).not.toHaveBeenCalled();
  });
});
