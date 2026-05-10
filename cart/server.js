const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");

const products = [
  {
    id: "p1001",
    title: "Redmi Turbo 旗舰性能手机 12GB+256GB",
    shop: "自营数码旗舰店",
    price: 1899,
    originalPrice: 2299,
    stock: 26,
    tag: "秒杀",
    service: "京配达 | 7天无理由",
    image: "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=360&q=80"
  },
  {
    id: "p1002",
    title: "机械革命 14英寸轻薄本 R7/16G/1TB",
    shop: "电脑办公自营店",
    price: 4699,
    originalPrice: 5299,
    stock: 12,
    tag: "满减",
    service: "以旧换新 | 极速退款",
    image: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=360&q=80"
  },
  {
    id: "p1003",
    title: "无线蓝牙降噪耳机 旗舰音质 长续航",
    shop: "影音生活馆",
    price: 399,
    originalPrice: 599,
    stock: 58,
    tag: "热卖",
    service: "一年质保 | 次日达",
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=360&q=80"
  },
  {
    id: "p1004",
    title: "智能扫地机器人 自动集尘拖洗一体",
    shop: "智能家居自营店",
    price: 2599,
    originalPrice: 3299,
    stock: 18,
    tag: "新品",
    service: "送装一体 | 全国联保",
    image: "https://images.unsplash.com/photo-1589894404892-7310b92ea7d2?auto=format&fit=crop&w=360&q=80"
  },
  {
    id: "p1005",
    title: "人体工学电脑椅 久坐舒适 可躺午休",
    shop: "品质家具馆",
    price: 899,
    originalPrice: 1299,
    stock: 33,
    tag: "券后价",
    service: "大件包邮 | 30天价保",
    image: "https://images.unsplash.com/photo-1580480055273-228ff5388ef8?auto=format&fit=crop&w=360&q=80"
  },
  {
    id: "p1006",
    title: "4K 高清显示器 27英寸 IPS 低蓝光",
    shop: "电脑办公自营店",
    price: 1299,
    originalPrice: 1699,
    stock: 20,
    tag: "自营",
    service: "180天只换不修",
    image: "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=360&q=80"
  }
];

let cart = [
  { productId: "p1001", quantity: 1, selected: true },
  { productId: "p1002", quantity: 1, selected: true },
  { productId: "p1003", quantity: 2, selected: false }
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large"));
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function getCartDetails() {
  const items = cart
    .map(item => {
      const product = products.find(current => current.id === item.productId);
      if (!product) return null;
      const quantity = Math.min(Math.max(Number(item.quantity) || 1, 1), product.stock);
      return {
        ...item,
        quantity,
        product,
        subtotal: quantity * product.price
      };
    })
    .filter(Boolean);

  const selectedItems = items.filter(item => item.selected);
  const selectedCount = selectedItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = selectedItems.reduce((sum, item) => sum + item.subtotal, 0);
  const discount = total >= 5000 ? 260 : total >= 2500 ? 120 : total >= 1000 ? 50 : 0;

  return {
    items,
    summary: {
      totalCount,
      selectedCount,
      total,
      discount,
      payable: Math.max(total - discount, 0)
    }
  };
}

function upsertCartItem(productId, quantity = 1) {
  const product = products.find(item => item.id === productId);
  if (!product) return false;
  const nextQuantity = Math.min(Math.max(Number(quantity) || 1, 1), product.stock);
  const item = cart.find(current => current.productId === productId);
  if (item) {
    item.quantity = Math.min(item.quantity + nextQuantity, product.stock);
    item.selected = true;
  } else {
    cart.push({ productId, quantity: nextQuantity, selected: true });
  }
  return true;
}

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/api/products") {
    sendJson(res, 200, { products });
    return;
  }

  if (req.method === "GET" && pathname === "/api/cart") {
    sendJson(res, 200, getCartDetails());
    return;
  }

  if (req.method === "POST" && pathname === "/api/cart") {
    const body = await readBody(req);
    if (!upsertCartItem(body.productId, body.quantity)) {
      sendJson(res, 404, { message: "商品不存在" });
      return;
    }
    sendJson(res, 201, getCartDetails());
    return;
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/cart/")) {
    const productId = decodeURIComponent(pathname.split("/").pop());
    const body = await readBody(req);
    const item = cart.find(current => current.productId === productId);
    const product = products.find(current => current.id === productId);

    if (!item || !product) {
      sendJson(res, 404, { message: "购物车中没有该商品" });
      return;
    }

    if (body.quantity !== undefined) {
      item.quantity = Math.min(Math.max(Number(body.quantity) || 1, 1), product.stock);
    }
    if (body.selected !== undefined) {
      item.selected = Boolean(body.selected);
    }

    sendJson(res, 200, getCartDetails());
    return;
  }

  if (req.method === "PATCH" && pathname === "/api/cart") {
    const body = await readBody(req);
    if (body.selected !== undefined) {
      cart = cart.map(item => ({ ...item, selected: Boolean(body.selected) }));
    }
    sendJson(res, 200, getCartDetails());
    return;
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/cart/")) {
    const productId = decodeURIComponent(pathname.split("/").pop());
    cart = cart.filter(item => item.productId !== productId);
    sendJson(res, 200, getCartDetails());
    return;
  }

  if (req.method === "POST" && pathname === "/api/checkout") {
    const currentCart = getCartDetails();
    if (currentCart.summary.selectedCount === 0) {
      sendJson(res, 400, { message: "请先选择要结算的商品" });
      return;
    }
    cart = cart.filter(item => !item.selected);
    sendJson(res, 200, {
      message: "下单成功，订单正在火速打包",
      orderNo: `JD${Date.now()}`,
      paid: currentCart.summary.payable,
      cart: getCartDetails()
    });
    return;
  }

  sendJson(res, 404, { message: "接口不存在" });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { message: "Forbidden" });
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallbackData) => {
        if (fallbackError) {
          sendJson(res, 404, { message: "页面不存在" });
          return;
        }
        res.writeHead(200, { "Content-Type": mimeTypes[".html"] });
        res.end(fallbackData);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (requestUrl.pathname.startsWith("/api/")) {
      await handleApi(req, res, requestUrl.pathname);
      return;
    }
    serveStatic(req, res, requestUrl.pathname);
  } catch (error) {
    sendJson(res, 500, { message: error.message || "服务器开小差了" });
  }
});

server.listen(PORT, () => {
  console.log(`JD-style cart app is running at http://localhost:${PORT}`);
});
