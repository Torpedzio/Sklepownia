"""
The copy of a customer's data (GDPR art. 15 and 20): a PDF to read and JSON to move elsewhere, made from what the shop
has at the moment the signed link is opened, never stored.
"""

import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from django.conf import settings
from django.core import signing
from django.urls import reverse
from django.utils import formats, timezone
from fpdf import FPDF
from fpdf.enums import XPos, YPos

from . import customers, history, orders
from .models import Shop, ShopEvent, ShopOrder, ShopSettings
from .remote import NotInShop

FORMATS = ("pdf", "json")
CONTENT_TYPES = {"pdf": "application/pdf", "json": "application/json; charset=utf-8"}
LINK_SALT = "shops.customer-export"
LINK_MAX_AGE = 10 * 60

FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")
FONT = "DejaVu"
INK = (32, 33, 36)
MUTED = (95, 99, 104)
RULE = (210, 212, 216)
LABEL_WIDTH = 52

REGISTERED = "data założenia konta"


@dataclass(frozen=True)
class File:
    name: str
    content: bytes
    content_type: str


class LinkExpired(Exception):
    pass


def prepare(shop, external_id, actor):
    """Links to the copy in each format, {format: path}; recorded, as it takes a customer's data out of the shop."""
    customer = customers.read(shop, external_id)
    history.record(shop, ShopEvent.Kind.CUSTOMER_EXPORTED, actor, name=customers.label(customer))
    return {
        format: reverse("customer-export", args=[signing.dumps(
            {"shop": shop.pk, "customer": customer.external_id, "user": actor.pk, "format": format}, salt=LINK_SALT,
        )])
        for format in FORMATS
    }


def from_link(token):
    """File behind a link; raises LinkExpired (also when the shop has changed hands or isn't active), ShopApiError."""
    try:
        data = signing.loads(token, salt=LINK_SALT, max_age=LINK_MAX_AGE)
    except signing.BadSignature:
        raise LinkExpired() from None
    shop = Shop.objects.filter(
        pk=data["shop"], owner_id=data["user"], owner__is_active=True, status=Shop.Status.ACTIVE,
    ).select_related("config").first()
    if shop is None:
        raise LinkExpired()
    copy = collect(shop, data["customer"])
    format = data["format"]
    return File(
        name=f"dane-klienta-{data['customer']}.{format}",
        content=_pdf(copy) if format == "pdf" else json.dumps(copy, ensure_ascii=False, indent=2).encode(),
        content_type=CONTENT_TYPES[format],
    )


def collect(shop, external_id):
    """Everything the shop's API has about the customer, as plain data under Polish keys."""
    customer = customers.read(shop, external_id)
    details = []
    for order in customer.orders:
        try:
            details.append(orders.read(shop, order.external_id))
        except NotInShop:
            continue
    account = {
        "imię i nazwisko": customer.name,
        "e-mail": customer.email,
        "telefon": customer.phone,
        "konto w sklepie": "nie" if customer.guest else "tak",
    }
    if customer.registered_at:
        account[REGISTERED] = _time(customer.registered_at)
    if customer.newsletter is not None:
        account["zgoda na newsletter"] = "tak" if customer.newsletter else "nie"
    account.update({what[0].lower() + what[1:]: value for what, value in customer.other})
    return {
        "sporządzono": _time(timezone.now()),
        "sklep": {"nazwa": shop.name, "adres": shop.url, **_seller(shop)},
        "klient": {key: value for key, value in account.items() if value},
        "zapisane adresy": [] if customer.guest else [_address(address) for address in customer.addresses],
        "zamówienia": [_order(shop, order) for order in details],
        "pominięto starsze zamówienia": customer.more_orders,
        "opinie o produktach": [
            {
                "produkt": review.product, "ocena": review.rating, "treść": review.text,
                "data": _time(review.created_at),
            }
            for review in customers.reviews(shop, customer)
        ],
    }


def _seller(shop):
    """The controller, as the shop's documents name it."""
    stored = ShopSettings.objects.filter(shop=shop).first()
    documents = (stored.values.get("documents") if stored else None) or {}
    place = f"{documents.get('postal_code', '')} {documents.get('city', '')}".strip()
    seller = {
        "administrator danych": documents.get("seller_name", ""),
        "adres administratora": ", ".join(filter(None, [documents.get("street", ""), place])),
        "kontakt": shop.config.contact_email,
        "polityka prywatności": documents.get("privacy_url", ""),
    }
    return {key: value for key, value in seller.items() if value}


def _order(shop, order):
    return {
        "numer": order.number,
        "data": _time(order.placed_at),
        "stan": ShopOrder.Status(order.status).label,
        "e-mail": order.email,
        "telefon": order.phone,
        "adres do faktury": _address(order.billing),
        "adres dostawy": _address(order.shipping),
        "produkty": [
            {"nazwa": line.name, "sku": line.sku, "ilość": line.quantity, "wartość": str(line.total)}
            for line in order.lines
        ],
        "dostawa": order.shipping_method,
        "koszt dostawy": str(order.shipping_total),
        "rabat": str(order.discount_total),
        "płatność": order.payment_method,
        "razem": str(order.total),
        "waluta": order.currency,
        "numer przesyłki": order.tracking_number,
        "uwagi klienta": order.customer_note,
        "notatki obsługi": [
            {"data": _time(note.created_at), "treść": note.text} for note in orders.notes(shop, order.external_id)
        ],
    }


