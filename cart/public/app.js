const state = {
  cart: null,
  products: [],
  keyword: ""
};

const money = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY"
});

const elements = {
  cartList: document.querySelector("#cartList"),
  recommendList: document.querySelector("#recommendList"),
  totalCount: document.querySelector("#totalCount"),
  selectedCount: document.querySelector("#selectedCount"),
  totalPrice: document.querySelector("#totalPrice"),
  discount: document.querySelector("#discount"),
  payable: document.querySelector("#payable"),
  barSelectedCount: document.querySelector("#barSelectedCount"),
  barPayable: document.querySelector("#barPayable"),
  selectAllTop: document.querySelector("#selectAllTop"),
  selectAllBottom: document.querySelector("#selectAllBottom"),
  checkoutBtn: document.querySelector("#checkoutBtn"),
  barCheckoutBtn: document.querySelector("#barCheckoutBtn"),
  deleteSelectedBtn: document.querySelector("#deleteSelectedBtn"),
  searchForm: document.querySelector("#searchForm"),
  searchInput: document.querySelector("#searchInput"),
  toast: document.querySelector("#toast")
};

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

async function loadData() {
  const [productData, cartData] = await Promise.all([
    request("/api/products"),
    request("/api/cart")
  ]);
  state.products = productData.products;
  state.cart = cartData;
  render();
}

function render() {
  renderCart();
  renderSummary();
  renderRecommendations();
}

function renderCart() {
  const items = getFilteredCartItems();

  if (items.length === 0) {
    elements.cartList.innerHTML = `<div class="empty">购物车里暂时没有匹配的商品，去推荐区加几件吧。</div>`;
    return;
  }

  elements.cartList.innerHTML = items
    .map(item => {
      const { product } = item;
      return `
        <article class="cart-item" data-id="${product.id}">
          <label class="check-row">
            <input class="item-check" type="checkbox" ${item.selected ? "checked" : ""} />
          </label>
          <div class="product-cell">
            <img src="${product.image}" alt="${product.title}" />
            <div>
              <h3 class="product-title">${product.title}</h3>
              <div class="meta">
                <span class="tag">${product.tag}</span>
                <span>${product.shop}</span>
                <span>${product.service}</span>
              </div>
            </div>
          </div>
          <div class="price">
            <div>${money.format(product.price)}</div>
            <div class="original-price">${money.format(product.originalPrice)}</div>
          </div>
          <div class="quantity">
            <button class="qty-minus" aria-label="减少数量">-</button>
            <input class="qty-input" value="${item.quantity}" inputmode="numeric" />
            <button class="qty-plus" aria-label="增加数量">+</button>
          </div>
          <div class="subtotal">${money.format(item.subtotal)}</div>
          <button class="action-btn delete-btn">删除</button>
        </article>
      `;
    })
    .join("");
}

function renderSummary() {
  const { items, summary } = state.cart;
  const allSelected = items.length > 0 && items.every(item => item.selected);

  elements.totalCount.textContent = summary.totalCount;
  elements.selectedCount.textContent = summary.selectedCount;
  elements.totalPrice.textContent = money.format(summary.total);
  elements.discount.textContent = `-${money.format(summary.discount)}`;
  elements.payable.textContent = money.format(summary.payable);
  elements.barSelectedCount.textContent = summary.selectedCount;
  elements.barPayable.textContent = money.format(summary.payable);

  elements.selectAllTop.checked = allSelected;
  elements.selectAllBottom.checked = allSelected;
  elements.checkoutBtn.disabled = summary.selectedCount === 0;
  elements.barCheckoutBtn.disabled = summary.selectedCount === 0;
}

function renderRecommendations() {
  const cartIds = new Set(state.cart.items.map(item => item.productId));
  const products = state.products.filter(product => {
    const matchesKeyword = !state.keyword || `${product.title}${product.shop}`.includes(state.keyword);
    return matchesKeyword && !cartIds.has(product.id);
  });

  elements.recommendList.innerHTML = products
    .map(product => `
      <article class="recommend-card">
        <img src="${product.image}" alt="${product.title}" />
        <h3>${product.title}</h3>
        <div class="recommend-card__bottom">
          <strong>${money.format(product.price)}</strong>
          <button class="add-btn" data-id="${product.id}">加购</button>
        </div>
      </article>
    `)
    .join("") || `<div class="empty">没有更多推荐商品。</div>`;
}

function getFilteredCartItems() {
  if (!state.keyword) return state.cart.items;
  return state.cart.items.filter(item => {
    const product = item.product;
    return `${product.title}${product.shop}${product.service}`.includes(state.keyword);
  });
}

async function updateCartItem(productId, patch) {
  state.cart = await request(`/api/cart/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch)
  });
  render();
}

function getItemFromEvent(event) {
  const itemNode = event.target.closest(".cart-item");
  if (!itemNode) return null;
  const id = itemNode.dataset.id;
  return state.cart.items.find(item => item.productId === id);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 1800);
}

elements.cartList.addEventListener("click", async event => {
  const item = getItemFromEvent(event);
  if (!item) return;

  if (event.target.matches(".qty-minus")) {
    await updateCartItem(item.productId, { quantity: item.quantity - 1 });
  }

  if (event.target.matches(".qty-plus")) {
    await updateCartItem(item.productId, { quantity: item.quantity + 1 });
  }

  if (event.target.matches(".delete-btn")) {
    state.cart = await request(`/api/cart/${encodeURIComponent(item.productId)}`, { method: "DELETE" });
    render();
    showToast("已删除商品");
  }
});

elements.cartList.addEventListener("change", async event => {
  const item = getItemFromEvent(event);
  if (!item) return;

  if (event.target.matches(".item-check")) {
    await updateCartItem(item.productId, { selected: event.target.checked });
  }

  if (event.target.matches(".qty-input")) {
    await updateCartItem(item.productId, { quantity: event.target.value });
  }
});

elements.recommendList.addEventListener("click", async event => {
  if (!event.target.matches(".add-btn")) return;
  state.cart = await request("/api/cart", {
    method: "POST",
    body: JSON.stringify({ productId: event.target.dataset.id, quantity: 1 })
  });
  render();
  showToast("已加入购物车");
});

[elements.selectAllTop, elements.selectAllBottom].forEach(input => {
  input.addEventListener("change", async event => {
    state.cart = await request("/api/cart", {
      method: "PATCH",
      body: JSON.stringify({ selected: event.target.checked })
    });
    render();
  });
});

async function checkout() {
  try {
    const result = await request("/api/checkout", { method: "POST" });
    state.cart = result.cart;
    render();
    showToast(`${result.message}，实付 ${money.format(result.paid)}`);
  } catch (error) {
    showToast(error.message);
  }
}

elements.checkoutBtn.addEventListener("click", checkout);
elements.barCheckoutBtn.addEventListener("click", checkout);

elements.deleteSelectedBtn.addEventListener("click", async () => {
  const selected = state.cart.items.filter(item => item.selected);
  await Promise.all(
    selected.map(item => request(`/api/cart/${encodeURIComponent(item.productId)}`, { method: "DELETE" }))
  );
  state.cart = await request("/api/cart");
  render();
  showToast("已删除选中商品");
});

elements.searchForm.addEventListener("submit", event => {
  event.preventDefault();
  state.keyword = elements.searchInput.value.trim();
  render();
});

loadData().catch(error => {
  showToast(error.message);
});
