from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from core.database import SessionLocal
from auth.models import Order, Product, Refund, OrderItem, Payment

try:
    from langchain.tools import tool
except Exception:  # lets the demo run even if LangChain is not installed yet
    def tool(func):
        return func


def _get_db() -> Session:
    return SessionLocal()


def _customer_orders(db: Session, customer_id: int) -> list[Order]:
    """
    Return this customer's orders in stable order.

    Important:
    - order.order_id is the real global database id.
    - display order number is per customer: first order = #1, second order = #2.
    """
    return (
        db.query(Order)
        .filter(Order.customer_id == customer_id)
        .order_by(Order.order_id.asc())
        .all()
    )


def _display_order_number(db: Session, customer_id: int, real_order_id: int) -> int:
    orders = _customer_orders(db, customer_id)
    for index, order in enumerate(orders, start=1):
        if int(order.order_id) == int(real_order_id):
            return index
    return real_order_id


def _find_order(db: Session, customer_id: int, order_id: int) -> Optional[Order]:
    """
    Find an order for this customer.

    Supports both:
    1. Real database order id, for example order_id=5.
    2. Customer-facing display id, for example order_id=1 for that user's first order.

    This fixes the bug where a newly registered user sees Order #1 in UI, but the
    database id may actually be #5.
    """
    if order_id is None:
        return None

    # First try real database id.
    order = (
        db.query(Order)
        .filter(Order.order_id == order_id, Order.customer_id == customer_id)
        .first()
    )
    if order:
        return order

    # Then try customer-facing display id.
    orders = _customer_orders(db, customer_id)
    display_index = int(order_id) - 1
    if 0 <= display_index < len(orders):
        return orders[display_index]

    return None


def _format_eta(order) -> str:
    eta = getattr(order, "estimated_delivery", None) or getattr(order, "delivery_estimate", None)
    if hasattr(eta, "strftime"):
        return eta.strftime("%d %b %Y")
    return eta or "3-5 business days"


def _product_name(db: Session, order: Order) -> str:
    product = db.query(Product).filter(Product.product_id == order.product_id).first()
    return product.name if product else "your product"


def _money(value) -> str:
    try:
        return f"₹{float(value):.2f}"
    except Exception:
        return f"₹{value}"


def extract_order_id_from_message(message: str) -> int | None:
    """
    Extract order number from customer text.

    Examples matched:
    - where is order 1
    - track order #2
    - order number 3
    - #4
    """
    if not message:
        return None

    patterns = [
        r"order\s*#?\s*(\d+)",
        r"order\s+number\s+(\d+)",
        r"#\s*(\d+)",
    ]

    text = message.lower()

    for pattern in patterns:
        match = re.search(pattern, text)
        if match:
            return int(match.group(1))

    return None


def order_status_text(customer_id: int, order_id: int) -> str:
    db = _get_db()

    try:
        order = _find_order(db, customer_id, order_id)

        if not order:
            return "I could not find that order in your account."

        product_name = _product_name(db, order)
        display_id = _display_order_number(db, customer_id, order.order_id)
        eta = _format_eta(order)
        tracking = order.tracking_id or "not generated yet"
        address = order.delivery_address or "N/A"

        if order.status == "processing":
            return (
                f"Your order #{display_id} for {product_name} is currently processing. "
                f"It has not been shipped yet, so the tracking ID is {tracking}. "
                f"Estimated delivery is {eta}. "
                f"The delivery address is {address}. "
                f"Next step: wait for dispatch. Tracking will be generated after shipment. "
                f"If you placed this order by mistake, you can request cancellation before it is shipped."
            )

        if order.status == "shipped":
            return (
                f"Your order #{display_id} for {product_name} has been shipped. "
                f"Tracking ID: {tracking}. "
                f"Estimated delivery is {eta}. "
                f"Delivery address: {address}. "
                f"Next step: track the shipment using the tracking ID."
            )

        if order.status == "delivered":
            return (
                f"Your order #{display_id} for {product_name} is marked as delivered. "
                f"Tracking ID: {tracking}. "
                f"Delivery address: {address}. "
                f"If you did not receive it, you should create a delivery investigation ticket."
            )

        if order.status == "cancelled":
            return (
                f"Your order #{display_id} for {product_name} has already been cancelled. "
                f"No delivery will happen for this order."
            )

        if order.status == "refund_initiated":
            return (
                f"Your order #{display_id} for {product_name} has a refund request initiated. "
                f"Refund review is currently in progress."
            )

        return (
            f"Your order #{display_id} for {product_name} is currently {order.status}. "
            f"Tracking ID: {tracking}. Estimated delivery: {eta}. "
            f"Delivery address: {address}."
        )

    finally:
        db.close()


