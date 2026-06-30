import {
  adminRequired,
  createOrder,
  isAdmin,
  json,
  listOrders
} from "../lib/orders.js";

export default async (request) => {
  try {
    if (request.method === "POST") {
      const body = await request.json();
      const result = await createOrder(body);
      if (result.error) return json({ error: result.error }, result.status);
      return json(
        { id: result.order.id, createdAt: result.order.created_at },
        result.status
      );
    }

    if (request.method === "GET") {
      if (!isAdmin(request)) return adminRequired();
      return json(await listOrders(), 200, { "Cache-Control": "no-store" });
    }

    return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
  } catch (error) {
    console.error("Order function failed", error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};
