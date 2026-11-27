from pathlib import Path

POLICY_PATH = Path(__file__).resolve().parent.parent / "data" / "return_policy.md"

RETURN_WINDOWS = {
    "electronics": 7,
    "fashion": 15,
    "home": 10,
}

def search_return_policy(category: str) -> dict:
    text = POLICY_PATH.read_text(encoding="utf-8") if POLICY_PATH.exists() else ""
    sections = text.split("## ")
    cat_lower = (category or "").lower()
    matched = [s.strip() for s in sections if cat_lower and cat_lower in s.lower()]
    if not matched:
        matched = [s.strip() for s in sections if "General Rules" in s]

    window_days = 7
    for key, days in RETURN_WINDOWS.items():
        if key in cat_lower:
            window_days = days
            break

    return {
        "category": category,
        "return_window_days": window_days,
        "escalation_threshold_inr": 5000,
        "policy_excerpt": "\n\n".join(matched),
    }