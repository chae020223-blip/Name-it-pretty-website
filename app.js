
(() => {
  const cfg = window.NAME_IT_PRETTY_CONFIG || {};
  const configured = !!(
    cfg.supabaseUrl &&
    cfg.supabaseAnonKey &&
    window.supabase
  );

  const client = configured
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
    : null;

  const WHATSAPP_NUMBER = "639498120250";

  const money = n =>
    new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP"
    }).format(Number(n || 0));

  const products = [
    { id: "wallet", name: "Customized Wallet", price: 75 },
    { id: "wallet_spray", name: "Wallet + Alcohol Spray", price: 120 },
    { id: "keychain_spray", name: "Personalized Keychain + Alcohol Spray", price: 100 },
    { id: "keychain", name: "Personalized Keychain", price: 55 }
  ];

  const keychainColors = [
    "Army green", "Lime green", "Fuchsia pink", "Gold",
    "Mustard", "Yellow", "Silver", "Pink", "Dark brown",
    "Red", "Lavender", "Black", "White", "Light blue", "Nude"
  ];

  const sprayColors = ["Pink", "Blue", "Black", "White"];

  const walletColors = [
    "Black", "Pink", "Blue", "Brown",
    "Green", "Purple", "Nude", "White"
  ];

  let stock = {
    keychain: {},
    spray: {},
    wallet: {}
  };

  const grid = document.getElementById("product-grid");
  const itemsHost = document.getElementById("order-items");

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function stockText(group) {
    const entries = Object.entries(stock[group] || {});

    if (!entries.length) return "Loading stock...";

    return entries
      .map(([color, count]) => `${color}: ${count}`)
      .join(" · ");
  }

  function renderProducts() {
    if (!grid) return;

    grid.innerHTML = products.map(p => `
      <article class="product-card">
        <div class="product-image">${escapeHtml(p.name)}</div>

        <div class="product-info">
          <h3>${escapeHtml(p.name)}</h3>
          <div class="price">${money(p.price)}</div>

          <div class="stock-list">
            ${escapeHtml(
              p.id.includes("wallet")
                ? stockText("wallet")
                : stockText("keychain")
            )}

            ${p.id.includes("spray")
              ? "<br>Spray: " + escapeHtml(stockText("spray"))
              : ""}
          </div>
        </div>
      </article>
    `).join("");
  }

  renderProducts();

  let rowId = 0;

  function options(colors, group) {
    const stockGroup = group.toLowerCase();

    return `<option value="">Choose ${group}</option>` +
      colors.map(color => {
        const count = stock[stockGroup]?.[color] ?? 0;

        return `
          <option value="${escapeHtml(color)}"
            ${count <= 0 ? "disabled" : ""}>
            ${escapeHtml(color)} (${count} left)
          </option>
        `;
      }).join("");
  }

  async function loadInventory() {
    if (!client) return;

    const { data, error } = await client
      .from("inventory")
      .select("item_type, color, quantity");

    if (error) {
      console.error("Inventory loading failed:", error.message);
      return;
    }

    stock = {
      keychain: {},
      spray: {},
      wallet: {}
    };

    data.forEach(item => {
      if (stock[item.item_type]) {
        stock[item.item_type][item.color] = item.quantity;
      }
    });

    renderProducts();

    itemsHost.querySelectorAll(".order-item").forEach(div => {
      const colorFields = [
        {
          selector: ".wallet-color",
          colors: walletColors,
          group: "Wallet"
        },
        {
          selector: ".keychain-color",
          colors: keychainColors,
          group: "Keychain"
        },
        {
          selector: ".spray-color",
          colors: sprayColors,
          group: "Spray"
        }
      ];

      colorFields.forEach(field => {
        const select = div.querySelector(field.selector);
        if (!select) return;

        const selected = select.value;

        select.innerHTML = options(field.colors, field.group);

        if (
          selected &&
          [...select.options].some(option =>
            option.value === selected && !option.disabled
          )
        ) {
          select.value = selected;
        } else {
          select.value = "";
        }
      });
    });
  }

  function addItem() {
    const id = ++rowId;
    const div = document.createElement("div");

    div.className = "order-item";
    div.dataset.row = id;

    div.innerHTML = `
      <div class="order-item-head">
        <strong>Product ${id}</strong>
        <button type="button" class="outline-button remove-item">
          Remove
        </button>
      </div>

      <label>
        Product
        <select class="product-select" required>
          <option value="">Choose product</option>
          ${products.map(p => `
            <option value="${p.id}">
              ${escapeHtml(p.name)} — ${money(p.price)}
            </option>
          `).join("")}
        </select>
      </label>

      <div class="order-item-grid">
        <label class="wallet-field" hidden>
          Wallet color
          <select class="wallet-color">
            ${options(walletColors, "Wallet")}
          </select>
        </label>

        <label class="keychain-field" hidden>
          Keychain color
          <select class="keychain-color">
            ${options(keychainColors, "Keychain")}
          </select>
        </label>

        <label class="spray-field" hidden>
          Alcohol spray color
          <select class="spray-color">
            ${options(sprayColors, "Spray")}
          </select>
        </label>

        <label>
          Quantity
          <input class="qty" type="number" min="1" max="99"
            value="1" required>
        </label>

        <label>
          Slide charms (₱15 each)
          <input class="charms" type="number" min="0" step="1"
            value="0">
        </label>
      </div>

      <p class="small-note item-subtotal">Subtotal: ₱0.00</p>
    `;

    itemsHost.appendChild(div);

    div.querySelector(".remove-item").onclick = () => {
      div.remove();
      calcTotal();
    };

    div.querySelector(".product-select").onchange = () => {
      const value = div.querySelector(".product-select").value;

      div.querySelector(".wallet-field").hidden =
        !value.includes("wallet");

      div.querySelector(".keychain-field").hidden =
        !value.includes("keychain");

      div.querySelector(".spray-field").hidden =
        !value.includes("spray");

      calcTotal();
    };

    div.querySelectorAll("input, select").forEach(el => {
      el.addEventListener("change", calcTotal);
    });
  }

  function calcTotal() {
    let total = 0;

    itemsHost.querySelectorAll(".order-item").forEach(div => {
      const product = products.find(
        p => p.id === div.querySelector(".product-select").value
      );

      const qty = Number(div.querySelector(".qty").value || 0);
      const charms = Number(div.querySelector(".charms").value || 0);

      const subtotal =
        (product ? product.price * qty : 0) + charms * 15;

      total += subtotal;

      div.querySelector(".item-subtotal").textContent =
        "Subtotal: " + money(subtotal);
    });

    document.getElementById("order-total").textContent = money(total);

    return total;
  }

  document.getElementById("add-item").onclick = addItem;

  addItem();
  loadInventory();

  function makeOrderNumber() {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);

    return "NIP-" +
      Array.from(bytes)
        .map(b => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
  }

  function makeWhatsAppUrl(order, orderNumber) {
    const lines = order.items.map(item =>
      `${item.product_name} x${item.quantity} — ${
        money(item.unit_price * item.quantity + item.charms * 15)
      }` +
      `${item.wallet_color ? "; Wallet: " + item.wallet_color : ""}` +
      `${item.keychain_color ? "; Keychain: " + item.keychain_color : ""}` +
      `${item.spray_color ? "; Spray: " + item.spray_color : ""}` +
      `${item.charms ? "; Charms: " + item.charms : ""}`
    ).join("\n");

    const whatsappText =
      `Hello Name it Pretty! I'd like to place an order.\n\n` +
      `Order Number: ${orderNumber}\n` +
      `Name: ${order.customer_name}\n` +
      `Mobile: ${order.phone}\n` +
      `Address: ${order.address || "Not provided"}\n\n` +
      `${lines}\n\n` +
      `Total: ${money(order.total)}\n` +
      `Payment: ${order.payment_method}\n` +
      `Reference: ${order.reference || "N/A"}\n` +
      `Notes: ${order.notes || "None"}`;

    return `https://wa.me/${WHATSAPP_NUMBER}?text=${
      encodeURIComponent(whatsappText)
    }`;
  }

  function showWhatsAppLink(message, url) {
    const container = document.getElementById("order-message");
    container.textContent = message + " ";

    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Open WhatsApp to send your order";

    container.appendChild(link);
  }

  // CUSTOMER ORDER SUBMISSION
  document.getElementById("order-form").addEventListener("submit", async e => {
    e.preventDefault();

    const formElement = e.currentTarget;
    const msg = document.getElementById("order-message");
    const submitButton = formElement.querySelector('[type="submit"]');
    const form = new FormData(formElement);

    const orderItems = [];

    for (const div of itemsHost.querySelectorAll(".order-item")) {
      const product = products.find(
        p => p.id === div.querySelector(".product-select").value
      );

      if (!product) {
        msg.textContent = "Please choose a product for each order item.";
        return;
      }

      const qty = Number(div.querySelector(".qty").value);
      const charms = Number(div.querySelector(".charms").value || 0);

      if (
        !Number.isInteger(qty) ||
        qty < 1 ||
        qty > 99 ||
        !Number.isInteger(charms) ||
        charms < 0
      ) {
        msg.textContent = "Please enter valid quantities.";
        return;
      }

      const walletColor =
        div.querySelector(".wallet-color").value;

      const keychainColor =
        div.querySelector(".keychain-color").value;

      const sprayColor =
        div.querySelector(".spray-color").value;

      if (
        product.id.includes("wallet") &&
        !walletColor
      ) {
        msg.textContent = "Please choose a wallet color.";
        return;
      }

      if (
        product.id.includes("keychain") &&
        !keychainColor
      ) {
        msg.textContent = "Please choose a keychain color.";
        return;
      }

      if (
        product.id.includes("spray") &&
        !sprayColor
      ) {
        msg.textContent = "Please choose an alcohol spray color.";
        return;
      }

      orderItems.push({
        product_id: product.id,
        product_name: product.name,
        unit_price: product.price,
        quantity: qty,
        wallet_color: walletColor,
        keychain_color: keychainColor,
        spray_color: sprayColor,
        charms
      });
    }

    if (!orderItems.length) {
      msg.textContent = "Please add at least one product.";
      return;
    }

    const total = orderItems.reduce(
      (sum, item) =>
        sum + item.unit_price * item.quantity + item.charms * 15,
      0
    );

    const order = {
      customer_name: form.get("customer_name"),
      phone: form.get("phone"),
      address: form.get("address"),
      payment_method: form.get("payment_method"),
      reference: form.get("reference"),
      notes: form.get("notes"),
      items: orderItems,
      total
    };

    const whatsappTab = window.open("about:blank", "_blank");

    submitButton.disabled = true;
    msg.textContent = "Submitting your order...";

    try {
      if (!client) {
        const demoOrderNumber = makeOrderNumber();
        const demoUrl = makeWhatsAppUrl(order, demoOrderNumber);

        if (whatsappTab) {
          whatsappTab.location.href = demoUrl;
        }

        showWhatsAppLink(
          "Demo mode: your order was not saved to the database.",
          demoUrl
        );

        return;
      }

      const { data, error } = await client.rpc("submit_shop_order", {
        p_order: order
      });

      if (error) {
        if (whatsappTab) whatsappTab.close();

        msg.textContent =
          "Could not submit order: " + error.message;

        return;
      }

      const savedOrder = data?.[0];

      if (!savedOrder) {
        if (whatsappTab) whatsappTab.close();

        msg.textContent =
          "Order was not confirmed. Please try again.";

        return;
      }

      const orderNumber = savedOrder.order_number;

      order.total = Number(savedOrder.total);

      const whatsappUrl = makeWhatsAppUrl(order, orderNumber);

      if (whatsappTab) {
        whatsappTab.location.href = whatsappUrl;
      }

      showWhatsAppLink(
        `Your order has been saved! Your tracking number is ${orderNumber}. Please save it. WhatsApp is ready for you to send your order details.`,
        whatsappUrl
      );

      formElement.reset();
      itemsHost.innerHTML = "";

      addItem();
      calcTotal();

      await loadInventory();

    } catch (error) {
      if (whatsappTab) whatsappTab.close();

      msg.textContent = "Something went wrong: " + error.message;

    } finally {
      submitButton.disabled = false;
    }
  });

  // CUSTOMER ORDER TRACKING
  const trackForm = document.getElementById("track-form");

  if (trackForm) {
    trackForm.addEventListener("submit", async e => {
      e.preventDefault();

      const result = document.getElementById("track-result");

      const orderNumber =
        document.getElementById("track-order-number").value.trim();

      const phone =
        document.getElementById("track-phone").value.trim();

      result.textContent = "Checking your order...";

      if (!client) {
        result.textContent =
          "Order tracking is temporarily unavailable.";

        return;
      }

      const { data, error } = await client.rpc(
        "lookup_order_status",
        {
          p_order_number: orderNumber,
          p_phone: phone
        }
      );

      if (error) {
        result.textContent =
          "Unable to check your order. Please try again.";

        return;
      }

      if (!data || !data.length) {
        result.textContent =
          "No matching order found. Please check your tracking number and mobile number.";

        return;
      }

      const order = data[0];

      result.innerHTML = `
        <div class="tracking-result">
          <h3>Order Found ♡</h3>

          <p>
            <strong>Tracking Number:</strong>
            ${escapeHtml(order.order_number)}
          </p>

          <p>
            <strong>Status:</strong>
            ${escapeHtml(order.status)}
          </p>

          <p>
            <strong>Total:</strong>
            ${money(order.total)}
          </p>

          <p>
            <strong>Order Date:</strong>
            ${new Date(order.created_at).toLocaleString()}
          </p>
        </div>
      `;
    });
  }

  // ADMIN DASHBOARD
  const loginForm = document.getElementById("login-form");
  const adminPanel = document.getElementById("admin-panel");
  const adminMsg = document.getElementById("admin-message");
  const adminOrders = document.getElementById("admin-orders");

  const statuses = [
    "Pending",
    "Confirmed",
    "Processing",
    "Completed",
    "Cancelled"
  ];

  async function loadAdmin() {
    if (!client) return;

    const { data: { user } } = await client.auth.getUser();

    if (!user) {
      adminPanel.hidden = true;
      loginForm.hidden = false;
      return;
    }

    const { data: admins, error: adminError } = await client
      .from("shop_admins")
      .select("user_id")
      .eq("user_id", user.id);

    if (adminError || !admins?.length) {
      await client.auth.signOut();

      adminMsg.textContent =
        "This account is not authorized as a shop admin.";

      return;
    }

    loginForm.hidden = true;
    adminPanel.hidden = false;

    document.getElementById("admin-email").textContent = user.email;

    const { data: orders, error } = await client
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      adminOrders.textContent =
        "Unable to load orders: " + error.message;

      return;
    }

    if (!orders || !orders.length) {
      adminOrders.textContent = "No orders yet.";
      return;
    }

    adminOrders.innerHTML = orders.map(order => `
      <div class="admin-order">
        <strong>${escapeHtml(order.customer_name)}</strong>
        — ${money(order.total)}

        <p>
          <strong>Tracking:</strong>
          ${escapeHtml(order.order_number || "Not available")}
        </p>

        <p>
          ${escapeHtml(order.phone)} ·
          ${escapeHtml(order.payment_method)}
        </p>

        <p class="small-note">
          ${new Date(order.created_at).toLocaleString()}
        </p>

        <p><strong>Order status:</strong></p>

        <select class="admin-status"
          data-order-id="${escapeHtml(order.id)}">

          ${statuses.map(status => `
            <option value="${status}"
              ${order.status === status ? "selected" : ""}>
              ${status}
            </option>
          `).join("")}

        </select>

        <pre>${escapeHtml(JSON.stringify(order.items, null, 2))}</pre>
      </div>
    `).join("");

    adminOrders.querySelectorAll(".admin-status").forEach(select => {
      select.addEventListener("change", async () => {
        const orderId = select.dataset.orderId;
        const newStatus = select.value;

        select.disabled = true;
        adminMsg.textContent = "Updating order status...";

        const { error: updateError } = await client
          .from("orders")
          .update({ status: newStatus })
          .eq("id", orderId);

        select.disabled = false;

        if (updateError) {
          adminMsg.textContent =
            "Could not update status: " + updateError.message;

          return;
        }

        adminMsg.textContent =
          "Order status updated to " + newStatus + ".";

        await loadAdmin();
      });
    });
  }

  loginForm.addEventListener("submit", async e => {
    e.preventDefault();

    if (!client) {
      adminMsg.textContent =
        "Please configure Supabase in config.js first.";

      return;
    }

    const form = new FormData(loginForm);

    const { error } = await client.auth.signInWithPassword({
      email: form.get("email"),
      password: form.get("password")
    });

    adminMsg.textContent = error ? error.message : "";

    if (!error) await loadAdmin();
  });

  document.getElementById("logout").onclick = async () => {
    if (client) await client.auth.signOut();

    await loadAdmin();
  };

  if (!configured) {
    adminMsg.textContent =
      "Supabase is not connected. Please check config.js.";
  } else {
    loadAdmin();
  }
})();
