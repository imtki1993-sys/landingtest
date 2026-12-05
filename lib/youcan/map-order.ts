/* Pure conversion of a YouCan Admin API order into LandPro values. */

export type MappedLine = {
  youcanProductId: string;
  name: string;
  productName: string;
  sku: string | null;
  image: string | null;
  unitPrice: number;
  quantity: number;
  shippingPrice: number;
  discount: number;
};

export type MappedOrder = {
  youcanOrderId: string;
  ref: string;
  createdAt: string;
  updatedAt: string;
  currency: string;
  cancelled: boolean;
  customer: {
    fullName: string;
    phoneRaw: string;
    phoneE164: string;
    email: string | null;
    city: string | null;
    address: string | null;
  };
  lines: MappedLine[];
};

export function e164(phone: string): string {
  const x = String(phone ?? "").replace(/[^0-9+]/g, "");
  if (x.startsWith("+212")) return x;
  if (x.startsWith("00212")) return "+" + x.slice(2);
  if (x.startsWith("0")) return "+212" + x.slice(1);
  return x.startsWith("212") ? "+" + x : x;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const orNull = (v: unknown): string | null => str(v) || null;
const obj = (v: unknown): any => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const money = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

export function mapYouCanOrder(order: any): MappedOrder | { skip: "no_phone" | "no_lines" } {
  const o = obj(order);
  const customer = obj(o.customer);
  const shipping = obj(o.shipping);
  const addr = obj(shipping.address);

  const phoneRaw = str(customer.phone) || str(addr.phone);
  if (!phoneRaw) return { skip: "no_phone" };

  const lines: MappedLine[] = [];
  for (const item of Array.isArray(o.variants) ? o.variants : []) {
    const it = obj(item);
    const variant = obj(it.variant);
    const product = obj(variant.product);
    const productId = str(product.id);
    if (!productId) continue;
    const values: string[] = Array.isArray(variant.values) ? variant.values.map(str).filter(Boolean) : [];
    const isDefault = values.length === 0 || (values.length === 1 && values[0].toLowerCase() === "default");
    const baseName = str(product.name);
    const q = Math.floor(Number(it.quantity));
    lines.push({
      youcanProductId: productId,
      name: isDefault ? baseName : `${baseName} - ${values.join(" / ")}`,
      productName: baseName,
      sku: orNull(variant.sku),
      image: orNull(product.thumbnail),
      unitPrice: money(it.price),
      quantity: Number.isFinite(q) && q >= 1 ? q : 1,
      shippingPrice: 0,
      discount: 0,
    });
  }
  if (lines.length === 0) return { skip: "no_lines" };

  const shippingPrice = money(shipping.price);
  const sum = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  lines[0].shippingPrice = shippingPrice;
  lines[0].discount = money(Math.max(0, sum + shippingPrice - money(o.total)));

  const fullName =
    `${str(customer.first_name)} ${str(customer.last_name)}`.trim() ||
    `${str(addr.first_name)} ${str(addr.last_name)}`.trim() ||
    str(addr.name) ||
    "Client YouCan";

  const hasAddr = Object.keys(addr).length > 0;
  const city = (hasAddr ? orNull(addr.city) : null) ?? orNull(customer.city);
  const address = (hasAddr ? (orNull(addr.first_line) ?? orNull(addr.address)) : null) ?? orNull(customer.address);

  const slug = str(obj(o.status_object).slug).toLowerCase();

  return {
    youcanOrderId: str(o.id),
    ref: String(o.ref ?? ""),
    createdAt: str(o.created_at),
    updatedAt: str(o.updated_at),
    currency: str(o.currency) || "MAD",
    cancelled: slug === "canceled" || slug === "cancelled",
    customer: {
      fullName,
      phoneRaw,
      phoneE164: e164(phoneRaw),
      email: orNull(customer.email),
      city,
      address,
    },
    lines,
  };
}
