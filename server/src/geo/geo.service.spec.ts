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
