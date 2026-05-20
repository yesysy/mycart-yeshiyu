import json
import hashlib
import mimetypes
import os
import re
import secrets
import sqlite3
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
PIC_DIR = ROOT / "pic"
DATABASE_PATH = ROOT / "data.sqlite"
PORT = int(os.environ.get("PORT", "3000"))
MYSQL_HOST = os.environ.get("MYSQL_HOST", "127.0.0.1")
MYSQL_PORT = int(os.environ.get("MYSQL_PORT", "3306"))
MYSQL_USER = os.environ.get("MYSQL_USER", "root")
MYSQL_PASSWORD = os.environ.get("MYSQL_PASSWORD", "123456")
MYSQL_DATABASE = os.environ.get("MYSQL_DATABASE", "cart_login")


def get_db_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def get_mysql_driver():
    try:
        import pymysql
    except ImportError as exc:
        raise RuntimeError(
            f"当前 Python 缺少 PyMySQL：{sys.executable}。"
            "请用这个 Python 运行：python -m pip install -r requirements.txt"
        ) from exc
    return pymysql


def get_mysql_connection(use_database=True):
    pymysql = get_mysql_driver()
    config = {
        "host": MYSQL_HOST,
        "port": MYSQL_PORT,
        "user": MYSQL_USER,
        "password": MYSQL_PASSWORD,
        "charset": "utf8mb4",
        "cursorclass": pymysql.cursors.DictCursor,
    }
    if use_database:
        config["database"] = MYSQL_DATABASE
    return pymysql.connect(**config)


def quote_mysql_identifier(value):
    if not re.fullmatch(r"[A-Za-z0-9_]+", value):
        raise RuntimeError("MYSQL_DATABASE 只能包含字母、数字和下划线")
    return f"`{value}`"


