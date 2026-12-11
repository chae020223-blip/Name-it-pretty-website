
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
  const requestedDateInput = document.getElementById("requested-date");

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  if (requestedDateInput) {
    requestedDateInput.min = localDateString();
  }

  function stockText(group) {
    const entries = Object.entries(stock[group] || {});

    if (!entries.length) return "Loading stock...";

    return entries
      .map(([color, count]) => `${color}: ${count}`)
      .join(" · ");
  }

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

  // PRODUCT DISPLAY WITH COLOR AND STOCK DROPDOWNS
  function renderProducts() {
    if (!grid) return;

    if (!products.length) {
      grid.innerHTML = "<p>No products are currently available.</p>";
      return;
    }

    function colorDropdown(group, title) {
      const colors = Object.entries(stock[group] || {});

      if (!colors.length) {
        return `
          <details class="product-stock-dropdown">
            <summary>Available ${escapeHtml(title)} Colors</summary>
            <div class="product-stock-options">
              <p class="small-note">Loading stock information...</p>
            </div>
          </details>
        `;
      }

      return `
        <details class="product-stock-dropdown">
          <summary>Available ${escapeHtml(title)} Colors</summary>

          <div class="product-stock-options">
            ${colors.map(([color, count]) => `
              <div class="product-stock-option">
                <span>${escapeHtml(color)}</span>

                <span class="${
                  Number(count) > 0
                    ? "stock-available"
                    : "stock-sold-out"
                }">
                  ${
                    Number(count) > 0
                      ? `${escapeHtml(count)} left`
                      : "Sold out"
                  }
                </span>
              </div>
            `).join("")}
          </div>
        </details>
      `;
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

          <div class="product-stock-dropdowns">
            ${
              p.id.includes("wallet")
                ? colorDropdown("wallet", "Wallet")
                : p.id.includes("keychain")
                  ? colorDropdown("keychain", "Keychain")
                  : ""
            }

            ${
              p.id.includes("spray")
                ? colorDropdown("spray", "Alcohol Spray")
                : ""
            }

            ${
              !p.id.includes("wallet") &&
              !p.id.includes("keychain") &&
              !p.id.includes("spray")
                ? `<p class="small-note">
                    Please contact us for product availability.
                  </p>`
                : ""
            }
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

  function renumberItems() {
    if (!itemsHost) return;

    itemsHost.querySelectorAll(".order-item").forEach((div, index) => {
      const heading = div.querySelector(".order-item-head strong");

      if (heading) {
        heading.textContent = `Product ${index + 1}`;
      }
    });
  }

  // Create one customization field per wallet.
  // Supports Customized Wallet and Wallet + Alcohol Spray.
  function renderWalletPersonalizationFields(div) {
    const productId = div.querySelector(".product-select").value;
    const qty = Number(div.querySelector(".qty").value || 0);
    const host = div.querySelector(".wallet-personalization-fields");

    if (!host) return;

    if (!productId.includes("wallet") || qty < 1 || qty > 99) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }

    const previousNames = [
      ...host.querySelectorAll(".wallet-name")
    ].map(input => input.value);

    host.hidden = false;

    host.innerHTML = `
      <h4>Personalize each wallet</h4>

      <p class="small-note">
        Please enter the name you want customized on every wallet.
      </p>

      ${Array.from({ length: qty }, (_, index) => `
        <label>
          Wallet ${index + 1} name
          <input
            class="wallet-name"
            type="text"
            maxlength="40"
            required
            placeholder="Enter name for wallet ${index + 1}"
            value="${escapeHtml(previousNames[index] || "")}"
          >
        </label>
      `).join("")}
    `;
  }

  // Create one customization field per keychain.
  function renderPersonalizationFields(div) {
    const productId = div.querySelector(".product-select").value;
    const qty = Number(div.querySelector(".qty").value || 0);
    const host = div.querySelector(".personalization-fields");

    if (!host) return;

    if (!productId.includes("keychain") || qty < 1 || qty > 99) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }

    const previousNames = [
      ...host.querySelectorAll(".keychain-name")
    ].map(input => input.value);

    host.hidden = false;

    host.innerHTML = `
      <h4>Personalize each keychain</h4>

      <p class="small-note">
        Please enter the name for every keychain in this item.
      </p>

      ${Array.from({ length: qty }, (_, index) => `
        <label>
          Keychain ${index + 1} name
          <input
            class="keychain-name"
            type="text"
            maxlength="40"
            required
            placeholder="Enter name for keychain ${index + 1}"
            value="${escapeHtml(previousNames[index] || "")}"
          >
        </label>
      `).join("")}
    `;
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

      <div class="wallet-personalization-fields" hidden></div>

      <div class="personalization-fields" hidden></div>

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

      renderWalletPersonalizationFields(div);
      renderPersonalizationFields(div);
      calcTotal();
    };

    div.querySelector(".qty").addEventListener("input", () => {
      renderWalletPersonalizationFields(div);
      renderPersonalizationFields(div);
      calcTotal();
    });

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

  function makeOrderMessage(order, orderNumber) {
    const lines = order.items.map(item =>
      `${item.product_name} x${item.quantity} — ${
        money(item.unit_price * item.quantity + item.charms * 15)
      }` +
      `${item.wallet_color ? "; Wallet: " + item.wallet_color : ""}` +
      `${item.keychain_color ? "; Keychain: " + item.keychain_color : ""}` +
      `${item.spray_color ? "; Spray: " + item.spray_color : ""}` +
      `${item.charms ? "; Charms: " + item.charms : ""}` +
      `${item.wallet_personalization_names?.length
        ? "; Wallet Names: " + item.wallet_personalization_names.join(", ")
        : ""}` +
      `${item.personalization_names?.length
        ? "; Keychain Names: " + item.personalization_names.join(", ")
        : ""}`
    ).join("\n");

    return (
      `Hello Name it Pretty! I'd like to confirm my order.\n\n` +
      `Order Number: ${orderNumber}\n` +
      `Name: ${order.customer_name}\n` +
      `Mobile: ${order.phone}\n` +
      `Address: ${order.address || "Not provided"}\n` +
      `Requested Date: ${order.requested_date}\n\n` +
      `ORDER DETAILS:\n${lines}\n\n` +
      `Total: ${money(order.total)}\n` +
      `Payment: ${order.payment_method}\n` +
      `Reference: ${order.reference || "N/A"}\n` +
      `Notes: ${order.notes || "None"}`
    );
  }

  function showMessengerOptions(message, orderNumber) {
    const container = document.getElementById("order-message");
    if (!container) return;

    container.innerHTML = "";

    const success = document.createElement("p");
    success.textContent =
      `Your order has been saved successfully! Your tracking number is ${orderNumber}. Please save it.`;

    const instruction = document.createElement("p");
    instruction.textContent =
      "Step 1: Copy your order details. Step 2: Open Messenger and paste the details into our chat.";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "primary-button";
    copyButton.textContent = "Copy Order Details";

    copyButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(message);
        copyButton.textContent = "Copied! ✓";
      } catch {
        const textarea = document.getElementById("order-message-text");
        textarea.focus();
        textarea.select();

        try {
          document.execCommand("copy");
          copyButton.textContent = "Copied! ✓";
        } catch {
          copyButton.textContent = "Please copy manually";
          instruction.textContent =
            "Please select and copy the order details below.";
        }
      }
    };

    const messengerLink = document.createElement("a");
    messengerLink.href = MESSENGER_URL;
    messengerLink.target = "_blank";
    messengerLink.rel = "noopener";
    messengerLink.className = "primary-button";
    messengerLink.textContent = "Open Facebook Messenger";

    const messageBox = document.createElement("textarea");
    messageBox.id = "order-message-text";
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

    container.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
  }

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

      const requestedDate = String(form.get("requested_date") || "");

      if (!requestedDate) {
        msg.textContent = "Please choose the date you need your order.";
        requestedDateInput?.focus();
        return;
      }

      if (requestedDate < localDateString()) {
        msg.textContent = "Please choose today or a future date.";
        requestedDateInput?.focus();
        return;
      }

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

        let walletPersonalizationNames = null;
        let personalizationNames = null;

        // Validate and collect one name for every wallet.
        if (product.id.includes("wallet")) {
          walletPersonalizationNames = [
            ...div.querySelectorAll(".wallet-name")
          ].map(input => input.value.trim());

          if (walletPersonalizationNames.length !== qty) {
            msg.textContent =
              "Please provide a name for every wallet.";
            return;
          }

          if (walletPersonalizationNames.some(name => !name)) {
            msg.textContent =
              "Please complete all wallet personalization names.";
            return;
          }
        }

        // Validate and collect one name for every keychain.
        if (product.id.includes("keychain")) {
          personalizationNames = [
            ...div.querySelectorAll(".keychain-name")
          ].map(input => input.value.trim());

          if (personalizationNames.length !== qty) {
            msg.textContent =
              "Please provide a name for every keychain.";
            return;
          }

          if (personalizationNames.some(name => !name)) {
            msg.textContent =
              "Please complete all keychain personalization names.";
            return;
          }
        }

        orderItems.push({
          product_id: product.id,
          product_name: product.name,
          unit_price: product.price,
          quantity: qty,
          wallet_color: walletColor,
          keychain_color: keychainColor,
          spray_color: sprayColor,
          charms,
          wallet_personalization_names: walletPersonalizationNames,
          personalization_names: personalizationNames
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
        requested_date: requestedDate,
        items: orderItems,
        total
      };

      submitButton.disabled = true;
      msg.textContent = "Submitting your order...";

      try {
        const { data, error } = await client.rpc("submit_shop_order", {
          p_order: order
        });

        if (error) {
          msg.textContent =
            "Could not submit order: " + error.message;
          return;
        }

        const savedOrder = data?.[0];

        if (!savedOrder) {
          msg.textContent =
            "Order was not confirmed. Please try again.";
          return;
        }

        const orderNumber = savedOrder.order_number;
        order.total = Number(savedOrder.total);

        const orderMessage =
          makeOrderMessage(order, orderNumber);

        showMessengerOptions(orderMessage, orderNumber);

        formElement.reset();
        requestedDateInput.min = localDateString();
        itemsHost.innerHTML = "";

        addItem();
        calcTotal();

        await loadInventory();

      } catch (error) {
        msg.textContent = "Something went wrong: " + error.message;

      } finally {
        submitButton.disabled = false;
      }
    });
  }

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
