from datetime import datetime, timezone
from fastapi import FastAPI, Depends, HTTPException, Header, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from .database import Base, engine, get_db, SessionLocal
from .models import User, Order, Ticket, Message, Refund, Escalation
from .schemas import (
    RegisterRequest, LoginRequest, TicketCreate, MessageCreate,
    RefundCreate, EscalationDecision, TicketStatusUpdate
)
from .auth import hash_password, verify_password, create_access_token, get_current_user, require_staff
from .refund_service import process_refund, log_audit
from .agent import run_support_agent
from .seed import seed_database

Base.metadata.create_all(bind=engine)

app = FastAPI(title="DEVOECCOPS E-Commerce AI Support API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()


@app.get("/")
def root():
    return {"message": "DevSecOps E-Commerce AI Support API", "docs": "/docs", "health": "/api/health"}


@app.get("/api/health")
def health():
    return {"status": "ok"}

# --- Auth ---
@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(name=payload.name, email=payload.email, password_hash=hash_password(payload.password), role="customer")
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": create_access_token(user), "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}

@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_access_token(user), "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}

@app.get("/api/auth/me")
def me(user: User = Depends(get_current_user)):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role}

# --- Orders ---
@app.get("/api/orders")
def list_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Order)
    if user.role == "customer":
        q = q.filter(Order.customer_id == user.id)
    return q.all()

# In backend/app/main.py
@app.get("/api/users")
def list_users(staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    users = db.query(User).all()
    return [{"id": u.id, "name": u.name, "email": u.email, "role": u.role, "created_at": u.created_at} for u in users]


# --- Tickets & AI Chat ---
@app.post("/api/tickets", status_code=201)
def create_ticket(payload: TicketCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.order_id:
        order = db.query(Order).filter(Order.id == payload.order_id).first()
        if not order or (user.role == "customer" and order.customer_id != user.id):
            raise HTTPException(status_code=404, detail="Order not found or inaccessible")

    ticket = Ticket(
        customer_id=user.id,
        order_id=payload.order_id,
        subject=payload.subject,
        description=payload.description,
        category=payload.category,
    )
    db.add(ticket)
    db.flush()
    db.add(Message(ticket_id=ticket.id, sender_type="customer", content=payload.description))
    db.flush()

    ai_reply = run_support_agent(db, user, ticket, payload.description)
    db.add(Message(ticket_id=ticket.id, sender_type="ai_agent", content=ai_reply))
    db.commit()
    db.refresh(ticket)
    return {
        "id": ticket.id,
        "customer_id": ticket.customer_id,
        "order_id": ticket.order_id,
        "subject": ticket.subject,
        "description": ticket.description,
        "category": ticket.category,
        "status": ticket.status,
        "priority": ticket.priority,
        "created_at": ticket.created_at,
        "messages": ticket.messages,
    }

@app.get("/api/tickets")
def list_tickets(
    status: str | None = Query(default=None),
    priority: str | None = Query(default=None),
    search: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Ticket)
    if user.role == "customer":
        q = q.filter(Ticket.customer_id == user.id)
    if status:
        q = q.filter(Ticket.status == status)
    if priority:
        q = q.filter(Ticket.priority == priority)
    if search:
        q = q.filter(Ticket.subject.ilike(f"%{search}%"))
    return q.order_by(Ticket.created_at.desc()).all()

@app.get("/api/tickets/{ticket_id}")
def get_ticket(ticket_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket or (user.role == "customer" and ticket.customer_id != user.id):
        raise HTTPException(status_code=404, detail="Ticket not found")
    order = db.query(Order).filter(Order.id == ticket.order_id).first() if ticket.order_id else None
    refunds = db.query(Refund).filter(Refund.ticket_id == ticket.id).all()
    return {
        "ticket": ticket,
        "messages": ticket.messages,
        "escalations": ticket.escalations,
        "order": order,
        "refunds": refunds,
    }

@app.post("/api/tickets/{ticket_id}/messages", status_code=201)
def send_message(ticket_id: int, payload: MessageCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket or (user.role == "customer" and ticket.customer_id != user.id):
        raise HTTPException(status_code=404, detail="Ticket not found")

    sender = "customer" if user.role == "customer" else "support_staff"
    msg = Message(ticket_id=ticket.id, sender_type=sender, content=payload.content)
    db.add(msg)
    db.flush()

    ai_msg = None
    if user.role == "customer":
        ai_reply = run_support_agent(db, user, ticket, payload.content)
        ai_msg = Message(ticket_id=ticket.id, sender_type="ai_agent", content=ai_reply)
        db.add(ai_msg)

    db.commit()
    return {"user_message": msg, "ai_message": ai_msg}

@app.patch("/api/tickets/{ticket_id}")
def update_ticket(ticket_id: int, payload: TicketStatusUpdate, staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket.status = payload.status
    if payload.priority:
        ticket.priority = payload.priority
    log_audit(db, staff.id, "TICKET_UPDATED", "ticket", str(ticket.id), f"status={payload.status}")
    db.commit()
    return ticket

# --- Refunds & Escalations ---
@app.get("/api/refunds")
def list_refunds(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Refund)
    if user.role == "customer":
        q = q.filter(Refund.requested_by == user.id)
    return q.order_by(Refund.created_at.desc()).all()

@app.post("/api/refunds", status_code=201)
def create_refund(
    payload: RefundCreate,
    x_idempotency_key: str | None = Header(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = db.query(Ticket).filter(Ticket.id == payload.ticket_id).first()
    if not ticket or (user.role == "customer" and ticket.customer_id != user.id):
        raise HTTPException(status_code=404, detail="Ticket not found")
    try:
        res = process_refund(
            db, user, ticket, payload.order_id, payload.amount, payload.reason,
            idempotency_key=x_idempotency_key or payload.idempotency_key
        )
        db.commit()
        return res
    except PermissionError as e:
        db.rollback()
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/api/escalations")
def list_escalations(staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    return db.query(Escalation).order_by(Escalation.created_at.desc()).all()

@app.post("/api/escalations/{escalation_id}/review")
def review_escalation(escalation_id: int, payload: EscalationDecision, staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    esc = db.query(Escalation).filter(Escalation.id == escalation_id).first()
    if not esc:
        raise HTTPException(status_code=404, detail="Escalation not found")

    esc.decision = payload.decision
    esc.assigned_to = staff.id
    esc.internal_note = payload.internal_note
    esc.updated_at = datetime.now(timezone.utc)

    ticket = db.query(Ticket).filter(Ticket.id == esc.ticket_id).first()
    refund = db.query(Refund).filter(Refund.ticket_id == esc.ticket_id, Refund.status == "pending_approval").first()

    if payload.decision == "approved":
        if refund:
            refund.status = "approved"
            refund.reviewed_by = staff.id
        if ticket:
            ticket.status = "resolved"
        db.add(Message(ticket_id=esc.ticket_id, sender_type="system", content=f"Escalation approved by support staff. Refund status: approved."))
    elif payload.decision == "rejected":
        if refund:
            refund.status = "rejected"
            refund.reviewed_by = staff.id
        if ticket:
            ticket.status = "closed"
        db.add(Message(ticket_id=esc.ticket_id, sender_type="system", content=f"Escalation rejected by support staff. {payload.internal_note or ''}"))
    else:
        db.add(Message(ticket_id=esc.ticket_id, sender_type="support_staff", content=f"Additional information requested: {payload.internal_note or 'Please provide more details.'}"))

    log_audit(db, staff.id, f"ESCALATION_{payload.decision.upper()}", "escalation", str(esc.id), payload.internal_note or "")
    db.commit()
    return esc