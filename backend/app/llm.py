"""Calls the AI model, using LiteLLM and OpenRouter."""

import logging
import os
from typing import TypeVar

from pydantic import BaseModel

from app.config import Settings

# LiteLLM reads these when it is imported. Otherwise it would load any .env file
# it finds, and download a list of prices.
os.environ.setdefault("LITELLM_MODE", "PRODUCTION")
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

import litellm
from litellm import completion

# LiteLLM prints help text for each error unless this is set.
litellm.suppress_debug_info = True

logger = logging.getLogger(__name__)

# Free models can be slow when they are busy.
TIMEOUT_SECONDS = 90

Reply = TypeVar("Reply", bound=BaseModel)


class LlmError(Exception):
    """The model did not give a usable answer."""


class LlmNotConfigured(LlmError):
    """The API key is missing, or was not accepted."""


class LlmRateLimited(LlmError):
    """The account has used up its requests, or its credit."""


def complete(settings: Settings, messages: list[dict[str, str]], reply: type[Reply]) -> Reply:
    """Sends the messages to the model, and returns its answer in the shape given."""
    if not settings.openrouter_api_key:
        raise LlmNotConfigured

    reasoning = (
        {"enabled": False}
        if settings.llm_reasoning == "none"
        else {"effort": settings.llm_reasoning}
    )
    try:
        response = completion(
            model=settings.llm_model,
            api_key=settings.openrouter_api_key,
            messages=messages,
            response_format=reply,
            timeout=TIMEOUT_SECONDS,
            # Otherwise the model sometimes leaves out values that it says it recorded.
            temperature=0,
            max_tokens=2000,
            # A retry would count towards the account's daily limit.
            num_retries=0,
            # OpenRouter uses another provider if Cerebras doesn't have the model.
            extra_body={"provider": {"order": ["cerebras"]}, "reasoning": reasoning},
        )
        return reply.model_validate_json(response.choices[0].message.content or "")
    except Exception as error:
        # The error's message is not logged, because it can quote the conversation.
        status = getattr(error, "status_code", None)
        logger.warning("The AI request failed: %s (%s)", type(error).__name__, status)
        if status in (402, 429):
            raise LlmRateLimited from error
        if status == 401:
            raise LlmNotConfigured from error
        raise LlmError from error
