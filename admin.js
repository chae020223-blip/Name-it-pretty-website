
// ==========================================
// NAME IT PRETTY - ADMIN DASHBOARD
// ==========================================

const config = window.NAME_IT_PRETTY_CONFIG;

if (!config || !config.supabaseUrl || !config.supabaseAnonKey) {
  alert("Supabase configuration is missing. Please check config.js.");
  throw new Error("Missing Supabase configuration.");
}

const db = window.supabase.createClient(
  config.supabaseUrl,
  config.supabaseAnonKey
);

const $ = (id) => document.getElementById(id);

const STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Completed",
  "Cancelled"
];

const PRODUCT_BUCKET = "product-images";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

let currentUser = null;
let allOrders = [];
let allInventory = [];
let allProducts = [];
let selectedImageFile = null;
let previewObjectUrl = null;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function money(value) {
  return "₱" + Number(value || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-PH", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function showMessage(message, isError = false) {
  const element = $("admin-message");

  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#c0395b" : "#47865c";
}

function showLoginMessage(message, isError = true) {
  const element = $("admin-login-message");

  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#c0395b" : "#47865c";
}

function showProductMessage(message, isError = false) {
  const element = $("products-message");

  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#c0395b" : "#47865c";
}

function getOrderNumber(order) {
  return order.order_number || order.id || "—";
}

function getCustomerName(order) {
  return order.customer_name || order.name || "Customer";
}

function getOrderItems(order) {
  let items = order.items;

  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch {
      return items;
    }
  }

  if (!Array.isArray(items)) return "—";

  return items.map((item) => {
    const name = item.name || item.product || item.product_name || "Item";
    const quantity = item.quantity || 1;
    const color = item.color ? ` (${item.color})` : "";
    const charms = item.charms ? ` + ${item.charms} charm(s)` : "";

    return `${name}${color}${charms} × ${quantity}`;
  }).join(", ");
}

// ==========================================
// ADMIN AUTHORIZATION
// ==========================================

async function checkAdminAccess(user) {
  const byUserId = await db
    .from("shop_admins")
    .select("*")
    .eq("user_id", user.id)
    .limit(1);

  if (!byUserId.error && byUserId.data?.length) {
    return true;
  }

  // Compatibility fallback for email-based admin setups.
  const byEmail = await db
    .from("shop_admins")
    .select("*")
    .eq("email", user.email)
    .limit(1);

  if (!byEmail.error && byEmail.data?.length) {
    return true;
  }

  return false;
}

async function openDashboard(user) {
  const allowed = await checkAdminAccess(user);

  if (!allowed) {
    await db.auth.signOut();

    $("admin-dashboard").hidden = true;
    $("admin-login-screen").hidden = false;

    showLoginMessage(
      "This account is not authorized to access the admin dashboard."
    );

    return;
  }

  currentUser = user;

  $("admin-login-screen").hidden = true;
  $("admin-dashboard").hidden = false;

  $("admin-user-email").textContent = user.email || "";
  $("settings-admin-email").textContent = user.email || "";

  showMessage("Welcome back!");

  await loadDashboardData();
}

// ==========================================
// LOGIN AND LOGOUT
// ==========================================

$("admin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("admin-email").value.trim();
  const password = $("admin-password").value;

  const button = event.currentTarget.querySelector(
    'button[type="submit"]'
  );

  button.disabled = true;
  button.textContent = "Logging in...";
  showLoginMessage("", false);

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  button.disabled = false;
  button.textContent = "Log In";

  if (error) {
    showLoginMessage(error.message);
    return;
  }

  await openDashboard(data.user);
});

$("admin-logout").addEventListener("click", async () => {
  await db.auth.signOut();

  currentUser = null;
  allOrders = [];
  allInventory = [];
  allProducts = [];

  $("admin-dashboard").hidden = true;
  $("admin-login-screen").hidden = false;
  $("admin-password").value = "";

  showLoginMessage("You have been logged out.", false);
});

// ==========================================
// AUTOMATIC SESSION CHECK
// ==========================================

async function checkExistingSession() {
  const { data, error } = await db.auth.getSession();

  if (error) {
    showLoginMessage(error.message);
    return;
  }

  if (data.session?.user) {
    await openDashboard(data.session.user);
  }
}