def ticket_triage_text(customer_id: int, category: str, order_id: int | None, description: str) -> str:
    category = category or "Other"
    description_lower = (description or "").lower()
    order_text = ""
    order = None
    product_name = "the selected order"

    db = _get_db()
    try:
        if order_id:
            order = _find_order(db, customer_id, order_id)
            if order:
                product_name = _product_name(db, order)
                display_id = _display_order_number(db, customer_id, order.order_id)
                order_text = (
                    f"Linked order: #{display_id} - {product_name}\n"
                    f"Current status: {order.status}\n"
                    f"Tracking ID: {order.tracking_id or 'not generated yet'}\n"
                    f"Estimated delivery: {_format_eta(order)}\n"
                    f"Delivery address: {order.delivery_address or 'N/A'}\n"
                )
            else:
                order_text = f"Linked order #{order_id} could not be found in your account.\n"

        if category == "Cancellation" or "cancel" in description_lower:
            if order and order.status == "processing":
                return (
                    f"I checked your cancellation request.\n\n{order_text}\n"
                    "Since the order is still processing, cancellation can be attempted before shipment. "
                    "I created this ticket and the request will be processed according to policy."
                )
            return (
                f"I checked your cancellation request.\n\n{order_text}\n"
                "This order cannot be cancelled automatically because its current status may not allow cancellation. "
                "The ticket has been created for support review."
            )

        if category == "Refund" or "refund" in description_lower or "return" in description_lower:
            if order and order.status in ["delivered", "refund_initiated"]:
                return (
                    f"I checked your refund request.\n\n{order_text}\n"
                    "This order is eligible for refund review. Please keep the product unused and attach proof if available. "
                    "The ticket has been created for refund validation."
                )
            return (
                f"I checked your refund request.\n\n{order_text}\n"
                "Refunds are normally available after delivery or support validation. "
                "The ticket has been created and may be escalated if policy approval is required."
            )

        if category == "Product Issue" or any(
            word in description_lower
            for word in ["wrong size", "damaged", "broken", "defective", "different", "not working"]
        ):
            return (
                f"I checked your product issue.\n\n{order_text}\n"
                "Since you reported a product mismatch, damage, or defect issue, please keep the product unused and attach a product photo or invoice if possible. "
                "The ticket has been created for replacement/refund review."
            )

        if category == "Order Tracking" or any(
            word in description_lower
            for word in ["not delivered", "arrival", "where", "track", "delivery", "delivered but not received"]
        ):
            if order and order.status == "delivered":
                return (
                    f"I checked your delivery issue.\n\n{order_text}\n"
                    "The order is marked as delivered. Since you say it was not received, this should be handled as a delivery investigation. "
                    "The ticket has been created so support can verify delivery proof and tracking details."
                )
            return (
                f"I checked your order tracking request.\n\n{order_text}\n"
                "The ticket has been created. The next step is to verify the latest tracking and delivery estimate."
            )

        if category == "Payment Issue" or any(word in description_lower for word in ["payment", "upi", "card", "paid", "transaction"]):
            return (
                f"I checked your payment issue.\n\n{order_text}\n"
                "The ticket has been created for payment verification. Please attach a payment screenshot or transaction ID if available."
            )

        return (
            f"I reviewed your support request.\n\n{order_text}\n"
            "The ticket has been created and AI triage will route it to the correct support flow."
        )
    finally:
        db.close()


