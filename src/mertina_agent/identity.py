"""Trusted application identities for local and authenticated entry points.

Authentication belongs to the service adapter. Only that adapter may map
verified claims to internal IDs. Request bodies and model arguments are data,
never inputs to identity resolution.
"""

import re
from dataclasses import dataclass
from typing import Final

from mertina_agent.exceptions import IdentityError

_INTERNAL_ID = re.compile(r"[0-9a-f]{32}")
_LOCAL_TENANT = "0" * 32


@dataclass(frozen=True, slots=True, kw_only=True)
class Principal:
    """Immutable owner identified by both tenant and user, independent of a session."""

    tenant_id: str
    user_id: str

    def __post_init__(self) -> None:
        """Reject malformed internal IDs without echoing their values."""
        for value in (self.tenant_id, self.user_id):
            if not isinstance(value, str) or not _INTERNAL_ID.fullmatch(value):
                message = "Invalid principal identifier"
                raise IdentityError(message)


LOCAL_PRINCIPAL: Final = Principal(tenant_id=_LOCAL_TENANT, user_id="0" * 32)
"""Stable owner shared by the local CLI and loopback Gateway across restarts."""


def require_service_principal(verified: Principal | None) -> Principal:
    """Require an upstream identity and keep the local tenant out of service requests."""
    if not isinstance(verified, Principal) or verified.tenant_id == _LOCAL_TENANT:
        message = "A verified service identity is required"
        raise IdentityError(message)
    return verified
