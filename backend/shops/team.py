"""Who runs a shop: its owner (Shop.owner, who pays for the plan) and the staff (ShopMember), invited by e-mail."""

from datetime import timedelta

from django.db import transaction
from django.db.models import Case, CharField, Q, Value, When
from django.utils import timezone
from rest_framework.permissions import BasePermission

from accounts.models import User
from push import messages
from push import services as push

from . import history
from .models import Shop, ShopEvent, ShopInvitation, ShopMember

Role = ShopMember.Role
OWNER_ONLY = "Tylko właściciel sklepu może to zrobić."
SHOP_GONE = "Tego sklepu już nie ma."


class TeamError(Exception):
    """The message is for the person who asked; `conflict` when the request was fine but the team's state isn't."""

    def __init__(self, message, conflict=False):
        super().__init__(message)
        self.conflict = conflict


def visible_shops(user):
    """Shops the user owns or serves, each annotated with the user's `role`."""
    served = ShopMember.objects.filter(user=user).values("shop")
    return Shop.objects.filter(Q(owner=user) | Q(pk__in=served)).annotate(
        role=Case(When(owner=user, then=Value(Role.OWNER)), default=Value(Role.STAFF), output_field=CharField()),
    )


class StaffActions(BasePermission):
    """The staff may only do the view's STAFF_ACTIONS in a shop; everything else is the owner's."""

    message = OWNER_ONLY

    def has_object_permission(self, request, view, shop):
        return shop.owner_id == request.user.pk or view.action in view.STAFF_ACTIONS


def staff(shop):
    return User.objects.filter(shop_memberships__shop=shop, is_active=True).order_by("pk")


def tell_everyone(shop, notice):
    """The owner and the staff; each by their own choice of topics."""
    for user_id in (shop.owner_id, *staff(shop).values_list("pk", flat=True)):
        push.notify(user_id, notice)


def staff_limit(shop):
    """Staff the owner's plan allows in the shop, None for no limit; 0 without a plan."""
    from .services import active_plan

    plan = active_plan(shop.owner)
    return 0 if plan is None else plan.max_staff


def pending_invitations(shop):
    return shop.invitations.filter(expires_at__gt=timezone.now())


def overview(shop):
    """For TeamSerializer; expired invitations stay on the list so the owner can send them again."""
    members = list(shop.members.select_related("user").order_by("created_at"))
    pending = pending_invitations(shop).count()
    return {
        "owner": shop.owner,
        "members": members,
        "invitations": shop.invitations.order_by("-created_at"),
        "limit": staff_limit(shop),
        "used": len(members) + pending,
    }


def invite(shop, email, invited_by):
    """Invites `email`, or invites it again with a new term; the e-mail goes out after the commit."""
    from .tasks import send_invitation_email

    email = email.strip().lower()
    with transaction.atomic():
        # One invitation at a time per shop, so two can't both take the last place.
        shop = Shop.objects.select_for_update().select_related("owner").get(pk=shop.pk)
        if shop.status == Shop.Status.DELETED:
            raise TeamError(SHOP_GONE, conflict=True)
        if email == shop.owner.email:
            raise TeamError("To Twój adres: właściciel jest w zespole od początku.")
        if shop.members.filter(user__email=email).exists():
            raise TeamError("Ta osoba jest już w zespole sklepu.")
        limit = staff_limit(shop)
        if limit is not None:
            taken = shop.members.count() + pending_invitations(shop).exclude(email=email).count()
            if taken >= limit:
                raise TeamError(_full(limit), conflict=True)
        invitation, created = ShopInvitation.objects.update_or_create(
            shop=shop, email=email,
            defaults={"invited_by": invited_by, "expires_at": timezone.now() + timedelta(days=ShopInvitation.VALID_DAYS)},
        )
        history.record(shop, history.Kind.INVITATION_SENT, invited_by, email=email, **({} if created else {"again": True}))
        transaction.on_commit(lambda: send_invitation_email.delay(invitation.pk))
        # As invitations_for: an unverified account doesn't see it yet.
        invited = User.objects.filter(email=email, is_active=True, is_email_verified=True).first()
        if invited is not None:
            push.notify(invited.pk, messages.invited(shop, person_name(invited_by)))
    return invitation


def invitations_for(user):
    """Unexpired invitations to the user's verified address, to shops that still exist."""
    if not user.is_email_verified:
        return ShopInvitation.objects.none()
    return (
        ShopInvitation.objects.filter(email=user.email, expires_at__gt=timezone.now())
        .exclude(shop__status=Shop.Status.DELETED)
        .select_related("shop", "invited_by")
        .order_by("-created_at")
    )


