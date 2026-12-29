from fastapi import APIRouter, HTTPException, Request

from app import llm, nda_chat

router = APIRouter()


# FastAPI runs this in a thread, so waiting for the model doesn't hold up the app.
@router.post("/chat")
def chat(body: nda_chat.ChatRequest, request: Request) -> nda_chat.ChatReply:
    """Replies to the user, with any values for the NDA found in their message."""
    try:
        return nda_chat.answer(request.app.state.settings, body)
    except llm.LlmNotConfigured as error:
        raise HTTPException(
            503, "The AI chat isn’t set up. You can still fill in the NDA in Edit details."
        ) from error
    except llm.LlmRateLimited as error:
        raise HTTPException(
            429, "The AI has reached its limit. Try again later, or use Edit details."
        ) from error
    except llm.LlmError as error:
        raise HTTPException(
            502, "The AI couldn’t answer. Try again, or use Edit details."
        ) from error
