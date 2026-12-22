/* ==========================================================================
   ТВОЙ ГАРДЕРОБ (Муром) — Owner Admin Panel (Add / Edit / Delete Products & Photos)
   ========================================================================== */

(function () {
  const CFG = typeof GARDEROB_CONFIG !== "undefined" ? GARDEROB_CONFIG : window.GARDEROB_CONFIG;
  if (!CFG) return;

  const $ = (id) => document.getElementById(id);
  const AUTH_KEY = "tvoy_garderob_admin_auth_v1";
  const PIN = (CFG.owner && CFG.owner.pin) || "1234";

  let serverAvailable = false;
  let products = [];
  let orders = [];
  let editingIndex = -1; // -1 = creating new product
  let currentImageValue = "./assets/images/item-shuba-mink.jpg";

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatPrice(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " ₽";
  }

  function getCatLabel(id) {
    const c = CFG.categories.find((x) => x.id === id);
    return c ? c.label : id;
  }

  function showToast(msg) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      t.hidden = true;
    }, 2600);
  }

  async function checkServer() {
    try {
      const r = await fetch("./api.php?action=ping", { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        if (d && d.ok && d.server) {
          serverAvailable = true;
          $("serverDot").classList.remove("is-local");
          $("serverStatusText").textContent = "Сервер api.php подключён — изменения видят все покупатели";
          return;
        }
      }
    } catch (_) {}
    serverAvailable = false;
    $("serverDot").classList.add("is-local");
    $("serverStatusText").textContent = "Локальный режим (изменения сохраняются в этом браузере)";
  }

  async function loadAll() {
    await checkServer();

    // Load catalog
    let loadedCatalog = null;
    if (serverAvailable) {
      try {
        const r = await fetch("./api.php?action=get_catalog", { cache: "no-store" });
        if (r.ok) {
          const d = await r.json();
          if (d && Array.isArray(d.products)) loadedCatalog = d.products;
        }
      } catch (_) {}
    }
    if (!loadedCatalog) {
      try {
        const raw = localStorage.getItem(CFG.storageKeys.catalog);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) loadedCatalog = parsed;
        }
      } catch (_) {}
    }
    products = loadedCatalog || JSON.parse(JSON.stringify(CFG.products));

    // Load orders
    let loadedOrders = null;
    if (serverAvailable) {
      try {
        const r = await fetch("./api.php?action=get_orders", {
          headers: { "X-Manager-Pin": PIN },
          cache: "no-store"
        });
        if (r.ok) {
          const d = await r.json();
          if (d && Array.isArray(d.orders)) loadedOrders = d.orders;
        }
      } catch (_) {}
    }
    if (!loadedOrders) {
      try {
        loadedOrders = JSON.parse(localStorage.getItem(CFG.storageKeys.orders) || "[]");
      } catch (_) {
        loadedOrders = [];
      }
    }
    orders = Array.isArray(loadedOrders) ? loadedOrders : [];

    renderProducts();
    renderOrders();
  }

  async function persistCatalog(toastMsg) {
    try {
      localStorage.setItem(CFG.storageKeys.catalog, JSON.stringify(products));
    } catch (e) {
      showToast("Память браузера заполнена — используйте фото поменьше или PHP-хостинг");
    }

    if (serverAvailable) {
      try {
        const res = await fetch("./api.php?action=save_catalog", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Manager-Pin": PIN
          },
          body: JSON.stringify({ products })
        });
        if (!res.ok) throw new Error("save failed");
      } catch (_) {
        showToast("Сохранено локально (ошибка записи на сервер)");
        return;
      }
    }
    if (toastMsg) showToast(toastMsg);
  }

  async function persistOrders() {
    try {
      localStorage.setItem(CFG.storageKeys.orders, JSON.stringify(orders));
    } catch (_) {}
    if (serverAvailable) {
      try {
        await fetch("./api.php?action=update_orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Manager-Pin": PIN
          },
          body: JSON.stringify({ orders })
        });
      } catch (_) {}
    }
  }

  /* Image compression (<canvas> max 900px) + optional server upload */
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Файл не является изображением"));
        img.onload = () => {
          const maxSide = 900;
          let w = img.width;
          let h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w >= h) {
              h = Math.round((h * maxSide) / w);
              w = maxSide;
            } else {
              w = Math.round((w * maxSide) / h);
              h = maxSide;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFileSelect(file) {
    if (!file) return;
    $("edUploadStatus").textContent = "Обработка фото...";
    try {
      const dataUrl = await compressImage(file);
      if (serverAvailable) {
        $("edUploadStatus").textContent = "Загрузка на сервер...";
        const res = await fetch("./api.php?action=upload_image", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Manager-Pin": PIN
          },
          body: JSON.stringify({ dataUrl })
        });
        if (res.ok) {
          const d = await res.json();
          if (d && d.ok && d.url) {
            currentImageValue = d.url;
            $("edPreview").src = d.url;
            $("edImageUrl").value = d.url;
            $("edUploadStatus").textContent = "Фото загружено на сервер";
            return;
          }
        }
      }
      currentImageValue = dataUrl;
      $("edPreview").src = dataUrl;
      $("edImageUrl").value = "(загружено с устройства)";
      $("edUploadStatus").textContent = "Фото подготовлено и сжато";
    } catch (err) {
      $("edUploadStatus").textContent = err.message || "Ошибка загрузки фото";
    }
  }

  /* Render Products List */
  function renderProducts() {
    $("catalogCount").textContent = String(products.length);
    const box = $("productsList");
    const q = ($("searchInput").value || "").trim().toLowerCase();
    const cat = $("catFilter").value || "all";

    const rows = products
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => {
        if (cat !== "all" && p.category !== cat) return false;
        if (q && !String(p.name || "").toLowerCase().includes(q)) return false;
        return true;
      });

    if (!rows.length) {
      box.innerHTML = `<div class="card"><div class="muted">Товары не найдены. Нажмите «+ Добавить товар», чтобы создать позицию.</div></div>`;
      return;
    }

    box.innerHTML = rows
      .map(({ p, idx }) => {
        const isHidden = p.available === false;
        const sizes = Array.isArray(p.sizes) ? p.sizes.join(", ") : "";
        return `
      <div class="prod-row ${isHidden ? "is-hidden" : ""}">
        <img src="${esc(p.image)}" alt="${esc(p.name)}" class="prod-thumb" />
        <div>
          <div class="prod-title-line">
            <span class="prod-name">${esc(p.name)}</span>
            <span class="pill-tag">${esc(getCatLabel(p.category))}</span>
            ${p.badge ? `<span class="pill-tag">${esc(p.badge)}</span>` : ""}
            ${isHidden ? `<span class="pill-tag is-paused">Скрыт с витрины</span>` : ""}
          </div>
          <div class="prod-meta">
            <span class="prod-price tabular">${formatPrice(p.price)}</span>
            ${sizes ? `<span>Размеры: ${esc(sizes)}</span>` : ""}
            ${p.colorName ? `<span>Оттенки: ${esc(p.colorName)}</span>` : ""}
          </div>
          ${p.desc ? `<div class="prod-desc-preview">${esc(p.desc)}</div>` : ""}
        </div>
        <div class="prod-actions">
          <button type="button" class="btn btn-sm" data-edit="${idx}">Редактировать</button>
          <button type="button" class="btn btn-ghost btn-sm" data-move="${idx}" data-dir="-1" title="Поднять выше" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-move="${idx}" data-dir="1" title="Опустить ниже" ${idx === products.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="btn btn-ghost btn-sm" data-toggle="${idx}">${isHidden ? "Показать" : "Скрыть"}</button>
          <button type="button" class="btn btn-danger btn-sm" data-del="${idx}">Удалить</button>
        </div>
      </div>
    `;
      })
      .join("");

    box.querySelectorAll("[data-edit]").forEach((b) => {
      b.addEventListener("click", () => openEditor(Number(b.getAttribute("data-edit"))));
    });

    box.querySelectorAll("[data-move]").forEach((b) => {
      b.addEventListener("click", async () => {
        const idx = Number(b.getAttribute("data-move"));
        const dir = Number(b.getAttribute("data-dir"));
        const target = idx + dir;
        if (target < 0 || target >= products.length) return;
        const [item] = products.splice(idx, 1);
        products.splice(target, 0, item);
        renderProducts();
        await persistCatalog("Порядок обновлён");
      });
    });

    box.querySelectorAll("[data-toggle]").forEach((b) => {
      b.addEventListener("click", async () => {
        const idx = Number(b.getAttribute("data-toggle"));
        products[idx].available = products[idx].available === false ? true : false;
        renderProducts();
        await persistCatalog(products[idx].available ? "Товар снова на витрине" : "Товар скрыт с витрины");
      });
    });

    box.querySelectorAll("[data-del]").forEach((b) => {
      b.addEventListener("click", async () => {
        const idx = Number(b.getAttribute("data-del"));
        const item = products[idx];
        if (!confirm(`Удалить «${item.name}» из каталога?`)) return;
        products.splice(idx, 1);
        renderProducts();
        await persistCatalog("Товар удалён");
      });
    });
  }

  /* Open Add / Edit Modal */
  function openEditor(index) {
    editingIndex = index;
    $("edError").textContent = "";
    $("edUploadStatus").textContent = "";
    $("edFile").value = "";

    if (index === -1) {
      $("editorHeading").textContent = "Новый товар";
      currentImageValue = "./assets/images/item-shuba-mink.jpg";
      $("edPreview").src = currentImageValue;
      $("edImageUrl").value = currentImageValue;
      $("edName").value = "";
      $("edCategory").value = "outerwear";
      $("edPrice").value = "";
      $("edBadge").value = "";
      $("edSizes").value = "42, 44, 46, 48";
      $("edColorHex").value = "#3E2920";
      $("edColorName").value = "";
      $("edDesc").value = "";
      $("edDetails").value = "";
      $("edAvailable").checked = true;
    } else {
      const p = products[index];
      $("editorHeading").textContent = "Редактировать товар";
      currentImageValue = p.image || "./assets/images/item-shuba-mink.jpg";
      $("edPreview").src = currentImageValue;
      $("edImageUrl").value = currentImageValue.startsWith("data:") ? "(загружено с устройства)" : currentImageValue;
      $("edName").value = p.name || "";
      $("edCategory").value = p.category || "outerwear";
      $("edPrice").value = p.price != null ? p.price : "";
      $("edBadge").value = p.badge || "";
      $("edSizes").value = Array.isArray(p.sizes) ? p.sizes.join(", ") : "";
      $("edColorHex").value = p.colorHex || "#3E2920";
      $("edColorName").value = p.colorName || "";
      $("edDesc").value = p.desc || "";
      $("edDetails").value = p.details || "";
      $("edAvailable").checked = p.available !== false;
    }

    $("editorOverlay").hidden = false;
  }

  function closeEditor() {
    $("editorOverlay").hidden = true;
  }

  /* Render Orders */
  function renderOrders() {
    $("ordersCount").textContent = String(orders.length);
    const box = $("ordersList");
    if (!orders.length) {
      box.innerHTML = `<div class="card"><div class="muted">Заказов пока нет. Как только покупатель оформит корзину на сайте, заказ появится здесь.</div></div>`;
      return;
    }
    box.innerHTML = orders
      .map(
        (o, idx) => `
      <div class="card">
        <div class="card-head">
          <div>
            <strong>${esc(o.id || "Заказ")}</strong> · ${esc(o.name)} · <span class="tabular">${esc(o.phone)}</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <select data-order-status="${idx}" style="width:auto;padding:7px 10px;">
              <option value="new" ${o.status === "new" ? "selected" : ""}>Новый</option>
              <option value="work" ${o.status === "work" ? "selected" : ""}>В работе</option>
              <option value="sent" ${o.status === "sent" ? "selected" : ""}>Отправлен</option>
            </select>
            <button type="button" class="btn btn-danger btn-sm" data-del-order="${idx}">Удалить</button>
          </div>
        </div>
        ${o.delivery ? `<div>Доставка: <strong>${esc(o.delivery)}</strong></div>` : ""}
        ${o.items && o.items.length ? `<div style="margin-top:4px;">Товары: ${o.items.map((i) => `${esc(i.name)} (${esc(i.size)}) × ${i.qty}`).join(", ")}</div>` : ""}
        ${o.total ? `<div class="tabular" style="margin-top:4px;font-weight:600;">Итого: ${formatPrice(o.total)}</div>` : ""}
        ${o.comment ? `<div class="muted" style="margin-top:4px;">Комментарий: ${esc(o.comment)}</div>` : ""}
      </div>
    `
      )
      .join("");

    box.querySelectorAll("[data-order-status]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        orders[Number(sel.getAttribute("data-order-status"))].status = sel.value;
        await persistOrders();
        showToast("Статус заказа обновлён");
      });
    });

    box.querySelectorAll("[data-del-order]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        orders.splice(Number(btn.getAttribute("data-del-order")), 1);
        renderOrders();
        await persistOrders();
        showToast("Заказ удалён");
      });
    });
  }

  /* Export ready config.js for static hosting (GitHub Pages) */
  function exportConfigJs() {
    const exported = Object.assign({}, CFG, { products });
    const content = `/* ==========================================================================
   ТВОЙ ГАРДЕРОБ | ЖЕНСТВЕННАЯ БАЗА — Муром (обновлённый config.js)
   ========================================================================== */

const GARDEROB_CONFIG = ${JSON.stringify(exported, null, 2)};
`;
    const blob = new Blob([content], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "config.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Файл config.js скачан — замените им старый файл в проекте");
  }

  function unlock() {
    $("pinScreen").hidden = true;
    $("adminApp").hidden = false;
    loadAll();
  }

  function bindUI() {
    $("pinForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if ($("pinInput").value.trim() === PIN) {
        sessionStorage.setItem(AUTH_KEY, "1");
        $("pinErr").hidden = true;
        unlock();
      } else {
        $("pinErr").hidden = false;
      }
    });

    $("logoutBtn").addEventListener("click", () => {
      sessionStorage.removeItem(AUTH_KEY);
      location.reload();
    });

    document.querySelectorAll(".tab").forEach((t) => {
      t.addEventListener("click", () => {
        const name = t.getAttribute("data-tab");
        document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("is-active", x === t));
        document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("is-active", p.id === `tab-${name}`));
      });
    });

    $("searchInput").addEventListener("input", renderProducts);
    $("catFilter").addEventListener("change", renderProducts);
    $("addProductBtn").addEventListener("click", () => openEditor(-1));
    $("closeEditorBtn").addEventListener("click", closeEditor);
    $("cancelEditorBtn").addEventListener("click", closeEditor);
    $("editorOverlay").addEventListener("click", (e) => {
      if (e.target === $("editorOverlay")) closeEditor();
    });

    $("edFile").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) handleFileSelect(f);
    });

    $("edImageUrl").addEventListener("input", () => {
      const val = $("edImageUrl").value.trim();
      if (val && val !== "(загружено с устройства)") {
        currentImageValue = val;
        $("edPreview").src = val;
      }
    });

    $("productForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = $("edName").value.trim();
      const price = Number($("edPrice").value);
      if (!name) {
        $("edError").textContent = "Введите название товара.";
        return;
      }
      if (isNaN(price) || price <= 0) {
        $("edError").textContent = "Укажите корректную цену в рублях.";
        return;
      }

      const sizesRaw = $("edSizes").value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const item = {
        id: editingIndex >= 0 ? products[editingIndex].id : "item-" + Date.now(),
        name,
        category: $("edCategory").value,
        price,
        badge: $("edBadge").value.trim(),
        colorName: $("edColorName").value.trim(),
        colorHex: $("edColorHex").value || "#3E2920",
        sizes: sizesRaw.length ? sizesRaw : ["Уточнить размер"],
        image: currentImageValue || "./assets/images/item-shuba-mink.jpg",
        desc: $("edDesc").value.trim(),
        details: $("edDetails").value.trim(),
        available: $("edAvailable").checked
      };

      if (editingIndex >= 0) {
        products[editingIndex] = item;
        await persistCatalog("Изменения сохранены");
      } else {
        products.unshift(item);
        await persistCatalog("Новый товар добавлен в каталог");
      }

      closeEditor();
      renderProducts();
    });

    $("resetCatalogBtn").addEventListener("click", async () => {
      if (!confirm("Вернуть исходный каталог из config.js? Текущие правки будут заменены.")) return;
      products = JSON.parse(JSON.stringify(CFG.products));
      renderProducts();
      await persistCatalog("Каталог сброшен к исходному");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeEditor();
    });
  }

  bindUI();
  if (sessionStorage.getItem(AUTH_KEY) === "1") {
    unlock();
  }
})();
