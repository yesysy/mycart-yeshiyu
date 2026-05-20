# 优选商城购物车

一个仿京东购物车风格的前后端示例，包含商品列表、购物车、勾选结算、数量修改、删除、全选、搜索和促销优惠。

## 运行

登录功能需要连接 MySQL，请先安装 Python 依赖：

```bash
pip install -r requirements.txt
```

然后使用 Python 运行：

```bash
python app.py
```

打开：

```text
http://127.0.0.1:3000
```

默认会先进入登录页，登录成功后跳转到购物车页面。

## MySQL 登录配置

后端会把登录账号保存到 MySQL 的 `login_accounts` 表中。密码不会明文保存，会写入加盐后的 SHA-256 哈希。

可通过环境变量配置 MySQL：

```text
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=cart_login
```

后端会自动创建数据库和 `login_accounts` 表。可用接口检查 MySQL 状态：

- `GET /api/mysql`

如果本机安装了 Node.js，也可以运行：

```bash
npm start
```

## 接口

- `GET /api/products` 获取推荐商品
- `GET /api/cart` 获取购物车和结算汇总
- `POST /api/login` 登录并保存账号到 MySQL
- `GET /api/mysql` 检查 MySQL 连接和登录表
- `POST /api/cart` 加入购物车
- `PATCH /api/cart/:productId` 修改数量或选中状态
- `PATCH /api/cart` 全选或取消全选
- `DELETE /api/cart/:productId` 删除商品
- `POST /api/checkout` 结算选中商品

## 数据库

项目根目录已添加 SQLite 数据库文件：

```text
data.sqlite
```

Python 后端在 `app.py` 中通过 `get_db_connection()` 连接数据库，启动时会调用 `init_database()` 初始化连接配置，并自动创建基础表：

- `products`
- `cart_items`

当前商品列表和购物车已经从 SQLite 读取和写入。你后续可以继续扩展订单表、用户表、地址表等业务表。

可用接口检查数据库连接：

- `GET /api/database`
