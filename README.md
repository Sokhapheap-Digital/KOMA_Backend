# Komakh Backend & Demo Platform

Production-ready backend API for **Komakh** (komakh.com and demo.komakh.com) built with **FastAPI**, **PostgreSQL**, **Redis**, and **Telegram-only OpenID Connect / Widget Authentication**, conforming strictly to the Komakh Product Requirements Document (PRD).

---

## 🌟 Architecture & Features

- **Telegram-Only Authentication**:
  - Implements the official **Telegram Login Widget** (HMAC-SHA256 signature verification).
  - Supports **Telegram WebApp / Mini App** `initData` verification.
  - Generates secure, short-lived **JWT Access Tokens** and long-lived **Refresh Tokens**.
  - Automatic zero-friction user provisioning keyed by `telegram_id`.
  - Instant **Demo Login** bypass for staging and demo environments (`DEMO_MODE=true`).
- **Product & Catalog Management**:
  - Full CRUD for products with SKU uniqueness and category classification.
  - Cursor & offset pagination, multi-field search, category filtering, and dynamic sorting.
  - Admin-only product creation, updating, and soft deletion.
- **Shopping Cart**:
  - Real-time shopping cart calculation and persistence.
  - Real-time stock validation and subtotal computation.
- **Orders & Atomic Checkout**:
  - Atomic stock decrements during checkout to prevent overselling.
  - Complete order history and status tracking (`pending`, `paid`, `processing`, `shipped`, `delivered`, `cancelled`).
  - Automatic inventory replenishment upon cancellation.
- **Telegram Bot Notifications**:
  - Real-time order placement and shipping updates pushed directly to the customer's Telegram chat.
  - Strict compliance with Telegram Bot API rate limits (1 msg/sec per chat, ~30 msg/sec global).
  - Exponential backoff handling on HTTP 429 (`Retry-After`).
  - Persistent database audit log of all notifications.
- **Interactive Demo Frontend**:
  - Embedded storefront at `/demo` (or `/`) with live Telegram Login Widget, catalog browsing, cart drawer, and checkout.
- **Production Infrastructure**:
  - Multi-stage `Dockerfile` and `docker-compose.yml` with PostgreSQL 16 and Redis 7 health checks.
  - Asynchronous SQLAlchemy 2.0 with Alembic database migrations.
  - Zero-setup SQLite (`sqlite+aiosqlite`) fallback for instant local testing without spinning up PostgreSQL or Redis.

---

## 🔑 Credentials & Information to Add Manually

To take this backend from local development/demo into production, here is everything you need to obtain and configure in your `.env` file:

### 1. Telegram Bot Credentials (from `@BotFather`)
| Variable | Description | How to Obtain |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot API token for verifying widget signatures & sending notifications. | Open Telegram, message `@BotFather`, run `/newbot`, name your bot, and copy the HTTP API token (e.g. `123456789:ABCdef...`). |
| `TELEGRAM_BOT_USERNAME` | The exact username of your bot without `@`. | The username you set in `@BotFather` (e.g. `KomakhShopBot`). |
| `TELEGRAM_BOT_CLIENT_ID` | Optional: Bot Client ID for Telegram OIDC flow. | Provided by `@BotFather` if configuring OpenID Connect. |

> **Important BotFather Configuration for Login Widget:**
> 1. In `@BotFather`, send `/setdomain`.
> 2. Select your bot.
> 3. Provide your site's domain (e.g. `komakh.com` or `demo.komakh.com`, or your local domain/tunnel).

### 2. Admin Privileges
| Variable | Description | How to Obtain |
|---|---|---|
| `ADMIN_TELEGRAM_IDS` | Comma-separated list of Telegram user IDs that automatically receive administrator role upon login. | Open Telegram and message `@userinfobot` to find your numeric Telegram ID (e.g. `123456789`). |

### 3. Application Security
| Variable | Description | How to Obtain |
|---|---|---|
| `SECRET_KEY` | 32+ byte cryptographic random secret used to sign JWT session tokens. | Run: `openssl rand -hex 32` and paste the generated string. |

