
(() => {
  "use strict";

  const db = window.academicBridgeSupabase;

  if (!db) {
    console.error("Academic Bridge Supabase client was not found.");
    return;
  }

  const style = document.createElement("style");
  style.textContent = `
    #studentPortal { margin:25px auto; padding:20px; max-width:900px;
      border:1px solid #ddd; border-radius:12px; background:#fff; color:#222; }
    #studentPortal input, #studentPortal button, .ab-buy-button {
      padding:11px; margin:5px 4px 5px 0; border-radius:6px; font-size:15px; }
    #studentPortal input { border:1px solid #bbb; max-width:100%; }
    #studentPortal button, .ab-buy-button { border:0; background:#174ea6;
      color:white; cursor:pointer; }
    #studentPortal button:disabled, .ab-buy-button:disabled { opacity:.6; }
    #studentPortal .ab-status { margin:10px 0; color:#174ea6; }
    #studentPortal .ab-account { padding:12px 0; border-top:1px solid #ddd; }
  `;
  document.head.appendChild(style);

  const portal = document.createElement("section");
  portal.id = "studentPortal";
  portal.innerHTML = `
    <h2>Student Account</h2>
    <p>Create an account or log in to access your learning materials.</p>
    <div id="abAuth">
      <input id="abEmail" type="email" placeholder="Email address" autocomplete="email">
      <input id="abPassword" type="password" placeholder="Password (at least 8 characters)" autocomplete="current-password">
      <br>
      <button id="abRegister">Create Account</button>
      <button id="abLogin">Log In</button>
    </div>
    <div id="abUser" hidden>
      <p>Logged in as: <strong id="abUserEmail"></strong></p>
      <button id="abLogout">Log Out</button>
      <h3>My Purchases</h3>
      <div id="abPurchases">Loading...</div>
    </div>
    <p id="abMessage" class="ab-status" aria-live="polite"></p>
  `;

  const insertionPoint = document.querySelector("#about") ||
    document.querySelector("#videos") ||
    document.querySelector("main");

  if (insertionPoint) {
    insertionPoint.parentNode.insertBefore(portal, insertionPoint);
  } else {
    document.body.prepend(portal);
  }

  const $ = id => document.getElementById(id);
  const message = text => { $("abMessage").textContent = text; };

  async function register() {
    const email = $("abEmail").value.trim();
    const password = $("abPassword").value;

    if (!email || password.length < 8) {
      message("Enter a valid email and a password of at least 8 characters.");
      return;
    }

    message("Creating your account...");
    const { error } = await db.auth.signUp({ email, password });

    if (error) {
      message(error.message);
    } else {
      message("Account created. Check your email if confirmation is required, then log in.");
    }
  }

  async function login() {
    const email = $("abEmail").value.trim();
    const password = $("abPassword").value;

    if (!email || !password) {
      message("Enter your email and password.");
      return;
    }

    message("Logging in...");
    const { error } = await db.auth.signInWithPassword({ email, password });

    if (error) message(error.message);
    else message("Login successful.");
  }

  async function logout() {
    const { error } = await db.auth.signOut();
    if (error) message(error.message);
    else message("You have logged out.");
  }

  async function refreshAccount(user) {
    $("abAuth").hidden = !!user;
    $("abUser").hidden = !user;

    if (!user) return;

    $("abUserEmail").textContent = user.email || "Student";
    await loadPurchases(user);
  }

  async function loadPurchases(user) {
    const area = $("abPurchases");
    area.textContent = "Loading your purchases...";

    const { data, error } = await db
      .from("purchases")
      .select("id, material_id, amount_ghs, payment_status, created_at")
      .eq("student_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      area.textContent = "Could not load purchases: " + error.message;
      return;
    }

    if (!data || data.length === 0) {
      area.textContent = "You have not submitted any purchase requests yet.";
      return;
    }

    area.replaceChildren();

    for (const purchase of data) {
      const item = document.createElement("div");
      item.className = "ab-account";

      const heading = document.createElement("strong");
      heading.textContent = "Material #" + purchase.material_id;

      const details = document.createElement("p");
      details.textContent =
        "Amount: GH₵" + Number(purchase.amount_ghs).toFixed(2) +
        " | Status: " + purchase.payment_status;

      item.append(heading, details);

      if (purchase.payment_status === "paid") {
        const download = document.createElement("button");
        download.textContent = "Download Material";
        download.addEventListener("click", () => downloadMaterial(purchase, user));
        item.appendChild(download);
      }

      area.appendChild(item);
    }
  }

  async function downloadMaterial(purchase, user) {
    message("Preparing your download...");

    const { data: material, error } = await db
      .from("learning_materials")
      .select("file_path, storage_bucket, is_published")
      .eq("id", purchase.material_id)
      .eq("is_published", true)
      .eq("storage_bucket", "Paid materials")
      .single();

    if (error || !material) {
      message("Could not find this material.");
      return;
    }

    const { data, error: linkError } = await db
      .storage
      .from("Paid materials")
      .createSignedUrl(material.file_path, 60);

    if (linkError || !data?.signedUrl) {
      message("Download unavailable: " + (linkError?.message || "Please try again."));
      return;
    }

    window.open(data.signedUrl, "_blank", "noopener");
    message("Your download link is ready.");
  }

  async function requestPurchase(material) {
    const { data: authData } = await db.auth.getUser();
    const user = authData?.user;

    if (!user) {
      message("Please log in before requesting a purchase.");
      portal.scrollIntoView({ behavior: "smooth" });
      return;
    }

    const { data: settings, error: settingsError } = await db
      .from("payment_settings")
      .select("momo_number, account_name, instructions, is_enabled")
      .eq("id", true)
      .maybeSingle();

    if (settingsError || !settings || !settings.is_enabled) {
      message("Payment instructions are not available yet. Please check again later.");
      return;
    }

    const amount = Number(material.price_ghs);

    const instructions =
      "PAYMENT INSTRUCTIONS\n\n" +
      "MTN MoMo number: " + settings.momo_number + "\n" +
      "Account name: " + settings.account_name + "\n" +
      "Amount: GH₵" + amount.toFixed(2) + "\n\n" +
      (settings.instructions || "Send the exact amount and keep your transaction reference.");

    alert(instructions);

    const reference = prompt("Enter your MoMo transaction reference after making payment:");

    if (!reference || !reference.trim()) {
      message("No transaction reference was submitted.");
      return;
    }

    const { data: existing, error: existingError } = await db
      .from("purchases")
      .select("id")
      .eq("student_id", user.id)
      .eq("material_id", material.id)
      .eq("payment_status", "pending")
      .limit(1);

    if (existingError) {
      message("Could not check existing requests: " + existingError.message);
      return;
    }

    if (existing && existing.length > 0) {
      message("You already have a pending request for this material.");
      return;
    }

    message("Submitting your payment reference...");

    const { error } = await db.from("purchases").insert({
      student_id: user.id,
      material_id: material.id,
      amount_ghs: amount,
      payment_status: "pending",
      payment_reference: reference.trim(),
      payment_submitted_at: new Date().toISOString()
    });

    if (error) {
      message("Could not submit your request: " + error.message);
      return;
    }

    message("Payment reference submitted. Your payment will be checked by the administrator.");
    await loadPurchases(user);
  }

  let paidMaterials = [];

  async function loadPaidMaterials() {
    const { data, error } = await db
      .from("learning_materials")
      .select("id, title, price_ghs")
      .eq("is_published", true)
      .eq("storage_bucket", "Paid materials");

    if (error) {
      console.error("Could not load paid materials:", error.message);
      return;
    }

    paidMaterials = data || [];
    addPurchaseButtons();
  }

  function addPurchaseButtons() {
    const list = document.querySelector("#materialList");
    if (!list) return;

    const cards = Array.from(list.children);

    for (const material of paidMaterials) {
      const card = cards.find(element =>
        element.textContent.includes(material.title)
      );

      if (!card || card.querySelector('[data-ab-material="' + material.id + '"]')) {
        continue;
      }

      const button = document.createElement("button");
      button.className = "ab-buy-button";
      button.dataset.abMaterial = material.id;
      button.textContent = "Buy – GH₵" + Number(material.price_ghs).toFixed(2);

      button.addEventListener("click", () => requestPurchase(material));
      card.appendChild(button);
    }
  }

  $("abRegister").addEventListener("click", register);
  $("abLogin").addEventListener("click", login);
  $("abLogout").addEventListener("click", logout);

  db.auth.getUser().then(({ data }) => refreshAccount(data?.user || null));

  db.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() => refreshAccount(session?.user || null));
  });

  loadPaidMaterials();

  const materialList = document.querySelector("#materialList");
  if (materialList) {
    new MutationObserver(() => addPurchaseButtons()).observe(materialList, {
      childList: true,
      subtree: true
    });
  }
})();