def init_mysql_database():
    database = quote_mysql_identifier(MYSQL_DATABASE)
    with get_mysql_connection(use_database=False) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS {database} "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        connection.commit()

    with get_mysql_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS login_accounts (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    account VARCHAR(191) NOT NULL UNIQUE,
                    password_hash CHAR(64) NOT NULL,
                    password_salt CHAR(32) NOT NULL,
                    login_count INT UNSIGNED NOT NULL DEFAULT 1,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    last_login_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                        ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
        connection.commit()


def hash_password(password, salt=None):
    password_salt = salt or secrets.token_hex(16)
    password_hash = hashlib.sha256(f"{password_salt}:{password}".encode("utf-8")).hexdigest()
    return password_hash, password_salt


def save_login_account(account, password):
    account = (account or "").strip()
    password = password or ""
    if not account or not password:
        raise ValueError("账号和密码不能为空")
    if len(account) > 191:
        raise ValueError("账号不能超过 191 个字符")

    init_mysql_database()
    password_hash, password_salt = hash_password(password)
    with get_mysql_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO login_accounts (account, password_hash, password_salt)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    password_hash = VALUES(password_hash),
                    password_salt = VALUES(password_salt),
                    login_count = login_count + 1,
                    last_login_at = CURRENT_TIMESTAMP
                """,
                (account, password_hash, password_salt),
            )
        connection.commit()
    return account


# 初始化数据库：自动建表
def init_database():
    with get_db_connection() as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        # 商品表
        connection.execute('''
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            shop TEXT,
            price INTEGER NOT NULL,
            originalPrice INTEGER,
            stock INTEGER,
            tag TEXT,
            service TEXT,
            image TEXT
        )
        ''')
        # 购物车表
        connection.execute('''
        CREATE TABLE IF NOT EXISTS cart_items (
            product_id TEXT PRIMARY KEY,
            quantity INTEGER NOT NULL,
            selected INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
        )
        ''')
        connection.commit()


# ========== 数据库工具函数 ==========
# 获取所有商品
def get_all_products():
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM products").fetchall()
    conn.close()
    return [dict(row) for row in rows]


# 根据id查单个商品
def product_by_id(product_id):
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


# 获取购物车全部数据
def get_cart_list():
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM cart_items").fetchall()
    conn.close()
    cart_list = []
    for r in rows:
        cart_list.append({
            "productId": r["product_id"],
            "quantity": r["quantity"],
            "selected": bool(r["selected"])
        })
    return cart_list


# 限制数量在1~库存之间
def clamp_quantity(value, stock):
    try:
        quantity = int(value)
    except (TypeError, ValueError):
        quantity = 1
    return min(max(quantity, 1), stock)


# 购物车详情汇总（从数据库读取组装）
def cart_details():
    products = get_all_products()
    cart = get_cart_list()
    product_map = {p["id"]: p for p in products}

    items = []
    for item in cart:
        pid = item["productId"]
        if pid not in product_map:
            continue
        product = product_map[pid]
        quantity = clamp_quantity(item["quantity"], product["stock"])
        items.append({
            **item,
            "quantity": quantity,
            "product": product,
            "subtotal": quantity * product["price"],
        })

    selected_items = [item for item in items if item.get("selected")]
    total_count = sum(item["quantity"] for item in items)
    selected_count = sum(item["quantity"] for item in selected_items)
    total = sum(item["subtotal"] for item in selected_items)
    discount = 260 if total >= 5000 else 120 if total >= 2500 else 50 if total >= 1000 else 0

    return {
        "items": items,
        "summary": {
            "totalCount": total_count,
            "selectedCount": selected_count,
            "total": total,
            "discount": discount,
            "payable": max(total - discount, 0),
        },
    }


class CartHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        pathname = urlparse(self.path).path
        # 商品接口：从数据库读
        if pathname == "/api/products":
            self.send_json(200, {"products": get_all_products()})
            return
        # 购物车接口：从数据库读
        if pathname == "/api/cart":
            self.send_json(200, cart_details())
            return
        # 数据库状态接口
        if pathname == "/api/database":
            with get_db_connection() as connection:
                tables = connection.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
                ).fetchall()
            self.send_json(
                200,
                {
                    "connected": True,
                    "database": str(DATABASE_PATH.name),
                    "tables": [table["name"] for table in tables],
                },
            )
            return
        if pathname == "/api/mysql":
            try:
                init_mysql_database()
                self.send_json(
                    200,
                    {
                        "connected": True,
                        "host": MYSQL_HOST,
                        "port": MYSQL_PORT,
                        "database": MYSQL_DATABASE,
                        "table": "login_accounts",
                    },
                )
            except Exception as exc:
                self.send_json(500, {"connected": False, "message": str(exc)})
            return
        if pathname.startswith("/pic/"):
            self.serve_pic(pathname)
            return
        self.serve_public(pathname)

    # 添加商品到购物车
    def do_POST(self):
        pathname = urlparse(self.path).path
        if pathname == "/api/login":
            body = self.read_json()
            try:
                account = save_login_account(body.get("account"), body.get("password"))
            except ValueError as exc:
                self.send_json(400, {"message": str(exc)})
                return
            except Exception as exc:
                self.send_json(500, {"message": f"MySQL 写入失败：{exc}"})
                return

            self.send_json(200, {"message": "登录成功，账号已保存到 MySQL", "account": account})
            return

        if pathname == "/api/cart":
            body = self.read_json()
            product_id = body.get("productId")
            product = product_by_id(product_id)
            if not product:
                self.send_json(404, {"message": "商品不存在"})
                return
            quantity = clamp_quantity(body.get("quantity", 1), product["stock"])

            # 写入数据库：有则更新，无则插入
            conn = get_db_connection()
            conn.execute('''
            INSERT OR REPLACE INTO cart_items (product_id, quantity, selected)
            VALUES (?, ?, 1)
            ''', (product_id, quantity))
            conn.commit()
            conn.close()

            self.send_json(201, cart_details())
            return

        # 结算下单
        if pathname == "/api/checkout":
            details = cart_details()
            if details["summary"]["selectedCount"] == 0:
                self.send_json(400, {"message": "请先选择要结算的商品"})
                return
            # 删除数据库中选中的商品
            conn = get_db_connection()
            conn.execute("DELETE FROM cart_items WHERE selected = 1")
            conn.commit()
            conn.close()

            self.send_json(
                200,
                {
                    "message": "下单成功，订单正在火速打包",
                    "orderNo": f"JD{int(time.time() * 1000)}",
                    "paid": details["summary"]["payable"],
                    "cart": cart_details(),
                },
            )
            return

        self.send_json(404, {"message": "接口不存在"})

    # 修改购物车：全选/单选/改数量
    def do_PATCH(self):
        pathname = urlparse(self.path).path
        body = self.read_json()

        # 全选/取消全选
        if pathname == "/api/cart":
            if "selected" in body:
                val = 1 if body["selected"] else 0
                conn = get_db_connection()
                conn.execute("UPDATE cart_items SET selected = ?", (val,))
                conn.commit()
                conn.close()
            self.send_json(200, cart_details())
            return

        # 单个商品修改数量/选中状态
        if pathname.startswith("/api/cart/"):
            product_id = unquote(pathname.rsplit("/", 1)[-1])
            product = product_by_id(product_id)
            if not product:
                self.send_json(404, {"message": "购物车中没有该商品"})
                return

            cart_list = get_cart_list()
            item = next((e for e in cart_list if e["productId"] == product_id), None)
            if not item:
                self.send_json(404, {"message": "购物车中没有该商品"})
                return

            qty = clamp_quantity(body.get("quantity", item["quantity"]), product["stock"])
            sel = 1 if body.get("selected", item["selected"]) else 0

            conn = get_db_connection()
            conn.execute('''
            UPDATE cart_items SET quantity = ?, selected = ? WHERE product_id = ?
            ''', (qty, sel, product_id))
            conn.commit()
            conn.close()

            self.send_json(200, cart_details())
            return

        self.send_json(404, {"message": "接口不存在"})

    # 删除购物车单项
    def do_DELETE(self):
        pathname = urlparse(self.path).path
        if pathname.startswith("/api/cart/"):
            product_id = unquote(pathname.rsplit("/", 1)[-1])
            conn = get_db_connection()
            conn.execute("DELETE FROM cart_items WHERE product_id = ?", (product_id,))
            conn.commit()
            conn.close()
            self.send_json(200, cart_details())
            return
        self.send_json(404, {"message": "接口不存在"})

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw or "{}")

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def serve_public(self, pathname):
        default_page = "login.html" if pathname == "/" else pathname.lstrip("/")
        target = PUBLIC_DIR / default_page
        target = target.resolve()

        if PUBLIC_DIR not in target.parents and target != PUBLIC_DIR:
            self.send_json(403, {"message": "Forbidden"})
            return

        if not target.exists() or target.is_dir():
            target = PUBLIC_DIR / "index.html"

        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def serve_pic(self, pathname):
        filename = unquote(pathname.removeprefix("/pic/"))
        target = (PIC_DIR / filename).resolve()

        if PIC_DIR not in target.parents and target != PIC_DIR:
            self.send_json(403, {"message": "Forbidden"})
            return

        if not target.exists() or target.is_dir():
            self.send_json(404, {"message": "图片不存在"})
            return

        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    init_database()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), CartHandler)
    print(f"服务运行中：http://127.0.0.1:{PORT}")
    print(f"数据库文件：{DATABASE_PATH}")
    server.serve_forever()
