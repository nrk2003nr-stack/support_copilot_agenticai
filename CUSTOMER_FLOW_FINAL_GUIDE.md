# Customer Ticket Flow Final Upgrade

This build contains the final customer-side fixes:

- Create Ticket stays on the same page after submit and shows AI triage result immediately.
- Create Ticket has an order dropdown and selected order preview.
- Screenshot/PDF/image attachment upload is real and stores files in `backend/uploads`.
- Orders → Ask AI sends the selected order context to chat.
- Orders → Create ticket pre-selects the order.
- Ticket conversation shows customer-facing conversation only; internal AI context/SLA/assignment is hidden from customers.
- Profile is editable and changes are reflected in the running app through the profile update event.
- Backend ticket creation uses safe triage logic instead of giving the same generic order status response.

## Run backend

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\ai_agentic_support\support-copilot
py -3.12 -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd backend
python reset_demo_db.py
python seed_data.py
python -m uvicorn main:app --reload --port 8000
```

## Run frontend

Open a second terminal:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\ai_agentic_support\support-copilot\frontend
npm install
npm run dev
```

Open `http://localhost:3000` and press `Ctrl + Shift + R`.

## Demo logins

- Customer: `customer@example.com` / `password123`
- Agent: `agent@example.com` / `password123`
- Admin: `admin@example.com` / `password123`

## Test checklist

1. Customer → Orders → Ask AI. Chat should open with the selected order context.
2. Customer → Orders → Create ticket. The order should be pre-selected.
3. Customer → Create Ticket → upload JPG/PDF → Submit. Result panel should show uploaded attachment and AI triage response on same page.
4. Customer → My Tickets → View conversation. It should show the actual conversation, not internal SLA/AI context blocks.
5. Customer → Profile → edit details → Save profile. Profile changes should be saved and reflected in app state.