// ==========================================
// DASHBOARD DATA
// ==========================================

async function loadDashboardData() {
  showMessage("Loading dashboard...");

  await Promise.all([
    loadOrders(),
    loadInventory(),
    loadProducts()
  ]);

  updateOverview();
  updateReports();

  showMessage("Dashboard updated successfully.");
}

async function loadOrders() {
  const { data, error } = await db
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    showMessage("Unable to load orders: " + error.message, true);
    return;
  }

  allOrders = data || [];

  renderOrders();
  renderRecentOrders();
}

async function loadInventory() {
  const { data, error } = await db
    .from("inventory")
    .select("*")
    .order("item_type")
    .order("color");

  if (error) {
    showMessage("Unable to load inventory: " + error.message, true);
    return;
  }

  allInventory = data || [];

  renderInventory();
}

// ==========================================
// OVERVIEW
// ==========================================

function updateOverview() {
  const activeOrders = allOrders.filter(
    order => order.status !== "Cancelled"
  );

  const pending = allOrders.filter(
    order => order.status === "Pending"
  );

  const completed = allOrders.filter(
    order => order.status === "Completed"
  );

  const sales = activeOrders.reduce(
    (sum, order) => sum + Number(order.total || 0),
    0
  );

  $("stat-total-orders").textContent = allOrders.length;
  $("stat-pending-orders").textContent = pending.length;
  $("stat-completed-orders").textContent = completed.length;
  $("stat-total-sales").textContent = money(sales);
}

