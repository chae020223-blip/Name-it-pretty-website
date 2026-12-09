
// ==========================================
// NAME IT PRETTY - ADMIN DASHBOARD
// Orders, Inventory, Products, Reports,
// Calendar, Events, Order Deadlines
// ==========================================

"use strict";

// ==========================================
// SUPABASE CONFIGURATION
// ==========================================

const config = window.NAME_IT_PRETTY_CONFIG;

if (!config || !config.supabaseUrl || !config.supabaseAnonKey) {
  alert("Supabase configuration is missing. Please check config.js.");
  throw new Error("Missing Supabase configuration.");
}

if (!window.supabase) {
  alert("Supabase library failed to load. Please refresh the page.");
  throw new Error("Supabase library is unavailable.");
}

const db = window.supabase.createClient(
  config.supabaseUrl,
  config.supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

const $ = id => document.getElementById(id);

const STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Completed",
  "Cancelled"
];

const EVENT_STATUSES = ["Upcoming", "Preparing", "Done"];

const PRODUCT_BUCKET = "product-images";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

let currentUser = null;
let allOrders = [];
let allInventory = [];
let allProducts = [];
let allEvents = [];
let selectedImageFile = null;
let previewObjectUrl = null;
let dashboardLoading = false;
let dashboardOpening = false;

// Inventory changes are held until the single Save button is clicked.
let inventoryChanges = new Map();
let inventorySaving = false;

// ==========================================
// GENERAL HELPERS
// ==========================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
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

function formatDateOnly(value) {
  if (!value) return "Not specified";

  const parts = String(value).split("-");

  if (parts.length !== 3) return escapeHTML(value);

  const date = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2])
  );

  if (Number.isNaN(date.getTime())) return escapeHTML(value);

  return date.toLocaleDateString("en-PH", {
    dateStyle: "medium"
  });
}

