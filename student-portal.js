
(() => {
  "use strict";

  const db = window.academicBridgeSupabase;

  if (!db) {
    console.error("Academic Bridge Supabase client was not found.");
    return;
  }

  // Track materials owned by the current student
  let paidMaterials = [];
  let purchasedMaterialIds = new Set();
  let pendingMaterialIds = new Set();
  let purchaseDataLoaded = false;

  // Styling
  const style = document.createElement("style");
  style.textContent = `
    #studentPortal {
      margin:25px auto;
      padding:25px;
      max-width:900px;
      border:1px solid #ddd;
      border-radius:12px;
      background:#fff;
      color:#18334a;
    }

    #studentPortal input,
    #studentPortal button,
    .ab-buy-button {
      padding:11px;
      margin:5px 4px 5px 0;
      border-radius:6px;
      font-size:15px;
    }

    #studentPortal input {
      border:1px solid #bbb;
      max-width:100%;
    }

    #studentPortal button,
    .ab-buy-button {
      border:0;
      background:#174ea6;
      color:white;
      cursor:pointer;
    }

    #studentPortal button:disabled,
    .ab-buy-button:disabled {
      opacity:.6;
      cursor:not-allowed;
    }

    #studentPortal .ab-status {
      margin:10px 0;
      color:#174ea6;
    }

    #studentPortal .ab-account {
      padding:12px 0;
      border-top:1px solid #ddd;
    }

    .ab-locked {
      display:none !important;
    }

    #studentPortal h2 {
      color:#102e47;
      margin-bottom:8px;
    }

    #studentPortal h3 {
      margin-top:20px;
    }

    .ab-material-status {
      display:block;
      margin:10px 0;
      padding:9px;
      border-radius:6px;
      background:#edf4fb;
      color:#17466b;
      font-weight:bold;
    }
  `;
  document.head.appendChild(style);

  // Create student portal
  const portal = document.createElement("section");
  portal.id = "studentPortal";

  portal.innerHTML = `
    <h2>Student Account</h2>
    <p id="abWelcome">
      Log in or create an account to access The Academic Bridge learning platform.
    </p>

    <div id="abAuth">
      <input
        id="abEmail"
        type="email"
        placeholder="Email address"
        autocomplete="email"
      >

      <input
        id="abPassword"
        type="password"
        placeholder="Password (at least 8 characters)"
        autocomplete="current-password"
      >

      <br>

      <button id="abRegister">Create Account</button>
      <button id="abLogin">Log In</button>
    </div>

    <div id="abUser" hidden>
      <p>Welcome, <strong id="abUserEmail"></strong></p>
      <p>You now have access to the learning platform.</p>

      <button id="abLogout">Log Out</button>

      <h3>My Purchases</h3>
      <div id="abPurchases">Loading...</div>
    </div>

    <p id="abMessage" class="ab-status" aria-live="polite"></p>
  `;

  // Place portal immediately after introductory hero
  const hero = document.querySelector(".hero");

  if (hero) {
    hero.insertAdjacentElement("afterend", portal);
  } else {
    document.body.prepend(portal);
  }

  const $ = id => document.getElementById(id);

  const message = text => {
    $("abMessage").textContent = text;
  };

  // Identify sections that require student login
  const lockedSections = [];

  const resourceIntro = Array.from(
    document.querySelectorAll(".section-title h2")
  ).find(heading =>
    heading.textContent.trim() === "Explore Our Learning Resources"
  );

  if (resourceIntro) {
    lockedSections.push(resourceIntro.closest("section"));
  }

  [
    document.querySelector(".levels"),
    document.querySelector("#videos"),
    document.querySelector("#materials")
  ].forEach(section => {
    if (section && !lockedSections.includes(section)) {
      lockedSections.push(section);
    }
  });

  // Hide learning resources and navigation until login
  function setAccess(isLoggedIn) {
    document.body.classList.toggle("ab-logged-in", isLoggedIn);

    lockedSections.forEach(section => {
      section.classList.toggle("ab-locked", !isLoggedIn);
    });

    document.querySelectorAll(
      'nav a[href="#videos"], nav a[href="#materials"]'
    ).forEach(link => {
      link.classList.toggle("ab-locked", !isLoggedIn);
    });

    const startButton = document.querySelector(".hero .button");

    if (startButton) {
      startButton.classList.toggle("ab-locked", !isLoggedIn);
    }

    document.querySelectorAll(
      '.card a[href="#videos"], .card a[href="#materials"]'
    ).forEach(link => {
      link.classList.toggle("ab-locked", !isLoggedIn);
    });
  }

  // Lock the learning platform immediately
  setAccess(false);

  // Remove catalogue purchase controls
  function clearMaterialControls() {
    document.querySelectorAll(
      "#materialList [data-ab-material], #materialList [data-ab-material-status]"
    ).forEach(element => element.remove());
  }

  // Registration
  async function register() {
    const email = $("abEmail").value.trim();
    const password = $("abPassword").value;

    if (!email || password.length < 8) {
      message("Enter a valid email and a password of at least 8 characters.");
      return;
    }

    message("Creating your account...");

    const { error } = await db.auth.signUp({
      email,
      password
    });

    if (error) {
      message(error.message);
    } else {
      message(
        "Account created. Check your email if confirmation is required, then log in."
      );
    }
  }

  // Login
  async function login() {
    const email = $("abEmail").value.trim();
    const password = $("abPassword").value;

    if (!email || !password) {
      message("Enter your email and password.");
      return;
    }

    message("Logging in...");

    const { error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      message(error.message);
    } else {
      message("Login successful. Welcome to The Academic Bridge.");
    }
  }

  // Logout
  async function logout() {
    const { error } = await db.auth.signOut();

    if (error) {
      message(error.message);
    } else {
      message("You have logged out.");
    }
  }

  // Update student account display
  async function refreshAccount(user) {
    $("abAuth").hidden = !!user;
    $("abUser").hidden = !user;

    setAccess(!!user);

    if (!user) {
      purchasedMaterialIds.clear();
      pendingMaterialIds.clear();
      purchaseDataLoaded = false;
      clearMaterialControls();

      $("abPurchases").textContent =
        "Log in to view your purchases.";
      return;
    }

    $("abUserEmail").textContent = user.email || "Student";

    purchaseDataLoaded = false;
    clearMaterialControls();

    await loadPurchases(user);
    await loadPaidMaterials();
  }

  // Load student purchases and determine ownership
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
      purchaseDataLoaded = false;
      return;
    }

    purchasedMaterialIds = new Set(
      (data || [])
        .filter(p => p.payment_status === "paid")
        .map(p => String(p.material_id))
    );

    pendingMaterialIds = new Set(
      (data || [])
        .filter(p => p.payment_status === "pending")
        .map(p => String(p.material_id))
    );

    purchaseDataLoaded = true;

    if (!data || data.length === 0) {
      area.textContent = "You have not submitted any purchase requests yet.";
      addPurchaseButtons();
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
        "Amount: GH₵" +
        Number(purchase.amount_ghs).toFixed(2) +
        " | Status: " +
        purchase.payment_status;

      item.append(heading, details);

      if (purchase.payment_status === "paid") {
        const download = document.createElement("button");
        download.textContent = "Download Material";

        download.addEventListener("click", () =>
          downloadMaterial(purchase, user)
        );

        item.appendChild(download);
      }

      area.appendChild(item);
    }

    addPurchaseButtons();
  }

  // Download approved paid material
  async function downloadMaterial(purchase, user) {
    const downloadWindow = window.open("about:blank", "_blank");

    if (!downloadWindow) {
      message("Safari blocked the download window. Please allow pop-ups and try again.");
      return;
    }

    try {
      downloadWindow.document.title = "Preparing download...";
      downloadWindow.document.body.innerHTML =
        "<p style='font-family:Arial;padding:20px'>Preparing your secure download. Please wait...</p>";

      message("Preparing your download...");

      const { data: authData, error: authError } =
        await db.auth.getUser();

      if (
        authError ||
        !authData?.user ||
        authData.user.id !== user.id
      ) {
        downloadWindow.close();
        message("Please log in to access your purchases.");
        return;
      }

      const { data: material, error } = await db
        .from("learning_materials")
        .select("file_path, storage_bucket, is_published")
        .eq("id", purchase.material_id)
        .eq("is_published", true)
        .eq("storage_bucket", "Paid materials")
        .single();

      if (error || !material) {
        downloadWindow.close();
        message("Could not find this material.");
        return;
      }

      const { data, error: linkError } = await db
        .storage
        .from("Paid materials")
        .createSignedUrl(
          material.file_path,
          60,
          { download: true }
        );

      if (linkError || !data?.signedUrl) {
        downloadWindow.close();

        message(
          "Download unavailable: " +
          (linkError?.message || "Please try again.")
        );
        return;
      }

      downloadWindow.location.href = data.signedUrl;

      message("Your download is starting. Check your Safari downloads.");

    } catch (error) {
      if (downloadWindow && !downloadWindow.closed) {
        downloadWindow.close();
      }

      console.error("Download error:", error);

      message(
        "An error occurred while preparing your download. Please try again."
      );
    }
  }

  // Submit payment request
  async function requestPurchase(material) {
    const { data: authData } = await db.auth.getUser();
    const user = authData?.user;

    if (!user) {
      message("Please log in before requesting a purchase.");
      portal.scrollIntoView({ behavior: "smooth" });
      return;
    }

    // Check ownership and pending requests before accepting another request
    const { data: existing, error: existingError } = await db
      .from("purchases")
      .select("id, payment_status")
      .eq("student_id", user.id)
      .eq("material_id", material.id)
      .in("payment_status", ["paid", "pending"]);

    if (existingError) {
      message("Could not check existing purchases: " + existingError.message);
      return;
    }

    if (existing?.some(p => p.payment_status === "paid")) {
      purchasedMaterialIds.add(String(material.id));
      addPurchaseButtons();
      message("You already own this material. It is available in My Purchases.");
      return;
    }

    if (existing?.some(p => p.payment_status === "pending")) {
      pendingMaterialIds.add(String(material.id));
      addPurchaseButtons();
      message("You already have a pending request for this material.");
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
      (settings.instructions ||
        "Send the exact amount and keep your transaction reference.");

    alert(instructions);

    const reference = prompt(
      "Enter your MoMo transaction reference after making payment:"
    );

    if (!reference || !reference.trim()) {
      message("No transaction reference was submitted.");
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

    pendingMaterialIds.add(String(material.id));
    addPurchaseButtons();

    message(
      "Payment reference submitted. Your payment will be checked by the administrator."
    );

    await loadPurchases(user);
  }

  // Load paid materials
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

  // Add Buy, Purchased or Payment pending status to each material
  function addPurchaseButtons() {
    if (!$("abUser") || $("abUser").hidden || !purchaseDataLoaded) {
      return;
    }

    const list = document.querySelector("#materialList");
    if (!list) return;

    const cards = Array.from(list.children);

    for (const material of paidMaterials) {
      const card = cards.find(element =>
        element.textContent.includes(material.title)
      );

      if (!card) continue;

      const materialId = String(material.id);

      const existingButton = card.querySelector(
        '[data-ab-material="' + material.id + '"]'
      );

      const existingStatus = card.querySelector(
        '[data-ab-material-status="' + material.id + '"]'
      );

      let statusText = "";

      if (purchasedMaterialIds.has(materialId)) {
        statusText = "Purchased — available in My Purchases";
      } else if (pendingMaterialIds.has(materialId)) {
        statusText = "Payment pending approval";
      }

      // Show ownership or pending status instead of Buy
      if (statusText) {
        if (existingButton) existingButton.remove();

        if (existingStatus && existingStatus.textContent === statusText) {
          continue;
        }

        if (existingStatus) existingStatus.remove();

        const status = document.createElement("span");
        status.className = "ab-material-status";
        status.dataset.abMaterialStatus = material.id;
        status.textContent = statusText;

        card.appendChild(status);
        continue;
      }

      // Show Buy only if the student does not own the material
      if (existingStatus) existingStatus.remove();

      if (existingButton) continue;

      const button = document.createElement("button");
      button.className = "ab-buy-button";
      button.dataset.abMaterial = material.id;
      button.textContent =
        "Buy – GH₵" + Number(material.price_ghs).toFixed(2);

      button.addEventListener("click", () =>
        requestPurchase(material)
      );

      card.appendChild(button);
    }
  }

  // Connect buttons
  $("abRegister").addEventListener("click", register);
  $("abLogin").addEventListener("click", login);
  $("abLogout").addEventListener("click", logout);

  // React to login and logout
  db.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() =>
      refreshAccount(session?.user || null)
    );
  });

  // Restore existing login session
  db.auth.getUser().then(({ data, error }) => {
    if (error) {
      console.error("Could not check student session:", error.message);
    }

    refreshAccount(data?.user || null);
  });

  // Watch for catalogue updates
  const materialList = document.querySelector("#materialList");

  if (materialList) {
    new MutationObserver(() => addPurchaseButtons()).observe(materialList, {
      childList: true,
      subtree: true
    });
  }
})();