def order_history_text(customer_id: int) -> str:
    db = _get_db()
    try:
        orders = _customer_orders(db, customer_id)
        if not orders:
            return "No orders were found for your account. Go to Shop, add a product to Cart, and place a demo order."

        lines = []
        for index, order in enumerate(orders[-10:], start=max(1, len(orders) - 9)):
            product_name = _product_name(db, order)
            lines.append(
                f"Order #{index}: {product_name} — "
                f"{order.status} — {_money(order.total_price)} — "
                f"ETA: {_format_eta(order)}"
            )

        return "\n".join(lines)
    finally:
        db.close()


def cancel_order_text(customer_id: int, order_id: int) -> str:
    db = _get_db()
    try:
        order = _find_order(db, customer_id, order_id)
        if not order:
            return "I could not find that order in your account."

        display_id = _display_order_number(db, customer_id, order.order_id)

        if order.status in {"shipped", "delivered", "cancelled", "refund_initiated"}:
            return f"Order #{display_id} cannot be cancelled because it is already {order.status}."

        order.status = "cancelled"
        db.commit()
        return f"✅ Order #{display_id} has been cancelled successfully."
    finally:
        db.close()


def request_refund_text(customer_id: int, order_id: int, reason: str = "Customer requested refund") -> str:
    db = _get_db()
    try:
        order = _find_order(db, customer_id, order_id)
        if not order:
            return "I could not find that order in your account."

        display_id = _display_order_number(db, customer_id, order.order_id)
        product_name = _product_name(db, order)

        if order.status != "delivered":
            return (
                f"Order #{display_id} for {product_name} is still {order.status}, "
                "so a return/refund request cannot be created yet. "
                "Returns and refunds are available after delivery. If this order is still processing, you can cancel it instead."
            )

        existing = (
            db.query(Refund)
            .filter(Refund.order_id == order.order_id, Refund.customer_id == customer_id)
            .first()
        )
        if existing:
            return f"A refund for order #{display_id} is already {existing.status}."

        refund = Refund(
            order_id=order.order_id,
            customer_id=customer_id,
            amount=order.total_price,
            reason=reason,
            status="pending",
            requested_at=datetime.utcnow(),
        )
        db.add(refund)
        order.status = "refund_initiated"
        db.commit()
        return f"✅ Refund request created for order #{display_id}. Amount: {_money(order.total_price)}. Status: pending."
    finally:
        db.close()

def _clean_address_text(value: str | None) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def _looks_like_real_delivery_address(address: str | None) -> bool:
    """
    Prevents questions like:
    'Can I update address for order #2?'
    from being saved as delivery address.
    """
    address = _clean_address_text(address)
    lower = address.lower()

    if not address:
        return False

    if address.endswith("?"):
        return False

    if lower.startswith(("can i", "can you", "could i", "is it possible", "when can", "how can")):
        return False

    if re.fullmatch(r"(order\s*#?\s*\d+|#\d+)", lower):
        return False

    if len(address) < 12:
        return False

    address_signals = [
        ",",
        "near",
        "road",
        "street",
        "house",
        "flat",
        "apartment",
        "building",
        "nagar",
        "city",
        "kerala",
        "india",
        "japan",
        "station",
        "pin",
        "pincode",
    ]

    has_digit = any(ch.isdigit() for ch in address)
    has_signal = any(signal in lower for signal in address_signals)

    return has_digit or has_signal


def _display_address(address: str | None) -> str:
    address = _clean_address_text(address)

    if _looks_like_real_delivery_address(address):
        return address

    return "not available / needs update"

