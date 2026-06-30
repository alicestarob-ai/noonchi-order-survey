import { getStore } from "@netlify/blobs";
import { randomUUID, timingSafeEqual } from "node:crypto";
import products from "../../public/products.json" with { type: "json" };

const productMap = new Map(products.map((product) => [product.id, product]));

function text(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

export function isAdmin(request) {
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword) return false;

  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Basic ")) return false;

  try {
    const [, password = ""] = Buffer.from(header.slice(6), "base64").toString().split(":");
    const supplied = Buffer.from(password);
    const expected = Buffer.from(expectedPassword);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  } catch {
    return false;
  }
}

export function adminRequired() {
  return new Response("Authentication required", {
    status: 401,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "WWW-Authenticate": 'Basic realm="Noonchi orders"',
      "Cache-Control": "no-store"
    }
  });
}

export async function createOrder(body) {
  const fields = {
    shopName: text(body.shopName),
    country: text(body.country),
    customerName: text(body.customerName),
    position: text(body.position),
    phone: text(body.phone, 80),
    email: text(body.email, 254),
    deliveryMonth: text(body.deliveryMonth, 7)
  };

  if (Object.values(fields).some((value) => !value)) {
    return { error: "Please complete all customer information fields.", status: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    return { error: "Please enter a valid email address.", status: 400 };
  }
  if (!/^\d{4}-\d{2}$/.test(fields.deliveryMonth)) {
    return { error: "Please choose a valid delivery month.", status: 400 };
  }

  const items = Array.isArray(body.items)
    ? body.items
        .map((item) => {
          const product = productMap.get(String(item.id));
          const quantity = Number(item.quantity);
          return product && Number.isInteger(quantity) && quantity > 0 && quantity <= 9999
            ? { ...product, quantity }
            : null;
        })
        .filter(Boolean)
    : [];

  if (!items.length) {
    return { error: "Please choose at least one product.", status: 400 };
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const order = {
    id,
    created_at: createdAt,
    shop_name: fields.shopName,
    country: fields.country,
    customer_name: fields.customerName,
    position: fields.position,
    phone: fields.phone,
    email: fields.email,
    delivery_month: fields.deliveryMonth,
    items
  };

  const store = getStore({ name: "noonchi-orders", consistency: "strong" });
  await store.setJSON(`${createdAt}_${id}`, order);
  return { order, status: 201 };
}

export async function listOrders() {
  const store = getStore({ name: "noonchi-orders", consistency: "strong" });
  const { blobs } = await store.list();
  const orders = await Promise.all(
    blobs.map(({ key }) => store.get(key, { type: "json" }))
  );
  return orders.filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function ordersCsv(orders) {
  const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const header = [
    "Order ID", "Submitted", "Shop", "Country", "Name", "Position",
    "Phone", "Email", "Delivery month", "Product", "Description",
    "Catalogue page", "RRP EUR", "Prepayment price EUR", "Quantity"
  ];
  const lines = [header.map(csvCell).join(",")];

  for (const order of orders) {
    for (const item of order.items) {
      lines.push([
        order.id, order.created_at, order.shop_name, order.country,
        order.customer_name, order.position, order.phone, order.email,
        order.delivery_month, item.name, item.description, item.cataloguePage,
        item.rrp, item.prepayment, item.quantity
      ].map(csvCell).join(","));
    }
  }

  return "\uFEFF" + lines.join("\r\n");
}
