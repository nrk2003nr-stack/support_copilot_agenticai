# backend/vision.py
import base64
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from core.config import settings
from core.security import get_current_user

vision_router = APIRouter(prefix="/vision", tags=["vision"])


async def analyze_image_with_text(image_bytes: bytes, user_question: str) -> str:
    if not settings.OPENAI_API_KEY:
        return (
            "I received the image, but vision analysis is running in local mock mode "
            "because OPENAI_API_KEY is not configured. Please describe the visible error "
            "text or enable OpenAI vision for automated screenshot troubleshooting."
        )

    from langchain_core.messages import HumanMessage
    from langchain_openai import ChatOpenAI

    model = ChatOpenAI(
        model=getattr(settings, "OPENAI_VISION_MODEL", "gpt-4o-mini"),
        max_tokens=1000,
    )

    b64_image = base64.b64encode(image_bytes).decode("utf-8")
    message = HumanMessage(
        content=[
            {
                "type": "image_url",
                "image_url": {
                    "url": f"data:image/jpeg;base64,{b64_image}",
                    "detail": "high",
                },
            },
            {
                "type": "text",
                "text": (
                    f"The user uploaded this image and asked: '{user_question}'. "
                    "Analyse the image in the context of a support request and provide a helpful response."
                ),
            },
        ]
    )
    response = await model.ainvoke([message])
    return response.content


@vision_router.post("/analyze")
async def analyze_image(
    question: str = Form(""),
    caption: Optional[str] = Form(None),
    file: UploadFile = File(...),
    current_user=Depends(get_current_user),
):
    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image uploads are supported")

    image_bytes = await file.read()
    if len(image_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image must be 5MB or smaller")

    prompt = (question or caption or "").strip() or "Please analyse this support screenshot."
    answer = await analyze_image_with_text(image_bytes, prompt)
    return {"answer": answer, "text": answer, "filename": file.filename, "mode": "real" if settings.OPENAI_API_KEY else "mock"}
