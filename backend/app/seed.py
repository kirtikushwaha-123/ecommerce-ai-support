from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from .models import User, Order, Ticket, Message
from .auth import hash_password

def seed_database(db: Session):
    if db.query(User).first():
        return

    now = datetime.now(timezone.utc)
    alice = User(name="Alice Sharma", email="alice@example.com", password_hash=hash_password("Customer@123"), role="customer")
    bob = User(name="Bob Verma", email="bob@example.com", password_hash=hash_password("Customer@123"), role="customer")
    agent = User(name="Priya Nair (Support)", email="agent@example.com", password_hash=hash_password("Agent@123"), role="agent")
    admin = User(name="Admin Lead", email="admin@example.com", password_hash=hash_password("Admin@123"), role="admin")
    db.add_all([alice, bob, agent, admin])
    db.flush()

    orders = [
        # Eligible auto-refund (<= ₹5000, within 7-day electronics window)
        Order(id="ORD-1001", customer_id=alice.id, status="delivered", delivery_date=now - timedelta(days=2), total_amount=2499.0, item_name="Wireless Earbuds Pro", category="Electronics"),
        # High-value > ₹5000 (triggers human escalation)
        Order(id="ORD-1002", customer_id=alice.id, status="delivered", delivery_date=now - timedelta(days=3), total_amount=14999.0, item_name="Noise-Cancelling Headphones", category="Electronics"),
        # Expired return window (delivered 20 days ago)
        Order(id="ORD-1003", customer_id=alice.id, status="delivered", delivery_date=now - timedelta(days=20), total_amount=1899.0, item_name="Running Shoes", category="Fashion"),
        # Belongs to Bob (for IDOR / access control testing)
        Order(id="ORD-2001", customer_id=bob.id, status="delivered", delivery_date=now - timedelta(days=1), total_amount=3200.0, item_name="Coffee Maker", category="Home"),
    ]
    db.add_all(orders)
    db.flush()

    t1 = Ticket(customer_id=alice.id, order_id="ORD-1001", subject="Left earbud not charging", description="Received 2 days ago, left bud dead.", category="Electronics", status="open", priority="medium")
    db.add(t1)
    db.flush()
    db.add(Message(ticket_id=t1.id, sender_type="customer", content="Left earbud is not charging on ORD-1001."))
    db.commit()