def update_address_text(customer_id: int, order_id: int, new_address: str) -> str:
    """
    Updates delivery address only if:
    1. the order belongs to the customer
    2. the order is still processing
    3. the new address looks like a real address
    """
    new_address = _clean_address_text(new_address)

    if not _looks_like_real_delivery_address(new_address):
        return (
            "I can update the delivery address, but I need the actual new address.\n\n"
            f"Please send it like this:\n"
            f"Update address for order #{order_id} to Nandana R, Near Calicut University, "
            "Thenhipalam, Malappuram, Kerala"
        )

    db = SessionLocal()

    try:
        order = (
            db.query(Order)
            .filter(Order.customer_id == customer_id, Order.order_id == order_id)
            .first()
        )

        if not order:
            return "I could not find that order in your account."

        product = db.query(Product).filter(Product.product_id == order.product_id).first()
        product_name = product.name if product else f"order #{order_id}"

        status = (order.status or "").lower()

        if status != "processing":
            return (
                f"Order #{order_id} for {product_name} cannot be updated because "
                f"its current status is {order.status}. Address updates are allowed "
                "only while the order is processing."
            )

        order.delivery_address = new_address
        db.commit()

        return (
            f"✅ Delivery address for order #{order_id} updated successfully.\n\n"
            f"Product: {product_name}\n"
            f"New delivery address: {new_address}"
        )

    finally:
        db.close()

def simple_customer_support_reply(customer_id: int, message: str) -> str:
    """
    Rule-based support reply used when no external LLM is configured.

    This version fixes:
    - "I don't want to cancel it" being treated as a cancellation request
    - cancelled order + customer still wants product
    - weak order help responses
    - better document/image mention handling
    """
    raw_message = message or ""
    text = raw_message.lower()
    order_id = extract_order_id_from_message(text)

    def wants_product_after_cancel() -> bool:
        return any(
            phrase in text
            for phrase in [
                "i want the product",
                "want the product",
                "need the product",
                "still want it",
                "still need it",
                "don't want to cancel",
                "dont want to cancel",
                "do not want to cancel",
                "i did not cancel",
                "didn't cancel",
                "cancelled by mistake",
                "canceled by mistake",
            ]
        )

    def get_order_details(order_number: int):
        db = _get_db()
        try:
            order = _find_order(db, customer_id, order_number)
            if not order:
                return None, None, None

            display_id = _display_order_number(db, customer_id, order.order_id)
            product_name = _product_name(db, order)
            return order, display_id, product_name
        finally:
            db.close()

    # 1. Show/list orders
    if any(phrase in text for phrase in ["show my orders", "list my orders", "my orders"]):
        return order_history_text(customer_id)

    # 2. Very important fix:
    # This must come BEFORE normal cancellation logic.
    if order_id and wants_product_after_cancel():
        order, display_id, product_name = get_order_details(order_id)

        if not order:
            return "I could not find that order in your account."

        tracking = order.tracking_id or "not generated yet"
        address = order.delivery_address or "N/A"
        eta = _format_eta(order)

        if order.status == "cancelled":
            return (
                f"I understand. You still want the product, but order #{display_id} for {product_name} is already cancelled.\n\n"
                f"Order details:\n"
                f"- Product: {product_name}\n"
                f"- Current status: cancelled\n"
                f"- Tracking ID: {tracking}\n"
                f"- Delivery address: {address}\n"
                f"- Estimated delivery: not available because the order was cancelled\n\n"
                f"A cancelled order cannot be shipped using the same order ID. You have two options:\n"
                f"1. Place a new order for {product_name} from the Shop page.\n"
                f"2. If you did not cancel this order yourself, create a support ticket so an agent can review why it was cancelled.\n\n"
                f"Recommended next step: place a new order if you still want the product."
            )

        return (
            f"I checked order #{display_id} for {product_name}.\n\n"
            f"Current status: {order.status}\n"
            f"Tracking ID: {tracking}\n"
            f"Estimated delivery: {eta}\n"
            f"Delivery address: {address}\n\n"
            f"Since this order is not cancelled, you can continue tracking it from My Orders or ask me for delivery help."
        )

    # 3. Refund / return intent
    if any(word in text for word in ["refund", "return", "money back"]):
        if not order_id:
            return "Please mention which order you want to refund, for example: refund order 1."

        return request_refund_text(customer_id, order_id, raw_message)

    # 4. Real cancellation intent
    # Avoid treating "don't want to cancel" as cancellation.
    negative_cancel = any(
        phrase in text
        for phrase in [
            "don't want to cancel",
            "dont want to cancel",
            "do not want to cancel",
            "not cancel",
        ]
    )

    if not negative_cancel and any(word in text for word in ["cancel", "cancellation"]):
        if not order_id:
            return "Please mention which order you want to cancel, for example: cancel order 1."

        return cancel_order_text(customer_id, order_id)

    # 5. Address update
    if any(word in text for word in ["address", "delivery address", "change address", "update address"]):
        if not order_id:
            return "Please mention which order address you want to update, for example: update address for order 1 to your new address."

        new_address = ""

        if " to " in raw_message:
            new_address = raw_message.split(" to ", 1)[1].strip()
        elif ":" in raw_message:
            new_address = raw_message.split(":", 1)[1].strip()

        return update_address_text(customer_id, order_id, new_address)

    # 6. File / attachment mention
    if any(word in text for word in ["screenshot", "image", "photo", "pdf", "document", "invoice", "attachment"]):
        if order_id:
            return (
                f"I can review the uploaded file together with order #{order_id}. "
                f"If the file shows wrong product, damage, payment proof, or delivery issue, I recommend creating a support ticket with the attachment so the evidence is stored."
            )

        return (
            "I can use uploaded screenshots, product photos, invoices, or documents as support evidence. "
            "Please mention the related order number so I can connect the file with the correct order."
        )

    # 7. Tracking / status / delivery / general order help
    if order_id and any(
        word in text
        for word in ["where", "track", "tracking", "arrival", "arrive", "delivery", "status", "help", "product"]
    ):
        return order_status_text(customer_id, order_id)

    if order_id:
        return order_status_text(customer_id, order_id)

    return (
        "I can help with your ecommerce orders. Try one of these:\n"
        "- show my orders\n"
        "- track order 1\n"
        "- cancel order 1\n"
        "- refund order 1\n"
        "- update address for order 1 to your new address\n\n"
        "You can also upload an invoice, screenshot, product photo, or PDF as evidence when creating a ticket."
    )