function todayString() {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

function daysBetween(dateString) {
  if (!dateString) return null;

  const start = new Date(todayString() + "T00:00:00");
  const end = new Date(dateString + "T00:00:00");

  return Math.round((end - start) / 86400000);
}

function deadlineLabel(dateString) {
  if (!dateString) return "No requested date";

  const days = daysBetween(dateString);

  if (days < 0) return `${Math.abs(days)} day(s) overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";

  return `${days} days left`;
}

function deadlineClass(dateString) {
  const days = daysBetween(dateString);

  if (days === null) return "deadline-normal";
  if (days < 0) return "deadline-overdue";
  if (days <= 2) return "deadline-urgent";
  if (days <= 7) return "deadline-soon";

  return "deadline-normal";
}

function isActiveOrder(order) {
  return order.status !== "Cancelled" &&
    order.status !== "Completed";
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

function showCalendarMessage(message, isError = false) {
  const element = $("calendar-event-message");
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

function parseOrderItems(order) {
  let items = order.items;

  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch {
      return [];
    }
  }

  return Array.isArray(items) ? items : [];
}

function getOrderItems(order) {
  const items = parseOrderItems(order);

  if (!items.length) return "—";

  return items.map(item => {
    const name =
      item.product_name ||
      item.name ||
      item.product ||
      "Item";

    const quantity = Number(item.quantity || 1);

    const colors = [
      item.wallet_color && `Wallet: ${item.wallet_color}`,
      item.keychain_color && `Keychain: ${item.keychain_color}`,
      item.spray_color && `Spray: ${item.spray_color}`,
      item.color && `Color: ${item.color}`,
      item.variant_name && `Variant: ${item.variant_name}`
    ].filter(Boolean).join(", ");

    const charms = item.charms
      ? ` + ${item.charms} charm(s)`
      : "";

    const names = Array.isArray(item.personalization_names)
      ? item.personalization_names
      : [];

    const personalization = names.length
      ? ` | Names: ${names.join(", ")}`
      : "";

    return `${name}${colors ? ` (${colors})` : ""}${charms} × ${quantity}${personalization}`;
  }).join(" | ");
}

function getOrderDetailsHTML(order) {
  const items = parseOrderItems(order);

  const itemHTML = items.map(item => {
    const names = Array.isArray(item.personalization_names)
      ? item.personalization_names
      : [];

    return `
      <div style="padding:10px 0;border-bottom:1px solid #eee">
        <strong>${escapeHTML(item.product_name || item.name || item.product || "Item")}</strong>
        <p>Quantity: ${Number(item.quantity || 1)}</p>
        ${item.wallet_color ? `<p>Wallet Color: ${escapeHTML(item.wallet_color)}</p>` : ""}
        ${item.keychain_color ? `<p>Keychain Color: ${escapeHTML(item.keychain_color)}</p>` : ""}
        ${item.spray_color ? `<p>Spray Color: ${escapeHTML(item.spray_color)}</p>` : ""}
        ${item.variant_name ? `<p>Variant: ${escapeHTML(item.variant_name)}</p>` : ""}
        ${item.charms ? `<p>Slide Charms: ${Number(item.charms)}</p>` : ""}
        ${
          names.length
            ? `<p><strong>Personalization Names:</strong></p>
               <ol>${names.map(name => `<li>${escapeHTML(name)}</li>`).join("")}</ol>`
            : ""
        }
      </div>
    `;
  }).join("");

  return `
    <div class="admin-content-card">
      <h3>Order ${escapeHTML(getOrderNumber(order))}</h3>
      <p><strong>Customer:</strong> ${escapeHTML(getCustomerName(order))}</p>
      <p><strong>Mobile:</strong> ${escapeHTML(order.phone || "—")}</p>
      <p><strong>Order Date:</strong> ${escapeHTML(formatDate(order.created_at))}</p>
      <p><strong>Requested Date:</strong> ${escapeHTML(formatDateOnly(order.requested_date))}</p>
      <p><strong>Deadline:</strong> ${escapeHTML(deadlineLabel(order.requested_date))}</p>
      <p><strong>Address:</strong> ${escapeHTML(order.address || "—")}</p>
      <p><strong>Payment:</strong> ${escapeHTML(order.payment_method || "—")}</p>
      <p><strong>Reference:</strong> ${escapeHTML(order.reference || "—")}</p>
      <p><strong>Notes:</strong> ${escapeHTML(order.notes || "—")}</p>
      <h4>Items &amp; Personalization</h4>
      ${itemHTML || "<p>No item details available.</p>"}
      <p><strong>Total:</strong> ${money(order.total)}</p>
      <p><strong>Status:</strong> ${escapeHTML(order.status || "Pending")}</p>
    </div>
  `;
}

// ==========================================
// ADMIN AUTHORIZATION
// ==========================================

async function checkAdminAccess(user) {
  if (!user?.id) {
    return {
      allowed: false,
      error: "No authenticated user was found."
    };
  }

  const { data, error } = await db
    .from("shop_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin verification error:", error);

    return {
      allowed: false,
      error: "Admin verification failed: " + error.message
    };
  }

  return {
    allowed: !!data,
    error: data ? null : "Your account is not registered as an admin."
  };
}

// ==========================================
// OPEN DASHBOARD
// ==========================================

async function openDashboard(user) {
  if (!user?.id) {
    $("admin-dashboard").hidden = true;
    $("admin-login-screen").hidden = false;
    showLoginMessage("No authenticated user was found.");
    return;
  }

  if (dashboardOpening) return;

  dashboardOpening = true;

  try {
    showLoginMessage("Verifying admin access...", false);

    const result = await checkAdminAccess(user);

    if (!result.allowed) {
      console.error("Admin verification failed:", result.error);

      currentUser = null;

      $("admin-dashboard").hidden = true;
      $("admin-login-screen").hidden = false;

      showLoginMessage(result.error || "Admin access denied.");
      return;
    }

    currentUser = user;

    $("admin-login-screen").hidden = true;
    $("admin-dashboard").hidden = false;

    $("admin-user-email").textContent = user.email || "";
    $("settings-admin-email").textContent = user.email || "";

    showMessage("Login successful. Loading your dashboard...");

    await loadDashboardData();

  } catch (error) {
    console.error("Dashboard opening error:", error);

    $("admin-login-screen").hidden = true;
    $("admin-dashboard").hidden = false;

    showMessage(
      "You are logged in, but the dashboard encountered an error: " +
      (error.message || "Unknown error."),
      true
    );

  } finally {
    dashboardOpening = false;
  }
}

// ==========================================
// LOGIN AND LOGOUT
// ==========================================

$("admin-login-form").addEventListener("submit", async event => {
  event.preventDefault();

  if (dashboardLoading || dashboardOpening) return;

  const email = $("admin-email").value.trim();
  const password = $("admin-password").value;

  const button = event.currentTarget.querySelector(
    'button[type="submit"]'
  );

  dashboardLoading = true;

  button.disabled = true;
  button.textContent = "Logging in...";

  showLoginMessage("Signing in...", false);

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      console.error("Login error:", error);
      showLoginMessage(error.message);
      return;
    }

    if (!data?.user) {
      showLoginMessage(
        "Login succeeded, but no user account was returned."
      );
      return;
    }

    await openDashboard(data.user);

  } catch (error) {
    console.error("Unexpected login error:", error);

    showLoginMessage(
      "Login failed: " + (error.message || "Please try again.")
    );

  } finally {
    dashboardLoading = false;
    button.disabled = false;
    button.textContent = "Log In";
  }
});

$("admin-logout").addEventListener("click", async () => {
  const button = $("admin-logout");

  button.disabled = true;

  try {
    const { error } = await db.auth.signOut();

    if (error) {
      console.error("Logout error:", error);
      showMessage("Logout error: " + error.message, true);
      return;
    }

    currentUser = null;
    allOrders = [];
    allInventory = [];
    allProducts = [];
    allEvents = [];
    inventoryChanges.clear();

    $("admin-dashboard").hidden = true;
    $("admin-login-screen").hidden = false;
    $("admin-password").value = "";

    showLoginMessage("You have been logged out.", false);

  } catch (error) {
    console.error("Logout error:", error);
    showMessage("Could not log out: " + error.message, true);

  } finally {
    button.disabled = false;
  }
});

// ==========================================
// AUTOMATIC SESSION CHECK
// ==========================================

async function checkExistingSession() {
  try {
    showLoginMessage("Checking saved session...", false);

    const { data, error } = await db.auth.getSession();

    if (error) {
      console.error("Session check error:", error);

      showLoginMessage(
        "Session error: " + error.message
      );

      return;
    }

    if (data.session?.user) {
      await openDashboard(data.session.user);
    } else {
      $("admin-dashboard").hidden = true;
      $("admin-login-screen").hidden = false;

      showLoginMessage("Please log in to continue.", false);
    }

  } catch (error) {
    console.error("Session loading error:", error);

    $("admin-dashboard").hidden = true;
    $("admin-login-screen").hidden = false;

    showLoginMessage(
      "Could not restore session: " +
      (error.message || "Unknown error.")
    );
  }
}

// ==========================================
// DASHBOARD DATA
// ==========================================

async function loadDashboardData() {
  showMessage("Loading dashboard...");

  const tasks = [
    ["Orders", loadOrders],
    ["Inventory", loadInventory],
    ["Products", loadProducts],
    ["Calendar events", loadCalendarEvents]
  ];

  const results = await Promise.allSettled(
    tasks.map(async ([name, loader]) => {
      await loader();
      return name;
    })
  );

  const errors = [];

  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(tasks[index][0] + " loading error:", result.reason);

      errors.push(
        tasks[index][0] + ": " +
        (result.reason?.message || "Unable to load.")
      );
    }
  });

  try {
    updateOverview();
    updateReports();
    renderOrderDeadlines();
    renderOverviewDeadlines();
    renderCalendarEvents();
  } catch (error) {
    console.error("Dashboard display error:", error);
    errors.push("Dashboard display: " + error.message);
  }

  if (errors.length) {
    showMessage(
      "You are logged in, but some dashboard information could not load: " +
      errors.join(" | "),
      true
    );
  } else {
    showMessage("Dashboard updated successfully.");
  }
}

async function loadOrders() {
  const { data, error } = await db
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    showMessage("Unable to load orders: " + error.message, true);
    throw error;
  }

  allOrders = data || [];

  renderOrders();
  renderRecentOrders();
  renderOverviewDeadlines();
}

async function loadInventory() {
  const { data, error } = await db
    .from("inventory")
    .select("*")
    .order("item_type")
    .order("color");

  if (error) {
    showMessage("Unable to load inventory: " + error.message, true);
    throw error;
  }

  allInventory = data || [];

  // Discard pending edits only when explicitly refreshing
  // from the database after a successful save or initial load.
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
  if (!container) return;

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
            <th>Needed By</th>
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
              <td>
                <span class="${deadlineClass(order.requested_date)}">
                  ${escapeHTML(formatDateOnly(order.requested_date))}
                  <br>${escapeHTML(deadlineLabel(order.requested_date))}
                </span>
              </td>
              <td>${money(order.total)}</td>
              <td>${escapeHTML(order.status || "Pending")}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderOverviewDeadlines() {
  const container = $("overview-order-deadlines");
  if (!container) return;

  const upcoming = allOrders
    .filter(order =>
      isActiveOrder(order) && order.requested_date
    )
    .sort((a, b) =>
      String(a.requested_date).localeCompare(String(b.requested_date))
    )
    .slice(0, 8);

  if (!upcoming.length) {
    container.innerHTML = "<p>No upcoming customer deadlines.</p>";
    return;
  }

  container.innerHTML = `
    <div class="admin-table-wrapper">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Needed By</th>
            <th>Countdown</th>
          </tr>
        </thead>
        <tbody>
          ${upcoming.map(order => `
            <tr>
              <td>${escapeHTML(getOrderNumber(order))}</td>
              <td>${escapeHTML(getCustomerName(order))}</td>
              <td>${escapeHTML(formatDateOnly(order.requested_date))}</td>
              <td>
                <span class="${deadlineClass(order.requested_date)}">
                  ${escapeHTML(deadlineLabel(order.requested_date))}
                </span>
              </td>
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

    return searchable.includes(search) &&
      (filter === "All" || order.status === filter);
  });

  const tbody = $("orders-table-body");

  if (!filtered.length) {
    tbody.innerHTML =
      '<tr><td colspan="6">No matching orders found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(order => `
    <tr>
      <td>
        <button
          type="button"
          class="outline-button view-order-button"
          data-order-id="${escapeHTML(order.id)}"
        >
          ${escapeHTML(getOrderNumber(order))}
        </button>
      </td>

      <td>
        <strong>${escapeHTML(getCustomerName(order))}</strong>
        <br><small>${escapeHTML(order.phone || "")}</small>
      </td>

      <td>${escapeHTML(formatDate(order.created_at))}</td>

      <td>
        <span class="${deadlineClass(order.requested_date)}">
          ${escapeHTML(formatDateOnly(order.requested_date))}
          <br>${escapeHTML(deadlineLabel(order.requested_date))}
        </span>
      </td>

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
  `).join("");
}

$("order-search").addEventListener("input", renderOrders);
$("order-status-filter").addEventListener("change", renderOrders);

$("orders-table-body").addEventListener("click", event => {
  const button = event.target.closest(".view-order-button");
  if (!button) return;

  const order = allOrders.find(
    item => String(item.id) === String(button.dataset.orderId)
  );

  if (!order) return;

  const details = $("order-details");

  details.innerHTML = getOrderDetailsHTML(order);

  details.scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
});

$("orders-table-body").addEventListener("change", async event => {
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

  if (newStatus === "Cancelled" && previousStatus !== "Cancelled") {
    const confirmed = confirm(
      "Cancel this order? Its deducted inventory stock will be restored."
    );

    if (!confirmed) {
      select.value = previousStatus;
      return;
    }
  }

  select.disabled = true;

  try {
    const { error } = await db
      .from("orders")
      .update({ status: newStatus })
      .eq("id", orderId);

    if (error) throw error;

    showMessage("Order status updated.");
    await loadDashboardData();

  } catch (error) {
    console.error("Order status update error:", error);

    showMessage(
      "Could not update order: " + error.message,
      true
    );

    select.value = previousStatus;

  } finally {
    select.disabled = false;
  }
});

// ==========================================
// INVENTORY MANAGEMENT
// MINUS / PLUS + ONE SAVE BUTTON
// ==========================================

function updateInventorySaveButton() {
  const button = $("inventory-save-all");
  if (!button) return;

  button.disabled =
    inventoryChanges.size === 0 || inventorySaving;

  button.title = inventoryChanges.size
    ? `Save ${inventoryChanges.size} changed item(s)`
    : "No inventory changes to save";
}

function renderInventory() {
  const tbody = $("inventory-table-body");
  if (!tbody) return;

  if (!allInventory.length) {
    tbody.innerHTML =
      '<tr><td colspan="3">No inventory records found.</td></tr>';

    updateInventorySaveButton();
    return;
  }

  tbody.innerHTML = allInventory.map(item => {
    const id = String(item.id);
    const savedChange = inventoryChanges.get(id);

    const quantity = savedChange
      ? savedChange.quantity
      : Number(item.quantity || 0);

    const changed = !!savedChange;

    return `
      <tr
        data-inventory-id="${escapeHTML(id)}"
        class="${changed ? "inventory-row-changed" : ""}"
      >
        <td>${escapeHTML(item.item_type)}</td>

        <td>${escapeHTML(item.color || "—")}</td>

        <td>
          <div class="inventory-quantity-control">

            <button
              type="button"
              class="inventory-quantity-minus"
              data-inventory-id="${escapeHTML(id)}"
              aria-label="Decrease stock"
            >−</button>

            <input
              type="number"
              min="0"
              step="1"
              value="${escapeHTML(quantity)}"
              class="inventory-quantity-input"
              data-inventory-id="${escapeHTML(id)}"
              aria-label="Inventory quantity"
            >

            <button
              type="button"
              class="inventory-quantity-plus"
              data-inventory-id="${escapeHTML(id)}"
              aria-label="Increase stock"
            >+</button>

          </div>
        </td>
      </tr>
    `;
  }).join("");

  updateInventorySaveButton();
}

function updateInventoryQuantity(itemId, newValue) {
  const item = allInventory.find(
    record => String(record.id) === String(itemId)
  );

  if (!item) return;

  const id = String(itemId);
  const originalQuantity = Number(item.quantity || 0);

  if (
    newValue === "" ||
    !Number.isInteger(Number(newValue)) ||
    Number(newValue) < 0
  ) {
    inventoryChanges.set(id, {
      originalQuantity,
      quantity: newValue,
      invalid: true
    });

    const row = document.querySelector(
      `tr[data-inventory-id="${CSS.escape(id)}"]`
    );

    if (row) {
      row.classList.add("inventory-row-changed");
    }

    updateInventorySaveButton();
    return;
  }

  const quantity = Number(newValue);

  if (quantity === originalQuantity) {
    inventoryChanges.delete(id);
  } else {
    inventoryChanges.set(id, {
      originalQuantity,
      quantity,
      invalid: false
    });
  }

  const row = document.querySelector(
    `tr[data-inventory-id="${CSS.escape(id)}"]`
  );

  if (row) {
    row.classList.toggle(
      "inventory-row-changed",
      inventoryChanges.has(id)
    );
  }

  updateInventorySaveButton();
}

// Minus and plus button controls.
$("inventory-table-body").addEventListener("click", event => {
  const minus = event.target.closest(".inventory-quantity-minus");
  const plus = event.target.closest(".inventory-quantity-plus");

  if (!minus && !plus) return;

  if (inventorySaving) return;

  const button = minus || plus;
  const itemId = button.dataset.inventoryId;

  const input = $("inventory-table-body").querySelector(
    `.inventory-quantity-input[data-inventory-id="${CSS.escape(String(itemId))}"]`
  );

  if (!input) return;

  let current = Number(input.value);

  if (!Number.isInteger(current) || current < 0) {
    current = 0;
  }

  const next = Math.max(
    0,
    current + (plus ? 1 : -1)
  );

  input.value = next;

  updateInventoryQuantity(itemId, next);
});

// Allow direct typing of stock quantities.
$("inventory-table-body").addEventListener("input", event => {
  const input = event.target.closest(".inventory-quantity-input");

  if (!input || inventorySaving) return;

  updateInventoryQuantity(
    input.dataset.inventoryId,
    input.value
  );
});

// Save all inventory changes together.
$("inventory-save-all").addEventListener("click", async () => {
  if (inventorySaving || inventoryChanges.size === 0) return;

  const changes = Array.from(inventoryChanges.entries());

  // Validate every changed item before saving anything.
  for (const [id, change] of changes) {
    if (
      change.invalid ||
      change.quantity === "" ||
      !Number.isInteger(Number(change.quantity)) ||
      Number(change.quantity) < 0
    ) {
      showMessage(
        "Please enter a valid whole-number quantity of zero or higher for every changed item.",
        true
      );

      document.querySelector(
        `.inventory-quantity-input[data-inventory-id="${CSS.escape(id)}"]`
      )?.focus();

      return;
    }
  }

  const confirmed = confirm(
    `Save changes to ${changes.length} inventory item(s)?`
  );

  if (!confirmed) return;

  inventorySaving = true;
  updateInventorySaveButton();

  const button = $("inventory-save-all");
  const failedItems = [];

  let savedCount = 0;

  try {
    for (const [id, change] of changes) {
      const item = allInventory.find(
        record => String(record.id) === String(id)
      );

      if (!item) {
        failedItems.push(`Inventory record ${id} not found`);
        continue;
      }

      const { data, error } = await db
        .from("inventory")
        .update({
          quantity: Number(change.quantity),
          updated_at: new Date().toISOString()
        })
        .eq("id", item.id)
        .eq("quantity", Number(change.originalQuantity))
        .select("id")
        .maybeSingle();

      if (error) {
        console.error("Inventory save error:", error);

        failedItems.push(
          `${item.item_type} (${item.color || "No color"}): ${error.message}`
        );

        continue;
      }

      if (!data) {
        failedItems.push(
          `${item.item_type} (${item.color || "No color"}): stock changed elsewhere`
        );

        continue;
      }

      item.quantity = Number(change.quantity);

      inventoryChanges.delete(id);

      savedCount++;
    }

    // Refresh saved stock while preserving any failed changes.
    const { data: refreshedInventory, error: refreshError } = await db
      .from("inventory")
      .select("*")
      .order("item_type")
      .order("color");

    if (refreshError) {
      console.error("Inventory refresh error:", refreshError);
    } else if (refreshedInventory) {
      allInventory = refreshedInventory;
    }

    renderInventory();

    if (failedItems.length) {
      showMessage(
        `${savedCount} item(s) saved. ${failedItems.length} item(s) could not be saved. Their changes remain on screen so you can retry.`,
        true
      );

      console.warn("Inventory items not saved:", failedItems);

    } else {
      showMessage(
        `Successfully saved ${savedCount} inventory item(s)!`,
        false
      );
    }

  } catch (error) {
    console.error("Inventory save-all error:", error);

    showMessage(
      "An error occurred while saving inventory: " + error.message,
      true
    );

  } finally {
    inventorySaving = false;
    updateInventorySaveButton();
  }
});

// ==========================================
// PRODUCT MANAGEMENT
// ==========================================

async function loadProducts() {
  const list = $("admin-products-list");

  if (list) list.innerHTML = "<p>Loading products...</p>";

  const { data, error } = await db
    .from("products")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    showProductMessage(
      "Unable to load products: " + error.message,
      true
    );

    if (list) list.innerHTML = "<p>Unable to load products.</p>";

    throw error;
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
  $("product-form").reset();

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

  $("product-editor-title").textContent = "Edit " + product.name;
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

    if (error) throw error;

    showProductMessage(
      "Product updated successfully!",
      false
    );

    resetProductForm();
    await loadProducts();

  } catch (error) {
    console.error("Product save error:", error);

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
// CALENDAR & EVENT PLANNER
// ==========================================

async function loadCalendarEvents() {
  const { data, error } = await db
    .from("shop_calendar_events")
    .select("*")
    .order("event_date", { ascending: true });

  if (error) {
    showCalendarMessage(
      "Unable to load calendar events: " + error.message,
      true
    );

    allEvents = [];
    renderCalendarEvents();

    throw error;
  }

  allEvents = data || [];

  renderCalendarEvents();
  renderOrderDeadlines();
}

function renderOrderDeadlines() {
  const container = $("calendar-order-deadlines");
  if (!container) return;

  const start = $("calendar-order-start")?.value || todayString();
  const end = $("calendar-order-end")?.value || "";

  const orders = allOrders
    .filter(order => {
      if (!isActiveOrder(order) || !order.requested_date) {
        return false;
      }

      if (order.requested_date < start) return false;
      if (end && order.requested_date > end) return false;

      return true;
    })
    .sort((a, b) =>
      String(a.requested_date).localeCompare(String(b.requested_date))
    );

  const urgentCount = orders.filter(order =>
    daysBetween(order.requested_date) <= 2
  ).length;

  if ($("calendar-order-count")) {
    $("calendar-order-count").textContent = orders.length;
  }

  if ($("calendar-urgent-count")) {
    $("calendar-urgent-count").textContent = urgentCount;
  }

  if (!orders.length) {
    container.innerHTML =
      "<p>No customer order deadlines in this date range.</p>";
    return;
  }

  container.innerHTML = `
    <div class="admin-table-wrapper">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Order No.</th>
            <th>Customer</th>
            <th>Items</th>
            <th>Requested Date</th>
            <th>Countdown</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${orders.map(order => `
            <tr>
              <td>${escapeHTML(getOrderNumber(order))}</td>
              <td>
                ${escapeHTML(getCustomerName(order))}
                <br><small>${escapeHTML(order.phone || "")}</small>
              </td>
              <td>${escapeHTML(getOrderItems(order))}</td>
              <td>${escapeHTML(formatDateOnly(order.requested_date))}</td>
              <td>
                <span class="${deadlineClass(order.requested_date)}">
                  ${escapeHTML(deadlineLabel(order.requested_date))}
                </span>
              </td>
              <td>${escapeHTML(order.status || "Pending")}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

$("calendar-order-start").addEventListener(
  "change",
  renderOrderDeadlines
);

$("calendar-order-end").addEventListener(
  "change",
  renderOrderDeadlines
);

function resetCalendarEventForm() {
  $("calendar-event-form").reset();
  $("calendar-event-id").value = "";
  $("calendar-event-status").value = "Upcoming";
  $("calendar-event-save").textContent = "Save Event";
}

$("calendar-event-cancel").addEventListener("click", () => {
  resetCalendarEventForm();
  showCalendarMessage("Event form cleared.", false);
});

$("calendar-event-form").addEventListener("submit", async event => {
  event.preventDefault();

  const id = $("calendar-event-id").value;
  const title = $("calendar-event-title").value.trim();
  const eventDate = $("calendar-event-date").value;
  const eventTime = $("calendar-event-time").value || null;

  const preparationDate =
    $("calendar-event-preparation-date").value || null;

  const status = $("calendar-event-status").value;
  const notes = $("calendar-event-notes").value.trim();

  if (!title || !eventDate) {
    showCalendarMessage(
      "Event name and event date are required.",
      true
    );
    return;
  }

  if (!EVENT_STATUSES.includes(status)) {
    showCalendarMessage("Please select a valid event status.", true);
    return;
  }

  if (preparationDate && preparationDate > eventDate) {
    showCalendarMessage(
      "Preparation deadline cannot be after the event date.",
      true
    );
    return;
  }

  const payload = {
    title,
    event_date: eventDate,
    event_time: eventTime,
    preparation_date: preparationDate,
    notes: notes || null,
    status,
    updated_at: new Date().toISOString()
  };

  const button = $("calendar-event-save");

  button.disabled = true;
  button.textContent = "Saving...";

  try {
    let result;

    if (id) {
      result = await db
        .from("shop_calendar_events")
        .update(payload)
        .eq("id", id);
    } else {
      result = await db
        .from("shop_calendar_events")
        .insert(payload);
    }

    if (result.error) throw result.error;

    showCalendarMessage(
      id ? "Event updated successfully!" : "Event added successfully!",
      false
    );

    resetCalendarEventForm();
    await loadCalendarEvents();

  } catch (error) {
    console.error("Calendar event save error:", error);

    showCalendarMessage(
      "Could not save event: " + error.message,
      true
    );

  } finally {
    button.disabled = false;
    button.textContent = "Save Event";
  }
});

function editCalendarEvent(id) {
  const event = allEvents.find(
    item => String(item.id) === String(id)
  );

  if (!event) return;

  $("calendar-event-id").value = event.id;
  $("calendar-event-title").value = event.title || "";
  $("calendar-event-date").value = event.event_date || "";
  $("calendar-event-time").value = event.event_time || "";

  $("calendar-event-preparation-date").value =
    event.preparation_date || "";

  $("calendar-event-status").value = event.status || "Upcoming";
  $("calendar-event-notes").value = event.notes || "";

  $("calendar-event-save").textContent = "Update Event";

  $("calendar-event-form").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

async function deleteCalendarEvent(id) {
  const event = allEvents.find(
    item => String(item.id) === String(id)
  );

  if (!event) return;

  const confirmed = confirm(
    `Delete event "${event.title}"? This cannot be undone.`
  );

  if (!confirmed) return;

  try {
    const { error } = await db
      .from("shop_calendar_events")
      .delete()
      .eq("id", id);

    if (error) throw error;

    showCalendarMessage("Event deleted.", false);
    await loadCalendarEvents();

  } catch (error) {
    console.error("Calendar event delete error:", error);

    showCalendarMessage(
      "Could not delete event: " + error.message,
      true
    );
  }
}

function renderCalendarEvents() {
  const tbody = $("calendar-events-table");
  if (!tbody) return;

  const filter = $("calendar-event-filter")?.value || "All";

  const events = allEvents.filter(event =>
    filter === "All" || event.status === filter
  );

  const upcomingCount = allEvents.filter(event =>
    event.status !== "Done"
  ).length;

  if ($("calendar-event-count")) {
    $("calendar-event-count").textContent = upcomingCount;
  }

  if (!events.length) {
    tbody.innerHTML =
      '<tr><td colspan="6">No events found.</td></tr>';
    return;
  }

  tbody.innerHTML = events.map(event => `
    <tr>
      <td>
        <strong>${escapeHTML(event.title)}</strong>
        ${event.notes ? `<br><small>${escapeHTML(event.notes)}</small>` : ""}
      </td>

      <td>
        ${escapeHTML(formatDateOnly(event.event_date))}
        <br>
        <span class="${deadlineClass(event.event_date)}">
          ${escapeHTML(deadlineLabel(event.event_date))}
        </span>
      </td>

      <td>${escapeHTML(event.event_time || "—")}</td>

      <td>
        ${escapeHTML(formatDateOnly(event.preparation_date))}
        ${
          event.preparation_date
            ? `<br><span class="${deadlineClass(event.preparation_date)}">
                ${escapeHTML(deadlineLabel(event.preparation_date))}
              </span>`
            : ""
        }
      </td>

      <td>
        <select
          class="calendar-status-select"
          data-event-id="${escapeHTML(event.id)}"
        >
          ${EVENT_STATUSES.map(status => `
            <option
              value="${status}"
              ${event.status === status ? "selected" : ""}
            >${status}</option>
          `).join("")}
        </select>
      </td>

      <td>
        <button
          type="button"
          class="outline-button edit-calendar-event"
          data-event-id="${escapeHTML(event.id)}"
        >
          Edit
        </button>

        <button
          type="button"
          class="outline-button delete-calendar-event"
          data-event-id="${escapeHTML(event.id)}"
        >
          Delete
        </button>
      </td>
    </tr>
  `).join("");
}

$("calendar-event-filter").addEventListener(
  "change",
  renderCalendarEvents
);

$("calendar-events-table").addEventListener("click", async event => {
  const editButton = event.target.closest(".edit-calendar-event");
  const deleteButton = event.target.closest(".delete-calendar-event");

  if (editButton) {
    editCalendarEvent(editButton.dataset.eventId);
    return;
  }

  if (deleteButton) {
    await deleteCalendarEvent(deleteButton.dataset.eventId);
  }
});

$("calendar-events-table").addEventListener("change", async event => {
  const select = event.target.closest(".calendar-status-select");
  if (!select) return;

  const id = select.dataset.eventId;
  const status = select.value;

  if (!EVENT_STATUSES.includes(status)) return;

  const previousEvent = allEvents.find(
    item => String(item.id) === String(id)
  );

  try {
    const { error } = await db
      .from("shop_calendar_events")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", id);

    if (error) throw error;

    showCalendarMessage("Event status updated.", false);
    await loadCalendarEvents();

  } catch (error) {
    console.error("Event status update error:", error);

    showCalendarMessage(
      "Could not update event status: " + error.message,
      true
    );

    if (previousEvent) {
      select.value = previousEvent.status;
    }
  }
});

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
      calendar: "Calendar & Events",
      reports: "Reports",
      settings: "Settings"
    };

    $("admin-page-title").textContent =
      titles[sectionName] || "Dashboard";
  });
});

// ==========================================
// START DASHBOARD
// ==========================================

checkExistingSession();
