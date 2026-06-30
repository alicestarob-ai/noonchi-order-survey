const form = document.querySelector("#order-form");
const productList = document.querySelector("#products");
const search = document.querySelector("#search");
const selectedOnly = document.querySelector("#selected-only");
const selectionCount = document.querySelector("#selection-count");
const summaryCount = document.querySelector("#summary-count");
const summaryTotal = document.querySelector("#summary-total");
const emptySearch = document.querySelector("#empty-search");
const formError = document.querySelector("#form-error");
const submitButton = form.querySelector('button[type="submit"]');
const dialog = document.querySelector("#success");
let products = [];

const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

function earliestMonth() {
  const date = new Date();
  date.setDate(date.getDate() + 28);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const monthInput = form.elements.deliveryMonth;
monthInput.min = earliestMonth();
monthInput.value = earliestMonth();

function productRow(product) {
  const row = document.createElement("div");
  row.className = "product-row";
  row.dataset.id = product.id;
  row.dataset.page = product.cataloguePage;
  row.dataset.search = `${product.name} ${product.description}`.toLowerCase();
  row.setAttribute("role", "row");
  row.innerHTML = `
    <div class="product-name">
      ${product.bestseller ? '<span class="bestseller-dot" title="Bestseller">B</span>' : '<span class="dot-spacer"></span>'}
      <strong>${product.name}${product.bioglitter ? " ***" : ""}</strong>
    </div>
    <span data-label="Description">${product.description}</span>
    <span data-label="Catalogue page">${product.cataloguePage}</span>
    <span data-label="RRP €">${product.rrp}</span>
    <span data-label="Prepayment price €">${product.prepayment}</span>
    <label class="quantity"><span class="sr-only">Quantity for ${product.name}</span><input type="number" min="0" max="9999" step="1" inputmode="numeric" placeholder="0" data-product="${product.id}"></label>
  `;
  return row;
}

function updateSummary() {
  let positions = 0;
  let units = 0;
  let total = 0;
  for (const input of productList.querySelectorAll("input")) {
    const quantity = Number(input.value) || 0;
    const product = products.find((item) => item.id === input.dataset.product);
    input.closest(".product-row").classList.toggle("selected", quantity > 0);
    if (quantity > 0) {
      positions += 1;
      units += quantity;
      total += quantity * Number(product.prepayment);
    }
  }
  selectionCount.textContent = `${positions} position${positions === 1 ? "" : "s"} selected`;
  summaryCount.textContent = `${units} item${units === 1 ? "" : "s"}`;
  summaryTotal.textContent = `Prepayment total ${euro.format(total)}`;
  filterProducts();
}

function filterProducts() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  for (const row of productList.children) {
    const matchesText = !query || row.dataset.search.includes(query);
    const matchesSelected = !selectedOnly.checked || row.classList.contains("selected");
    row.hidden = !(matchesText && matchesSelected);
    if (!row.hidden) visible++;
  }
  emptySearch.hidden = visible !== 0;
}

products = await fetch("/products.json").then((response) => response.json());
for (const product of products) productList.append(productRow(product));
productList.addEventListener("input", updateSummary);
search.addEventListener("input", filterProducts);
selectedOnly.addEventListener("change", filterProducts);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.textContent = "";
  const data = new FormData(form);
  const items = [...productList.querySelectorAll("input")]
    .map((input) => ({ id: input.dataset.product, quantity: Number(input.value) }))
    .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);

  if (!items.length) {
    formError.textContent = "Please choose at least one product before making the order.";
    productList.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  submitButton.disabled = true;
  submitButton.innerHTML = "SENDING…";
  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shopName: data.get("shopName"),
        country: data.get("country"),
        customerName: data.get("customerName"),
        position: data.get("position"),
        phone: data.get("phone"),
        email: data.get("email"),
        deliveryMonth: data.get("deliveryMonth"),
        items
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Your order could not be submitted.");
    document.querySelector("#order-reference").textContent = result.id.slice(0, 8).toUpperCase();
    dialog.showModal();
    form.reset();
    monthInput.value = earliestMonth();
    for (const input of productList.querySelectorAll("input")) input.value = "";
    updateSummary();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    formError.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'MAKE THE ORDER <span>→</span>';
  }
});

document.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
document.querySelector(".dialog-close-button").addEventListener("click", () => dialog.close());