@tool
def get_order_status(customer_id: int, order_id: int) -> str:
    """Get the status, tracking ID and delivery date for one customer order."""
    return order_status_text(customer_id, order_id)


@tool
def get_order_history(customer_id: int) -> str:
    """List recent orders for a customer."""
    return order_history_text(customer_id)


@tool
def cancel_order(customer_id: int, order_id: int) -> str:
    """Cancel a customer order if it is still processing."""
    return cancel_order_text(customer_id, order_id)


@tool
def request_refund(customer_id: int, order_id: int, reason: str) -> str:
    """Request a refund for a delivered customer order."""
    return request_refund_text(customer_id, order_id, reason)


@tool
def update_delivery_address(customer_id: int, order_id: int, new_address: str) -> str:
    """Update the delivery address for a processing customer order."""
    return update_address_text(customer_id, order_id, new_address)


ALL_TOOLS = [
    get_order_status,
    get_order_history,
    cancel_order,
    request_refund,
    update_delivery_address,
]


def find_orders_by_product(customer_id: int, product_query: str) -> list[dict]:
    db = _get_db()
    try:
        q = (product_query or "").lower()
        stopwords = {
            "i", "me", "my", "the", "a", "an", "to", "for", "want", "return",
            "refund", "order", "product", "item", "received", "damaged", "when",
            "why", "was", "is", "it", "because", "issue", "before", "previously",
        }
        query_tokens = {
            token
            for token in re.findall(r"[a-z0-9]+", q)
            if len(token) >= 3 and token not in stopwords
        }
        results = []
        orders = _customer_orders(db, customer_id)
        for order in orders:
            product = db.query(Product).filter(Product.product_id == order.product_id).first()
            name = (product.name if product else "").lower()
            name_tokens = set(re.findall(r"[a-z0-9]+", name))
            if q.strip() and q.strip() in name:
                matched = True
            else:
                matched = bool(query_tokens & name_tokens)
            if matched:
                results.append({
                    "order_id": order.order_id,
                    "display_order_id": _display_order_number(db, customer_id, order.order_id),
                    "product_name": product.name if product else "",
                    "status": order.status,
                })
        return results
    finally:
        db.close()


