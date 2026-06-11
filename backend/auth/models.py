from sqlalchemy import Column, Integer, String, Boolean, DateTime, Enum, Float, Text, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
import enum
from core.database import Base


class UserRole(str, enum.Enum):
    admin = "admin"
    agent = "agent"
    user = "user"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    role = Column(Enum(UserRole), default=UserRole.user, nullable=False)
    is_active = Column(Boolean, default=True)
    preferred_language = Column(String, default="en")

    # Advanced customer profile fields
    phone = Column(String(30), nullable=True)
    address = Column(String(500), nullable=True)
    city = Column(String(120), nullable=True)
    state = Column(String(120), nullable=True)
    pincode = Column(String(20), nullable=True)
    preferred_contact = Column(String(50), default="email")
    refund_preference = Column(String(80), default="original_payment")
    avatar_url = Column(String(500), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    tickets_created = relationship("Ticket", foreign_keys="Ticket.user_id", back_populates="user")
    tickets_assigned = relationship("Ticket", foreign_keys="Ticket.agent_id", back_populates="agent")
    messages = relationship("Message", back_populates="user")


class Product(Base):
    __tablename__ = "product"

    product_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text)
    price = Column(Float, nullable=False)
    stock = Column(Integer, default=100)
    category = Column(String(100))
    brand = Column(String(120), default="NovaTech")
    image_url = Column(String(500), nullable=True)
    rating = Column(Float, default=4.5)
    specs = Column(Text, nullable=True)


class CartItem(Base):
    __tablename__ = "cart_items"

    cart_item_id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    product_id = Column(Integer, ForeignKey("product.product_id"), nullable=False)
    quantity = Column(Integer, default=1)
    created_at = Column(DateTime, default=datetime.utcnow)


class Order(Base):
    __tablename__ = "orders"

    order_id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), index=True)
    product_id = Column(Integer, ForeignKey("product.product_id"), nullable=True)  # first/main product for compatibility
    quantity = Column(Integer, default=1)
    total_price = Column(Float)
    status = Column(String(30), default="processing")
    payment_status = Column(String(30), default="paid")
    payment_method = Column(String(50), default="demo_upi")
    delivery_address = Column(String(500))
    tracking_id = Column(String(50))
    order_date = Column(DateTime, default=datetime.utcnow)
    estimated_delivery = Column(DateTime)


class OrderItem(Base):
    __tablename__ = "order_items"

    order_item_id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.order_id"), index=True)
    product_id = Column(Integer, ForeignKey("product.product_id"))
    product_name = Column(String(200))
    quantity = Column(Integer, default=1)
    price = Column(Float)


class Payment(Base):
    __tablename__ = "payments"

    payment_id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.order_id"), index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), index=True)
    amount = Column(Float)
    method = Column(String(50), default="demo_upi")
    status = Column(String(30), default="success")
    transaction_id = Column(String(80), nullable=True)
    paid_at = Column(DateTime, default=datetime.utcnow)


class Refund(Base):
    __tablename__ = "refund"

    refund_id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.order_id"))
    customer_id = Column(Integer, ForeignKey("users.id"))
    amount = Column(Float)
    reason = Column(Text)
    status = Column(String(20), default="pending")
    requested_at = Column(DateTime, default=datetime.utcnow)