def _address(address):
    if address is None:
        return None
    return {
        key: value for key, value in {
            "imię i nazwisko": address.name, "firma": address.company, "ulica": ", ".join(address.lines),
            "kod pocztowy": address.postcode, "miejscowość": address.city, "kraj": address.country,
            "telefon": address.phone,
        }.items() if value
    }


def _time(value):
    return timezone.localtime(value).isoformat(timespec="seconds")


def _pdf(copy):
    """The same data as in JSON, to read."""
    pdf = FPDF(format="A4")
    pdf.set_title("Kopia danych klienta")
    pdf.set_creator(settings.PLATFORM_NAME)
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_font(FONT, "", FONT_DIR / "DejaVuSans.ttf")
    pdf.add_font(FONT, "B", FONT_DIR / "DejaVuSans-Bold.ttf")
    pdf.add_page()
    pdf.set_draw_color(*RULE)

    _text(pdf, "Kopia danych osobowych", style="B", size=18, height=9)
    _text(pdf, f"{copy['sklep']['nazwa']}, {_shown_date(copy['sporządzono'])}", size=9, color=MUTED)
    pdf.ln(2)

    _section(pdf, "Sklep i administrator danych")
    _rows(pdf, copy["sklep"])
    _section(pdf, "Klient")
    _rows(pdf, {
        key: _shown_date(value) if key == REGISTERED else value for key, value in copy["klient"].items()
    })
    if copy["zapisane adresy"]:
        _section(pdf, "Zapisane adresy")
        for address in copy["zapisane adresy"]:
            _text(pdf, _one_line(address))
    _section(pdf, "Zamówienia")
    if not copy["zamówienia"]:
        _text(pdf, "Brak zamówień.")
    for order in copy["zamówienia"]:
        _pdf_order(pdf, order)
    if copy["pominięto starsze zamówienia"]:
        _text(pdf, f"Kopia obejmuje {customers.MAX_ORDERS} najnowszych zamówień.", size=9, color=MUTED)
    if copy["opinie o produktach"]:
        _section(pdf, "Opinie o produktach")
        for review in copy["opinie o produktach"]:
            rating = f", ocena {review['ocena']}/5" if review["ocena"] else ""
            _text(pdf, f"{review['produkt']}{rating}, {_shown_date(review['data'])}", style="B")
            _text(pdf, review["treść"])
            pdf.ln(1.5)
    pdf.ln(4)
    _text(pdf, "Cele i podstawy przetwarzania, odbiorców danych, czas ich przechowywania oraz prawa osoby, której dane "
               "dotyczą, opisuje polityka prywatności sklepu.", size=8, color=MUTED, height=4)
    return bytes(pdf.output())


def _pdf_order(pdf, order):
    _text(pdf, f"Zamówienie {order['numer']}, {_shown_date(order['data'])}", style="B")
    for line in order["produkty"]:
        _text(pdf, f"{line['nazwa']} × {line['ilość']}: {_money(line['wartość'])} {order['waluta']}")
    rows = {
        "stan": order["stan"],
        "razem": f"{_money(order['razem'])} {order['waluta']}",
        "dostawa": order["dostawa"],
        "płatność": order["płatność"],
        "e-mail": order["e-mail"],
        "telefon": order["telefon"],
        "adres do faktury": _one_line(order["adres do faktury"]),
        "adres dostawy": _one_line(order["adres dostawy"]),
        "numer przesyłki": order["numer przesyłki"],
        "uwagi klienta": order["uwagi klienta"],
    }
    _rows(pdf, rows)
    for note in order["notatki obsługi"]:
        _rows(pdf, {"notatka obsługi": f"{_shown_date(note['data'])}: {note['treść']}"})
    pdf.ln(3)


def _section(pdf, title):
    pdf.ln(4)
    _text(pdf, title, style="B", size=12, height=7)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
    pdf.ln(2)


def _rows(pdf, rows):
    for key, value in rows.items():
        if not value:
            continue
        if pdf.will_page_break(5):
            pdf.add_page()
        top = pdf.get_y()
        pdf.set_font(FONT, "", 9)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(LABEL_WIDTH - 3, 5, _label(key), new_x=XPos.RIGHT, new_y=YPos.TOP, align="L")
        pdf.set_text_color(*INK)
        pdf.set_xy(pdf.l_margin + LABEL_WIDTH, top)
        pdf.multi_cell(0, 5, str(value), new_x=XPos.LMARGIN, new_y=YPos.NEXT, align="L")


def _text(pdf, text, *, style="", size=9.5, height=5, color=INK):
    pdf.set_font(FONT, style, size)
    pdf.set_text_color(*color)
    pdf.multi_cell(0, height, text, new_x=XPos.LMARGIN, new_y=YPos.NEXT, align="L")
    pdf.set_text_color(*INK)


def _label(key):
    return key[0].upper() + key[1:]


def _one_line(address):
    if not address:
        return ""
    place = " ".join(filter(None, [address.get("kod pocztowy"), address.get("miejscowość")]))
    return ", ".join(filter(None, [
        address.get("imię i nazwisko"), address.get("firma"), address.get("ulica"), place, address.get("kraj"),
        address.get("telefon"),
    ]))


def _money(value):
    return value.replace(".", ",")


def _shown_date(value):
    return formats.date_format(timezone.localtime(datetime.fromisoformat(value)), "j E Y, H:i")
