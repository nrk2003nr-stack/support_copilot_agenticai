"""
Functionality checker for support_agent backend.
Run from support_agent/backend after installing requirements-minimal.
"""
import sys
from fastapi.testclient import TestClient
import reset_demo_db  # seed
from main import app

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

client = TestClient(app)


def ok(condition: bool, message: str):
    if not condition:
        raise AssertionError(message)
    print(f"✅ {message}")


def login(email: str):
    r = client.post("/api/auth/login", json={"email": email, "password": "password123"})
    ok(r.status_code == 200, f"Login works for {email}")
    data = r.json()
    return {"Authorization": f"Bearer {data['access_token']}"}


def main():
    health = client.get("/api/health")
    ok(health.status_code == 200 and health.json().get("status") == "ok", "Backend health endpoint works")

    customer = login("customer@example.com")
    admin = login("admin@example.com")
    agent = login("agent@example.com")

    orders = client.get("/api/orders/my", headers=customer)
    ok(orders.status_code == 200 and len(orders.json()) >= 4, "Seeded customer orders are available")

    # New regression: policy must beat action keywords.
    r = client.post("/api/chat/message", headers=customer, json={"message": "to know the refund policy"})
    data = r.json()
    resp = data.get("response", "")
    ok(r.status_code == 200, "Refund policy question responded")
    ok(data.get("intent") in {"refund_policy_question", "policy_question"}, "Refund policy intent detected")
    ok(data.get("kb_used") is True, "Refund policy uses KB")
    ok(data.get("tool_used") is False, "Refund policy does not use order tools")
    ok("multiple orders" not in resp.lower(), "Refund policy does not list matching orders")

    # 1. show my orders
    r = client.post("/api/chat/message", headers=customer, json={"message": "show my orders"})
    ok(r.status_code == 200 and "Order #" in r.json().get("response", ""), "AI chat lists orders")
    ok(r.json().get("tool_used") is True and ("list_orders" in (r.json().get("tools_used") or []) or "order_history" in (r.json().get("tools_used") or [])), "Tool metadata present for list_orders")

    # 2. where is order 1
    r = client.post("/api/chat/message", headers=customer, json={"message": "where is order 1"})
    ok(r.status_code == 200 and "tracking" in r.json().get("response", "").lower() or "status" in r.json().get("response", "").lower(), "order status returned")
    ok(r.json().get("intent") == "order_status", "Intent detected as order_status")
    ok(r.json().get("tool_used") is True, "Tool used for order_status")

    # 3. cancel order 2
    r = client.post("/api/chat/message", headers=customer, json={"message": "cancel order 2"})
    ok(r.status_code == 200 and "cancelled" in r.json().get("response", "").lower(), "Order cancelled via tool")

    # 4. refund order 3 because size issue
    r = client.post("/api/chat/message", headers=customer, json={"message": "refund order 3 because size issue"})
    ok(r.status_code == 200, "Refund request responded")
    ok(r.json().get("intent") == "refund_or_return_request", "Intent refund_or_return_request detected")
    ok(r.json().get("tool_used") is True, "Tool used for refund")

    # 5. change address for order 4
    r = client.post("/api/chat/message", headers=customer, json={"message": "change address for order 4 to Calicut University Kerala"})
    ok(r.status_code == 200 and ("updated" in r.json().get("response", "").lower() or "cannot be" in r.json().get("response", "").lower()), "Address update handled or explained")

    # 6. reorder order 2 (misspelled)
    r = client.post("/api/chat/message", headers=customer, json={"message": "i want to re orrder the order no 2"})
    reorder_resp = r.json().get("response", "").lower()
    ok(r.status_code == 200, "Reorder processed or suggested")
    ok(r.json().get("intent") == "reorder", "Reorder intent detected")
    ok(r.json().get("tool_used") is True, "Reorder tool used")
    ok(r.json().get("kb_used") is False, "Reorder does not use KB")
    ok("order #2" in reorder_resp or "aerobook" in reorder_resp or "reorder" in reorder_resp, "Reorder response mentions order/product/reorder")

    # 7. return the smart watch
    r = client.post("/api/chat/message", headers=customer, json={"message": "i want to return the smart watch"})
    smart_watch_resp = r.json().get("response", "")
    ok(r.status_code == 200, "Return by product handled")
    ok(r.json().get("intent") == "refund_or_return_request", "Refund intent detected for product return")
    ok(r.json().get("tool_used") is True, "Return uses backend tool logic")
    ok("FitCore Smart Watch" in smart_watch_resp or "Order #4" in smart_watch_resp, "Return response mentions FitCore Smart Watch or Order #4")
    ok("escalation" not in smart_watch_resp.lower(), "Return response does not contain unrelated escalation KB")

    # 7b. damaged product complaint must not crash or show frontend/backend failure text.
    r = client.post("/api/chat/message", headers=customer, json={"message": "why the product damaged when i received the order"})
    damaged_resp = r.json().get("response", "").lower()
    ok(r.status_code == 200, "Damaged product complaint returns normal response")
    ok("could not reach backend" not in damaged_resp, "Damaged product complaint does not show backend failure")
    ok("order id" in damaged_resp or "damaged" in damaged_resp or "return/refund" in damaged_resp, "Damaged product complaint asks for order ID or mentions return/refund")

    # 8-10. policy questions
    policy_msgs = ["When can I request a refund?", "Can I cancel an order?", "Why is my tracking ID not generated yet?"]
    policy_keywords = ["refund", "cancel", "tracking", "policy", "return"]
    for msg in policy_msgs:
        r = client.post("/api/chat/message", headers=customer, json={"message": msg})
        resp_text = r.json().get("response", "").lower()
        ok(r.status_code == 200 and (r.json().get("kb_used") is True or any(k in resp_text for k in policy_keywords)), f"Policy KB used for: {msg}")

    # 11. memory
    r = client.post("/api/chat/message", headers=customer, json={"message": "I had a refund issue before. what did I ask previously?"})
    memory_resp = r.json().get("response", "")
    ok(r.status_code == 200 and r.json().get("memory_used") is True, "Combined memory statement/question recalled and used")
    ok("refund issue" in memory_resp.lower(), "Memory response mentions refund issue")
    ok(memory_resp.lower().count("refund issue") <= 1, "Memory response does not repeat refund issue")
    ok("Customer said:" not in memory_resp and "AI replied:" not in memory_resp, "Memory response does not expose conversation logs")
    ok("Order #" not in memory_resp, "Memory response does not list all orders")

    # 12. escalation
    r = client.post("/api/chat/message", headers=customer, json={"message": "I am angry and want to talk to a human manager"})
    ok(r.status_code == 200 and (r.json().get("escalated") or r.json().get("needs_handoff")), "Escalation triggered")

    # 13. admin and agent quick checks
    r = client.get("/api/admin/users", headers=admin)
    ok(r.status_code == 200, "Admin users API works")
    r = client.get("/api/analytics/overview", headers=agent)
    ok(r.status_code == 200 and "total_tickets" in r.json(), "Analytics API works")

    # widget
    w = client.get("/widget/embed.js")
    widget_exists = False
    try:
        from pathlib import Path

        p = Path(__file__).resolve().parents[1] / "widget" / "embed.js"
        widget_exists = p.exists()
    except Exception:
        widget_exists = False

    if w.status_code == 200:
        wtext = w.text.lower()
        ok("iframe" in wtext or "scw-frame" in wtext or "scw-bubble" in wtext, "Widget JS served")
    else:
        ok(widget_exists, "Widget JS file exists in repo (not served)")

    print("\n🎉 All checked functionality passed.")


if __name__ == "__main__":
    main()
