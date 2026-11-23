"""
The app's key to a shop's API renews itself: a shop without one (set up before the app had keys) or that refuses it
(deleted in the panel) gets a new one from the worker, as an operation, so nothing else is done in the shop meanwhile.
"""

from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from .models import Shop, ShopOperation

# The pause after an attempt, whatever came of it; doubled with each one in ATTEMPTS_COUNTED. A new key may not help,
# e.g. when a plugin blocks the API, and renewing it may restart the shop.
PAUSE = timedelta(minutes=10)
ATTEMPTS_COUNTED = timedelta(days=1)
# A request sent with the old key may be refused just after the new one is there.
JUST_DONE = timedelta(seconds=30)

Status = ShopOperation.Status


def renew(shop):
    """Queues a new key unless it was tried lately; whether the shop is being connected, so asking again makes sense."""
    # Imported here: services use tasks, which use this module.
    from . import services

    if services.current_operation(shop) is not None:
        # Connecting, or something the connecting waits for.
        return True
    now = timezone.now()
    attempts = list(shop.operations.filter(
        kind=ShopOperation.Kind.RECONNECT, created_at__gt=now - ATTEMPTS_COUNTED,
    ))
    if attempts:
        last = attempts[0]
        if last.status == Status.SUCCEEDED and last.finished_at > now - JUST_DONE:
            return True
        if now < last.created_at + PAUSE * 2 ** (len(attempts) - 1):
            return False
    try:
        services.start_operation(shop, None, ShopOperation.Kind.RECONNECT)
    except services.OperationInProgress:
        return True
    except services.ShopNotActive:
        return False
    return True


def renew_missing():
    """For the working shops without any key; a refused one is noticed when the app uses it."""
    for shop in Shop.objects.filter(
        Q(credentials__isnull=True) | Q(credentials__api_key=""), status=Shop.Status.ACTIVE,
    ).order_by("pk"):
        renew(shop)
