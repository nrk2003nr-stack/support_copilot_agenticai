# Final Apply Guide — Support Copilot Completion Build

This zip adds the pending final-project features:

- Real knowledge-base search connected to AI responses
- Document upload for RAG knowledge base demo
- Customer memory connected to AI chat, with Mem0 support and local fallback memory
- Pure AI chat that does not create tickets unless escalation is needed
- Better grounded ecommerce/order answers
- Improved voice dictation duplicate protection
- Attachment support in chat UI and ticket flow placeholders
- Improved profile save + clear AI memory behavior
- Legacy broken `backend/routers/admin.py` disabled safely
- Production-style embeddable support widget
- Viva/platform integration explanation document

## 1. Extract the zip

Extract this zip into a fresh folder, for example:

```powershell
C:\Users\nrk20\OneDrive\Desktop\new_agent\support-copilot-submit
```

Avoid mixing with an old folder that contains old `node_modules`, old database files, or old pasted code.

## 2. Use Python 3.12, not Python 3.14

From the project root:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\new_agent\support-copilot-submit
py -3.12 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell blocks activation, run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\venv\Scripts\Activate.ps1
```

## 3. Reset and seed demo data

Run this once when old/wrong order data appears:

```powershell
cd backend
python reset_demo_db.py
python seed_data.py
```

This gives clean demo users, products, orders, tickets, and knowledge-base articles.

## 4. Start backend

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\new_agent\support-copilot-submit\backend
.\..\venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload --port 8000
```

Open API docs:

```text
http://127.0.0.1:8000/docs
```

## 5. Start frontend

Open a second PowerShell terminal:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\new_agent\support-copilot-submit\frontend
npm install
npm run dev
```

Open:

```text
http://localhost:3000
```

## 6. Demo login

Use the seeded demo password:

```text
Customer: customer@example.com / password123
Agent: agent@example.com / password123
Admin: admin@example.com / password123
```

## 7. Best demo flow for viva

1. Login as Customer.
2. Go to Shop and place an ecommerce order.
3. Open Orders and click Ask AI for that order.
4. Ask: `where is order #1?`
5. Ask: `I still want order #1, I do not want to cancel it.`
6. Create a ticket linked to an order.
7. Open My Tickets and view the conversation.
8. Login as Admin.
9. Upload a PDF/TXT/DOCX from Knowledge Base Management or admin knowledge page.
10. Ask AI a policy question and explain that it uses RAG/knowledge search.
11. Show Profile → AI Memory & Privacy → Clear AI memory.
12. Show widget folder and explain external website integration.

## 8. Optional real AI / RAG mode

The project runs without OpenAI keys using local fallback logic. For stronger live AI/RAG, add this to `.env`:

```env
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-4o-mini
```

Without this key:

- RAG still works with SQL keyword fallback.
- Memory still works with local JSON fallback.
- Ecommerce tool logic still works.

## 9. Important troubleshooting

### `email_validator` error

```powershell
pip install email-validator
```

It is already included in `requirements.txt`.

### White screen in frontend

Check browser console. Usually it is an import mismatch. This build exports `CartPage` and uses the fixed `App.jsx`/`RolePages.jsx`/`Chat.jsx` combination.

### Wrong old orders showing

Reset demo DB:

```powershell
cd backend
python reset_demo_db.py
python seed_data.py
```

### Backend says package missing

Run from project root with activated Python 3.12 venv:

```powershell
pip install -r requirements.txt
```

