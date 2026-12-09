
// ==========================================
// INVENTORY MANAGEMENT - PLUS / MINUS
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

      <td>
        <strong>${Number(item.quantity || 0)}</strong>
      </td>

      <td>
        <div class="inventory-adjustment">
          <select
            class="inventory-adjustment-type"
            data-inventory-id="${escapeHTML(item.id)}"
            aria-label="Adjustment type"
          >
            <option value="add">＋ Add</option>
            <option value="subtract">− Subtract</option>
          </select>

          <input
            type="number"
            min="1"
            step="1"
            value="1"
            class="inventory-adjustment-input"
            data-inventory-id="${escapeHTML(item.id)}"
            aria-label="Quantity to adjust"
          >
        </div>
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


// Save inventory adjustment
async function saveInventoryAdjustment(itemId, button) {
  const input = document.querySelector(
    `.inventory-adjustment-input[data-inventory-id="${CSS.escape(itemId)}"]`
  );

  const typeSelect = document.querySelector(
    `.inventory-adjustment-type[data-inventory-id="${CSS.escape(itemId)}"]`
  );

  if (!input || !typeSelect) return;

  const amount = Number(input.value);
  const adjustmentType = typeSelect.value;

  const item = allInventory.find(
    record => String(record.id) === String(itemId)
  );

  if (!item) return;

  if (
    !Number.isSafeInteger(amount) ||
    amount < 1
  ) {
    showMessage("Please enter a whole number greater than zero.", true);
    input.focus();
    return;
  }

  const currentQuantity = Number(item.quantity || 0);

  const newQuantity = adjustmentType === "add"
    ? currentQuantity + amount
    : currentQuantity - amount;

  if (!Number.isSafeInteger(newQuantity) || newQuantity < 0) {
    showMessage("Stock cannot be reduced below zero.", true);
    input.focus();
    return;
  }

  button.disabled = true;
  button.textContent = "Saving...";

  try {
    const { error } = await db
      .from("inventory")
      .update({
        quantity: newQuantity,
        updated_at: new Date().toISOString()
      })
      .eq("id", itemId)
      .eq("quantity", currentQuantity);

    if (error) {
      throw new Error(error.message);
    }

    showMessage(
      `${item.item_type} (${item.color}) stock updated: ${currentQuantity} → ${newQuantity}.`
    );

    await loadInventory();

  } catch (error) {
    showMessage("Could not update stock: " + error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Save";
  }
}


// Click Save
$("inventory-table-body").addEventListener("click", async event => {
  const button = event.target.closest(".inventory-save-button");

  if (!button) return;

  await saveInventoryAdjustment(
    button.dataset.inventoryId,
    button
  );
});


// Press Enter to save the selected adjustment
$("inventory-table-body").addEventListener("keydown", async event => {
  if (event.key !== "Enter") return;

  const input = event.target.closest(".inventory-adjustment-input");

  if (!input) return;

  event.preventDefault();

  const itemId = input.dataset.inventoryId;

  const button = document.querySelector(
    `.inventory-save-button[data-inventory-id="${CSS.escape(itemId)}"]`
  );

  if (!button || button.disabled) return;

  await saveInventoryAdjustment(itemId, button);
});