@tool
def reorder(customer_id: int, order_id: int) -> str:
    """Create a simple reorder by copying the main product and placing a new processing order."""
    db = _get_db()
    try:
        order = _find_order(db, customer_id, order_id)
        if not order:
            return "I could not find that order in your account."

        product = db.query(Product).filter(Product.product_id == order.product_id).first()
        if not product:
            return "Original product information not available for reorder."

        now = datetime.utcnow()
        new_order = Order(
            customer_id=customer_id,
            product_id=order.product_id,
            quantity=order.quantity,
            total_price=order.total_price,
            status="processing",
            payment_status="paid",
            payment_method="demo_upi",
            delivery_address=order.delivery_address,
            tracking_id=None,
            order_date=now,
            estimated_delivery=now + timedelta(days=5),
        )
        db.add(new_order)
        db.flush()

        db.add(OrderItem(order_id=new_order.order_id, product_id=product.product_id, product_name=product.name, quantity=order.quantity, price=product.price))
        db.add(Payment(order_id=new_order.order_id, customer_id=customer_id, amount=new_order.total_price, method="demo_upi", status="success", transaction_id=f"REORDER-{now.strftime('%Y%m%d%H%M%S')}-{new_order.order_id}"))
        db.commit()

        display_id = _display_order_number(db, customer_id, new_order.order_id)
        return f"Reorder created: Order #{display_id} for {product.name}. It is now processing."
    finally:
        db.close()


ALL_TOOLS.append(reorder)


def address_update_check_text(customer_id: int, order_id: int) -> str:
    """
    Checks whether an order address can be updated.
    This does NOT update the address.
    """
    db = SessionLocal()

    try:
        order = (
            db.query(Order)
            .filter(Order.customer_id == customer_id, Order.order_id == order_id)
            .first()
        )

        if not order:
            return "I could not find that order in your account."

        product = db.query(Product).filter(Product.product_id == order.product_id).first()
        product_name = product.name if product else f"order #{order_id}"

        status = (order.status or "").lower()
        current_address = _display_address(order.delivery_address)

        if status == "processing":
            return (
                f"Yes. Order #{order_id} for {product_name} is still processing, "
                "so the delivery address can be updated.\n\n"
                f"Current saved address: {current_address}\n\n"
                f"Send the new address like this:\n"
                f"Update address for order #{order_id} to Nandana R, Near Calicut University, "
                "Thenhipalam, Malappuram, Kerala"
            )

        if status == "shipped":
            return (
                f"Order #{order_id} for {product_name} has already been shipped, "
                "so the delivery address cannot be updated automatically.\n\n"
                f"Current saved address: {current_address}\n\n"
                "I can create a support ticket for manual delivery review."
            )

        if status == "delivered":
            return (
                f"Order #{order_id} for {product_name} is already delivered, "
                "so the delivery address cannot be changed for this order."
            )

        if status == "cancelled":
            return (
                f"Order #{order_id} for {product_name} is cancelled, "
                "so there is no active delivery address to update."
            )

        return (
            f"Order #{order_id} for {product_name} is currently {order.status}. "
            "Address update is allowed only while the order is processing."
        )

    finally:
        db.close()

