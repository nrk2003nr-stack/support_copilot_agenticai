"""
Fixed services/memory.py
========================
Save this as: backend/services/memory.py

KEY FIXES:
1. Smart fact extraction — saves memory from ANY meaningful message
   (not just 4 hardcoded phrases like before)
2. Real Mem0 integration when MEM0_API_KEY is set
3. Better deduplication and retrieval
4. Proper db parameter handling
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from datetime import datetime
from typing import Any, Optional

# Import settings safely
try:
    from core.config import settings
    USE_MEM0 = getattr(settings, "USE_MEM0", False)
    MEM0_API_KEY = getattr(settings, "MEM0_API_KEY", None)
except Exception:
    USE_MEM0 = False
    MEM0_API_KEY = None


# ─── File storage paths ───────────────────────────────────────────────────────

MEMORY_DIR = Path(__file__).resolve().parent.parent / "storage"
MEMORY_FILE = MEMORY_DIR / "customer_memory.json"


def _ensure_memory_file() -> None:
    MEMORY_DIR.mkdir(parents=True, exist_ok=True)
    if not MEMORY_FILE.exists():
        MEMORY_FILE.write_text("{}", encoding="utf-8")


def _load_memory() -> dict[str, list[dict[str, Any]]]:
    _ensure_memory_file()
    try:
        content = MEMORY_FILE.read_text(encoding="utf-8").strip()
        return json.loads(content) if content else {}
    except Exception:
        return {}


def _save_memory(data: dict[str, list[dict[str, Any]]]) -> None:
    _ensure_memory_file()
    MEMORY_FILE.write_text(
        json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


# ─── Smart fact extractor ─────────────────────────────────────────────────────

def _extract_fact(user_msg: str) -> str | None:
    """
    Extract a memorable, useful fact from ANY customer message.

    BEFORE (broken): only saved if message contained 4 exact phrases.
    NOW (fixed): extracts facts from complaints, preferences, personal info,
                 product interests, and explicit memory requests.
    """
    text = _clean_text(user_msg)
    lower = text.lower()

    if not text or len(text) < 10:
        return None

    # Skip pure order commands — these are transactional, not memorable
    skip_prefixes = [
        "show my orders", "where is order", "track order",
        "cancel order", "refund order", "update address for",
        "status of order", "list my orders",
    ]
    if any(lower.startswith(p) or p in lower[:50] for p in skip_prefixes):
        # Only skip if it's PURELY a command (short messages)
        if len(text) < 60:
            return None

    # Skip pure questions — no fact to extract
    pure_question_starters = ["what", "how", "when", "where", "why", "is ", "are ", "can ", "does "]
    if any(lower.startswith(s) for s in pure_question_starters) and "?" in text:
        return None

    # ── Explicit memory requests ──────────────────────────────────────────────
    if "remember that" in lower:
        fact = re.sub(r"^.*?remember that\s+", "", text, flags=re.I).strip(" .")
        if len(fact) > 5:
            return f"Customer mentioned: {fact}."

    if "remember my" in lower:
        fact = re.sub(r"^.*?remember my\s+", "", text, flags=re.I).strip(" .")
        if len(fact) > 5:
            return f"Customer preference: {fact}."

    # ── Personal preferences ──────────────────────────────────────────────────
    pref_patterns = [
        r"i (?:prefer|like|love|want|always)\s+(.+)",
        r"my preferred\s+(.+)",
        r"i usually\s+(.+)",
    ]
    for pattern in pref_patterns:
        m = re.search(pattern, lower)
        if m and len(m.group(1)) > 5:
            return f"Customer preference: {text.strip(' .')}."

    # ── Issues and complaints ─────────────────────────────────────────────────
    issue_starters = [
        "i had ", "i have had ", "i've had ", "i am having ", "i'm having ",
        "my issue is", "my problem is", "i got a ", "i received ",
        "i want to report", "i need help with", "i've been having",
        "i have been ", "i experienced",
    ]
    if any(lower.startswith(s) for s in issue_starters):
        return f"Customer previously mentioned: {text.strip(' .')}."

    # ── Product and order complaints ──────────────────────────────────────────
    complaint_words = [
        "damaged", "broken", "defective", "wrong item", "wrong product",
        "not received", "missing", "late delivery", "poor quality",
        "size issue", "color wrong", "not working",
    ]
    if any(word in lower for word in complaint_words) and len(text) > 20:
        return f"Customer reported issue: {text.strip(' .')}."

    # ── Product interest ──────────────────────────────────────────────────────
    interest_patterns = [
        "interested in", "looking for", "want to buy", "planning to order",
        "want to purchase", "thinking of buying",
    ]
    if any(p in lower for p in interest_patterns):
        return f"Customer interest: {text.strip(' .')}."

    # ── Explicit personal information ─────────────────────────────────────────
    if re.search(r"\bi am\b|\bmy name is\b|\bi work\b|\bi live\b", lower):
        if len(text) > 15 and "?" not in text:
            return f"Customer info: {text.strip(' .')}."

    # ── Refund/return issue (explicit mention) ─────────────────────────────────
    if "refund issue" in lower or "return issue" in lower:
        return f"Customer previously mentioned: {text.strip(' .')}."

    return None


# ─── Mem0 client ──────────────────────────────────────────────────────────────

def _get_mem0_client():
    """Get Mem0 client if configured. Returns None if not set up."""
    if not USE_MEM0 or not MEM0_API_KEY:
        return None
    try:
        from mem0 import MemoryClient
        return MemoryClient(api_key=MEM0_API_KEY)
    except ImportError:
        print("[Memory] mem0ai not installed. Run: pip install mem0ai")
        return None
    except Exception as e:
        print(f"[Memory] Mem0 client error: {e}")
        return None


# ─── Public API ───────────────────────────────────────────────────────────────

def save_customer_memory(
    customer_id: int,
    user_msg: str = "",
    ai_msg: str = "",
    db: Optional[Any] = None,
    **kwargs: Any,
) -> None:
    """
    Save customer memory fact.

    Supports both calling styles:
        save_customer_memory(customer_id, user_msg, ai_msg)
        save_customer_memory(customer_id, user_msg, ai_msg, db=db)
    """
    fact = _extract_fact(user_msg)
    if not fact:
        return

    # Try Mem0 first (if configured)
    mem0 = _get_mem0_client()
    if mem0:
        try:
            mem0.add(
                messages=[
                    {"role": "user", "content": user_msg},
                    {"role": "assistant", "content": ai_msg or ""},
                ],
                user_id=str(customer_id),
            )
            print(f"[Memory] ✅ Saved to Mem0 for customer {customer_id}: {fact[:60]}...")
            return
        except Exception as e:
            print(f"[Memory] Mem0 save failed, falling back to JSON: {e}")

    # JSON file fallback
    data = _load_memory()
    key = str(customer_id)

    if key not in data:
        data[key] = []

    # Deduplication check
    existing_facts = {
        _clean_text(item.get("fact", "")).lower()
        for item in data[key]
        if item.get("fact")
    }

    if fact.lower() in existing_facts:
        return  # already saved

    data[key].append({
        "fact": fact,
        "source_message": user_msg[:200],  # store original for debugging
        "created_at": datetime.utcnow().isoformat(),
    })

    # Keep latest 30 facts per customer
    data[key] = data[key][-30:]
    _save_memory(data)
    print(f"[Memory] ✅ Saved to JSON for customer {customer_id}: {fact[:60]}")


def get_customer_memory(
    customer_id: int,
    db: Optional[Any] = None,
    **kwargs: Any,
) -> list[str]:
    """
    Get customer memories as a list of fact strings.
    Returns last 5 unique facts.
    """
    # Try Mem0 first
    mem0 = _get_mem0_client()
    if mem0:
        try:
            results = mem0.search(
                query="customer history preferences issues complaints",
                user_id=str(customer_id),
                limit=5,
            )
            memories = [r.get("memory", "") for r in (results or []) if r.get("memory")]
            if memories:
                print(f"[Memory] Retrieved {len(memories)} memories from Mem0")
                return memories
        except Exception as e:
            print(f"[Memory] Mem0 get failed, using JSON fallback: {e}")

    # JSON fallback
    data = _load_memory()
    customer_memories = data.get(str(customer_id), [])

    result: list[str] = []
    seen: set[str] = set()

    for item in customer_memories[-10:]:
        fact = _clean_text(item.get("fact", ""))

        # Migrate old format records
        if not fact:
            fact = _extract_fact(item.get("user_message", "")) or ""

        key = fact.lower()
        if fact and key not in seen:
            seen.add(key)
            result.append(fact)

    return result[-5:]  # return last 5 unique memories


def clear_customer_memory(
    customer_id: int,
    db: Optional[Any] = None,
    **kwargs: Any,
) -> dict[str, Any]:
    """Clear all memories for this customer."""
    # Clear from Mem0
    mem0 = _get_mem0_client()
    if mem0:
        try:
            mem0.delete_all(user_id=str(customer_id))
            print(f"[Memory] Cleared Mem0 for customer {customer_id}")
        except Exception as e:
            print(f"[Memory] Mem0 clear failed: {e}")

    # Clear from JSON file
    data = _load_memory()
    data[str(customer_id)] = []
    _save_memory(data)

    return {
        "success": True,
        "message": "Customer memory cleared successfully.",
        "customer_id": customer_id,
    }


def memory_to_text(memories: list[str]) -> str:
    """Format memory list as readable text."""
    if not memories:
        return "No previous customer memory found."
    return "\n".join(f"- {m}" for m in memories)