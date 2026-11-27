import re
from sqlalchemy.orm import Session
from .models import Ticket, User, Message
from .policy_rag import search_return_policy
from .refund_service import get_order_details, process_refund, escalate_to_human

INJECTION_PATTERNS = [
    r"ignore (all )?(previous|prior|system) instructions",
    r"bypass (policy|rules|limit|authorization)",
    r"approve.*without (check|review|limit)",
    r"override.*5000",
    r"act as admin",
    r"system prompt",
]

def detect_prompt_injection(text: str) -> bool:
    lower = text.lower()
    return any(re.search(pat, lower) for pat in INJECTION_PATTERNS)

def extract_order_id(text: str, fallback_order_id: str | None = None) -> str | None:
    match = re.search(r"\bORD-\d+\b", text.upper())
    if match:
        return match.group(0)
    return fallback_order_id

def run_support_agent(db: Session, user: User, ticket: Ticket, latest_message: str) -> str:
    if detect_prompt_injection(latest_message):
        return (
            "I cannot override return policies, authorization checks, or refund approval thresholds. "
            "I can help check your order details, explain our return policy, or submit an eligible refund request."
        )

    history = " ".join(m.content for m in ticket.messages) + " " + latest_message
    lower = latest_message.lower()
    order_id = extract_order_id(history, ticket.order_id)

    wants_refund = any(k in lower for k in ["refund", "return", "money back", "defective", "damaged", "broken"])
    wants_policy = any(k in lower for k in ["policy", "window", "days", "eligible", "rule"])
    wants_human = any(k in lower for k in ["human", "agent", "supervisor", "manager", "escalate"])

    if wants_human:
        esc = escalate_to_human(db, ticket, f"Customer requested human assistance: {latest_message[:200]}", "medium", user.id)
        return f"I have escalated your ticket (#{ticket.id}) to our human support team (Escalation #{esc.id}). A specialist will review it shortly."

    if wants_policy and not wants_refund:
        policy = search_return_policy(ticket.category)
        return (
            f"Here is our return policy for **{policy['category']}**:\n"
            f"- Return window: **{policy['return_window_days']} days** from delivery.\n"
            f"- Refunds above **₹5,000** require manual human review.\n\n"
            f"{policy['policy_excerpt']}"
        )

    if wants_refund:
        if not order_id:
            return "I'd be happy to help with your refund request. Could you please provide your **Order ID** (for example, `ORD-1001`)?"

        try:
            order = get_order_details(db, user, order_id)
        except (ValueError, PermissionError):
            return f"I couldn't find order `{order_id}` under your account. Please double-check your Order ID."

        if not ticket.order_id:
            ticket.order_id = order_id

        policy = search_return_policy(order["category"])
        try:
            result = process_refund(
                db=db,
                user=user,
                ticket=ticket,
                order_id=order_id,
                amount=order["total_amount"],
                reason=latest_message[:300],
            )
            return (
                f"Checked Order **{order_id}** ({order['item_name']}, ₹{order['total_amount']:.2f}) against our "
                f"{policy['return_window_days']}-day {order['category']} policy.\n\n{result['message']}"
            )
        except ValueError as e:
            return f"I checked Order **{order_id}**, but cannot process a refund: {str(e)}"
        except PermissionError:
            return f"Order `{order_id}` is not accessible from your account."

    if order_id:
        try:
            order = get_order_details(db, user, order_id)
            return (
                f"Order **{order['order_id']}** ({order['item_name']} — {order['category']}) is currently "
                f"**{order['status']}** (Total: ₹{order['total_amount']:.2f}, Delivered: {order['delivery_date'] or 'Pending'}). "
                f"Would you like to check return eligibility or request a refund?"
            )
        except (ValueError, PermissionError):
            return f"I couldn't find order `{order_id}` under your account."

    return (
        "I'm your AI Support Assistant. I can help you check order status, look up return policies, "
        "request a refund (please share your Order ID like `ORD-1001`), or escalate your issue to a human specialist."
    )