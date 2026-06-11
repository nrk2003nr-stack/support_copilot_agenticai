from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, ConfigDict, Field
from .models import TicketStatus, TicketPriority, Channel, MessageRole


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_id: int
    user_id: Optional[int]
    role: MessageRole
    content: str
    language: str = "en"
    sentiment_score: Optional[float] = None
    feedback: Optional[int] = None
    sources: Optional[Any] = None
    attachment_url: Optional[str] = None
    attachment_type: Optional[str] = None
    created_at: datetime


class TicketCreate(BaseModel):
    title: str = Field(default="Support Request", min_length=1)
    description: Optional[str] = None
    initial_message: Optional[str] = None
    priority: TicketPriority = TicketPriority.medium
    channel: Channel = Channel.web
    category: Optional[str] = None
    order_id: Optional[int] = None
    attachments: Optional[Any] = None


class TicketUpdate(BaseModel):
    title: Optional[str] = None
    status: Optional[TicketStatus] = None
    priority: Optional[TicketPriority] = None
    agent_id: Optional[int] = None
    resolution_note: Optional[str] = None
    add_to_knowledge_base: bool = False


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    agent_id: Optional[int]
    title: str
    status: TicketStatus
    priority: TicketPriority
    channel: Channel
    sentiment_score: Optional[float]
    urgency_score: Optional[int]
    detected_language: str
    summary: Optional[str]
    category: Optional[str]
    channel_message_id: Optional[str]
    channel_metadata: Optional[Any]
    sla_deadline: Optional[datetime]
    sla_breached: bool
    csat_score: Optional[int]
    csat_comment: Optional[str]
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime]
    first_response_at: Optional[datetime]
    messages: List[MessageOut] = []


class TicketListOut(BaseModel):
    id: int
    agent_id: Optional[int]
    title: str
    status: TicketStatus
    priority: TicketPriority
    channel: Channel
    sentiment_score: Optional[float]
    urgency_score: Optional[int]
    detected_language: str
    csat_score: Optional[int]
    created_at: datetime
    updated_at: datetime
    category: Optional[str] = None
    summary: Optional[str] = None
    channel_metadata: Optional[Any] = None
    sla_deadline: Optional[datetime] = None
    sla_breached: bool = False
    csat_comment: Optional[str] = None
    message_count: int = 0


class SendMessageRequest(BaseModel):
    content: str
    attachment_url: Optional[str] = None
    attachment_type: Optional[str] = None


class FeedbackRequest(BaseModel):
    rating: int


class CSATRequest(BaseModel):
    # Frontend should send score, but rating is accepted for backward compatibility.
    score: Optional[int] = None
    rating: Optional[int] = None
    comment: Optional[str] = None
