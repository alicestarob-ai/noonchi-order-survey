import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, timingSafeEqual } from "node:crypto";

const root = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(root, "public");
const dataDir = join(root, "data");
await mkdir(dataDir, { recursive: true });

const db = new DatabaseSync(join(dataDir, "orders.sqlite"));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    country TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    position TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    delivery_month TEXT NOT NULL,
    items_json TEXT NOT NULL
  )
`);

const insertOrder = db.prepare(`
  INSERT INTO orders (
    id, created_at, shop_name, country, customer_name, position,
    phone, email, delivery_month, items_json
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const products = JSON.parse(await readFile(join(publicDir, "products.json"), "utf8"));
const productMap = new Map(products.map((product) => [product.id, product]));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const adminPassword = process.env.ADMIN_PASSWORD || "change-me";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function send(res, status, body, type = "application/json; charset=utf-8", headers = {}) {
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error("Request is too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function text(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isAdmin(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  try {
    const [, password = ""] = Buffer.from(header.slice(6), "base64").toString().split(":");
    const supplied = Buffer.from(password);
    const expected = Buffer.from(adminPassword);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  } catch {
    return false;
  }
}

function requireAdmin(req, res) {
  if (isAdmin(req)) return true;
  send(res, 401, "Authentication required", "text/plain; charset=utf-8", {
    "WWW-Authenticate": 'Basic realm="Noonchi orders"'
  });
  return false;
}

function orderForResponse(row) {
  return { ...row, items: JSON.parse(row.items_json), items_json: undefined };
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

async function serveStatic(pathname, res) {
  const requested = pathname === "/" ? "index.html" : pathname.slice(1);
  const safePath = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
  const filePath = join(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) return send(res, 403, "Forbidden", "text/plain");
  try {
    const file = await readFile(filePath);
    send(res, 200, file, mimeTypes[extname(filePath)] || "application/octet-stream", {
      "Cache-Control": "no-cache"
    });
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  try {
    if (req.method === "POST" && url.pathname === "/api/orders") {
      const body = await readBody(req);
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
        return send(res, 400, { error: "Please complete all customer information fields." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
        return send(res, 400, { error: "Please enter a valid email address." });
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
        return send(res, 400, { error: "Please choose at least one product." });
      }

      const id = randomUUID();
      const createdAt = new Date().toISOString();
      insertOrder.run(
        id, createdAt, fields.shopName, fields.country, fields.customerName,
        fields.position, fields.phone, fields.email, fields.deliveryMonth,
        JSON.stringify(items)
      );
      return send(res, 201, { id, createdAt });
    }

    if (req.method === "GET" && url.pathname === "/api/orders") {
      if (!requireAdmin(req, res)) return;
      const rows = db.prepare("SELECT * FROM orders ORDER BY created_at DESC").all();
      return send(res, 200, rows.map(orderForResponse));
    }

    if (req.method === "GET" && url.pathname === "/api/orders.csv") {
      if (!requireAdmin(req, res)) return;
      const rows = db.prepare("SELECT * FROM orders ORDER BY created_at DESC").all();
      const header = [
        "Order ID", "Submitted", "Shop", "Country", "Name", "Position",
        "Phone", "Email", "Delivery month", "Product", "Description",
        "Catalogue page", "RRP EUR", "Prepayment price EUR", "Quantity"
      ];
      const lines = [header.map(csvCell).join(",")];
      for (const row of rows) {
        for (const item of JSON.parse(row.items_json)) {
          lines.push([
            row.id, row.created_at, row.shop_name, row.country, row.customer_name,
            row.position, row.phone, row.email, row.delivery_month, item.name,
            item.description, item.cataloguePage, item.rrp, item.prepayment, item.quantity
          ].map(csvCell).join(","));
        }
      }
      return send(res, 200, "\uFEFF" + lines.join("\r\n"), "text/csv; charset=utf-8", {
        "Content-Disposition": 'attachment; filename="noonchi-orders.csv"'
      });
    }

    if (req.method === "GET" && url.pathname === "/admin") {
      if (!requireAdmin(req, res)) return;
      return serveStatic("/admin.html", res);
    }

    if (req.method === "GET") return serveStatic(url.pathname, res);
    send(res, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error(error);
    send(res, 500, { error: "Something went wrong. Please try again." });
  }
});

server.listen(port, host, () => {
  console.log(`Noonchi order form: http://${host}:${port}`);
  console.log(`Orders dashboard:  http://${host}:${port}/admin`);
  if (adminPassword === "change-me") {
    console.log("Admin password is currently: change-me");
  }
});
