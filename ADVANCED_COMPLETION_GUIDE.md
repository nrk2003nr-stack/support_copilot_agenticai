# Support Copilot Advanced Completion Guide

## What this fixed version includes

1. Demo e-commerce backend with `Product`, `Order`, and `Refund` tables.
2. Seeded demo users, products, orders, tickets, messages, and knowledge entries.
3. Five AI tools: order status, order history, cancel order, refund request, and address update.
4. Agentic AI layer with LangChain support when `OPENAI_API_KEY` exists and a deterministic local fallback when it does not.
5. Multi-turn ticket-based chat API.
6. WhatsApp-style React chat UI with quick demo actions.
7. Working routes: `/login`, `/chat`, `/tickets`, `/agent`, `/analytics`, `/admin`.
8. Fixed auth mismatch: customer role is `user`, not `customer`.
9. Fixed API token mismatch: frontend uses `access_token` and `refresh_token` consistently.
10. Fixed database mismatch: reset script deletes the old SQLite files and creates a clean schema.

## Exact run steps

Open PowerShell in the project root:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\customer_copilot\support-copilot
```

Activate virtual environment:

```powershell
.\venv\Scripts\Activate.ps1
```

Install/upgrade backend packages:

```powershell
pip install -r requirements.txt
```

Reset and seed database:

```powershell
cd backend
python reset_demo_db.py
```

Start backend:

```powershell
uvicorn main:app --reload --port 8000
```

Open a second PowerShell terminal:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\customer_copilot\support-copilot\frontend
npm install
npm run dev
```

Open:

```text
http://localhost:3000/login
```

## Demo logins

```text
Customer: customer@example.com / password123
Agent:    agent@example.com    / password123
Admin:    admin@example.com    / password123
```

## Demo prompts to type in the chat

```text
show my orders
where is order 1?
cancel order 2
refund order 3 because size issue
change address for order 4 to Calicut University, Kerala
```

## Important notes

Do not keep old `.db` files from the broken version. The previous error `NOT NULL constraint failed: users.username` happened because the old SQLite database still had an old `username` column. Use `python reset_demo_db.py` to recreate everything.

Do not use role `customer` in this project. The backend model uses `user` for customers, `agent` for support staff, and `admin` for admin users.

Do not add `.env`, `venv`, `node_modules`, `dist`, database files, logs, or `__pycache__` to GitHub.
