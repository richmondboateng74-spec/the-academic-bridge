
(() => {
  "use strict";

  const db = window.academicBridgeSupabase;

  if (!db) {
    console.error("Academic Bridge Supabase client was not found.");
    return;
  }

  const style = document.createElement("style");
  style.textContent = `
    #abAdminPayments { margin:25px 0; padding:20px; border:1px solid #ddd;
      border-radius:10px; background:#fff; color:#222; }
    #abAdminPayments input, #abAdminPayments textarea {
      display:block; width:100%; max-width:500px; box-sizing:border-box;
      padding:10px; margin:8px 0; border:1px solid #bbb; border-radius:6px;
    }
    #abAdminPayments button { padding:9px 14px; margin:5px 5px 5px 0;
      border:0; border-radius:5px; background:#174ea6; color:white; cursor:pointer; }
    #abAdminPayments .ab-request { padding:14px 0; border-top:1px solid #ddd; }
    #abAdminPayments .ab-message { color:#174ea6; }
  `;
  document.head.appendChild(style);

  let initialized = false;

  function showMessage(text) {
    const area = document.getElementById("abAdminPaymentMessage");
    if (area) area.textContent = text;
  }

  async function initialize() {
    if (initialized) return;

    const { data: authData } = await db.auth.getUser();
    const user = authData?.user;

    if (!user) return;

    const { data: admin, error: adminError } = await db.rpc("is_admin");

    if (adminError || admin !== true) return;

    const dashboard = document.getElementById("dashboard");
    if (!dashboard) return;

    initialized = true;

    const section = document.createElement("section");
    section.id = "abAdminPayments";

    section.innerHTML = `
      <h2>Manual MoMo Payments</h2>
      <p>Enter the MoMo payment details students should use.</p>

      <label>MTN MoMo number</label>
      <input id="abMomoNumber" type="tel" placeholder="MoMo number">

      <label>Account name</label>
      <input id="abMomoName" type="text" placeholder="Account name">

      <label>Payment instructions</label>
      <textarea id="abMomoInstructions" rows="4"
        placeholder="Explain how students should make payment."></textarea>

      <label>
        <input id="abMomoEnabled" type="checkbox" style="display:inline;width:auto">
        Enable payment instructions for students
      </label>

      <button id="abSavePaymentSettings">Save Payment Settings</button>

      <p id="abAdminPaymentMessage" class="ab-message" aria-live="polite"></p>

      <hr>
      <h2>Student Purchase Requests</h2>
      <button id="abRefreshPurchases">Refresh Requests</button>
      <div id="abPurchaseRequests">Loading requests...</div>
    `;

    dashboard.appendChild(section);

    document.getElementById("abSavePaymentSettings")
      .addEventListener("click", saveSettings);

    document.getElementById("abRefreshPurchases")
      .addEventListener("click", loadPurchases);

    await loadSettings();
    await loadPurchases();
  }

  async function loadSettings() {
    const { data, error } = await db
      .from("payment_settings")
      .select("*")
      .eq("id", true)
      .maybeSingle();

    if (error) {
      showMessage("Could not load payment settings: " + error.message);
      return;
    }

    if (!data) return;

    document.getElementById("abMomoNumber").value = data.momo_number || "";
    document.getElementById("abMomoName").value = data.account_name || "";
    document.getElementById("abMomoInstructions").value = data.instructions || "";
    document.getElementById("abMomoEnabled").checked = !!data.is_enabled;
  }

  async function saveSettings() {
    const momoNumber = document.getElementById("abMomoNumber").value.trim();
    const accountName = document.getElementById("abMomoName").value.trim();
    const instructions = document.getElementById("abMomoInstructions").value.trim();
    const enabled = document.getElementById("abMomoEnabled").checked;

    if (enabled && (!momoNumber || !accountName)) {
      showMessage("Enter the MoMo number and account name before enabling payments.");
      return;
    }

    showMessage("Saving payment settings...");

    const { error } = await db
      .from("payment_settings")
      .upsert({
        id: true,
        momo_number: momoNumber,
        account_name: accountName,
        instructions,
        is_enabled: enabled,
        updated_at: new Date().toISOString()
      }, { onConflict: "id" });

    if (error) {
      showMessage("Could not save settings: " + error.message);
      return;
    }

    showMessage("Payment settings saved successfully.");
  }

  async function loadPurchases() {
    const area = document.getElementById("abPurchaseRequests");
    if (!area) return;

    area.textContent = "Loading purchase requests...";

    const { data, error } = await db
      .from("purchases")
      .select("id, student_id, material_id, amount_ghs, payment_status, payment_reference, payment_submitted_at, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      area.textContent = "Could not load requests: " + error.message;
      return;
    }

    if (!data || data.length === 0) {
      area.textContent = "No purchase requests have been submitted.";
      return;
    }

    area.replaceChildren();

    for (const purchase of data) {
      const item = document.createElement("div");
      item.className = "ab-request";

      const heading = document.createElement("h3");
      heading.textContent = "Purchase request #" + purchase.id;

      const details = document.createElement("p");
      details.textContent =
        "Student ID: " + purchase.student_id +
        "\nMaterial ID: " + purchase.material_id +
        "\nAmount: GH₵" + Number(purchase.amount_ghs).toFixed(2) +
        "\nPayment reference: " + (purchase.payment_reference || "Not provided") +
        "\nStatus: " + purchase.payment_status +
        "\nSubmitted: " + (purchase.payment_submitted_at || purchase.created_at || "Unknown");

      details.style.whiteSpace = "pre-line";

      item.append(heading, details);

      if (purchase.payment_status === "pending") {
        const approve = document.createElement("button");
        approve.textContent = "Approve Payment";

        const reject = document.createElement("button");
        reject.textContent = "Reject Request";

        approve.addEventListener("click", () => reviewPurchase(purchase.id, "paid"));
        reject.addEventListener("click", () => reviewPurchase(purchase.id, "rejected"));

        item.append(approve, reject);
      }

      area.appendChild(item);
    }
  }

  async function reviewPurchase(purchaseId, status) {
    const action = status === "paid" ? "approve" : "reject";

    if (status === "paid") {
      const verified = confirm(
        "Have you personally verified that the money was received in your MoMo account?\n\nOnly approve after confirming the actual payment."
      );

      if (!verified) return;
    } else {
      if (!confirm("Are you sure you want to reject this purchase request?")) return;
    }

    const note = prompt("Optional admin note (you may leave this blank):") || "";

    showMessage("Updating purchase request...");

    const { error } = await db.rpc("review_purchase", {
      p_purchase_id: purchaseId,
      p_status: status,
      p_admin_note: note.trim() || null
    });

    if (error) {
      showMessage("Could not " + action + " request: " + error.message);
      return;
    }

    showMessage("Purchase request " + (status === "paid" ? "approved." : "rejected."));
    await loadPurchases();
  }

  db.auth.onAuthStateChange(() => {
    Promise.resolve().then(initialize);
  });

  initialize();
})();
