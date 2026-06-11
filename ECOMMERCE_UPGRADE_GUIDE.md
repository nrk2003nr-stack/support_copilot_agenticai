# Agentic AI Ecommerce Support System - Final Upgrade Guide

This version upgrades the customer side from a static support demo into a small ecommerce + AI support platform.

## What is included

### Customer ecommerce flow
- Shop page with electronics products and images.
- Cart page with quantity update and remove item.
- Demo checkout page with UPI Demo, Card Demo, and Cash on Delivery.
- Dynamic order creation for any newly registered customer.
- My Orders page that shows real checkout orders.
- Orders can be used with AI Chat and Create Ticket.

### Advanced profile
- Profile avatar/image URL.
- Editable name, phone, address, city, state, pincode.
- Preferred language, contact method, refund preference.
- AI memory/privacy cards.
- Profile changes are saved to backend and reflected across the app.

### AI support integration
- Orders -> Ask AI passes the selected order context to the chat.
- Orders -> Create Ticket pre-selects the order.
- Create Ticket shows AI triage response on the same page.
- Customer ticket view hides internal agent/admin details.
- Upload PDF/JPG/PNG attachments for tickets.

## Folder structure

```text
support-copilot/
  backend/
    auth/models.py          # User, Product, CartItem, Order, OrderItem, Payment, Refund
    routers/orders.py       # Products, cart, checkout, customer orders
    tickets/router.py       # Ticket + attachment upload
    seed_data.py            # Demo users + electronics product catalog
  frontend/
    src/App.jsx             # Role-based routes and navigation
    src/RolePages.jsx       # Customer shop/cart/checkout/orders/profile/tickets pages
    src/components/Chat.jsx # Order-aware AI chat
```

## Demo accounts

```text
Customer: customer@example.com / password123
Agent:    agent@example.com / password123
Admin:    admin@example.com / password123
```

New users can also register. New users will not have seeded orders, but they can create orders using:

```text
Customer login -> Shop -> Add to Cart -> Checkout -> My Orders
```

## How to apply

1. Stop backend and frontend terminals with Ctrl+C.
2. Rename your old folder for safety.
3. Extract this ZIP so that the final path is:

```text
C:\Users\nrk20\OneDrive\Desktop\agentic_support\support-copilot
```

## Backend setup

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\agentic_support\support-copilot
py -3.12 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip setuptools wheel
pip install -r requirements.txt
cd backend
python reset_demo_db.py
python -m uvicorn main:app --reload --port 8000
```

`reset_demo_db.py` already runs `seed_data.py`, so you do not need to run seed separately. If you want to reseed later:

```powershell
python reset_demo_db.py
```

## Frontend setup

Open a second terminal:

```powershell
cd C:\Users\nrk20\OneDrive\Desktop\agentic_support\support-copilot\frontend
npm install
npm run dev
```

Open:

```text
http://localhost:3000
```

Then press:

```text
Ctrl + Shift + R
```

## Testing checklist

### New user ecommerce test
1. Register a new customer.
2. Open Shop.
3. Add a phone/laptop/earbuds to cart.
4. Open Cart and change quantity.
5. Checkout with UPI Demo.
6. Open My Orders and confirm the new order appears.
7. Click Ask AI on the order.
8. Click Create Ticket on the order.

### Existing customer test
1. Login as `customer@example.com`.
2. Check Shop, Cart, Orders, AI Chat, Create Ticket, Profile.
3. Update profile and save.
4. Create a ticket with an order + screenshot/PDF.
5. Confirm AI response appears on the Create Ticket page.
6. Open My Tickets -> View Conversation.

## Important notes

- This is a demo payment integration, not real Razorpay/Stripe.
- Product images use online image URLs.
- Attachments are saved locally in `backend/uploads`.
- Run with Python 3.12, not Python 3.14.
- Do not upload/commit `venv`, `node_modules`, `dist`, or database files.
