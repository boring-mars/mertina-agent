import asyncio
from dataclasses import FrozenInstanceError

import pytest

from mertina_agent.exceptions import IdentityError
from mertina_agent.identity import LOCAL_PRINCIPAL, Principal, require_service_principal


def test_local_owner_is_stable_and_immutable():
    assert Principal(tenant_id="0" * 32, user_id="0" * 32) == LOCAL_PRINCIPAL
    with pytest.raises(FrozenInstanceError):
        LOCAL_PRINCIPAL.user_id = "a" * 32


@pytest.mark.parametrize("field", ["tenant_id", "user_id"])
@pytest.mark.parametrize(
    "value", [None, 7, False, "", "a" * 31, "0" * 33, "A" * 32, "f" * 32 + "\n"]
)
def test_principal_rejects_malformed_internal_ids(field, value):
    fields = {"tenant_id": "a" * 32, "user_id": "b" * 32, field: value}
    with pytest.raises(IdentityError, match=r"^Invalid principal identifier$"):
        Principal(**fields)


@pytest.mark.parametrize(
    "identity",
    [
        None,
        {"tenant_id": "a" * 32, "user_id": "b" * 32},
        LOCAL_PRINCIPAL,
        Principal(tenant_id=LOCAL_PRINCIPAL.tenant_id, user_id="c" * 32),
    ],
)
def test_service_rejects_absent_raw_or_local_identity(identity):
    with pytest.raises(IdentityError, match=r"^A verified service identity is required$"):
        require_service_principal(identity)


def test_interleaved_requests_keep_their_own_tenant_and_user():
    owners = (
        Principal(tenant_id="a" * 32, user_id="1" * 32),
        Principal(tenant_id="a" * 32, user_id="2" * 32),
        Principal(tenant_id="b" * 32, user_id="1" * 32),
    )

    async def resolve(owner):
        current = require_service_principal(owner)
        await asyncio.sleep(0)
        assert current == owner
        return current

    async def run():
        return await asyncio.gather(*(resolve(owner) for owner in owners))

    resolved = asyncio.run(run())
    assert tuple(resolved) == owners
    assert len(set(resolved)) == 3
