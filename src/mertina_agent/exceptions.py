"""Exception hierarchy for Mertina Agent.

Every error raised on purpose by this package derives from :class:`MertinaError`,
so callers can catch the whole package with a single ``except``.
"""

from typing import Literal


class MertinaError(Exception):
    """Base class for every error raised by Mertina Agent."""


class ConfigurationError(MertinaError):
    """Raised when configuration is missing, malformed or out of range."""


class IdentityError(MertinaError):
    """A trusted identity is missing, invalid or unavailable for this entry point."""


type DatabaseErrorKind = Literal[
    "closed", "connection", "timeout", "constraint", "query", "unknown"
]


class DatabaseError(MertinaError):
    """Safe database failure; the private cause may contain SQL or credentials.

    An ``unknown`` failure during commit does not prove rollback. Callers must
    reconcile their durable operation ID before announcing success or retrying.
    """

    def __init__(self, kind: DatabaseErrorKind) -> None:
        """Expose only a controlled failure category."""
        super().__init__(f"Database operation failed ({kind})")
        self.kind = kind


class StorageError(MertinaError):
    """Stored data or schema cannot safely satisfy the requested operation."""


class SessionNotFoundError(StorageError):
    """The requested session no longer exists."""


class SessionConflictError(StorageError):
    """A revision, idempotency key or live session lease conflicts."""


class RunNotFoundError(MertinaError):
    """The process-local run does not exist or has expired."""


class RunCapacityError(MertinaError):
    """The bounded run registry cannot admit another active run."""


class GatewayClosingError(MertinaError):
    """The Gateway has stopped admitting work during shutdown."""


class EventCursorError(MertinaError):
    """The event cursor requires resynchronization from a run snapshot."""


class EventSubscriptionError(MertinaError):
    """The bounded event transport cannot admit another subscription."""


class EventPayloadError(MertinaError):
    """An event is invalid, too large or published after transport completion."""


class AgentBusyError(MertinaError):
    """Raised when an agent is asked to run a turn while it is already running one."""


class ToolRegistrationError(MertinaError):
    """Raised when a tool declaration is invalid or would shadow another toolset."""


class ModelInputError(MertinaError):
    """Raised before dispatch when messages or tools violate the text contract."""


class ModelResponseError(MertinaError):
    """Raised when a provider response violates the non-streaming contract."""


type RequestErrorKind = Literal["timeout", "connection", "http", "closed"]


class ModelRequestError(MertinaError):
    """Expose safe request failure metadata without provider bodies or prompts.

    The original SDK exception remains available as ``__cause__`` for trusted
    debugging. User-facing handlers must display this error, not its traceback:
    the cause can contain credentials, request content or a provider error body.
    """

    def __init__(
        self,
        message: str,
        *,
        kind: RequestErrorKind,
        status_code: int | None = None,
        retry_after: str | None = None,
    ) -> None:
        """Store the failure category and optional HTTP retry metadata."""
        super().__init__(message)
        self.kind = kind
        self.status_code = status_code
        self.retry_after = retry_after
