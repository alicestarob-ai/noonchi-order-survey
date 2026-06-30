import {
  adminRequired,
  isAdmin,
  listOrders,
  ordersCsv
} from "../lib/orders.js";

export default async (request) => {
  if (request.method !== "GET") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "GET" }
    });
  }
  if (!isAdmin(request)) return adminRequired();

  try {
    const csv = ordersCsv(await listOrders());
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="noonchi-orders.csv"',
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    console.error("CSV export failed", error);
    return new Response("Could not export orders", { status: 500 });
  }
};
