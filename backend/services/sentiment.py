"""Robust sentiment helper for the support copilot.

Works even when TextBlob or its corpora are not installed, so the demo backend
never crashes because of optional NLP packages.
"""
from __future__ import annotations

ESCALATION_THRESHOLD = -0.35
NEGATIVE_WORDS = {
    "angry", "furious", "bad", "worst", "terrible", "awful", "broken", "damaged",
    "fraud", "scam", "cheated", "complaint", "unacceptable", "pathetic", "late",
    "missing", "not received", "wrong", "refund now", "lawsuit", "manager",
}
POSITIVE_WORDS = {"thanks", "thank you", "good", "great", "helpful", "solved", "perfect", "happy"}
ESCALATION_KEYWORDS = [
    "ridiculous", "unacceptable", "terrible", "awful", "furious", "disgusting",
    "worst", "pathetic", "scam", "fraud", "lawsuit", "speak to a human",
    "real person", "supervisor", "manager", "cancel my account", "refund now",
    "absolutely useless", "not received", "payment deducted", "money deducted",
]

try:  # optional dependency; fallback below keeps the project runnable
    from textblob import TextBlob  # type: ignore
except Exception:  # pragma: no cover - depends on local environment
    TextBlob = None  # type: ignore


def _fallback_score(text: str) -> float:
    value = (text or "").lower()
    neg = sum(1 for word in NEGATIVE_WORDS if word in value)
    pos = sum(1 for word in POSITIVE_WORDS if word in value)
    if neg == pos == 0:
        return 0.0
    score = (pos - neg) / max(3, pos + neg)
    return max(-1.0, min(1.0, score))


def analyze_sentiment(text: str) -> dict:
    """Return label, score and escalation recommendation."""
    value = text or ""
    try:
        score = float(TextBlob(value).sentiment.polarity) if TextBlob else _fallback_score(value)
    except Exception:
        score = _fallback_score(value)

    text_lower = value.lower()
    keyword_hit = any(kw in text_lower for kw in ESCALATION_KEYWORDS)

    if score > 0.15:
        label = "positive"
    elif score < -0.15 or keyword_hit:
        label = "negative"
    else:
        label = "neutral"

    should_escalate = (score < ESCALATION_THRESHOLD) or keyword_hit
    return {
        "label": label,
        "score": round(score, 3),
        "normalized": round(score, 3),
        "should_escalate": should_escalate,
    }
