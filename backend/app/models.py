from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from .database import Base

def utcnow():
    return datetime.now(timezone.utc)

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), default="customer", nullable=False)  # customer | agent | admin
    created_at = Column(DateTime(timezone=True), default=utcnow)

class Order(Base):
    __tablename__ = "orders"
    id = Column(String(40), primary_key=True, index=True)  # e.g., ORD-1001
    customer_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    status = Column(String(40), nullable=False)  # delivered | shipped | cancelled
    delivery_date = Column(DateTime(timezone=True), nullable=True)
    total_amount = Column(Float, nullable=False)
    item_name = Column(String(200), nullable=False)
    category = Column(String(80), nullable=False)

class Ticket(Base):
    __tablename__ = "tickets"
    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    order_id = Column(String(40), ForeignKey("orders.id"), nullable=True)
    subject = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(80), nullable=False)
    status = Column(String(40), default="open", index=True)  # open | escalated | resolved | closed
    priority = Column(String(20), default="medium")  # low | medium | high
    created_at = Column(DateTime(timezone=True), default=utcnow)

    messages = relationship("Message", back_populates="ticket", cascade="all, delete-orphan")
    escalations = relationship("Escalation", back_populates="ticket", cascade="all, delete-orphan")

class Message(Base):
    __tablename__ = "messages"
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), index=True, nullable=False)
    sender_type = Column(String(30), nullable=False)  # customer | ai_agent | support_staff | system
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    ticket = relationship("Ticket", back_populates="messages")

class Refund(Base):
    __tablename__ = "refunds"
    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(String(40), ForeignKey("orders.id"), index=True, nullable=False)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), index=True, nullable=False)
    amount = Column(Float, nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(40), default="approved", nullable=False)  # pending_approval | approved | rejected
    idempotency_key = Column(String(100), unique=True, nullable=False)
    requested_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

class Escalation(Base):
    __tablename__ = "escalations"
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), index=True, nullable=False)
    summary = Column(Text, nullable=False)
    priority = Column(String(20), default="high")
    assigned_to = Column(Integer, ForeignKey("users.id"), nullable=True)
    decision = Column(String(40), default="pending")  # pending | approved | rejected | info_requested
    internal_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ticket = relationship("Ticket", back_populates="escalations")

class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True, index=True)
    actor_id = Column(Integer, nullable=True)
    action = Column(String(80), nullable=False)
    entity_type = Column(String(50), nullable=False)
    entity_id = Column(String(50), nullable=False)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)