from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from tickets.models import Ticket, TicketStatus


def detect_patterns(db: Session) -> list[dict]:
    """Return proactive admin alerts from recent ticket patterns."""
    since = datetime.utcnow() - timedelta(hours=24)
    recent_tickets = db.query(Ticket).filter(Ticket.created_at >= since).all()
    alerts: list[dict] = []

    negative_tickets = [t for t in recent_tickets if (t.sentiment_score or 0) <= -0.35]
    if len(negative_tickets) >= 3:
        alerts.append({
            "type": "high_frustration",
            "severity": "high",
            "message": f"⚠️ {len(negative_tickets)} frustrated customers in the last 24 hours.",
            "count": len(negative_tickets),
        })

    categories = [str(t.category or "uncategorized").lower() for t in recent_tickets]
    for category, count in Counter(categories).most_common(5):
        if count >= 3 and category != "uncategorized":
            alerts.append({
                "type": "recurring_issue",
                "severity": "medium",
                "message": f"📌 {category.title()} reported {count} times today — review KB/tool coverage.",
                "count": count,
            })

    escalation_count = sum(1 for t in recent_tickets if t.status == TicketStatus.pending_agent)
    if escalation_count >= 3:
        alerts.append({
            "type": "high_escalation",
            "severity": "high",
            "message": f"🚨 {escalation_count} tickets escalated in the last 24 hours.",
            "count": escalation_count,
        })

    if len(recent_tickets) >= 20:
        alerts.append({
            "type": "volume_spike",
            "severity": "medium",
            "message": f"📈 {len(recent_tickets)} tickets in the last 24 hours — unusually high volume.",
            "count": len(recent_tickets),
        })

    return alerts
