
(() => {
  "use strict";

  const db = window.academicBridgeSupabase;

  if (!db) {
    console.error("Academic Bridge Supabase client was not found.");
    return;
  }

  let paidMaterials = [];
  let purchasedMaterialIds = new Set();
  let pendingMaterialIds = new Set();
  let paidPurchases = new Map();
  let purchaseDataLoaded = false;
  let currentUser = null;
  let activeViewer = null;
  let activeViewerModal = null;
  let pptxScriptPromise = null;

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
      display:inline-block;
      margin:10px 0;
      padding:9px;
      border-radius:6px;
      background:#edf4fb;
      color:#17466b;
      font-weight:bold;
    }

    .ab-material-open {
      display:block;
      margin-top:9px;
      padding:10px 15px;
      border:0;
      border-radius:6px;
      background:#174ea6;
      color:white;
      cursor:pointer;
    }

    #abViewerModal {
      position:fixed;
      inset:0;
      z-index:999999;
      display:flex;
      flex-direction:column;
      background:#102e47;
      padding:10px;
    }

    #abViewerHeader {
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap:12px;
      padding:10px;
      color:white;
    }

    #abViewerHeader strong {
      overflow-wrap:anywhere;
    }

    #abViewerClose {
      padding:10px 18px;
      border:0;
      border-radius:6px;
      background:#174ea6;
      color:white;
      cursor:pointer;
    }

    #abViewerContent {
      flex:1;
      min-height:0;
      overflow:auto;
      background:white;
      border-radius:8px;
      position:relative;
    }

    #abViewerSlides {
      width:100%;
      height:100%;
      min-height:400px;
    }

    #abViewerLoading {
      padding:25px;
      text-align:center;
      color:#18334a;
    }
  `;
  document.head.appendChild(style);

  // Student portal
  const portal = document.createElement("section");
  portal.id = "studentPortal";

  portal.innerHTML = `
    <h2>Student Account</h2>
    <p id="abWelcome">
      Log in or create an account to access The Academic Bridge learning platform.
    </p>

    <div id="abAuth">
      <input id="abEmail" type="email"
        placeholder="Email address" autocomplete="email">

      <input id="abPassword" type="password"
        placeholder="Password (at least 8 characters)"
        autocomplete="current-password">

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

  // Sections requiring login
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

  setAccess(false);

  function clearMaterialControls() {
    document.querySelectorAll(
      "#materialList [data-ab-material], " +
      "#materialList [data-ab-material-status]"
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

  // Close viewer
  function closeMaterialViewer() {
    if (activeViewerModal) {
      activeViewerModal.remove();
      activeViewerModal = null;
    }

    activeViewer = null;
    document.body.style.overflow = "";
  }

  // Logout
  async function logout() {
    closeMaterialViewer();

    const { error } = await db.auth.signOut();

    if (error) {
      message(error.message);
    } else {
      message("You have logged out.");
    }
  }

  // Load PowerPoint viewer library
  function loadPptxViewerLibrary() {
    if (window.PPTXjs?.PptxViewer) {
      return Promise.resolve();
    }

    if (!pptxScriptPromise) {
      pptxScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");

        script.src =
          "https://unpkg.com/@meshesha/pptxjs@2.0.0/dist/pptxjs.umd.js";

        script.onload = () => {
          if (window.PPTXjs?.PptxViewer) {
            resolve();
          } else {
            reject(
              new Error("The PowerPoint viewer library did not initialize.")
            );
          }
        };

        script.onerror = () => {
          reject(new Error("Could not load the PowerPoint viewer library."));
        };

        document.head.appendChild(script);
      });
    }

    return pptxScriptPromise;
  }

  // Open an approved PowerPoint inside the website
  async function openMaterialViewer(purchase, user) {
    closeMaterialViewer();

    let viewerContainer = null;

    try {
      message("Checking your purchase...");

      const { data: authData, error: authError } =
        await db.auth.getUser();

      if (
        authError ||
        !authData?.user ||
        authData.user.id !== user.id
      ) {
        message("Please log in to access your purchase.");
        return;
      }

      // Verify approved purchase belongs to this student
      const { data: approvedPurchase, error: purchaseError } =
        await db
          .from("purchases")
          .select("id")
          .eq("id", purchase.id)
          .eq("student_id", user.id)
          .eq("payment_status", "paid")
          .maybeSingle();

      if (purchaseError || !approvedPurchase) {
        message("This material has not been approved for your account.");
        return;
      }

      // Find the private presentation
      const { data: material, error } = await db
        .from("learning_materials")
        .select("title, file_path, storage_bucket, is_published")
        .eq("id", purchase.material_id)
        .eq("is_published", true)
        .eq("storage_bucket", "Paid materials")
        .single();

      if (error || !material) {
        message("Could not find this learning material.");
        return;
      }

      if (!/\.pptx$/i.test(material.file_path)) {
        message("This viewer currently supports PowerPoint .pptx files only.");
        return;
      }

      message("Retrieving your presentation...");

      // Create a short-lived private storage URL
      const { data: linkData, error: linkError } = await db
        .storage
        .from("Paid materials")
        .createSignedUrl(material.file_path, 60);

      if (linkError || !linkData?.signedUrl) {
        throw new Error(
          linkError?.message || "Could not access the presentation."
        );
      }

      // Fetch the presentation into the browser
      const response = await fetch(linkData.signedUrl);

      if (!response.ok) {
        throw new Error("The presentation file could not be retrieved.");
      }

      const fileBlob = await response.blob();

      // Load the viewer library
      message("Preparing the slide viewer...");
      await loadPptxViewerLibrary();

      // Create viewer window
      const modal = document.createElement("div");
      modal.id = "abViewerModal";

      const header = document.createElement("div");
      header.id = "abViewerHeader";

      const title = document.createElement("strong");
      title.textContent = material.title;

      const closeButton = document.createElement("button");
      closeButton.id = "abViewerClose";
      closeButton.textContent = "Close";

      const content = document.createElement("div");
      content.id = "abViewerContent";

      const loading = document.createElement("p");
      loading.id = "abViewerLoading";
      loading.textContent = "Rendering your slides...";

      viewerContainer = document.createElement("div");
      viewerContainer.id = "abViewerSlides";

      content.append(loading, viewerContainer);
      header.append(title, closeButton);
      modal.append(header, content);

      document.body.appendChild(modal);
      document.body.style.overflow = "hidden";

      activeViewerModal = modal;

      closeButton.addEventListener("click", closeMaterialViewer);

      // Escape key closes the presentation
      const escapeHandler = event => {
        if (
          event.key === "Escape" &&
          activeViewerModal === modal
        ) {
          closeMaterialViewer();
        }
      };

      modal.addEventListener("keydown", escapeHandler);
      modal.tabIndex = -1;
      modal.focus();

      // Create the actual PPTXjs viewer
      const viewer = new window.PPTXjs.PptxViewer(
        viewerContainer,
        {
          mode: "slideshow",
          scale: "fit",
          slideshow: {
            nav: true,
            showSlideNumber: true
          },
          keyboard: true
        }
      );

      activeViewer = viewer;

      await viewer.load(fileBlob);

      if (activeViewerModal !== modal) {
        return;
      }

      loading.remove();
      message("Presentation opened successfully.");

    } catch (error) {
      console.error("PowerPoint viewer error:", error);

      closeMaterialViewer();

      message(
        "Could not open this presentation: " +
        (error.message || "Please try again.")
      );
    }
  }

  // Refresh account
  async function refreshAccount(user) {
    currentUser = user;

    $("abAuth").hidden = !!user;
    $("abUser").hidden = !user;

    setAccess(!!user);

    if (!user) {
      closeMaterialViewer();

      purchasedMaterialIds.clear();
      pendingMaterialIds.clear();
      paidPurchases.clear();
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

  // Load purchases and ownership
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

    paidPurchases = new Map();

    for (const purchase of (data || [])) {
      if (
        purchase.payment_status === "paid" &&
        !paidPurchases.has(String(purchase.material_id))
      ) {
        paidPurchases.set(String(purchase.material_id), purchase);
      }
    }

    purchaseDataLoaded = true;

    if (!data || data.length === 0) {
      area.textContent = "You have not submitted any purchase requests yet.";
      addPurchaseButtons();
      return;
    }

    area.replaceChildren();

    // Retrieve material titles
    const materialIds = [
      ...new Set(data.map(p => p.material_id))
    ];

    const { data: materials } = await db
      .from("learning_materials")
      .select("id, title")
      .in("id", materialIds);

    const materialTitles = new Map(
      (materials || []).map(m => [String(m.id), m.title])
    );

    for (const purchase of data) {
      const item = document.createElement("div");
      item.className = "ab-account";

      const heading = document.createElement("strong");
      heading.textContent =
        materialTitles.get(String(purchase.material_id)) ||
        "Material #" + purchase.material_id;

      const details = document.createElement("p");
      details.textContent =
        "Amount: GH₵" +
        Number(purchase.amount_ghs).toFixed(2) +
        " | Status: " +
        purchase.payment_status;

      item.append(heading, details);

      if (purchase.payment_status === "paid") {
        const openButton = document.createElement("button");
        openButton.textContent = "Open Material";

        openButton.addEventListener("click", () =>
          openMaterialViewer(purchase, user)
        );

        item.appendChild(openButton);
      } else if (purchase.payment_status === "pending") {
        const pending = document.createElement("p");
        pending.textContent = "Awaiting payment approval.";
        item.appendChild(pending);
      }

      area.appendChild(item);
    }

    addPurchaseButtons();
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

    // Check existing ownership and pending requests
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
      message("You already own this material. Open it from My Purchases.");
      await loadPurchases(user);
      return;
    }

    if (existing?.some(p => p.payment_status === "pending")) {
      message("You already have a pending request for this material.");
      await loadPurchases(user);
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

  // Load published paid materials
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

  // Add Buy, Pending or Open Material controls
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

      // Already purchased: show an actual Open Material button
      if (purchasedMaterialIds.has(materialId)) {
        if (existingButton) existingButton.remove();
        if (existingStatus) existingStatus.remove();

        const purchase = paidPurchases.get(materialId);

        if (!purchase) continue;

        const openButton = document.createElement("button");
        openButton.className = "ab-material-open";
        openButton.dataset.abMaterialStatus = material.id;
        openButton.textContent = "Open Material";

        openButton.addEventListener("click", () =>
          openMaterialViewer(purchase, currentUser)
        );

        card.appendChild(openButton);
        continue;
      }

      // Pending request: do not show Buy
      if (pendingMaterialIds.has(materialId)) {
        if (existingButton) existingButton.remove();

        if (
          existingStatus &&
          existingStatus.dataset.abStatusType === "pending"
        ) {
          continue;
        }

        if (existingStatus) existingStatus.remove();

        const status = document.createElement("span");
        status.className = "ab-material-status";
        status.dataset.abMaterialStatus = material.id;
        status.dataset.abStatusType = "pending";
        status.textContent = "Payment pending approval";

        card.appendChild(status);
        continue;
      }

      // No purchase: show Buy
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

  // Connect account buttons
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