def accept(invitation, user):
    """`invitation` from invitations_for(user). Returns the shop."""
    with transaction.atomic():
        shop = Shop.objects.select_for_update().get(pk=invitation.shop_id)
        if shop.status == Shop.Status.DELETED:
            raise TeamError(SHOP_GONE, conflict=True)
        if shop.owner_id == user.pk or shop.members.filter(user=user).exists():
            invitation.delete()
            return shop
        limit = staff_limit(shop)
        # The plan may have changed since the invitation was sent.
        if limit is not None and shop.members.count() >= limit:
            raise TeamError("Zespół sklepu jest już pełny. Poproś właściciela o miejsce.", conflict=True)
        ShopMember.objects.create(shop=shop, user=user)
        invitation.delete()
        history.record(shop, history.Kind.MEMBER_JOINED, user)
        push.notify(shop.owner_id, messages.member_joined(shop, person_name(user)))
    return shop


def decline(invitation, user):
    invitation.delete()
    history.record(invitation.shop, history.Kind.INVITATION_DECLINED, user, email=invitation.email)
    push.notify(invitation.shop.owner_id, messages.invitation_declined(invitation.shop, invitation.email))


def revoke(shop, invitation_id, by):
    """False when there is no such invitation."""
    invitation = shop.invitations.filter(pk=invitation_id).first()
    if invitation is None:
        return False
    invitation.delete()
    history.record(shop, history.Kind.INVITATION_REVOKED, by, email=invitation.email)
    return True


def remove_member(shop, user_id, by):
    """False when the person isn't on the staff. They are told, by push and e-mail."""
    from .tasks import send_team_email

    member = shop.members.select_related("user").filter(user_id=user_id).first()
    if member is None:
        return False
    member.delete()
    history.record(
        shop, history.Kind.MEMBER_REMOVED, by, email=member.user.email, name=member.user.get_full_name(),
    )
    push.notify(member.user_id, messages.removed_from_team(shop))
    transaction.on_commit(lambda: send_team_email.delay(member.user.email, shop.name, "removed"))
    return True


def leave(shop, user):
    if shop.owner_id == user.pk:
        raise TeamError("Właściciel nie może opuścić swojego sklepu. Możesz go usunąć.", conflict=True)
    if ShopMember.objects.filter(shop=shop, user=user).delete()[0]:
        history.record(shop, history.Kind.MEMBER_LEFT, user)
        push.notify(shop.owner_id, messages.member_left(shop, person_name(user)))


def shop_deleted(shop):
    """
    Inside the transaction that deletes the shop: tells the staff, who lose it from their lists, and drops the
    invitations. The memberships stay with the row, so a shop brought back (restore_shop) has its team again.
    """
    from .tasks import send_team_email

    for user in staff(shop):
        push.notify(user.pk, messages.shop_deleted(shop))
        transaction.on_commit(lambda email=user.email: send_team_email.delay(email, shop.name, "shop_deleted"))
    shop.invitations.all().delete()


def account_deleted(user, name, email):
    """
    Inside the account's deletion; `name` and `email` from before it was anonymised. The owners of the shops the
    person served are told, and the address leaves the invitations and the shops' histories.
    """
    memberships = ShopMember.objects.filter(user=user).select_related("shop")
    for membership in memberships.exclude(shop__status=Shop.Status.DELETED):
        history.record(membership.shop, history.Kind.MEMBER_LEFT, user, account_deleted=True)
        push.notify(membership.shop.owner_id, messages.member_left(membership.shop, name, account_deleted=True))
    memberships.delete()
    ShopInvitation.objects.filter(email=email).delete()
    for event in ShopEvent.objects.filter(data__email=email):
        event.data = {key: value for key, value in event.data.items() if key not in ("email", "name")}
        event.data["erased"] = True
        event.save(update_fields=["data"])


def person_name(user):
    return user.get_full_name() or user.email


def _full(limit):
    return (
        f"Twój plan pozwala na {limit} {_people(limit)} z obsługi w sklepie, licząc wysłane zaproszenia. "
        "Usuń kogoś z zespołu albo zmień plan."
    )


def _people(count):
    if count == 1:
        return "osobę"
    return "osoby" if count % 10 in (2, 3, 4) and count % 100 not in (12, 13, 14) else "osób"
