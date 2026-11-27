import logging
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from .models import Order, Refund, Escalation, Ticket, AuditLog, User
from .policy_rag import search_return_policy

logger = logging.getLogger("support_app")

def log_audit(db: Session, actor_id: int | None, action: str, entity_type: str, entity_id: str, details: str = ""):
    db.add(AuditLog(actor_id=actor_id, action=action, entity_type=entity_type, entity_id=str(entity_id), details=details))
    logger.info("AUDIT action=%s entity=%s:%s actor=%s details=%s", action, entity_type, entity_id, actor_id, details)

def get_order_details(db: Session, user: User, order_id: str) -> dict:
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise ValueError("Order not found or inaccessible.")
    if user.role == "customer" and order.customer_id != user.id:
        raise PermissionError("Order not found or inaccessible.")
    return {
        "order_id": order.id,
        "status": order.status,
        "delivery_date": order.delivery_date.isoformat() if order.delivery_date else None,
        "total_amount": order.total_amount,
        "item_name": order.item_name,
        "category": order.category,
    }

def escalate_to_human(db: Session, ticket: Ticket, summary: str, priority: str = "high", actor_id: int | None = None) -> Escalation:
    existing = db.query(Escalation).filter(Escalation.ticket_id == ticket.id, Escalation.decision == "pending").first()
    if existing:
        return existing
    esc = Escalation(ticket_id=ticket.id, summary=summary, priority=priority, decision="pending")
    ticket.status = "escalated"
    ticket.priority = priority
    db.add(esc)
    db.flush()
    log_audit(db, actor_id, "ESCALATION_CREATED", "escalation", str(esc.id), summary)
    return esc

def process_refund(
    db: Session,
    user: User,
    ticket: Ticket,
    order_id: str,
    amount: float,
    reason: str,
    idempotency_key: str | None = None,
) -> dict:
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order or (user.role == "customer" and order.customer_id != user.id):
        raise PermissionError("Order not found or inaccessible.")

    idem_key = idempotency_key or f"refund-{order.id}-user-{user.id}"
    existing_refund = db.query(Refund).filter(
        (Refund.idempotency_key == idem_key) | ((Refund.order_id == order.id) & (Refund.status.in_(["approved", "pending_approval"])))
    ).first()
    if existing_refund:
        return {
            "status": "duplicate_prevented",
            "refund_id": existing_refund.id,
            "refund_status": existing_refund.status,
            "message": f"A refund request (#{existing_refund.id}) already exists for order {order.id} with status '{existing_refund.status}'.",
        }

    if order.status != "delivered" or not order.delivery_date:
        raise ValueError(f"Order {order.id} is '{order.status}' and not eligible for refund yet.")

    policy = search_return_policy(order.category)
    delivery_dt = order.delivery_date if order.delivery_date.tzinfo else order.delivery_date.replace(tzinfo=timezone.utc)
    days_since_delivery = (datetime.now(timezone.utc) - delivery_dt).days
    if days_since_delivery > policy["return_window_days"]:
        raise ValueError(
            f"Return window expired: delivered {days_since_delivery} days ago, which exceeds the {policy['return_window_days']}-day window for {order.category}."
        )

    if amount <= 0 or amount > order.total_amount:
        raise ValueError(f"Invalid refund amount ₹{amount}. Must be between ₹1 and ₹{order.total_amount}.")

    # Mandatory rule: > ₹5,000 must be escalated for human approval
    if amount > 5000:
        refund = Refund(
            order_id=order.id,
            ticket_id=ticket.id,
            amount=amount,
            reason=reason,
            status="pending_approval",
            idempotency_key=idem_key,
            requested_by=user.id,
        )
        db.add(refund)
        esc = escalate_to_human(
            db,
            ticket,
            summary=f"High-value refund request of ₹{amount:.2f} for order {order.id} ({order.item_name}). Reason: {reason}",
            priority="high",
            actor_id=user.id,
        )
        db.flush()
        log_audit(db, user.id, "REFUND_ESCALATED", "refund", str(refund.id), f"Amount ₹{amount} > ₹5000")
        return {
            "status": "escalated",
            "refund_id": refund.id,
            "escalation_id": esc.id,
            "message": f"Refund of ₹{amount:.2f} exceeds the ₹5,000 auto-approval limit and has been escalated for human review (Escalation #{esc.id}).",
        }

    refund = Refund(
        order_id=order.id,
        ticket_id=ticket.id,
        amount=amount,
        reason=reason,
        status="approved",
        idempotency_key=idem_key,
        requested_by=user.id,
    )
    log_audit(db, user.id, "REFUND_REQUESTED", "refund", str(refund.id), f"Order {order.id}, amount ₹{amount}")
    ticket.status = "resolved"
    db.add(refund)
    db.flush()
    log_audit(db, user.id, "REFUND_APPROVED", "refund", str(refund.id), f"Auto-approved ₹{amount} for {order.id}")
    return {
        "status": "approved",
        "refund_id": refund.id,
        "message": f"Refund of ₹{amount:.2f} for order {order.id} has been approved and processed (Refund #{refund.id}).",
    }