from __future__ import annotations

import re
from typing import Any


ACTION_INTENTS = {
    "order_status",
    "cancel_order",
    "refund_or_return_request",
    "damaged_product_complaint",
    "update_address",
    "reorder",
}


def extract_order_id_from_text(text: str | None) -> int | None:
    """
    Extract display order number from text:
    - order #3
    - order 3
    - #3
    """
    if not text:
        return None

    patterns = [
        r"\border\s*#?\s*(\d+)\b",
        r"#\s*(\d+)\b",
    ]

    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            try:
                return int(match.group(1))
            except ValueError:
                return None

    return None


def should_use_previous_order(message: str, intent: str) -> bool:
    """
    Returns True when the user says things like:
    - return this order
    - refund it
    - cancel this
    - track the same order
    """
    lower = (message or "").lower()

    if extract_order_id_from_text(lower):
        return False

    if intent not in ACTION_INTENTS:
        return False

    context_words = [
        "this order",
        "that order",
        "same order",
        "the order",
        "this one",
        "that one",
        "it",
        "return it",
        "refund it",
        "cancel it",
        "track it",
    ]

    return any(word in lower for word in context_words)


def get_last_order_id_from_history(chat_history: list[dict[str, Any]] | None) -> int | None:
    """
    Reads previous chat messages and finds the most recent clear order reference.
    Skips messages like:
    - Please choose the order number
    - for example refund order #3
    because those are examples, not actual selected orders.
    """
    if not chat_history:
        return None

    skip_phrases = [
        "please choose",
        "include the order number",
        "for example",
        "multiple orders",
        "my orders panel",
    ]

    for item in reversed(chat_history):
        if not isinstance(item, dict):
            continue

        direct_id = item.get("selected_order_id") or item.get("last_order_id") or item.get("order_id")
        if direct_id:
            try:
                return int(direct_id)
            except ValueError:
                pass

        content = item.get("content", "") or ""
        lower = content.lower()

        if any(phrase in lower for phrase in skip_phrases):
            continue

        order_id = extract_order_id_from_text(content)
        if order_id:
            return order_id

    return None


def resolve_order_id(
    message: str,
    intent: str,
    chat_history: list[dict[str, Any]] | None = None,
    selected_order_id: int | None = None,
) -> tuple[int | None, str | None]:
    """
    Priority:
    1. Explicit current message order id
    2. Frontend selected order id
    3. Previous chat order id
    """
    explicit_id = extract_order_id_from_text(message)
    if explicit_id:
        return explicit_id, "current_message"

    if selected_order_id:
        return selected_order_id, "frontend_selected_order"

    if should_use_previous_order(message, intent):
        previous_id = get_last_order_id_from_history(chat_history)
        if previous_id:
            return previous_id, "chat_history"

    return None, None