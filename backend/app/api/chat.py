from fastapi import APIRouter, Depends, HTTPException, Request

from app import agreement_chat, llm
from app.accounts import current_user

# Each message uses one of the account's requests, so the chat is only for users.
router = APIRouter(dependencies=[Depends(current_user)])


# FastAPI runs this in a thread, so waiting for the model doesn't hold up the app.
@router.post("/chat")
def chat(body: agreement_chat.ChatRequest, request: Request) -> agreement_chat.ChatReply:
    """Replies to the user, with any details of the agreement found in their messages."""
    state = request.app.state
    if body.agreement and body.agreement.document not in state.definitions:
        raise HTTPException(422, "There is no such agreement")
    try:
        return agreement_chat.answer(state.settings, state.definitions, body)
    except llm.LlmNotConfigured as error:
        raise HTTPException(
            503, "The AI chat isn’t set up. You can still choose an agreement and use Edit details."
        ) from error
    except llm.LlmRateLimited as error:
        raise HTTPException(
            429, "The AI has reached its limit. Try again later, or use Edit details."
        ) from error
    except llm.LlmError as error:
        raise HTTPException(
            502, "The AI couldn’t answer. Try again, or use Edit details."
        ) from error
