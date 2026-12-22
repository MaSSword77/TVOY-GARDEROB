/* ==========================================================================
   ТВОЙ ГАРДЕРОБ (Муром) — Interactive Storefront + Telegram/Max Order Flow
   ========================================================================== */

(function () {
  const CFG = typeof GARDEROB_CONFIG !== "undefined" ? GARDEROB_CONFIG : window.GARDEROB_CONFIG;
  if (!CFG) return;

  const $ = (id) => document.getElementById(id);
  const FREE_MIN_ITEMS = CFG.freeShippingMinItems || 3;

  let activeCategory = "all";
  let activeSort = "default";
  let cart = loadCart();
  let qvProduct = null;
  let qvSelectedSize = null;
  let lastOrderText = "";

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatPrice(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " ₽";
  }

  function getCatLabel(id) {
    const c = CFG.categories.find((x) => x.id === id);
    return c ? c.label : id;
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(CFG.storageKeys.cart);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CFG.storageKeys.cart, JSON.stringify(cart));
    } catch (_) {}
    updateCartBadge();
  }

  function showToast(msg) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      t.hidden = true;
    }, 2400);
  }

  function updateCartBadge() {
    const badge = $("headerCartBadge");
    if (!badge) return;
    const totalQty = cart.reduce((acc, item) => acc + item.qty, 0);
    badge.textContent = String(totalQty);
    badge.hidden = totalQty === 0;
  }

  function addToCart(productId, size) {
    const product = CFG.products.find((p) => p.id === productId);
    if (!product) return;
    const chosenSize = size || product.sizes[0];
    const existing = cart.find((i) => i.id === product.id && i.size === chosenSize);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: product.price,
        colorName: product.colorName,
        image: product.image,
        size: chosenSize,
        qty: 1
      });
    }
    saveCart();
    renderCart();
    showToast(`Добавлено: ${product.name} (${chosenSize})`);
  }

  function renderCategoryTabs() {
    const box = $("categoryTabs");
    if (!box) return;
    box.innerHTML = CFG.categories
      .map(
        (c) => `
      <button
        type="button"
        role="tab"
        aria-selected="${activeCategory === c.id ? "true" : "false"}"
        class="filter-pill ${activeCategory === c.id ? "is-active" : ""}"
        data-cat="${esc(c.id)}"
      >${esc(c.label)}</button>
    `
      )
      .join("");

    box.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.getAttribute("data-cat") || "all";
        renderCategoryTabs();
        renderCatalog();
      });
    });
  }

  function renderCatalog() {
    const grid = $("catalogGrid");
    if (!grid) return;

    let list = CFG.products.filter((p) => activeCategory === "all" || p.category === activeCategory);
    if (activeSort === "price-asc") list = [...list].sort((a, b) => a.price - b.price);
    if (activeSort === "price-desc") list = [...list].sort((a, b) => b.price - a.price);

    grid.innerHTML = list
      .map(
        (p) => `
      <article class="product-card">
        <div class="product-media">
          <button type="button" class="product-media-btn" data-quickview="${esc(p.id)}" aria-label="Подробнее: ${esc(p.name)}">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" />
          </button>
          ${p.badge ? `<span class="product-badge">${esc(p.badge)}</span>` : ""}
          <div class="quick-size-bar">
            <span class="quick-size-label">В корзину</span>
            <div class="quick-size-btns">
              ${p.sizes
                .map(
                  (sz) => `<button type="button" class="quick-size-btn" data-quick-add="${esc(p.id)}" data-size="${esc(sz)}">${esc(sz)}</button>`
                )
                .join("")}
            </div>
          </div>
        </div>
        <div class="product-meta">
          <div>
            <button type="button" class="product-title-btn" data-quickview="${esc(p.id)}">${esc(p.name)}</button>
            <div class="product-sub">
              <span class="color-dot" style="background:${esc(p.colorHex)}"></span>
              <span>${esc(p.colorName)}</span>
            </div>
          </div>
          <span class="product-price tabular">${formatPrice(p.price)}</span>
        </div>
      </article>
    `
      )
      .join("");

    grid.querySelectorAll("[data-quickview]").forEach((el) => {
      el.addEventListener("click", () => openQuickView(el.getAttribute("data-quickview")));
    });

    grid.querySelectorAll("[data-quick-add]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        addToCart(btn.getAttribute("data-quick-add"), btn.getAttribute("data-size"));
      });
    });
  }

  function renderPillars() {
    const list = $("pillarsList");
    if (!list) return;
    list.innerHTML = CFG.pillars
      .map(
        (p) => `
      <div class="divide-row">
        <span class="divide-num tabular">${esc(p.num)}</span>
        <h3 class="divide-title">${esc(p.title)}</h3>
        <p class="divide-text">${esc(p.text)}</p>
      </div>
    `
      )
      .join("");
  }

  function openQuickView(productId) {
    const p = CFG.products.find((x) => x.id === productId);
    if (!p) return;
    qvProduct = p;
    qvSelectedSize = p.sizes[0];

    $("qvImg").src = p.image;
    $("qvImg").alt = p.name;
    $("qvCat").textContent = getCatLabel(p.category);
    $("qvTitle").textContent = p.name;
    $("qvPrice").textContent = formatPrice(p.price);
    $("qvColorDot").style.background = p.colorHex;
    $("qvColorName").textContent = p.colorName;
    $("qvDesc").textContent = p.desc;
    $("qvDetails").textContent = p.details;
    $("qvSizeError").textContent = "";

    const msg = encodeURIComponent(`Здравствуйте! Интересует «${p.name}» (${formatPrice(p.price)}). Подскажите наличие размера.`);
    $("qvTgDirect").href = `${CFG.brand.managerUrl}?text=${msg}`;

    renderQvSizes();
    $("quickViewOverlay").hidden = false;
  }

  function renderQvSizes() {
    if (!qvProduct) return;
    const box = $("qvSizes");
    box.innerHTML = qvProduct.sizes
      .map(
        (sz) => `<button type="button" class="qv-size-btn ${qvSelectedSize === sz ? "is-active" : ""}" data-qv-size="${esc(sz)}">${esc(sz)}</button>`
      )
      .join("");
    box.querySelectorAll("[data-qv-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        qvSelectedSize = btn.getAttribute("data-qv-size");
        $("qvSizeError").textContent = "";
        renderQvSizes();
      });
    });
  }

  function closeQuickView() {
    $("quickViewOverlay").hidden = true;
  }

  function openCart() {
    renderCart();
    $("cartOverlay").hidden = false;
    $("cartDrawer").hidden = false;
  }

  function closeCart() {
    $("cartOverlay").hidden = true;
    $("cartDrawer").hidden = true;
  }

  function renderCart() {
    const itemsBox = $("cartItemsList");
    const totalsBox = $("cartTotals");
    const form = $("checkoutForm");
    const receipt = $("orderReceipt");
    const shipBar = $("freeShipNote");

    if (!cart.length) {
      itemsBox.innerHTML = `<div class="cart-empty">Корзина пуста. Выберите понравившиеся вещи в каталоге.</div>`;
      totalsBox.hidden = true;
      form.hidden = true;
      shipBar.textContent = "При покупке 3-х вещей доставка по РФ (СДЭК / Почта России / Ozon) — БЕСПЛАТНО.";
      return;
    }

    receipt.hidden = true;
    totalsBox.hidden = false;
    form.hidden = false;

    const totalQty = cart.reduce((sum, i) => sum + i.qty, 0);
    const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
    const isFree = totalQty >= FREE_MIN_ITEMS;
    const left = Math.max(0, FREE_MIN_ITEMS - totalQty);

    shipBar.textContent = isFree
      ? "Поздравляем! В корзине 3+ вещи — доставка по РФ для вас БЕСПЛАТНО."
      : `Добавьте ещё ${left} ${left === 1 ? "вещь" : "вещи"} — и доставка по РФ будет БЕСПЛАТНОЙ.`;

    itemsBox.innerHTML = cart
      .map(
        (item, idx) => `
      <div class="cart-item">
        <img src="${esc(item.image)}" alt="${esc(item.name)}" class="cart-item-img" />
        <div>
          <div class="cart-item-top">
            <div>
              <div class="cart-item-name">${esc(item.name)}</div>
              <div class="cart-item-meta">Размер: ${esc(item.size)}</div>
            </div>
            <button type="button" class="remove-btn" data-remove="${idx}" aria-label="Удалить">✕</button>
          </div>
          <div class="cart-item-bottom">
            <div class="qty-box">
              <button type="button" class="qty-btn" data-qty="${idx}" data-delta="-1" aria-label="Уменьшить">−</button>
              <span class="tabular">${item.qty}</span>
              <button type="button" class="qty-btn" data-qty="${idx}" data-delta="1" aria-label="Увеличить">+</button>
            </div>
            <strong class="tabular">${formatPrice(item.price * item.qty)}</strong>
          </div>
        </div>
      </div>
    `
      )
      .join("");

    $("cartQtyTotal").textContent = `${totalQty} шт.`;
    $("cartShipping").textContent = isFree ? "БЕСПЛАТНО (от 3 вещей)" : "СДЭК / Почта / Ozon";
    $("cartGrandTotal").textContent = formatPrice(subtotal);

    itemsBox.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cart.splice(Number(btn.getAttribute("data-remove")), 1);
        saveCart();
        renderCart();
      });
    });

    itemsBox.querySelectorAll("[data-qty]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-qty"));
        const delta = Number(btn.getAttribute("data-delta"));
        if (!cart[idx]) return;
        cart[idx].qty += delta;
        if (cart[idx].qty <= 0) cart.splice(idx, 1);
        saveCart();
        renderCart();
      });
    });
  }

  function bindUI() {
    $("sortSelect").addEventListener("change", (e) => {
      activeSort = e.target.value;
      renderCatalog();
    });

    document.querySelectorAll("[data-quickview]").forEach((btn) => {
      if (btn.closest("#catalogGrid")) return;
      btn.addEventListener("click", () => openQuickView(btn.getAttribute("data-quickview")));
    });

    $("closeQvBtn").addEventListener("click", closeQuickView);
    $("quickViewOverlay").addEventListener("click", (e) => {
      if (e.target === $("quickViewOverlay")) closeQuickView();
    });
    $("qvAddBtn").addEventListener("click", () => {
      if (!qvProduct) return;
      addToCart(qvProduct.id, qvSelectedSize);
      closeQuickView();
      openCart();
    });

    $("headerCartBtn").addEventListener("click", openCart);
    $("closeCartBtn").addEventListener("click", closeCart);
    $("cartOverlay").addEventListener("click", closeCart);

    $("checkoutForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("orderName").value.trim();
      const phone = $("orderPhone").value.trim();
      const delivery = $("orderDelivery").value;
      const comment = $("orderComment").value.trim();
      const consent = $("orderConsent").checked;
      const err = $("checkoutError");

      if (!name || !phone) {
        err.textContent = "Укажите имя и контакт (телефон или Telegram).";
        return;
      }
      if (!consent) {
        err.textContent = "Подтвердите согласие на обработку данных.";
        return;
      }
      err.textContent = "";

      const orderId = "#" + String(Math.floor(1000 + Math.random() * 9000));
      const totalQty = cart.reduce((s, i) => s + i.qty, 0);
      const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
      const shippingLine = totalQty >= FREE_MIN_ITEMS ? `${delivery} (БЕСПЛАТНО от 3 вещей)` : delivery;

      lastOrderText = [
        `Заказ ${orderId} — Твой Гардероб`,
        `Имя: ${name}`,
        `Контакт: ${phone}`,
        `Доставка: ${shippingLine}`,
        comment ? `Комментарий: ${comment}` : "",
        `Состав: ${cart.map((i) => `${i.name} (${i.size}) × ${i.qty} — ${formatPrice(i.price * i.qty)}`).join("; ")}`,
        `Итого: ${formatPrice(subtotal)}`
      ]
        .filter(Boolean)
        .join("\n");

      cart = [];
      saveCart();
      $("cartItemsList").innerHTML = "";
      $("cartTotals").hidden = true;
      $("checkoutForm").hidden = true;
      $("checkoutForm").reset();
      $("receiptTitle").textContent = `Заказ ${orderId} готов`;
      $("receiptSummary").textContent = lastOrderText;
      $("receiptTgBtn").href = `${CFG.brand.managerUrl}?text=${encodeURIComponent(lastOrderText)}`;
      $("orderReceipt").hidden = false;
    });

    $("receiptCopyBtn").addEventListener("click", () => {
      if (lastOrderText && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lastOrderText).then(() => {
          showToast("Текст заказа скопирован для Max");
        }).catch(() => {});
      }
    });

    document.querySelectorAll("[data-copy-phone]").forEach((el) => {
      el.addEventListener("click", () => {
        const phone = el.getAttribute("data-copy-phone");
        if (phone && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(phone).then(() => {
            showToast(`Номер скопирован: ${phone}`);
          }).catch(() => {});
        }
      });
    });

    const mobileOverlay = $("mobileOverlay");
    $("mobileMenuBtn").addEventListener("click", () => {
      mobileOverlay.hidden = false;
    });
    $("mobileCloseBtn").addEventListener("click", () => {
      mobileOverlay.hidden = true;
    });
    mobileOverlay.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        mobileOverlay.hidden = true;
      });
    });

    const legalOverlay = $("legalOverlay");
    document.querySelectorAll("[data-legal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const isPrivacy = btn.getAttribute("data-legal") === "privacy";
        $("legalModalTitle").textContent = isPrivacy ? "Политика конфиденциальности" : "Условия заказа и доставки";
        $("legalModalBody").innerHTML = isPrivacy
          ? `<p>Интернет-магазин «Твой Гардероб» (Муром) использует указанные вами имя и контактные данные исключительно для согласования наличия размера и отправки заказа.</p><p>Связь с менеджером: Telegram @di_kuznetsovva, Max / телефон +7 (906) 612-96-80.</p>`
          : `<p>Доставка осуществляется по всей России службами СДЭК, Почта России и Ozon. При покупке 3-х и более вещей доставка бесплатная.</p><p>Наличие нужного оттенка и размера подтверждается менеджером @di_kuznetsovva перед отправкой.</p>`;
        legalOverlay.hidden = false;
      });
    });
    $("closeLegalBtn").addEventListener("click", () => {
      legalOverlay.hidden = true;
    });
    legalOverlay.addEventListener("click", (e) => {
      if (e.target === legalOverlay) legalOverlay.hidden = true;
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeQuickView();
        closeCart();
        legalOverlay.hidden = true;
        mobileOverlay.hidden = true;
      }
    });
  }

  renderCategoryTabs();
  renderCatalog();
  renderPillars();
  updateCartBadge();
  bindUI();
})();
