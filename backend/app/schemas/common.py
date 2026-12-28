from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator


def _mark_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


# Columns store UTC without a zone. Without the Z, browsers read the value as local time.
UtcDatetime = Annotated[datetime, AfterValidator(_mark_utc)]
