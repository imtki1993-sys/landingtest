import { describe, expect, it } from "vitest";
import fixture from "./fixtures/youcan-order.json";
import { e164, mapYouCanOrder } from "@landpro/core/youcan/map-order";

const clone = () => JSON.parse(JSON.stringify(fixture));

function secondVariant() {
  const v = clone().variants[0];
  v.price = 25;
  v.quantity = 2;
  v.variant.values = ["Rouge", "XL"];
  v.variant.sku = "SKU-2";
  v.variant.product.id = "prod-2";
  v.variant.product.name = "Second product";
  return v;
}

describe("mapYouCanOrder", () => {
  it("maps a one-line order", () => {
    const r: any = mapYouCanOrder(clone());
    expect(r.youcanOrderId).toBe(fixture.id);
    expect(r.ref).toBe("021");
    expect(r.currency).toBe("MAD");
    expect(r.cancelled).toBe(false);
    expect(r.createdAt).toBe(fixture.created_at);
    expect(r.updatedAt).toBe(fixture.updated_at);
    expect(r.customer).toEqual({
      fullName: "Sara Alaoui",
      phoneRaw: "0612345678",
      phoneE164: "+212612345678",
      email: "sara@example.com",
      city: "Casablanca",
      address: "12 rue Atlas",
    });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({
      youcanProductId: "d974bd63-6bad-41bf-9e5a-2bb53502d6db",
      name: "Third product",
      sku: null,
      unitPrice: 40,
      quantity: 1,
      shippingPrice: 0,
      discount: 0,
    });
    expect(r.lines[0].image).toContain("cdn.youcan.shop");
  });

  it("puts shipping and discount on the first line only", () => {
    const o = clone();
    o.variants.push(secondVariant());
    o.shipping.price = "30";
    o.total = 110;
    const r: any = mapYouCanOrder(o);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1].name).toBe("Second product - Rouge / XL");
    expect(r.lines[1].productName).toBe("Second product");
    expect(r.lines[0].productName).toBe("Third product");
    expect(r.lines[1].sku).toBe("SKU-2");
    expect(r.lines[0].shippingPrice).toBe(30);
    expect(r.lines[0].discount).toBe(10);
    expect(r.lines[1].shippingPrice).toBe(0);
    expect(r.lines[1].discount).toBe(0);
  });

  it("normalizes phone numbers", () => {
    const o = clone();
    o.customer.phone = "06 12 34 56 78";
    const r: any = mapYouCanOrder(o);
    expect(r.customer.phoneE164).toBe("+212612345678");
    expect(e164("00212612345678")).toBe("+212612345678");
    expect(e164("212612345678")).toBe("+212612345678");
    expect(e164("+212612345678")).toBe("+212612345678");
  });

  it("skips when no phone anywhere", () => {
    const o = clone();
    o.customer.phone = "";
    expect(mapYouCanOrder(o)).toEqual({ skip: "no_phone" });
  });

  it("falls back to the shipping address phone and name", () => {
    const o = clone();
    o.customer = {};
    o.shipping.address = {
      first_name: "Omar",
      last_name: "B",
      phone: "0700000000",
      city: "Rabat",
      first_line: "5 av X",
    };
    const r: any = mapYouCanOrder(o);
    expect(r.customer.phoneE164).toBe("+212700000000");
    expect(r.customer.fullName).toBe("Omar B");
    expect(r.customer.city).toBe("Rabat");
    expect(r.customer.address).toBe("5 av X");
  });

  it("uses the default name when none is known", () => {
    const o = clone();
    o.customer.first_name = "";
    o.customer.last_name = "";
    const r: any = mapYouCanOrder(o);
    expect(r.customer.fullName).toBe("Client YouCan");
  });

  it("reads city and address from the shipping address object", () => {
    const o = clone();
    o.shipping.address = { city: "Fes", address: "7 rue Y" };
    const r: any = mapYouCanOrder(o);
    expect(r.customer.city).toBe("Fes");
    expect(r.customer.address).toBe("7 rue Y");
  });

  it("skips when there are no lines", () => {
    const o = clone();
    o.variants = [];
    expect(mapYouCanOrder(o)).toEqual({ skip: "no_lines" });
  });

  it("drops lines without a product id", () => {
    const o = clone();
    o.variants[0].variant.product = undefined;
    expect(mapYouCanOrder(o)).toEqual({ skip: "no_lines" });
  });

  it("flags canceled orders", () => {
    for (const slug of ["canceled", "cancelled"]) {
      const o = clone();
      o.status_object.slug = slug;
      expect((mapYouCanOrder(o) as any).cancelled).toBe(true);
    }
  });

  it("tolerates missing nested objects and bad numbers", () => {
    expect(() => mapYouCanOrder({})).not.toThrow();
    const o = clone();
    o.variants[0].price = "abc";
    o.variants[0].quantity = 0;
    const r: any = mapYouCanOrder(o);
    expect(r.lines[0].unitPrice).toBe(0);
    expect(r.lines[0].quantity).toBe(1);
  });
});
