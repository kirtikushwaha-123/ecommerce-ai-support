from datetime import datetime
from pydantic import BaseModel, EmailStr, Field

class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6)

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TicketCreate(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5)
    category: str = Field(default="electronics")
    order_id: str | None = None

class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

class RefundCreate(BaseModel):
    order_id: str
    ticket_id: int
    amount: float = Field(gt=0)
    reason: str = Field(min_length=3)
    idempotency_key: str | None = None

class EscalationDecision(BaseModel):
    decision: str = Field(pattern="^(approved|rejected|info_requested)$")
    internal_note: str | None = None

class TicketStatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|escalated|resolved|closed)$")
    priority: str | None = Field(default=None, pattern="^(low|medium|high)$")