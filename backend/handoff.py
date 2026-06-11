from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from auth.models import UserRole
from core.database import get_db
from core.security import get_current_user, require_role
from tickets.models import Message, MessageRole, Ticket, TicketStatus

handoff_router = APIRouter(prefix="/handoff", tags=["handoff"])


class ConnectionManager:
    def __init__(self):
        self.connections: dict[str, WebSocket] = {}

    async def connect(self, ws: WebSocket, session_id: str):
        await ws.accept()
        self.connections[session_id] = ws

    def disconnect(self, session_id: str):
        self.connections.pop(session_id, None)

    async def send_to(self, session_id: str, data: dict):
        ws = self.connections.get(session_id)
        if ws:
            await ws.send_json(data)

    async def broadcast_to_agents(self, data: dict):
        for sid, ws in list(self.connections.items()):
            if sid.startswith("agent_"):
                try:
                    await ws.send_json(data)
                except Exception:
                    self.disconnect(sid)


manager = ConnectionManager()


@handoff_router.websocket("/ws/{session_id}")
async def websocket_endpoint(websocket: WebSocket, session_id: str):
    await manager.connect(websocket, session_id)
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "agent_message":
                await manager.send_to(data.get("customer_session"), {
                    "type": "agent_message",
                    "content": data.get("content"),
                    "agent_name": data.get("agent_name"),
                    "timestamp": datetime.utcnow().isoformat(),
                })
            elif msg_type == "customer_message":
                await manager.broadcast_to_agents({
                    "type": "customer_message",
                    "session_id": session_id,
                    "content": data.get("content"),
                    "timestamp": datetime.utcnow().isoformat(),
                })
            elif msg_type == "request_handoff":
                await manager.broadcast_to_agents({
                    "type": "escalation_request",
                    "session_id": session_id,
                    "ticket_id": data.get("ticket_id"),
                    "reason": data.get("reason", "Customer requested human agent"),
                    "sentiment_score": data.get("sentiment_score"),
                    "timestamp": datetime.utcnow().isoformat(),
                })
    except WebSocketDisconnect:
        manager.disconnect(session_id)


@handoff_router.post("/tickets/{ticket_id}/escalate")
async def escalate_ticket(ticket_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if current_user.role == UserRole.user and ticket.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    ticket.status = TicketStatus.pending_agent
    ticket.priority = ticket.priority
    db.add(Message(ticket_id=ticket.id, user_id=current_user.id, role=MessageRole.system, content="Human handoff requested."))
    db.commit()
    await manager.broadcast_to_agents({
        "type": "escalation_request",
        "session_id": f"ticket_{ticket.id}",
        "ticket_id": ticket.id,
        "reason": "Customer requested human agent",
        "sentiment_score": ticket.sentiment_score,
        "timestamp": datetime.utcnow().isoformat(),
    })
    return {"message": "Escalated", "ticket_id": ticket.id, "status": ticket.status}


@handoff_router.post("/tickets/{ticket_id}/takeover")
def take_over(ticket_id: int, db: Session = Depends(get_db), current_user=Depends(require_role("agent", "admin"))):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket.agent_id = current_user.id
    ticket.status = TicketStatus.in_progress
    if not ticket.first_response_at:
        ticket.first_response_at = datetime.utcnow()
    db.add(Message(ticket_id=ticket.id, user_id=current_user.id, role=MessageRole.system, content="Human agent joined the ticket."))
    db.commit()
    return {"message": "Human handoff active", "ticket_id": ticket.id}


@handoff_router.post("/tickets/{ticket_id}/resume-bot")
def resume_bot(ticket_id: int, db: Session = Depends(get_db), current_user=Depends(require_role("agent", "admin"))):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket.status = TicketStatus.open
    db.add(Message(ticket_id=ticket.id, user_id=current_user.id, role=MessageRole.system, content="Bot automation resumed."))
    db.commit()
    return {"message": "Bot automation resumed", "ticket_id": ticket.id}