### 4. Database & Cache
| Variable | Description |
|---|---|
| `DATABASE_URL` | Async PostgreSQL connection string: `postgresql+asyncpg://<user>:<password>@<host>:<port>/<db>`. (Defaults to SQLite `sqlite+aiosqlite:///./komakh.db` for instant local dev). |
| `REDIS_URL` | Redis connection URL: `redis://<host>:<port>/0`. (An in-memory cache automatically activates if Redis is offline). |

---

## 🚀 Quick Start Guide

### Option A: Running with Docker Compose (Recommended for Production)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure your `TELEGRAM_BOT_TOKEN` and `SECRET_KEY` in `.env`.
3. Launch all services (PostgreSQL, Redis, FastAPI):
   ```bash
   docker compose up -d --build
   ```
4. Access:
   - **Interactive Demo Storefront**: [http://localhost:8000](http://localhost:8000)
   - **Interactive Swagger API Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
   - **ReDoc API Documentation**: [http://localhost:8000/redoc](http://localhost:8000/redoc)
   - **Health Check**: [http://localhost:8000/health](http://localhost:8000/health)

---

### Option B: Local Development (Python Virtual Environment)

1. Create and activate a Python virtual environment:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Copy environment configuration:
   ```bash
   cp .env.example .env
   ```
4. (Optional) Run database migrations:
   ```bash
   alembic upgrade head
   ```
5. (Optional) Seed demo products:
   ```bash
   python -m app.scripts.seed_demo_data
   ```
6. Start the FastAPI development server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```

---

## 🧪 Running the Test Suite

Execute the automated test suite covering authentication, catalog CRUD, shopping cart, and order checkout:

```bash
pytest -v
```

---

## 📡 Key API Endpoints Reference

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/health` | Health & connection status | No |
| `GET` | `/api/v1/auth/telegram` | Telegram Widget & Bot configuration | No |
| `POST` | `/api/v1/auth/telegram/callback` | Telegram Login Widget verification & token issuance | No |
| `POST` | `/api/v1/auth/telegram/init-data` | Telegram Mini App `initData` verification | No |
| `POST` | `/api/v1/auth/refresh` | Refresh access token | No |
| `POST` | `/api/v1/auth/logout` | Terminate session | Yes |
| `POST` | `/api/v1/auth/demo-login` | Instant demo login (available when `DEMO_MODE=true`) | No |
| `GET` | `/api/v1/users/me` | Current user profile | Yes |
| `PATCH` | `/api/v1/users/me` | Update user preferences | Yes |
| `GET` | `/api/v1/products` | Browse paginated catalog with search & filters | No |
| `GET` | `/api/v1/products/categories` | List unique product categories | No |
| `GET` | `/api/v1/products/{id}` | Product details | No |
| `POST` | `/api/v1/products` | Create product | **Admin** |
| `PUT` | `/api/v1/products/{id}` | Update product | **Admin** |
| `DELETE` | `/api/v1/products/{id}` | Delete product | **Admin** |
| `GET` | `/api/v1/cart` | View current user shopping cart | Yes |
| `POST` | `/api/v1/cart` | Add item to cart | Yes |
| `PATCH` | `/api/v1/cart/{item_id}` | Update cart item quantity | Yes |
| `DELETE` | `/api/v1/cart/{item_id}` | Remove cart item | Yes |
| `DELETE` | `/api/v1/cart` | Clear entire cart | Yes |
| `POST` | `/api/v1/orders` | Checkout & place order (triggers Telegram alert) | Yes |
| `GET` | `/api/v1/orders` | List user order history | Yes |
| `GET` | `/api/v1/orders/{id}` | View order details | Yes |
| `PATCH` | `/api/v1/orders/{id}` | Update order status (triggers Telegram alert) | **Admin** |
| `GET` | `/api/v1/orders/admin/all` | List all orders across users | **Admin** |
| `GET` | `/api/v1/notifications` | User notification history | Yes |
| `POST` | `/api/v1/notifications/send` | Send direct Telegram message | **Admin** |