function renderRecentOrders() {
  const container = $("recent-orders");

  const recent = allOrders.slice(0, 5);

  if (!recent.length) {
    container.innerHTML = "<p>No orders yet.</p>";
    return;
  }

  container.innerHTML = `
    <div class="admin-table-wrapper">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Order No.</th>
            <th>Customer</th>
            <th>Date</th>
            <th>Total</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${recent.map(order => `
            <tr>
              <td>${escapeHTML(getOrderNumber(order))}</td>
              <td>${escapeHTML(getCustomerName(order))}</td>
              <td>${escapeHTML(formatDate(order.created_at))}</td>
              <td>${money(order.total)}</td>
              <td>${escapeHTML(order.status || "Pending")}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ==========================================
// ORDER MANAGEMENT
// ==========================================

function renderOrders() {
  const search = ($("order-search").value || "").toLowerCase();
  const filter = $("order-status-filter").value;

  const filtered = allOrders.filter(order => {
    const searchable = [
      getOrderNumber(order),
      getCustomerName(order),
      order.phone || ""
    ].join(" ").toLowerCase();

    const matchesSearch = searchable.includes(search);
    const matchesStatus = filter === "All" || order.status === filter;

    return matchesSearch && matchesStatus;
  });

  const tbody = $("orders-table-body");

  if (!filtered.length) {
    tbody.innerHTML = `
      <tr><td colspan="5">No matching orders found.</td></tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(order => `
    <tr>
      <td>${escapeHTML(getOrderNumber(order))}</td>
      <td>
        <strong>${escapeHTML(getCustomerName(order))}</strong>
        <br>
        <small>${escapeHTML(order.phone || "")}</small>
      </td>
      <td>${escapeHTML(formatDate(order.created_at))}</td>
      <td>${money(order.total)}</td>
      <td>
        <select
          class="order-status-select"
          data-order-id="${escapeHTML(order.id)}"
          aria-label="Update order status"
        >
          ${STATUSES.map(status => `
            <option
              value="${status}"
              ${order.status === status ? "selected" : ""}
            >${status}</option>
          `).join("")}
        </select>
      </td>
    </tr>
    <tr class="order-details-row">
      <td colspan="5">
        <strong>Items:</strong>
        ${escapeHTML(getOrderItems(order))}
        ${order.address ? `<br><strong>Address:</strong> ${escapeHTML(order.address)}` : ""}
        ${order.payment_method ? `<br><strong>Payment:</strong> ${escapeHTML(order.payment_method)}` : ""}
        ${order.notes ? `<br><strong>Notes:</strong> ${escapeHTML(order.notes)}` : ""}
      </td>
    </tr>
  `).join("");
}

$("order-search").addEventListener("input", renderOrders);
$("order-status-filter").addEventListener("change", renderOrders);

$("orders-table-body").addEventListener("change", async (event) => {
  const select = event.target.closest(".order-status-select");

  if (!select) return;

  const orderId = select.dataset.orderId;
  const newStatus = select.value;

  if (!STATUSES.includes(newStatus)) return;

  const previousOrder = allOrders.find(
    order => String(order.id) === String(orderId)
  );

  if (!previousOrder) return;

  const previousStatus = previousOrder.status;

  if (
    newStatus === "Cancelled" &&
    previousStatus !== "Cancelled"
  ) {
    const confirmed = confirm(
      "Cancel this order? Its deducted inventory stock will be restored."
    );

    if (!confirmed) {
      select.value = previousStatus;
      return;
    }
  }

  select.disabled = true;

  const { error } = await db
    .from("orders")
    .update({ status: newStatus })
    .eq("id", orderId);

  select.disabled = false;

  if (error) {
    showMessage("Could not update order: " + error.message, true);
    select.value = previousStatus;
    return;
  }

  showMessage("Order status updated.");

  await loadDashboardData();
});

// ==========================================
// INVENTORY MANAGEMENT
// ==========================================

function renderInventory() {
  const tbody = $("inventory-table-body");

  if (!allInventory.length) {
    tbody.innerHTML = `
      <tr><td colspan="5">No inventory records found.</td></tr>
    `;
    return;
  }

  tbody.innerHTML = allInventory.map(item => `
    <tr>
      <td>${escapeHTML(item.item_type)}</td>
      <td>${escapeHTML(item.color || "—")}</td>
      <td>${Number(item.quantity || 0)}</td>
      <td>
        <input
          type="number"
          min="0"
          step="1"
          value="${Number(item.quantity || 0)}"
          class="inventory-quantity-input"
          data-inventory-id="${escapeHTML(item.id)}"
          aria-label="New inventory quantity"
        >
      </td>
      <td>
        <button
          type="button"
          class="inventory-save-button"
          data-inventory-id="${escapeHTML(item.id)}"
        >
          Save
        </button>
      </td>
    </tr>
  `).join("");
}

$("inventory-table-body").addEventListener("click", async (event) => {
  const button = event.target.closest(".inventory-save-button");

  if (!button) return;

  const itemId = button.dataset.inventoryId;

  const input = document.querySelector(
    `.inventory-quantity-input[data-inventory-id="${CSS.escape(itemId)}"]`
  );

  if (!input) return;

  const newQuantity = Number(input.value);

  if (
    !Number.isInteger(newQuantity) ||
    newQuantity < 0
  ) {
    showMessage("Please enter a valid whole number of zero or higher.", true);
    return;
  }

  const item = allInventory.find(
    record => String(record.id) === String(itemId)
  );

  if (!item) return;

  button.disabled = true;
  button.textContent = "Saving...";

  const { error } = await db
    .from("inventory")
    .update({ quantity: newQuantity })
    .eq("id", itemId);

  button.disabled = false;
  button.textContent = "Save";

  if (error) {
    showMessage("Could not update stock: " + error.message, true);
    return;
  }

  showMessage("Inventory quantity updated.");

  await loadInventory();
});

// ==========================================
// PRODUCT MANAGEMENT
// ==========================================

async function loadProducts() {
  const list = $("admin-products-list");

  if (list) {
    list.innerHTML = "<p>Loading products...</p>";
  }

  const { data, error } = await db
    .from("products")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    showProductMessage(
      "Unable to load products: " + error.message,
      true
    );

    if (list) {
      list.innerHTML = "<p>Unable to load products.</p>";
    }

    return;
  }

  allProducts = data || [];

  renderProductList();
}

function renderProductList() {
  const list = $("admin-products-list");

  if (!list) return;

  if (!allProducts.length) {
    list.innerHTML = "<p>No products found.</p>";
    return;
  }

  list.innerHTML = allProducts.map(product => `
    <article class="admin-product-card">

      <div class="admin-product-image">
        ${
          product.image_url
            ? `<img
                src="${escapeHTML(product.image_url)}"
                alt="${escapeHTML(product.name)}"
                loading="lazy"
              >`
            : "<span>No photo</span>"
        }
      </div>

      <div class="admin-product-details">
        <h3>${escapeHTML(product.name)}</h3>

        <p>${money(product.price)}</p>

        <small>
          ${product.is_active ? "Active in shop" : "Hidden from shop"}
        </small>

        <div class="admin-product-actions">
          <button
            type="button"
            class="admin-primary-button edit-product-button"
            data-product-id="${escapeHTML(product.id)}"
          >
            Edit Product
          </button>
        </div>
      </div>

    </article>
  `).join("");
}

function resetProductForm() {
  const form = $("product-form");

  if (form) form.reset();

  $("product-id").value = "";
  $("product-editor-title").textContent = "Edit Product";
  $("product-active").checked = true;
  $("product-image-file").value = "";

  selectedImageFile = null;

  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }

  $("product-image-preview").innerHTML =
    "<span>No product photo selected</span>";
}

function editProduct(productId) {
  const product = allProducts.find(
    item => item.id === productId
  );

  if (!product) return;

  resetProductForm();

  $("product-editor-title").textContent =
    "Edit " + product.name;

  $("product-id").value = product.id;
  $("product-name").value = product.name || "";
  $("product-description").value = product.description || "";
  $("product-price").value = Number(product.price);
  $("product-active").checked = !!product.is_active;

  if (product.image_url) {
    $("product-image-preview").innerHTML = `
      <img
        src="${escapeHTML(product.image_url)}"
        alt="${escapeHTML(product.name)}"
      >
    `;
  }

  $("product-editor-card").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("admin-products-list").addEventListener("click", event => {
  const button = event.target.closest(".edit-product-button");

  if (!button) return;

  editProduct(button.dataset.productId);
});

// ==========================================
// PRODUCT IMAGE PREVIEW
// ==========================================

$("product-image-file").addEventListener("change", event => {
  const file = event.target.files?.[0];

  if (!file) {
    selectedImageFile = null;
    return;
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    showProductMessage(
      "Please select a JPG, PNG, or WEBP image.",
      true
    );

    event.target.value = "";
    selectedImageFile = null;
    return;
  }

  if (file.size > MAX_IMAGE_SIZE) {
    showProductMessage(
      "Your image is too large. Please choose an image under 5 MB.",
      true
    );

    event.target.value = "";
    selectedImageFile = null;
    return;
  }

  selectedImageFile = file;

  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
  }

  previewObjectUrl = URL.createObjectURL(file);

  $("product-image-preview").innerHTML = `
    <img
      src="${previewObjectUrl}"
      alt="New product photo preview"
    >
  `;

  showProductMessage("Photo preview ready.", false);
});

// ==========================================
// UPLOAD PRODUCT IMAGE
// ==========================================

async function uploadProductImage(file, productId) {
  const extension = file.name.split(".").pop().toLowerCase();

  const safeExtension = ["jpg", "jpeg", "png", "webp"]
    .includes(extension)
    ? extension
    : "jpg";

  const filePath =
    `${productId}/${Date.now()}-${crypto.randomUUID()}.${safeExtension}`;

  const { data, error } = await db.storage
    .from(PRODUCT_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type
    });

  if (error) {
    throw new Error("Photo upload failed: " + error.message);
  }

  const { data: publicData } = db.storage
    .from(PRODUCT_BUCKET)
    .getPublicUrl(data.path);

  if (!publicData?.publicUrl) {
    throw new Error("Could not generate the public photo URL.");
  }

  return publicData.publicUrl;
}

// ==========================================
// SAVE PRODUCT
// ==========================================

$("product-form").addEventListener("submit", async event => {
  event.preventDefault();

  const productId = $("product-id").value;
  const name = $("product-name").value.trim();
  const description = $("product-description").value.trim();
  const price = Number($("product-price").value);
  const isActive = $("product-active").checked;

  if (!productId) {
    showProductMessage(
      "Please select an existing product to edit.",
      true
    );
    return;
  }

  if (!name) {
    showProductMessage("Product name is required.", true);
    return;
  }

  if (!Number.isFinite(price) || price < 0) {
    showProductMessage("Please enter a valid product price.", true);
    return;
  }

  const originalProduct = allProducts.find(
    product => product.id === productId
  );

  if (!originalProduct) {
    showProductMessage("Product not found. Please refresh.", true);
    return;
  }

  const button = $("save-product-button");

  button.disabled = true;
  button.textContent = "Saving...";

  try {
    let imageUrl = originalProduct.image_url || null;

    if (selectedImageFile) {
      showProductMessage("Uploading your product photo...");

      imageUrl = await uploadProductImage(
        selectedImageFile,
        productId
      );
    }

    showProductMessage("Saving product details...");

    const { error } = await db
      .from("products")
      .update({
        name,
        description: description || null,
        price,
        image_url: imageUrl,
        is_active: isActive,
        updated_at: new Date().toISOString()
      })
      .eq("id", productId);

    if (error) {
      throw new Error(error.message);
    }

    showProductMessage(
      "Product updated successfully! Your customer shop will show the updated details.",
      false
    );

    resetProductForm();

    await loadProducts();

  } catch (error) {
    showProductMessage(
      "Could not save product: " + error.message,
      true
    );

  } finally {
    button.disabled = false;
    button.textContent = "Save Product";
  }
});

$("cancel-product-edit").addEventListener("click", () => {
  resetProductForm();
  showProductMessage("Editing cancelled.", false);
});

// ==========================================
// SALES REPORTS
// ==========================================

function updateReports() {
  const activeOrders = allOrders.filter(
    order => order.status !== "Cancelled"
  );

  const totalSales = activeOrders.reduce(
    (sum, order) => sum + Number(order.total || 0),
    0
  );

  const cancelled = allOrders.filter(
    order => order.status === "Cancelled"
  ).length;

  const now = new Date();

  const thisMonthSales = activeOrders
    .filter(order => {
      if (!order.created_at) return false;

      const date = new Date(order.created_at);

      return (
        date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear()
      );
    })
    .reduce((sum, order) => sum + Number(order.total || 0), 0);

  $("report-total-orders").textContent = allOrders.length;
  $("report-total-sales").textContent = money(totalSales);
  $("report-cancelled-orders").textContent = cancelled;
  $("report-month-sales").textContent = money(thisMonthSales);

  renderMonthlyReport(activeOrders);
}

function renderMonthlyReport(orders) {
  const monthly = {};

  orders.forEach(order => {
    if (!order.created_at) return;

    const date = new Date(order.created_at);

    if (Number.isNaN(date.getTime())) return;

    const key = `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, "0")}`;

    if (!monthly[key]) {
      monthly[key] = {
        orders: 0,
        sales: 0
      };
    }

    monthly[key].orders += 1;
    monthly[key].sales += Number(order.total || 0);
  });

  const rows = Object.entries(monthly)
    .sort((a, b) => b[0].localeCompare(a[0]));

  const container = $("reports-table-body");

  if (!rows.length) {
    container.innerHTML = "<p>No sales records available yet.</p>";
    return;
  }

  container.innerHTML = `
    <div class="admin-table-wrapper">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Month</th>
            <th>Orders</th>
            <th>Sales</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(([key, values]) => {
            const [year, month] = key.split("-");
            const label = new Date(
              Number(year),
              Number(month) - 1
            ).toLocaleDateString("en-PH", {
              month: "long",
              year: "numeric"
            });

            return `
              <tr>
                <td>${escapeHTML(label)}</td>
                <td>${values.orders}</td>
                <td>${money(values.sales)}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ==========================================
// DASHBOARD NAVIGATION
// ==========================================

document.querySelectorAll(".admin-nav button").forEach(button => {
  button.addEventListener("click", () => {
    const sectionName = button.dataset.section;

    document.querySelectorAll(".admin-nav button").forEach(navButton => {
      navButton.classList.remove("active");
    });

    button.classList.add("active");

    document.querySelectorAll(".admin-main .admin-section").forEach(section => {
      section.hidden = true;
    });

    const selectedSection = $("section-" + sectionName);

    if (selectedSection) {
      selectedSection.hidden = false;
    }

    const titles = {
      overview: "Overview",
      orders: "Orders",
      inventory: "Inventory",
      products: "Products",
      reports: "Reports",
      settings: "Settings"
    };

    $("admin-page-title").textContent =
      titles[sectionName] || "Dashboard";
  });
});

// ==========================================
// START
// ==========================================

checkExistingSession();
