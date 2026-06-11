from core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
)

def decode_access_token(token: str):
    payload = decode_token(token)
    return payload if payload.get("type") == "access" else None


def decode_refresh_token(token: str):
    payload = decode_token(token)
    return payload if payload.get("type") == "refresh" else None
