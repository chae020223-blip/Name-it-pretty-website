
(() => {
  const cfg = window.NAME_IT_PRETTY_CONFIG || {};
  const configured = cfg.supabaseUrl && cfg.supabaseAnonKey &&
    !cfg.supabaseUrl.includes("PASTE_") &&
    !cfg.supabaseAnonKey.includes("PASTE_");

  const client = configured && window.supabase
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
    : null;

  const money = n => new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP"
  }).format(Number(n || 0));

  const products = [
    {id:"wallet",name:"Customized Wallet",price:75,description:"Personalized wallet"},
    {id:"wallet_spray",name:"Wallet + Alcohol Spray",price:120,description:"Wallet paired with alcohol spray"},
    {id:"keychain_spray",name:"Personalized Keychain + Alcohol Spray",price:100,description:"Customized keychain and spray"},
    {id:"keychain",name:"Personalized Keychain",price:55,description:"Customized keychain"}
  ];

  const keychainColors = ["Army green","Lime green","Fuchsia pink","Gold","Mustard","Yellow","Silver","Pink","Dark brown","Red","Lavender","Black","White","Light blue","Nude"];
  const sprayColors = ["Pink","Blue","Black","White"];
  const walletColors = ["Black","Pink","Blue","Brown","Green","Purple","Nude","White"];

  const initialStocks = {
    keychain: {"Army green":4,"Lime green":9,"Fuchsia pink":3,"Gold":3,"Mustard":2,"Yellow":3,"Silver":1,"Pink":2,"Dark brown":1,"Red":1,"Lavender":1,"Black":0,"White":0,"Light blue":0,"Nude":0},
    spray: {"Pink":11,"Blue":12,"Black":20,"White":17},
    wallet: {"Black":3,"Pink":1,"Blue":2,"Brown":2,"Green":1,"Purple":1,"Nude":1,"White":1}
  };

  let stock = JSON.parse(localStorage.getItem("nip_demo_stock") || "null") || initialStocks;

  const grid = document.getElementById("product-grid");
  const stockText = group =>
    Object.entries(stock[group]).map(([c,n]) => `${c}: ${n}`).join(" · ");

  function renderProducts() {
    if (!grid) return;

    grid.innerHTML = products.map(p =>
      `<article class="product-card">
        <div class="product-image">${p.name}</div>
        <div class="product-info">
          <h3>${p.name}</h3>
          <div class="price">${money(p.price)}</div>
          <div class="stock-list">
            ${p.id.includes("wallet") ? stockText("wallet") : stockText("keychain")}
            ${p.id.includes("spray") ? "<br>Spray: " + stockText("spray") : ""}
          </div>
        </div>
      </article>`
    ).join("");
  }

  renderProducts();

  const itemsHost = document.getElementById("order-items");
  let rowId = 0;

  function options(arr, group) {
    return `<option value="">Choose ${group}</option>` +
      arr.map(c =>
        `<option value="${c}">${c} (${stock[group.toLowerCase()][c] || 0} left)</option>`
      ).join("");
  }

  function addItem() {
    const id = ++rowId;
    const div = document.createElement("div");

    div.className = "order-item";
    div.dataset.row = id;

    div.innerHTML = `
      <div class="order-item-head">
        <strong>Product ${id}</strong>
        <button type="button" class="outline-button remove-item">Remove</button>
      </div>

      <label>Product
        <select class="product-select">
          <option value="">Choose product</option>
          ${products.map(p => `<option value="${p.id}">${p.name} — ${money(p.price)}</option>`).join("")}
        </select>
      </label>

      <div class="order-item-grid">
        <label class="wallet-field" hidden>Wallet color
          <select class="wallet-color">${options(walletColors,"Wallet")}</select>
        </label>

        <label class="keychain-field" hidden>Keychain color
          <select class="keychain-color">${options(keychainColors,"Keychain")}</select>
        </label>

        <label class="spray-field" hidden>Alcohol spray color
          <select class="spray-color">${options(sprayColors,"Spray")}</select>
        </label>

        <label>Quantity
          <input class="qty" type="number" min="1" value="1" max="99">
        </label>

        <label>Slide charms (₱15 each)
          <input class="charms" type="number" min="0" value="0">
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
      const v = div.querySelector(".product-select").value;

      div.querySelector(".wallet-field").hidden = !v.includes("wallet");
      div.querySelector(".keychain-field").hidden = !v.includes("keychain");
      div.querySelector(".spray-field").hidden = !v.includes("spray");

      calcTotal();
    };

    div.querySelectorAll("input,select").forEach(el =>
      el.addEventListener("change", calcTotal)
    );
  }

  function calcTotal() {
    let total = 0;

    itemsHost.querySelectorAll(".order-item").forEach(div => {
      const p = products.find(x =>
        x.id === div.querySelector(".product-select").value
      );

      const qty = Number(div.querySelector(".qty").value || 0);
      const charms = Number(div.querySelector(".charms").value || 0);

      const sub = (p ? p.price * qty : 0) + charms * 15;
      total += sub;

      div.querySelector(".item-subtotal").textContent =
        "Subtotal: " + money(sub);
    });

    document.getElementById("order-total").textContent = money(total);
  }

  document.getElementById("add-item").onclick = addItem;
  addItem();

  // Generate a unique customer tracking number
  function generateOrderNumber() {
    const random = crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
      : Math.random().toString(36).slice(2, 10);

    return "NIP-" + random.toUpperCase();
  }

  // CUSTOMER ORDER SUBMISSION
  document.getElementById("order-form").addEventListener("submit", async e => {
    e.preventDefault();

    const msg = document.getElementById("order-message");
    const submitButton = e.currentTarget.querySelector('[type="submit"]');
    const form = new FormData(e.currentTarget);
    const orderItems = [];

    if (submitButton) submitButton.disabled = true;

    try {
      for (const div of itemsHost.querySelectorAll(".order-item")) {
        const product = products.find(p =>
          p.id === div.querySelector(".product-select").value
        );

        if (!product) {
          msg.textContent = "Please choose a product for each order item.";
          return;
        }

        const qty = Number(div.querySelector(".qty").value);

        if (qty < 1) {
          msg.textContent = "Please enter a valid quantity.";
          return;
        }

        orderItems.push({
          product_id: product.id,
          product_name: product.name,
          unit_price: product.price,
          quantity: qty,
          wallet_color: div.querySelector(".wallet-color").value,
          keychain_color: div.querySelector(".keychain-color").value,
          spray_color: div.querySelector(".spray-color").value,
          charms: Number(div.querySelector(".charms").value || 0)
        });
      }

      const total = orderItems.reduce(
        (s, x) => s + x.unit_price * x.quantity + x.charms * 15,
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
        total,
        order_number: generateOrderNumber()
      };

      if (client) {
        const { error } = await client.from("orders").insert({
          customer_name: order.customer_name,
          phone: order.phone,
          address: order.address,
          payment_method: order.payment_method,
          reference: order.reference,
          notes: order.notes,
          items: order.items,
          total: order.total,
          order_number: order.order_number
        });

        if (error) {
          msg.textContent = "Could not submit order: " + error.message;
          return;
        }
      }

      const lines = orderItems.map(x =>
        `${x.product_name} x${x.quantity} — ${money(x.unit_price*x.quantity+x.charms*15)}${x.wallet_color?"; Wallet: "+x.wallet_color:""}${x.keychain_color?"; Keychain: "+x.keychain_color:""}${x.spray_color?"; Spray: "+x.spray_color:""}${x.charms?"; Charms: "+x.charms:""}`
      ).join("\n");

      const whatsappText = `Hello Name it Pretty! I'd like to place an order:

Order Number: ${order.order_number}

Name: ${order.customer_name}
Mobile: ${order.phone}
Address: ${order.address}

${lines}

Total: ${money(total)}
Payment: ${order.payment_method}
Reference: ${order.reference || "N/A"}
Notes: ${order.notes || "None"}`;

      window.open(
        "https://wa.me/639498120250?text=" + encodeURIComponent(whatsappText),
        "_blank"
      );

      if (client) {
        msg.textContent =
          `Order saved successfully! Your tracking number is ${order.order_number}. Status: Pending. Please save your tracking number. WhatsApp will open so you can send your order details.`;
      } else {
        msg.textContent =
          `Demo order prepared. Tracking number: ${order.order_number}. This order was not saved to the database.`;
      }

      e.currentTarget.reset();
      itemsHost.innerHTML = "";
      addItem();
      calcTotal();

    } catch (error) {
      msg.textContent = "Something went wrong: " + error.message;
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  // CUSTOMER ORDER TRACKING
  const trackForm = document.getElementById("track-form");

  if (trackForm) {
    trackForm.addEventListener("submit", async e => {
      e.preventDefault();

      const result = document.getElementById("track-result");
      const trackingNumber = document.getElementById("track-order-number").value.trim();
      const phone = document.getElementById("track-phone").value.trim();

      if (!client) {
        result.textContent = "Order tracking is currently unavailable.";
        return;
      }

      result.textContent = "Checking your order...";

      const { data, error } = await client.rpc("lookup_order_status", {
        p_order_number: trackingNumber,
        p_phone: phone
      });

      if (error) {
        result.textContent = "Unable to check your order. Please try again.";
        return;
      }

      if (!data || data.length === 0) {
        result.textContent =
          "Order not found. Please check your tracking number and mobile number.";
        return;
      }

      const order = data[0];

      result.innerHTML = `
        <div class="tracking-card">
          <h3>Order Found! 💗</h3>
          <p><strong>Order Number:</strong> ${escapeHtml(order.order_number)}</p>
          <p><strong>Status:</strong> <span class="order-status">${escapeHtml(order.status)}</span></p>
          <p><strong>Total:</strong> ${money(order.total)}</p>
          <p><strong>Date:</strong> ${new Date(order.created_at).toLocaleString()}</p>
        </div>
      `;
    });
  }

  // ADMIN DASHBOARD
  const loginForm = document.getElementById("login-form");
  const adminPanel = document.getElementById("admin-panel");
  const adminMsg = document.getElementById("admin-message");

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

    const host = document.getElementById("admin-orders");

    if (error) {
      host.textContent = "Unable to load orders.";
      return;
    }

    host.innerHTML = (orders || []).map(o => `
      <div class="admin-order">
        <strong>${escapeHtml(o.customer_name)}</strong>
        — ${money(o.total)}

        <br>
        <strong>Tracking Number:</strong>
        ${escapeHtml(o.order_number || "Not assigned")}

        <br>
        ${escapeHtml(o.phone)} · ${escapeHtml(o.payment_method)}

        <br>
        <strong>Status:</strong>
        <select class="admin-status" data-order-id="${escapeHtml(o.id)}">
          ${statuses.map(s =>
            `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`
          ).join("")}
        </select>

        <br>
        <span class="small-note">
          ${new Date(o.created_at).toLocaleString()}
        </span>

        <pre>${escapeHtml(JSON.stringify(o.items, null, 2))}</pre>
      </div>
    `).join("") || "No orders yet.";

    host.querySelectorAll(".admin-status").forEach(select => {
      select.addEventListener("change", async () => {
        const orderId = select.dataset.orderId;
        const newStatus = select.value;

        select.disabled = true;

        const { error } = await client
          .from("orders")
          .update({ status: newStatus })
          .eq("id", orderId);

        select.disabled = false;

        if (error) {
          adminMsg.textContent = "Could not update order status: " + error.message;
          await loadAdmin();
          return;
        }

        adminMsg.textContent = "Order status updated successfully!";
      });
    });
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  loginForm.addEventListener("submit", async e => {
    e.preventDefault();

    if (!client) {
      adminMsg.textContent =
        "Please set the Supabase URL and Publishable key in config.js first.";
      return;
    }

    const f = new FormData(loginForm);

    const { error } = await client.auth.signInWithPassword({
      email: f.get("email"),
      password: f.get("password")
    });

    adminMsg.textContent = error ? error.message : "";

    if (!error) await loadAdmin();
  });

  document.getElementById("logout").onclick = async () => {
    await client?.auth.signOut();
    await loadAdmin();
  };

  if (!configured) {
    adminMsg.textContent =
      "Supabase is not connected yet. Add the Project URL and Publishable key to config.js.";
  } else {
    loadAdmin();
  }

})();