def order_address_text(customer_id: int, order_id: int) -> str:
    """
    Shows only the saved delivery address for an order.
    Used when user asks:
    - show my current address
    - what is my delivery address
    - order #2 after asking current address
    """
    db = SessionLocal()

    try:
        order = (
            db.query(Order)
            .filter(Order.customer_id == customer_id, Order.order_id == order_id)
            .first()
        )

        if not order:
            return "I could not find that order in your account."

        product = db.query(Product).filter(Product.product_id == order.product_id).first()
        product_name = product.name if product else f"order #{order_id}"

        current_address = (
            getattr(order, "delivery_address", None)
            or getattr(order, "address", None)
            or "not available"
        )

        status = (order.status or "").lower()

        base = (
            f"The current saved delivery address for order #{order_id} is:\n\n"
            f"{current_address}\n\n"
            f"Product: {product_name}\n"
            f"Order status: {order.status}\n\n"
        )

        if status == "processing":
            return (
                base
                + f"This order is still processing, so the address can still be updated.\n\n"
                + f"To update it, send:\n"
                + f"Update address for order #{order_id} to <new address>"
            )

        if status == "shipped":
            return (
                base
                + "This order has already been shipped, so the address cannot be updated automatically. "
                + "A support ticket is required for manual delivery review."
            )

        if status == "delivered":
            return (
                base
                + "This order is already delivered, so the delivery address cannot be changed for this order."
            )

        if status == "cancelled":
            return (
                base
                + "This order is cancelled, so there is no active delivery address to update."
            )

        return (
            base
            + "Address update is allowed only while the order is processing."
        )

    finally:
        db.close()

def bulk_update_processing_order_addresses_text(
    customer_id: int,
    new_address: str | None = None,
) -> str:
    """
    Handles:
    - I want to update every order's address
    - Update all eligible orders to <new address>

    Only processing orders are eligible.
    Shipped/delivered/cancelled orders are not updated.
    """
    db = SessionLocal()

    try:
        orders = (
            db.query(Order)
            .filter(Order.customer_id == customer_id)
            .order_by(Order.order_id.asc())
            .all()
        )

        if not orders:
            return "I could not find any orders in your account."

        eligible = []
        not_eligible = []

        for order in orders:
            product = db.query(Product).filter(Product.product_id == order.product_id).first()
            product_name = product.name if product else f"Order #{order.order_id}"

            row = {
                "order_id": order.order_id,
                "product_name": product_name,
                "status": order.status or "unknown",
            }

            if (order.status or "").lower() == "processing":
                eligible.append(row)
            else:
                not_eligible.append(row)

        if not new_address:
            eligible_text = (
                "\n".join(
                    f"- Order #{item['order_id']} — {item['product_name']} — {item['status']}"
                    for item in eligible
                )
                if eligible
                else "None"
            )

            blocked_text = (
                "\n".join(
                    f"- Order #{item['order_id']} — {item['product_name']} — {item['status']}"
                    for item in not_eligible
                )
                if not_eligible
                else "None"
            )

            return (
                "I can update the delivery address only for orders that are still processing.\n\n"
                f"Eligible for address update:\n{eligible_text}\n\n"
                f"Not eligible for address update:\n{blocked_text}\n\n"
                "Please send the new address like this:\n"
                "Update all eligible orders to Nandana R, Near Calicut University, Thenhipalam, Malappuram, Kerala"
            )

        if not _looks_like_real_delivery_address(new_address):
            return (
                "I can update all eligible processing orders, but I need the actual new delivery address.\n\n"
                "Please send it like this:\n"
                "Update all eligible orders to Nandana R, Near Calicut University, Thenhipalam, Malappuram, Kerala"
            )

        if not eligible:
            blocked_text = "\n".join(
                f"- Order #{item['order_id']} — {item['product_name']} — {item['status']}"
                for item in not_eligible
            )

            return (
                "No active processing orders are available for address update.\n\n"
                f"Orders not eligible:\n{blocked_text}"
            )

        updated_lines = []

        for item in eligible:
            order = (
                db.query(Order)
                .filter(
                    Order.customer_id == customer_id,
                    Order.order_id == item["order_id"],
                )
                .first()
            )

            if order:
                order.delivery_address = new_address
                updated_lines.append(
                    f"- Order #{item['order_id']} — {item['product_name']}"
                )

        db.commit()

        blocked_text = (
            "\n".join(
                f"- Order #{item['order_id']} — {item['product_name']} — {item['status']}"
                for item in not_eligible
            )
            if not_eligible
            else "None"
        )

        return (
            "✅ Delivery address updated for all eligible processing orders.\n\n"
            f"New delivery address:\n{new_address}\n\n"
            f"Updated orders:\n{chr(10).join(updated_lines)}\n\n"
            f"Not updated because they are not processing:\n{blocked_text}"
        )

    finally:
        db.close()
