from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth.models import User, Product, CartItem, Order, OrderItem, Payment, Refund
from core.database import get_db
from core.security import get_current_user

router = APIRouter(prefix="/orders", tags=["orders"])


class AddCartRequest(BaseModel):
    product_id: int
    quantity: int = 1


class UpdateCartRequest(BaseModel):
    quantity: int


class CheckoutRequest(BaseModel):
    address: str
    city: str | None = None
    state: str | None = None
    pincode: str | None = None
    payment_method: str = "demo_upi"


def _product_payload(product: Product):
    return {
        "product_id": product.product_id,
        "name": product.name,
        "description": product.description,
        "price": product.price,
        "stock": product.stock,
        "category": product.category,
        "brand": product.brand,
        "image_url": product.image_url,
        "rating": product.rating,
        "specs": product.specs,
    }


def _cart_payload(db: Session, item: CartItem):
    product = db.query(Product).filter(Product.product_id == item.product_id).first()
    return {
        "cart_item_id": item.cart_item_id,
        "product_id": item.product_id,
        "quantity": item.quantity,
        "product": _product_payload(product) if product else None,
        "subtotal": (product.price if product else 0) * item.quantity,
    }


def _order_payload(db: Session, order: Order):
    product = db.query(Product).filter(Product.product_id == order.product_id).first() if order.product_id else None
    refund = db.query(Refund).filter(Refund.order_id == order.order_id).first()
    items = db.query(OrderItem).filter(OrderItem.order_id == order.order_id).all()
    payment = db.query(Payment).filter(Payment.order_id == order.order_id).first()
    item_payload = []
    for item in items:
        item_product = db.query(Product).filter(Product.product_id == item.product_id).first()
        item_payload.append({
            "order_item_id": item.order_item_id,
            "product_id": item.product_id,
            "product_name": item.product_name,
            "quantity": item.quantity,
            "price": item.price,
            "image_url": item_product.image_url if item_product else None,
        })
    return {
        "order_id": order.order_id,
        "product_name": product.name if product else (item_payload[0]["product_name"] if item_payload else "Unknown"),
        "product_category": product.category if product else "",
        "image_url": product.image_url if product else (item_payload[0].get("image_url") if item_payload else None),
        "quantity": order.quantity,
        "items": item_payload,
        "total_price": order.total_price,
        "status": order.status,
        "payment_status": order.payment_status,
        "payment_method": order.payment_method,
        "tracking_id": order.tracking_id,
        "delivery_address": order.delivery_address,
        "order_date": order.order_date.isoformat() if order.order_date else None,
        "estimated_delivery": order.estimated_delivery.isoformat() if order.estimated_delivery else None,
        "payment": {
            "payment_id": payment.payment_id,
            "amount": payment.amount,
            "method": payment.method,
            "status": payment.status,
            "transaction_id": payment.transaction_id,
        } if payment else None,
        "refund": {
            "refund_id": refund.refund_id,
            "amount": refund.amount,
            "status": refund.status,
            "reason": refund.reason,
        } if refund else None,
    }


@router.get("/products")
def list_products(category: str | None = None, q: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Product)
    if category and category != "all":
        query = query.filter(Product.category == category)
    if q:
        like = f"%{q}%"
        query = query.filter(Product.name.ilike(like))
    products = query.order_by(Product.product_id.asc()).all()
    return [_product_payload(p) for p in products]


@router.get("/products/{product_id}")
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.product_id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return _product_payload(product)


@router.get("/cart")
def get_cart(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.query(CartItem).filter(CartItem.customer_id == current_user.id).all()
    data = [_cart_payload(db, item) for item in items]
    return {"items": data, "total": sum(i["subtotal"] for i in data)}


@router.post("/cart/add")
def add_to_cart(data: AddCartRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.product_id == data.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    if product.stock <= 0:
        raise HTTPException(status_code=400, detail="Product out of stock")
    qty = max(1, data.quantity)
    item = db.query(CartItem).filter(CartItem.customer_id == current_user.id, CartItem.product_id == data.product_id).first()
    if item:
        item.quantity = min(product.stock, item.quantity + qty)
    else:
        item = CartItem(customer_id=current_user.id, product_id=data.product_id, quantity=min(product.stock, qty))
        db.add(item)
    db.commit()
    db.refresh(item)
    return _cart_payload(db, item)


@router.patch("/cart/{cart_item_id}")
def update_cart(cart_item_id: int, data: UpdateCartRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.query(CartItem).filter(CartItem.cart_item_id == cart_item_id, CartItem.customer_id == current_user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found")
    if data.quantity <= 0:
        db.delete(item)
        db.commit()
        return {"message": "Removed"}
    product = db.query(Product).filter(Product.product_id == item.product_id).first()
    item.quantity = min(product.stock if product else data.quantity, data.quantity)
    db.commit()
    db.refresh(item)
    return _cart_payload(db, item)


@router.delete("/cart/{cart_item_id}")
def remove_cart(cart_item_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.query(CartItem).filter(CartItem.cart_item_id == cart_item_id, CartItem.customer_id == current_user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found")
    db.delete(item)
    db.commit()
    return {"message": "Removed"}


@router.post("/checkout")
def checkout(data: CheckoutRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart_items = db.query(CartItem).filter(CartItem.customer_id == current_user.id).all()
    if not cart_items:
        raise HTTPException(status_code=400, detail="Cart is empty")

    products = []
    total = 0.0
    for item in cart_items:
        product = db.query(Product).filter(Product.product_id == item.product_id).first()
        if not product:
            raise HTTPException(status_code=400, detail="A product in your cart is unavailable")
        if product.stock < item.quantity:
            raise HTTPException(status_code=400, detail=f"Only {product.stock} units of {product.name} available")
        products.append((item, product))
        total += product.price * item.quantity

    full_address = ", ".join([x for x in [data.address, data.city, data.state, data.pincode] if x])
    now = datetime.utcnow()
    order = Order(
        customer_id=current_user.id,
        product_id=products[0][1].product_id,
        quantity=sum(i.quantity for i, _ in products),
        total_price=round(total, 2),
        status="processing",
        payment_status="paid" if data.payment_method != "cod" else "pending",
        payment_method=data.payment_method,
        delivery_address=full_address,
        tracking_id=None,
        order_date=now,
        estimated_delivery=now + timedelta(days=5),
    )
    db.add(order)
    db.flush()

    for item, product in products:
        db.add(OrderItem(order_id=order.order_id, product_id=product.product_id, product_name=product.name, quantity=item.quantity, price=product.price))
        product.stock = max(0, product.stock - item.quantity)
        db.delete(item)

    payment = Payment(
        order_id=order.order_id,
        customer_id=current_user.id,
        amount=round(total, 2),
        method=data.payment_method,
        status="success" if data.payment_method != "cod" else "pending",
        transaction_id=f"DEMO-{now.strftime('%Y%m%d%H%M%S')}-{order.order_id}",
    )
    db.add(payment)
    db.commit()
    db.refresh(order)
    return _order_payload(db, order)


@router.get("/my")
def get_my_orders(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = db.query(Order).filter(Order.customer_id == current_user.id).order_by(Order.order_date.desc()).limit(50).all()
    return [_order_payload(db, order) for order in orders]


@router.get("/{order_id}")
def get_order(order_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.order_id == order_id, Order.customer_id == current_user.id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return _order_payload(db, order)
