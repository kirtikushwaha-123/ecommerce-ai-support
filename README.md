# DevSecOps E-Commerce AI Support & Refund System

A full-stack, role-based e-commerce customer support and refund platform built with **FastAPI**, **PostgreSQL**, and **React + TypeScript (Tailwind CSS)**. It combines policy-grounded AI support workflows, deterministic server-side refund rules, human escalation queues for high-value claims, and DevSecOps security guardrails.

---

## Architecture

```text
[React + TypeScript UI] ---> [FastAPI REST API & RBAC] ---> [PostgreSQL / SQLite]
                                      |
                          [AI Support Agent & Policy RAG]
                          |-- get_order_details (ownership & IDOR check)
                          |-- search_return_policy (data/return_policy.md)
                          |-- process_refund (eligibility + > ₹5,000 escalation + idempotency)
                          +-- escalate_to_human --> [Support Agent / Admin Review]
```

## Repository Structure

```text
devsecops-support/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── database.py
│   │   ├── auth.py
│   │   ├── agent.py
│   │   └── refund_service.py
│   ├── data/
│   │   └── return_policy.md
│   ├── tests/
│   │   └── test_workflows.py
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── api.ts
│   │   └── main.tsx
│   ├── index.html
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

## Database Schema (ER Overview)

| Table | Columns |
| --- | --- |
| `users` | `id`, `name`, `email` (unique), `password_hash`, `role` (customer \| agent \| admin), `created_at` |
| `orders` | `id` (e.g. ORD-1001), `customer_id` (FK → users.id), `item_name`, `category`, `total_amount`, `status`, `delivery_date` |
| `tickets` | `id`, `customer_id` (FK → users.id), `order_id` (FK → orders.id, nullable), `subject`, `description`, `category`, `status` (open \| escalated \| resolved \| closed), `priority`, `created_at` |
| `messages` | `id`, `ticket_id` (FK → tickets.id), `sender_type` (customer \| ai_agent \| support_staff \| system), `content`, `created_at` |
| `refunds` | `id`, `order_id` (FK → orders.id), `ticket_id` (FK → tickets.id), `amount`, `reason`, `status` (approved \| pending_approval \| rejected), `created_at` |
| `escalations` | `id`, `ticket_id` (FK → tickets.id), `summary`, `priority`, `decision` (pending \| approved \| rejected \| info_requested), `internal_note`, `created_at` |
| `audit_logs` | `id`, `actor_id`, `action`, `resource_type`, `resource_id`, `details`, `created_at` |

---

## Quick Start (Docker Compose)

1. Create your local environment file from the template:

   ```bash
   cp .env.example .env
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Build and start PostgreSQL, the FastAPI backend, and the React frontend:

   ```bash
   docker compose up -d --build
   ```

3. Open the running services:

   | Service | URL |
   | --- | --- |
   | Frontend Portal | http://localhost:5173 |
   | Swagger / OpenAPI Docs | http://127.0.0.1:8000/docs |
   | Health Endpoint | http://127.0.0.1:8000/api/health |

4. Stop the containers when finished:

   ```bash
   docker compose down
   ```

## Local Development Setup (Without Docker)

### Backend

```bash
cd backend
python -m venv venv
# Windows PowerShell: .\venv\Scripts\activate
# macOS / Linux:      source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Environment Variables

Configure runtime settings in `.env` (see `.env.example` for placeholder defaults).

| Variable | Description | Example |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL or SQLite connection string | `postgresql://postgres:postgres@db:5432/support_db` |
| `JWT_SECRET` | Secret key used to sign JWT access tokens | `replace-with-a-strong-secret` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token expiration lifetime in minutes | `60` |
| `VITE_API_URL` | Backend API base URL consumed by the frontend | `http://localhost:8000` |

## Database Initialization & Seeded Demo Data

Tables and initial sample records are created automatically on startup when the database is empty.

**Customer account:** `alice@example.com` / `Customer@123`

| Order | Item | Amount | Expected outcome |
| --- | --- | --- | --- |
| ORD-1001 | Wireless Headphones | ₹1,999 | Delivered within the return window, eligible for auto-approval |
| ORD-1002 | Mechanical Keyboard | ₹6,499 | Exceeds ₹5,000, triggers human escalation |
| ORD-1003 | Smart Watch | n/a | Outside the return window, rejected under return policy |

**Support staff account:** `agent@example.com` / `Agent@123`

> These are demo credentials for local development only. Do not use them in any shared or production environment.

## Running Automated Tests

Run the full Pytest workflow suite against the backend container:

```bash
docker compose exec -e PYTHONPATH=/app backend python -m pytest -v
```

Or run locally inside `backend/` with its virtual environment active:

```bash
python -m pytest -v
```

## Security & DevSecOps Controls

- **Authentication & RBAC:** Password hashing, JWT bearer authentication, and role checks separating customer access from agent and admin workflows.
- **IDOR Protection:** Customer endpoints enforce record ownership so users cannot read or modify another customer's orders, tickets, messages, or refunds.
- **Server-Side Refund Rules & Idempotency:** Return window eligibility (`backend/data/return_policy.md`), duplicate-refund idempotency, and the > ₹5,000 human-escalation rule are enforced in backend service logic rather than trusted from client input.
- **Prompt-Injection Defense & Audit Logging:** Prompt-injection attempts are blocked and recorded alongside key actions and staff escalation decisions in `audit_logs`.