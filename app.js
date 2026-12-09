
(() => {
  const cfg = window.NAME_IT_PRETTY_CONFIG || {};

  const configured = !!(
    cfg.supabaseUrl &&
    cfg.supabaseAnonKey &&
    window.supabase
  );

  const client = configured
    ? window.supabase.createClient(
        cfg.supabaseUrl,
        cfg.supabaseAnonKey
      )
    : null;

  const MESSENGER_URL = "https://m.me/61558018656090";

  const money = n =>
    new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP"
    }).format(Number(n || 0));

  let products = [];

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
  const orderForm = document.getElementById("order-form");
  const addItemButton = document.getElementById("add-item");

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

  // LOAD PRODUCTS FROM SUPABASE
  async function loadProducts() {
    if (!client) {
      if (grid) {
        grid.innerHTML =
          "<p>Our shop is temporarily unavailable. Please try again later.</p>";
      }
      return false;
    }

    const { data, error } = await client
      .from("products")
      .select("id, name, description, price, image_url, is_active")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("Product loading failed:", error.message);

      if (grid) {
        grid.innerHTML =
          "<p>Unable to load products. Please refresh the page.</p>";
      }

      return false;
    }

    products = (data || []).map(product => ({
      ...product,
      price: Number(product.price)
    })).filter(product =>
      product.id &&
      product.name &&
      Number.isFinite(product.price)
    );

    renderProducts();

    return products.length > 0;
  }

  function renderProducts() {
    if (!grid) return;

    if (!products.length) {
      grid.innerHTML = "<p>No products are currently available.</p>";
      return;
    }

    grid.innerHTML = products.map(p => `
      <article class="product-card">
        <div class="product-image">
          ${
            p.image_url
              ? `<img
                  src="${escapeHtml(p.image_url)}"
                  alt="${escapeHtml(p.name)}"
                  loading="lazy"
                  style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"
                >`
              : `<span>${escapeHtml(p.name)}</span>`
          }
        </div>

        <div class="product-info">
          <h3>${escapeHtml(p.name)}</h3>

          ${
            p.description
              ? `<p>${escapeHtml(p.description)}</p>`
              : ""
          }

          <div class="price">${money(p.price)}</div>

          <div class="stock-list">
            ${escapeHtml(
              p.id.includes("wallet")
                ? stockText("wallet")
                : p.id.includes("keychain")
                  ? stockText("keychain")
                  : "Please contact us for availability."
            )}

            ${p.id.includes("spray")
              ? "<br>Spray: " + escapeHtml(stockText("spray"))
              : ""}
          </div>
        </div>
      </article>
    `).join("");
  }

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

    (data || []).forEach(item => {
      if (stock[item.item_type]) {
        stock[item.item_type][item.color] = item.quantity;
      }
    });

    renderProducts();

    if (!itemsHost) return;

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

  // AUTOMATIC PRODUCT NUMBERING
  function renumberItems() {
    if (!itemsHost) return;

    itemsHost.querySelectorAll(".order-item").forEach((div, index) => {
      const heading = div.querySelector(".order-item-head strong");

      if (heading) {
        heading.textContent = `Product ${index + 1}`;
      }
    });
  }

  function addItem() {
    if (!itemsHost || !products.length) return;

    const div = document.createElement("div");
    div.className = "order-item";

    div.innerHTML = `
      <div class="order-item-head">
        <strong></strong>
        <button type="button" class="outline-button remove-item">
          Remove
        </button>
      </div>

      <label>
        Product
        <select class="product-select" required>
          <option value="">Choose product</option>
          ${products.map(p => `
            <option value="${escapeHtml(p.id)}">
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
    renumberItems();

    div.querySelector(".remove-item").onclick = () => {
      div.remove();
      renumberItems();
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

    if (!itemsHost) return total;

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

    const totalElement = document.getElementById("order-total");

    if (totalElement) {
      totalElement.textContent = money(total);
    }

    return total;
  }

  if (addItemButton) {
    addItemButton.onclick = addItem;
  }

  // PREPARE FACEBOOK MESSENGER ORDER MESSAGE
  function makeOrderMessage(order, orderNumber) {
    const lines = order.items.map(item =>
      `${item.product_name} x${item.quantity} — ${
        money(item.unit_price * item.quantity + item.charms * 15)
      }` +
      `${item.wallet_color ? "; Wallet: " + item.wallet_color : ""}` +
      `${item.keychain_color ? "; Keychain: " + item.keychain_color : ""}` +
      `${item.spray_color ? "; Spray: " + item.spray_color : ""}` +
      `${item.charms ? "; Charms: " + item.charms : ""}`
    ).join("\n");

    return (
      `Hello Name it Pretty! I'd like to confirm my order.\n\n` +
      `Order Number: ${orderNumber}\n` +
      `Name: ${order.customer_name}\n` +
      `Mobile: ${order.phone}\n` +
      `Address: ${order.address || "Not provided"}\n\n` +
      `ORDER DETAILS:\n${lines}\n\n` +
      `Total: ${money(order.total)}\n` +
      `Payment: ${order.payment_method}\n` +
      `Reference: ${order.reference || "N/A"}\n` +
      `Notes: ${order.notes || "None"}`
    );
  }

  // DISPLAY COPY AND MESSENGER OPTIONS
  function showMessengerOptions(message, orderNumber) {
    const container = document.getElementById("order-message");
    if (!container) return;

    container.innerHTML = "";

    const success = document.createElement("p");
    success.textContent =
      `Your order has been saved successfully! Your tracking number is ${orderNumber}. Please save it.`;

    const instruction = document.createElement("p");
    instruction.textContent =
      "Copy your order details, then paste them into our Facebook Messenger chat.";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "primary-button";
    copyButton.textContent = "Copy Order Details";

    copyButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(message);
        copyButton.textContent = "Copied! ✓";
      } catch (error) {
        const textarea = document.createElement("textarea");
        textarea.value = message;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();

        try {
          document.execCommand("copy");
          copyButton.textContent = "Copied! ✓";
        } catch (copyError) {
          copyButton.textContent = "Please copy manually";
          instruction.textContent =
            "Please select and copy the order details below.";
        }

        textarea.remove();
      }
    };

    const messengerLink = document.createElement("a");
    messengerLink.href = MESSENGER_URL;
    messengerLink.target = "_blank";
    messengerLink.rel = "noopener";
    messengerLink.className = "primary-button";
    messengerLink.textContent = "Open Facebook Messenger";

    const messageBox = document.createElement("textarea");
    messageBox.readOnly = true;
    messageBox.value = message;
    messageBox.rows = 10;
    messageBox.style.width = "100%";
    messageBox.style.marginTop = "12px";
    messageBox.style.padding = "10px";
    messageBox.style.borderRadius = "10px";

    container.append(
      success,
      instruction,
      copyButton,
      document.createElement("br"),
      messengerLink,
      messageBox
    );
  }

  // CUSTOMER ORDER SUBMISSION
  if (orderForm) {
    orderForm.addEventListener("submit", async e => {
      e.preventDefault();

      const formElement = e.currentTarget;
      const msg = document.getElementById("order-message");
      const submitButton =
        formElement.querySelector('[type="submit"]');

      if (!client || !products.length) {
        msg.textContent =
          "The shop is temporarily unavailable. Please try again later.";
        return;
      }

      const form = new FormData(formElement);
      const orderItems = [];

      for (const div of itemsHost.querySelectorAll(".order-item")) {
        const product = products.find(
          p => p.id === div.querySelector(".product-select").value
        );

        if (!product) {
          msg.textContent =
            "Please choose a product for each order item.";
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

        if (product.id.includes("wallet") && !walletColor) {
          msg.textContent = "Please choose a wallet color.";
          return;
        }

        if (product.id.includes("keychain") && !keychainColor) {
          msg.textContent = "Please choose a keychain color.";
          return;
        }

        if (product.id.includes("spray") && !sprayColor) {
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

      // Open Messenger in a new tab after the order is saved.
      const messengerTab = window.open("about:blank", "_blank");

      submitButton.disabled = true;
      msg.textContent = "Submitting your order...";

      try {
        const { data, error } = await client.rpc("submit_shop_order", {
          p_order: order
        });

        if (error) {
          if (messengerTab) messengerTab.close();

          msg.textContent =
            "Could not submit order: " + error.message;

          return;
        }

        const savedOrder = data?.[0];

        if (!savedOrder) {
          if (messengerTab) messengerTab.close();

          msg.textContent =
            "Order was not confirmed. Please try again.";

          return;
        }

        const orderNumber = savedOrder.order_number;
        order.total = Number(savedOrder.total);

        const orderMessage =
          makeOrderMessage(order, orderNumber);

        showMessengerOptions(orderMessage, orderNumber);

        if (messengerTab) {
          messengerTab.location.href = MESSENGER_URL;
        }

        formElement.reset();
        itemsHost.innerHTML = "";

        addItem();
        calcTotal();

        await loadInventory();

      } catch (error) {
        if (messengerTab) messengerTab.close();

        msg.textContent = "Something went wrong: " + error.message;

      } finally {
        submitButton.disabled = false;
      }
    });
  }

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

  // START THE SHOP AFTER PRODUCTS LOAD
  async function initializeShop() {
    const loaded = await loadProducts();

    if (loaded) {
      addItem();
      await loadInventory();
    } else {
      if (addItemButton) addItemButton.disabled = true;

      const submitButton =
        orderForm?.querySelector('[type="submit"]');

      if (submitButton) submitButton.disabled = true;
    }
  }

  initializeShop();
})();
