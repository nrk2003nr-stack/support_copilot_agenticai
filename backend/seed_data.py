from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from core.database import Base, engine, SessionLocal
from core.security import hash_password
from auth.models import User, UserRole, Product, Order, OrderItem, Payment, Refund
from tickets.models import Ticket, Message, TicketStatus, TicketPriority, Channel, MessageRole, KnowledgeEntry


def get_or_create_user(db: Session, email: str, full_name: str, role: UserRole) -> User:
    user = db.query(User).filter(User.email == email).first()
    if user:
        return user
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password("password123"),
        role=role,
        preferred_language="en",
    )
    db.add(user)
    db.flush()
    return user


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        customer = get_or_create_user(db, "customer@example.com", "Test Customer", UserRole.user)
        agent = get_or_create_user(db, "agent@example.com", "Support Agent", UserRole.agent)
        admin = get_or_create_user(db, "admin@example.com", "Admin User", UserRole.admin)

        products_data = [
            (1, "Nova X1 Smartphone", "6.7-inch AMOLED phone with 5G, 128GB storage, and 50MP camera", 24999.00, 40, "Mobiles", "Nova", "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=900&q=80", 4.7, "5G | 128GB | 50MP Camera | 5000mAh"),
            (2, "AeroBook Pro Laptop", "Lightweight performance laptop for students and developers", 64999.00, 18, "Laptops", "AeroBook", "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=80", 4.8, "16GB RAM | 512GB SSD | 14-inch display"),
            (3, "PulsePods Wireless Earbuds", "Noise-cancelling earbuds with 32-hour battery backup", 3999.00, 75, "Audio", "Pulse", "https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?auto=format&fit=crop&w=900&q=80", 4.5, "ANC | 32hr Battery | Type-C Fast Charge"),
            (4, "FitCore Smart Watch", "Bluetooth calling smartwatch with health tracking", 3499.00, 55, "Wearables", "FitCore", "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80", 4.4, "AMOLED | Heart Rate | SpO2 | Bluetooth Calling"),
            (5, "VisionTab 10 Tablet", "10-inch tablet for notes, classes, and entertainment", 18999.00, 25, "Tablets", "Vision", "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=900&q=80", 4.3, "10-inch | 6GB RAM | Stylus Support"),
            (6, "VoltMax Power Bank", "20000mAh fast-charging power bank", 1799.00, 90, "Accessories", "VoltMax", "https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=900&q=80", 4.4, "20000mAh | 22.5W | Dual Output"),
            (7, "TypeMaster Mechanical Keyboard", "RGB mechanical keyboard for coding and gaming", 2999.00, 35, "Accessories", "TypeMaster", "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80", 4.6, "Blue Switches | RGB | USB-C"),
            (8, "GlideX Gaming Mouse", "High precision wireless gaming mouse", 1499.00, 60, "Accessories", "GlideX", "https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=80", 4.5, "12000 DPI | Wireless | 6 Buttons"),
            (9, "BassBox Bluetooth Speaker", "Portable speaker with deep bass and waterproof design", 2499.00, 45, "Audio", "BassBox", "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=900&q=80", 4.2, "IPX7 | 18hr Battery | Deep Bass"),
            (10, "Urban Laptop Backpack", "Water-resistant backpack with laptop compartment", 1299.00, 70, "Accessories", "Urban", "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=80", 4.5, "Water Resistant | 25L | 15.6-inch Laptop"),
        ]
        for product_id, name, description, price, stock, category, brand, image_url, rating, specs in products_data:
            product = db.query(Product).filter(Product.product_id == product_id).first()
            if not product:
                db.add(Product(
                    product_id=product_id,
                    name=name,
                    description=description,
                    price=price,
                    stock=stock,
                    category=category,
                    brand=brand,
                    image_url=image_url,
                    rating=rating,
                    specs=specs,
                ))
            else:
                product.name = name
                product.description = description
                product.price = price
                product.stock = stock
                product.category = category
                product.brand = brand
                product.image_url = image_url
                product.rating = rating
                product.specs = specs
        db.flush()

        if db.query(Order).filter(Order.customer_id == customer.id).count() == 0:
            now = datetime.utcnow()
            orders = [
                Order(customer_id=customer.id, product_id=1, quantity=1, total_price=2499.00, status="shipped", delivery_address="Kozhikode, Kerala", tracking_id="TRK1001", order_date=now - timedelta(days=2), estimated_delivery=now + timedelta(days=3)),
                Order(customer_id=customer.id, product_id=2, quantity=1, total_price=3499.00, status="processing", delivery_address="Kozhikode, Kerala", tracking_id=None, order_date=now - timedelta(days=1), estimated_delivery=now + timedelta(days=5)),
                Order(customer_id=customer.id, product_id=3, quantity=2, total_price=1798.00, status="delivered", delivery_address="Kozhikode, Kerala", tracking_id="TRK1003", order_date=now - timedelta(days=10), estimated_delivery=now - timedelta(days=5)),
                Order(customer_id=customer.id, product_id=4, quantity=1, total_price=1299.00, status="processing", delivery_address="Kozhikode, Kerala", tracking_id=None, order_date=now, estimated_delivery=now + timedelta(days=6)),
            ]
            db.add_all(orders)
            db.flush()
            for order in orders:
                product = db.query(Product).filter(Product.product_id == order.product_id).first()
                db.add(OrderItem(order_id=order.order_id, product_id=order.product_id, product_name=product.name if product else "Product", quantity=order.quantity, price=product.price if product else order.total_price))
                db.add(Payment(order_id=order.order_id, customer_id=customer.id, amount=order.total_price, method="demo_upi", status="success", transaction_id=f"SEED-{order.order_id}"))

        kb_entries = [
            ("Refund Policy", "According to our refund policy, customers can request a refund for eligible delivered items within the allowed return period. Damaged or incorrect products can be submitted for return/refund review with the order ID.", "refunds"),
            ("Return Policy", "Returns are available for eligible delivered items. Customers should provide the order ID and reason. Products that are still processing should be cancelled instead of returned.", "refunds"),
            ("Cancellation Policy", "Orders can be cancelled only while they are still processing. Shipped, delivered, cancelled, or refund-initiated orders cannot be cancelled automatically.", "orders"),
            ("Tracking ID Policy", "Tracking IDs are generated after dispatch. Processing orders may not have a tracking ID yet.", "orders"),
            ("Damaged Product Policy", "If a product arrives damaged, the customer should share the order ID so support can create a return/refund request and review proof if needed.", "product_issue"),
            ("Delivery Policy", "Delivery estimates are shown on the order. Delivered-but-not-received issues should be reviewed through a support ticket with order ID and evidence.", "delivery"),
            ("Escalation Policy", "Customers can request a human agent at any time. Angry, urgent, low-confidence, or policy-sensitive cases should be escalated to pending_agent.", "escalation"),
            ("How do I track my order?", "Open AI Chat or Orders, then ask with your order ID. The AI can check live order status, tracking ID, and estimated arrival.", "orders"),
            ("When can I request a refund?", "Refunds can be requested after delivery. High-value or policy-sensitive refunds are escalated to an agent.", "refunds"),
            ("Can I cancel an order?", "Orders can be cancelled only while they are still processing. Shipped, delivered, cancelled, or refund-initiated orders cannot be cancelled.", "orders"),
            ("Can I change my delivery address?", "Delivery address can be changed only before shipping while the order is processing. Share the order ID and new address.", "orders"),
            ("Why is my tracking ID not generated yet?", "Tracking ID is usually generated after dispatch. Processing orders may show no tracking yet.", "orders"),
            ("My order says delivered but I did not receive it", "Check with family/neighbors first, then create a ticket with order ID. The case may be escalated for delivery investigation.", "delivery"),
            ("How long does refund approval take?", "Refund requests are reviewed after delivery validation. Standard refunds may be approved faster; suspicious or high-value cases require agent review.", "refunds"),
            ("What if the product is damaged?", "Create a ticket with order ID, description, and photo/invoice attachment. The AI will triage and escalate if needed.", "product_issue"),
            ("Can I talk to a human agent?", "Yes. The AI escalates cases with low confidence, negative sentiment, policy conflict, or manual approval requirements.", "escalation"),
            ("Why was my request escalated?", "Requests can be escalated due to low AI confidence, negative sentiment, refund approval, repeated complaint, or sensitive account issue.", "escalation"),
        ]
        for question, answer, topic in kb_entries:
            existing = db.query(KnowledgeEntry).filter(KnowledgeEntry.question == question).first()
            if not existing:
                db.add(KnowledgeEntry(question=question, answer=answer, topic=topic, status="approved", approved_by=admin.id))

        if db.query(Ticket).count() == 0:
            ticket = Ticket(
                user_id=customer.id,
                agent_id=agent.id,
                title="Demo order tracking question",
                status=TicketStatus.resolved,
                priority=TicketPriority.medium,
                channel=Channel.web,
                sentiment_score=0.1,
                urgency_score=2,
                detected_language="en",
                summary="Customer asked about order tracking and received status update.",
                resolved_at=datetime.utcnow(),
            )
            db.add(ticket)
            db.flush()
            db.add_all([
                Message(ticket_id=ticket.id, user_id=customer.id, role=MessageRole.user, content="Where is my order 1?"),
                Message(ticket_id=ticket.id, role=MessageRole.bot, content="Order #1 is shipped. Tracking ID: TRK1001."),
            ])

        db.commit()
        print("Demo database seeded successfully.")
        print("Customer: customer@example.com / password123")
        print("Agent:    agent@example.com / password123")
        print("Admin:    admin@example.com / password123")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
