from sqlalchemy.orm import Session
from auth.models import User
from services.ai_agent import run_agent


def detect_language(text: str) -> str:
    return "en"


async def run_ticket_agent(ticket_id: int, user_id: int, message: str, history: list, db: Session) -> dict:
    user = db.query(User).filter(User.id == user_id).first()
    result = run_agent(
        message=message,
        customer_id=user_id,
        customer_name=user.full_name if user else "Customer",
        chat_history=history,
        db=db,
    )
    return result
