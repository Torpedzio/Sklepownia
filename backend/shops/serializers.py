from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .choices import MAX_CATEGORY_COUNT, MIN_CATEGORY_COUNT, Country, Currency, Industry, Language
from .models import (
    ProvisioningJob, ProvisioningStep, Shop, ShopBackup, ShopChecklist, ShopConfig, ShopEvent, ShopInvitation,
    ShopMember, ShopOperation, ShopOrder, ShopOrderNote, ShopTemplate,
)
from . import customers, discounts, history, product_categories
from .platforms import Platform, platform_info
from .shop_settings import OPERATORS, SECTIONS, describe
from .slugs import normalize_slug, slug_error

DEFAULT_CATEGORY_COUNT = 5


class PersonSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField(source="get_full_name", help_text="Imię i nazwisko; puste, gdy nie podane.")
    email = serializers.EmailField()


class ShopTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShopTemplate
        fields = ["slug", "platform", "name", "description", "preview_image_url"]


class ShopCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=100)
    slug = serializers.CharField(max_length=30)
    platform = serializers.ChoiceField(
        choices=Platform.choices, required=False, help_text="Domyślnie platforma wybranego motywu.",
    )
    industry = serializers.ChoiceField(choices=Industry.choices)
    template = serializers.SlugRelatedField(slug_field="slug", queryset=ShopTemplate.objects.filter(is_active=True))
    category_count = serializers.IntegerField(
        min_value=MIN_CATEGORY_COUNT, max_value=MAX_CATEGORY_COUNT, default=DEFAULT_CATEGORY_COUNT,
    )
    language = serializers.ChoiceField(choices=Language.choices, default=Language.PL)
    currency = serializers.ChoiceField(choices=Currency.choices, default=Currency.PLN)
    country = serializers.ChoiceField(choices=Country.choices, default=Country.PL)
    contact_email = serializers.EmailField(required=False, help_text="Domyślnie e-mail właściciela konta.")
    description = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")
    include_sample_products = serializers.BooleanField(default=True)

    def validate_slug(self, value):
        value = normalize_slug(value)
        error = slug_error(value)
        if error:
            raise serializers.ValidationError(error)
        return value

    def validate(self, attrs):
        attrs.setdefault("contact_email", self.context["request"].user.email)
        platform = attrs.setdefault("platform", attrs["template"].platform)
        if attrs["template"].platform != platform:
            raise serializers.ValidationError({"template": ["Ten motyw jest dla innej platformy. Wybierz motyw ponownie."]})
        return attrs


class ShopSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    platform_display = serializers.CharField(source="get_platform_display", read_only=True)
    down_since = serializers.SerializerMethodField(
        help_text="Od kiedy działający sklep nie odpowiada klientom (monitor powiadomił już właściciela); null, gdy "
        "działa.",
    )

    role = serializers.ChoiceField(
        choices=ShopMember.Role.choices, read_only=True,
        help_text="Rola zalogowanej osoby w sklepie: owner (właściciel, płaci za plan) albo staff (obsługa).",
    )

    class Meta:
        model = Shop
        fields = [
            "id", "name", "slug", "url", "status", "status_display", "platform", "platform_display",
            "is_test", "created_at", "down_since", "role",
        ]

    @extend_schema_field(serializers.DateTimeField(allow_null=True))
    def get_down_since(self, shop):
        # Shops without a check yet have no health; the monitor only checks running ones.
        health = getattr(shop, "health", None)
        if shop.status != Shop.Status.ACTIVE or health is None or health.down_since is None:
            return None
        return serializers.DateTimeField().to_representation(health.down_since)


class ShopConfigSerializer(serializers.ModelSerializer):
    template = ShopTemplateSerializer()

    class Meta:
        model = ShopConfig
        fields = [
            "industry", "template", "category_count", "language", "currency", "country",
            "contact_email", "description", "include_sample_products",
        ]


class ProvisioningStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProvisioningStep
        fields = ["key", "label", "status", "error", "started_at", "finished_at"]


class ProvisioningJobSerializer(serializers.ModelSerializer):
    steps = ProvisioningStepSerializer(many=True)
    completed_steps = serializers.SerializerMethodField()
    total_steps = serializers.SerializerMethodField()

    class Meta:
        model = ProvisioningJob
        fields = [
            "id", "status", "error", "created_at", "started_at", "finished_at",
            "completed_steps", "total_steps", "steps",
        ]

    def get_completed_steps(self, job) -> int:
        return sum(step.status == ProvisioningStep.Status.DONE for step in job.steps.all())

    def get_total_steps(self, job) -> int:
        return len(job.steps.all())


class ShopDetailSerializer(ShopSerializer):
    config = ShopConfigSerializer()
    provisioning = serializers.SerializerMethodField()
    panel_name = serializers.SerializerMethodField(help_text="Jak właściciel zna panel sklepu, np. „panel WordPressa”.")
    setup_time = serializers.SerializerMethodField(help_text="Ile trwa zakładanie sklepu, np. „około dwóch minut”.")
    owner = PersonSerializer(help_text="Właściciel sklepu (dla obsługi: kto ją zaprosił do zespołu).")

    class Meta(ShopSerializer.Meta):
        fields = [*ShopSerializer.Meta.fields, "panel_name", "setup_time", "owner", "config", "provisioning"]

    def get_panel_name(self, shop) -> str:
        return platform_info(shop.platform).panel_name

    def get_setup_time(self, shop) -> str:
        return platform_info(shop.platform).setup_time

    @extend_schema_field(ProvisioningJobSerializer(allow_null=True))
    def get_provisioning(self, shop):
        job = shop.provisioning_jobs.prefetch_related("steps").first()
        return ProvisioningJobSerializer(job).data if job else None


class ShopAdminAccessSerializer(serializers.Serializer):
    """The login and password are only ever sent by e-mail, to `sent_to`."""

    admin_url = serializers.URLField()
    sent_to = serializers.EmailField(help_text="Adres, na który wysyłamy dane logowania (e-mail konta).")


class SlugCheckSerializer(serializers.Serializer):
    slug = serializers.CharField()
    available = serializers.BooleanField()
    reason = serializers.CharField(allow_null=True)


class ChoiceSerializer(serializers.Serializer):
    value = serializers.CharField()
    label = serializers.CharField()


class CategoryCountRangeSerializer(serializers.Serializer):
    min = serializers.IntegerField()
    max = serializers.IntegerField()
    default = serializers.IntegerField()


class PlatformOptionSerializer(serializers.Serializer):
    value = serializers.CharField()
    label = serializers.CharField()
    description = serializers.CharField()
    available = serializers.BooleanField(help_text="Czy plan pozwala teraz założyć sklep na tym systemie.")
    note = serializers.CharField(help_text="Ograniczenie planu, np. w których planach jest Magento; puste bez niego.")


class FormOptionsSerializer(serializers.Serializer):
    platforms = PlatformOptionSerializer(many=True)
    industries = ChoiceSerializer(many=True)
    languages = ChoiceSerializer(many=True)
    currencies = ChoiceSerializer(many=True)
    countries = ChoiceSerializer(many=True)
    templates = ShopTemplateSerializer(many=True)
    category_count = CategoryCountRangeSerializer()
    base_domain = serializers.CharField()


class ShopOperationSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    changed_fields = serializers.SerializerMethodField(help_text="Etykiety zmienionych pól, np. „Waluta”.")
    backup_created_at = serializers.DateTimeField(
        source="backup.created_at", read_only=True, allow_null=True,
        help_text="Chwila, z której jest kopia zapasowa zrobiona (create_backup) albo przywrócona (restore_backup).",
    )

    class Meta:
        model = ShopOperation
        fields = [
            "id", "kind", "kind_display", "status", "status_display", "changes", "changed_fields",
            "result", "backup_created_at", "error", "created_at", "started_at", "finished_at",
        ]

    def get_changed_fields(self, operation) -> list[str]:
        return describe(operation.changes)


class ShopSettingsValuesSerializer(serializers.Serializer):
    def get_fields(self):
        return {name: section() for name, section in SECTIONS.items()}


class ThemeOptionSerializer(serializers.Serializer):
    value = serializers.CharField()
    label = serializers.CharField()


class ShopSettingsOptionsSerializer(serializers.Serializer):
    languages = ChoiceSerializer(many=True)
    currencies = ChoiceSerializer(many=True)
    countries = ChoiceSerializer(many=True)
    timezones = ChoiceSerializer(many=True)
    themes = ThemeOptionSerializer(many=True)
    vat_rates = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()),
        help_text="Typowe stawki VAT według kraju, stawka podstawowa pierwsza.",
    )
    registers = ChoiceSerializer(many=True, help_text="Formy działalności sprzedawcy do regulaminu.")


class ShopSettingsSerializer(serializers.Serializer):
    values = ShopSettingsValuesSerializer(help_text="Ostatnio odczytane albo zapisane ustawienia.")
    sections = serializers.ListField(
        child=serializers.CharField(),
        help_text="Sekcje, które aplikacja może zmieniać na platformie sklepu; pozostałe ustawia się w panelu.",
    )
    panel_fields = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()),
        help_text="Pola sekcji, które na platformie sklepu ustawia się tylko w panelu; aplikacja ich nie pokazuje.",
    )
    payment_operators = serializers.ListField(
        child=serializers.ChoiceField(choices=list(OPERATORS)),
        help_text="Operatorzy płatności online, których aplikacja ustawia na platformie sklepu.",
    )
    server_ip = serializers.IPAddressField(
        allow_null=True,
        help_text="Adres IP, z którego sklep łączy się z operatorami; Przelewy24 wymaga dodania go w swoim panelu.",
    )
    panel_name = serializers.CharField(help_text="Jak właściciel zna panel sklepu, np. „panel WordPressa”.")
    synced_at = serializers.DateTimeField(allow_null=True, help_text="Kiedy ustawienia odczytano ze sklepu.")
    operation = ShopOperationSerializer(allow_null=True, help_text="Ostatnia operacja na sklepie.")
    busy = serializers.BooleanField(help_text="Sklep wykonuje operację; kolejną można zlecić po jej zakończeniu.")
    options = ShopSettingsOptionsSerializer()


class DocumentsPreviewRequestSerializer(serializers.Serializer):
    documents = serializers.DictField(
        required=False, help_text="Pola sekcji `documents` do podglądu; pozostałe jak w zapisanych ustawieniach.",
    )


class DocumentPreviewSerializer(serializers.Serializer):
    key = serializers.ChoiceField(choices=["terms", "privacy"])
    title = serializers.CharField()
    blocks = serializers.JSONField(
        help_text="Treść jako bloki: {type: heading, level, text}, {type: paragraph, text} albo "
                  "{type: list, ordered, items: [{text, items?}]}.",
    )


class DocumentsPreviewSerializer(serializers.Serializer):
    documents = DocumentPreviewSerializer(many=True)


class SalesPeriodSerializer(serializers.Serializer):
    orders = serializers.IntegerField()
    revenue = serializers.DecimalField(max_digits=14, decimal_places=2, help_text="Suma zamówień brutto.")
    average = serializers.DecimalField(max_digits=14, decimal_places=2, help_text="Średnia wartość zamówienia.")


class SalesDaySerializer(serializers.Serializer):
    date = serializers.DateField()
    orders = serializers.IntegerField()
    revenue = serializers.DecimalField(max_digits=14, decimal_places=2)


class SalesToHandleSerializer(serializers.Serializer):
    new = serializers.IntegerField(help_text="Złożone, jeszcze nieopłacone albo niepotwierdzone.")
    processing = serializers.IntegerField(help_text="Opłacone, do wysłania.")


class ShopOrderSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = ShopOrder
        fields = [
            "external_id", "number", "status", "status_display", "total", "currency", "items", "customer", "placed_at",
        ]
        extra_kwargs = {
            "external_id": {"help_text": "Identyfikator w sklepie, do adresu szczegółów zamówienia."},
            "customer": {"help_text": "Imię i inicjał nazwiska."},
        }


class ShopOrdersSerializer(serializers.Serializer):
    available = serializers.BooleanField(help_text="Sklep działa, więc jego zamówienia są odczytywane.")
    synced_at = serializers.DateTimeField(allow_null=True, help_text="Ostatni odczyt zamówień ze sklepu.")
    refreshing = serializers.BooleanField(help_text="Trwa odczyt: zapytaj ponownie za kilka sekund.")
    error = serializers.CharField(help_text="Dlaczego ostatni odczyt się nie udał; puste, gdy się udał.")
    counts = serializers.DictField(
        child=serializers.IntegerField(), help_text="Zamówienia z ostatnich 90 dni według statusu, bez wyszukiwania.",
    )
    orders = ShopOrderSerializer(many=True, help_text="Od najnowszego.")
    has_more = serializers.BooleanField(help_text="Kolejne są pod ?before= z external_id ostatniego.")


class OrderAddressSerializer(serializers.Serializer):
    name = serializers.CharField()
    company = serializers.CharField()
    lines = serializers.ListField(child=serializers.CharField(), help_text="Ulica, numer domu i lokalu.")
    postcode = serializers.CharField()
    city = serializers.CharField()
    country = serializers.CharField()
    phone = serializers.CharField()


class OrderLineSerializer(serializers.Serializer):
    name = serializers.CharField()
    sku = serializers.CharField()
    quantity = serializers.IntegerField()
    price = serializers.DecimalField(max_digits=12, decimal_places=2, help_text="Cena brutto sztuki, przed rabatem.")
    total = serializers.DecimalField(max_digits=12, decimal_places=2)


ORDER_ACTIONS = [
    ("mark_paid", "Oznacz jako opłacone"),
    ("mark_shipped", "Oznacz jako wysłane"),
    ("cancel", "Anuluj zamówienie"),
]


class OrderNoteSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField(help_text="Pusty po usunięciu konta autora.")
    can_delete = serializers.SerializerMethodField(help_text="Autor notatki i właściciel sklepu mogą ją usunąć.")

    class Meta:
        model = ShopOrderNote
        fields = ["id", "text", "author", "created_at", "can_delete"]

    @extend_schema_field(PersonSerializer(allow_null=True))
    def get_author(self, note):
        # A deleted account keeps its row, anonymised.
        if note.author is None or note.author.deleted_at:
            return None
        return PersonSerializer(note.author).data

    def get_can_delete(self, note) -> bool:
        user = self.context["request"].user
        return note.author_id == user.pk or note.shop.owner_id == user.pk


class ShopOrderDetailSerializer(serializers.Serializer):
    """Read from the shop each time; the customer's data isn't stored by the platform."""

    external_id = serializers.CharField()
    number = serializers.CharField()
    status = serializers.ChoiceField(choices=ShopOrder.Status.choices)
    status_display = serializers.SerializerMethodField()
    currency = serializers.CharField()
    products_total = serializers.DecimalField(max_digits=12, decimal_places=2, help_text="Brutto, przed rabatem.")
    shipping_total = serializers.DecimalField(max_digits=12, decimal_places=2)
    discount_total = serializers.DecimalField(max_digits=12, decimal_places=2)
    total = serializers.DecimalField(max_digits=12, decimal_places=2, help_text="Do zapłaty przez klienta.")
    payment_method = serializers.CharField()
    shipping_method = serializers.CharField()
    customer_name = serializers.CharField()
    email = serializers.CharField()
    phone = serializers.CharField()
    billing = OrderAddressSerializer(allow_null=True)
    shipping = OrderAddressSerializer(allow_null=True)
    lines = OrderLineSerializer(many=True)
    customer_note = serializers.CharField(help_text="Co klient napisał przy zamówieniu.")
    placed_at = serializers.DateTimeField()
    tracking_number = serializers.CharField(help_text="Numer przesyłki; pusty, gdy sklep go nie ma.")
    carrier = serializers.CharField(help_text="Przewoźnik przesyłki; może być pusty.")
    actions = serializers.ListField(
        child=serializers.ChoiceField(choices=ORDER_ACTIONS),
        help_text="Co można teraz zrobić z zamówieniem, w tej kolejności.",
    )
    notes = serializers.SerializerMethodField(help_text="Notatki zespołu, od najstarszej.")

    def get_status_display(self, order) -> str:
        return ShopOrder.Status(order.status).label

    @extend_schema_field(OrderNoteSerializer(many=True))
    def get_notes(self, order):
        return OrderNoteSerializer(self.context.get("notes", []), many=True, context=self.context).data


class OrderActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=ORDER_ACTIONS)
    tracking_number = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default="",
        help_text="Tylko przy mark_shipped; klient dostaje go e-mailem.",
    )
    carrier = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default="",
        help_text="Tylko przy mark_shipped z numerem; PrestaShop bierze przewoźnika zamówienia.",
    )

    def validate(self, attrs):
        if attrs["action"] != "mark_shipped" or not attrs["tracking_number"].strip():
            attrs["tracking_number"] = attrs["carrier"] = ""
        attrs["tracking_number"] = attrs["tracking_number"].strip()
        attrs["carrier"] = attrs["carrier"].strip()
        return attrs


class OrderNoteCreateSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=2000)


class ShopSalesSerializer(serializers.Serializer):
    available = serializers.BooleanField(help_text="Sklep działa, więc jego zamówienia są odczytywane.")
    synced_at = serializers.DateTimeField(allow_null=True, help_text="Ostatni odczyt zamówień ze sklepu.")
    refreshing = serializers.BooleanField(help_text="Trwa odczyt: zapytaj ponownie za kilka sekund.")
    error = serializers.CharField(help_text="Dlaczego ostatni odczyt się nie udał; puste, gdy się udał.")
    currency = serializers.CharField(help_text="Waluta sklepu; sumy obejmują zamówienia w tej walucie.")
    today = SalesPeriodSerializer()
    last_7_days = SalesPeriodSerializer()
    last_30_days = SalesPeriodSerializer()
    previous_30_days = SalesPeriodSerializer(help_text="30 dni przed ostatnimi 30, do porównania.")
    daily = SalesDaySerializer(many=True, help_text="Ostatnie 30 dni, od najstarszego.")
    to_handle = SalesToHandleSerializer()
    recent = ShopOrderSerializer(many=True, help_text="Ostatnie zamówienia, od najnowszego.")


class CustomerSerializer(serializers.Serializer):
    external_id = serializers.CharField(
        help_text="Do adresu karty klienta: id konta w sklepie albo order-<external_id zamówienia> dla kupującego bez konta.",
    )
    name = serializers.CharField(help_text="Może być pusta.")
    email = serializers.CharField()
    registered_at = serializers.DateTimeField(allow_null=True, help_text="null dla kupującego bez konta.")
    guest = serializers.BooleanField(help_text="Kupuje bez konta: są tylko zamówienia.")


class ShopCustomersSerializer(serializers.Serializer):
    customers = CustomerSerializer(many=True, help_text="Od najnowszego konta.")
    has_more = serializers.BooleanField(help_text="Kolejni są pod ?page= o jeden większym.")


class CustomerOrderSerializer(serializers.Serializer):
    external_id = serializers.CharField()
    number = serializers.CharField()
    status = serializers.ChoiceField(choices=ShopOrder.Status.choices)
    status_display = serializers.SerializerMethodField()
    total = serializers.DecimalField(max_digits=12, decimal_places=2)
    currency = serializers.CharField()
    placed_at = serializers.DateTimeField()

    def get_status_display(self, order) -> str:
        return ShopOrder.Status(order.status).label


class ShopCustomerDetailSerializer(CustomerSerializer):
    """Read from the shop each time; the customer's data isn't stored by the platform."""

    first_name = serializers.CharField()
    last_name = serializers.CharField()
    phone = serializers.CharField()
    addresses = OrderAddressSerializer(many=True, help_text="Zapisane na koncie; bez konta: z zamówienia.")
    newsletter = serializers.BooleanField(
        allow_null=True, help_text="Zgoda na newsletter; null, gdy sklep jej nie prowadzi (WooCommerce, brak konta).",
    )
    orders = CustomerOrderSerializer(many=True, help_text="Od najnowszego, także złożone bez logowania.")
    more_orders = serializers.BooleanField(help_text=f"Starsze niż {customers.MAX_ORDERS} najnowszych pominięto.")
    spent = serializers.SerializerMethodField(help_text="Opłacone i zrealizowane zamówienia z listy, w walucie sklepu.")
    currency = serializers.SerializerMethodField()

    @extend_schema_field(serializers.DecimalField(max_digits=12, decimal_places=2))
    def get_spent(self, customer):
        return str(customers.spent(customer, self.context["currency"]))

    def get_currency(self, customer) -> str:
        return self.context["currency"]


class CustomerWriteSerializer(serializers.Serializer):
    """Only the fields sent are saved."""

    first_name = serializers.CharField(max_length=100, error_messages={"blank": "Podaj imię."})
    last_name = serializers.CharField(max_length=100, error_messages={"blank": "Podaj nazwisko."})
    email = serializers.EmailField(max_length=100, error_messages={
        "blank": "Podaj adres e-mail.", "invalid": "Podaj poprawny adres e-mail.",
    })
    newsletter = serializers.BooleanField()


class CustomerExportSerializer(serializers.Serializer):
    pdf = serializers.CharField(help_text="Adres kopii do czytania; działa 10 minut, bez logowania.")
    json = serializers.CharField(help_text="Adres kopii do przeniesienia gdzie indziej.")


class DiscountSerializer(serializers.Serializer):
    """Read from the shop each time."""

    external_id = serializers.CharField()
    code = serializers.CharField(help_text="WooCommerce trzyma kody małymi literami; wielkość liter nie ma znaczenia.")
    kind = serializers.ChoiceField(
        choices=[discounts.Kind.PERCENT, discounts.Kind.AMOUNT, discounts.Kind.OTHER],
        help_text="Procent albo kwota od koszyka; other to zniżka z panelu, np. darmowa dostawa.",
    )
    amount = serializers.DecimalField(
        max_digits=10, decimal_places=2, allow_null=True, help_text="Procent albo kwota brutto; null dla other.",
    )
    minimum = serializers.DecimalField(
        max_digits=10, decimal_places=2, allow_null=True,
        help_text="Najmniejsza wartość koszyka brutto, bez dostawy; null dla każdego.",
    )
    starts = serializers.DateField(allow_null=True, help_text="Pierwszy dzień, ustawiany tylko w panelu.")
    ends = serializers.DateField(allow_null=True, help_text="Ostatni dzień; null bez terminu.")
    limit = serializers.IntegerField(allow_null=True, help_text="Ile użyć w sumie; null bez limitu.")
    per_customer = serializers.IntegerField(allow_null=True, help_text="Ile użyć na klienta; null bez limitu.")
    used = serializers.IntegerField()
    active = serializers.BooleanField(help_text="Przełącznik; czy kod działa, mówi state.")
    state = serializers.ChoiceField(
        choices=[
            discounts.State.ON, discounts.State.OFF, discounts.State.SCHEDULED, discounts.State.EXPIRED,
            discounts.State.USED_UP,
        ],
        help_text="Czy działa, a jeśli nie, to dlaczego: wyłączony, przed terminem, po terminie albo wykorzystany.",
    )
    advanced = serializers.BooleanField(
        help_text="Ma coś, co ustawia tylko panel: w aplikacji można go włączyć, wyłączyć i usunąć.",
    )
    currency = serializers.SerializerMethodField()

    def get_currency(self, discount) -> str:
        return self.context["currency"]


class ShopDiscountsSerializer(serializers.Serializer):
    discounts = DiscountSerializer(many=True, help_text="Od najnowszego.")
    has_more = serializers.BooleanField(help_text="Kolejne są pod ?page= o jeden większym.")


USES_ERRORS = {
    "min_value": "Podaj liczbę od 1.", "max_value": f"Najwięcej {discounts.MAX_USES}.", "invalid": "Podaj liczbę.",
}


class DiscountWriteSerializer(serializers.Serializer):
    """A code from the app's form; for a change, only the fields sent are saved."""

    code = serializers.RegexField(
        # No Polish letters: WooCommerce doesn't find some of such codes in the cart. Not starting with "-": its search
        # takes that for "without".
        r"^[A-Za-z0-9][A-Za-z0-9_-]*$", min_length=3, max_length=discounts.MAX_CODE, error_messages={
            "blank": "Podaj kod.", "required": "Podaj kod.", "min_length": "Kod musi mieć co najmniej 3 znaki.",
            "max_length": f"Kod może mieć do {discounts.MAX_CODE} znaków.",
            "invalid": "Kod może mieć litery bez polskich znaków, cyfry, - i _; zaczyna się literą albo cyfrą.",
        },
    )
    kind = serializers.ChoiceField(
        choices=[discounts.Kind.PERCENT, discounts.Kind.AMOUNT],
        error_messages={"required": "Wybierz rodzaj zniżki.", "invalid_choice": "Nieznany rodzaj zniżki."},
    )
    amount = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=Decimal("0.01"), help_text="Procent (do 100) albo kwota brutto.",
        error_messages={
            "required": "Podaj wysokość zniżki.", "invalid": "Podaj liczbę.", "null": "Podaj wysokość zniżki.",
            "min_value": "Zniżka musi być większa od zera.",
        },
    )
    minimum = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=0, allow_null=True, required=False,
        help_text="Brutto; null albo 0 dla każdego koszyka.",
        error_messages={"invalid": "Podaj liczbę.", "min_value": "Podaj liczbę od zera."},
    )
    ends = serializers.DateField(
        allow_null=True, required=False, help_text="Ostatni dzień, dzisiejszy albo późniejszy; null bez terminu.",
        error_messages={"invalid": "Podaj datę, np. 2026-12-31."},
    )
    limit = serializers.IntegerField(
        min_value=1, max_value=discounts.MAX_USES, allow_null=True, required=False, error_messages=USES_ERRORS,
        help_text="Ile użyć w sumie; null bez limitu.",
    )
    per_customer = serializers.IntegerField(
        min_value=1, max_value=discounts.MAX_USES, allow_null=True, required=False, error_messages=USES_ERRORS,
        help_text="Ile użyć na klienta; null bez limitu.",
    )
    active = serializers.BooleanField(required=False)

    def validate_minimum(self, value):
        return value or None


class ChecklistStepSerializer(serializers.Serializer):
    key = serializers.ChoiceField(choices=ShopChecklist.Step.choices)
    done = serializers.BooleanField()


class ShopChecklistSerializer(serializers.Serializer):
    available = serializers.BooleanField(help_text="Lista jest do pokazania: sklep działa i właściciel jej nie ukrył.")
    hidden = serializers.BooleanField(help_text="Właściciel ukrył listę.")
    steps = ChecklistStepSerializer(many=True, help_text="Kroki, które dotyczą sklepu, w kolejności do pokazania.")
    products = serializers.IntegerField(
        allow_null=True, help_text="Własne produkty w sklepie, także szkice; null, dopóki ich nie policzono.",
    )
    sample_products = serializers.IntegerField(
        allow_null=True, help_text="Przykładowe produkty, które zostały w sklepie; null, dopóki ich nie policzono.",
    )
    counted_at = serializers.DateTimeField(allow_null=True, help_text="Ostatnie liczenie produktów w sklepie.")
    refreshing = serializers.BooleanField(
        help_text="Trwa liczenie produktów, odczyt zamówień albo zmiana w sklepie: zapytaj ponownie za kilka sekund.",
    )


class ChecklistUpdateSerializer(serializers.Serializer):
    hidden = serializers.BooleanField(help_text="Ukrywa listę albo pokazuje ją z powrotem.")


class ShopBackupSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = ShopBackup
        fields = ["id", "kind", "kind_display", "created_at", "size"]
        extra_kwargs = {
            "created_at": {"help_text": "Chwila, do której przywrócenie cofa sklep."},
            "size": {"help_text": "Bajty plików i bazy sklepu w kopii."},
        }


class ShopBackupsSerializer(serializers.Serializer):
    enabled = serializers.BooleanField(help_text="Kopie zapasowe działają na tym serwerze.")
    backups = ShopBackupSerializer(many=True, help_text="Kopie, do których można wrócić, od najnowszej.")
    manual_left = serializers.IntegerField(help_text="Ile kopii właściciel może jeszcze dziś zrobić sam.")
    manual_per_day = serializers.IntegerField(help_text="Ile kopii dziennie właściciel może zrobić sam.")
    keep_daily = serializers.IntegerField(help_text="Z ilu ostatnich dni zostaje najnowsza kopia.")
    keep_weekly = serializers.IntegerField(help_text="Z ilu ostatnich tygodni zostaje najnowsza kopia.")
    nightly_at = serializers.DateTimeField(help_text="Kiedy powstaną następne kopie nocne.")



class TeamMemberSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source="user.id", help_text="Id osoby (do usunięcia z zespołu).")
    name = serializers.CharField(source="user.get_full_name")
    email = serializers.EmailField(source="user.email")
    joined_at = serializers.DateTimeField(source="created_at")

    class Meta:
        model = ShopMember
        fields = ["id", "name", "email", "joined_at"]


class TeamInvitationSerializer(serializers.ModelSerializer):
    expired = serializers.BooleanField(read_only=True, help_text="Termin minął; zaproś ponownie, żeby wysłać nowe.")

    class Meta:
        model = ShopInvitation
        fields = ["id", "email", "created_at", "expires_at", "expired"]


class TeamSerializer(serializers.Serializer):
    owner = PersonSerializer()
    members = TeamMemberSerializer(many=True)
    invitations = TeamInvitationSerializer(many=True)
    limit = serializers.IntegerField(
        allow_null=True, help_text="Ile osób z obsługi pozwala plan właściciela (bez niego); null: bez limitu.",
    )
    used = serializers.IntegerField(help_text="Osoby z obsługi i ważne zaproszenia, liczone do limitu.")


class InviteSerializer(serializers.Serializer):
    email = serializers.EmailField()


class InvitationShopSerializer(serializers.ModelSerializer):
    platform_display = serializers.CharField(source="get_platform_display", read_only=True)

    class Meta:
        model = Shop
        fields = ["id", "name", "url", "platform", "platform_display"]


class InvitationSerializer(serializers.ModelSerializer):
    shop = InvitationShopSerializer()
    invited_by = PersonSerializer(allow_null=True)

    class Meta:
        model = ShopInvitation
        fields = ["id", "shop", "invited_by", "created_at", "expires_at"]


class ShopEventSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField(help_text="Co się stało, np. „Zmiana ustawień”.")
    detail = serializers.SerializerMethodField(
        help_text="Czego dotyczyło, np. zmienione pola albo zaproszony adres; puste, gdy tytuł wystarcza.",
    )
    actor = serializers.SerializerMethodField(help_text="Kto to zrobił; null dla platformy i usuniętych kont.")
    actor_role = serializers.SerializerMethodField(
        help_text="owner, staff (także była obsługa), system (platforma, np. zmiana planu) albo deleted (usunięte konto).",
    )
    status = serializers.SerializerMethodField(
        help_text="Dla zmian w sklepie: queued, running, succeeded albo failed; null dla pozostałych wpisów.",
    )
    error = serializers.SerializerMethodField(help_text="Dlaczego zmiana się nie udała; puste, gdy się udała.")

    class Meta:
        model = ShopEvent
        fields = ["id", "kind", "title", "detail", "actor", "actor_role", "status", "error", "created_at"]

    def get_title(self, event) -> str:
        return history.title(event)

    def get_detail(self, event) -> str:
        return history.detail(event)

    def _actor(self, event):
        return None if event.actor is None or event.actor.deleted_at else event.actor

    @extend_schema_field(PersonSerializer(allow_null=True))
    def get_actor(self, event):
        actor = self._actor(event)
        return PersonSerializer(actor).data if actor else None

    def get_actor_role(self, event) -> str:
        if event.actor is None:
            return "system"
        if event.actor.deleted_at:
            return "deleted"
        return "owner" if event.actor_id == self.context["shop"].owner_id else "staff"

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_status(self, event):
        return event.operation.status if event.operation else None

    def get_error(self, event) -> str:
        operation = event.operation
        return operation.error if operation and operation.status == ShopOperation.Status.FAILED else ""


class ShopHistorySerializer(serializers.Serializer):
    events = ShopEventSerializer(many=True)
    has_more = serializers.BooleanField(help_text="Są starsze wpisy: następna strona z ?before=<id ostatniego>.")


class ProductSerializer(serializers.Serializer):
    external_id = serializers.CharField(help_text="Identyfikator w sklepie, do adresu szczegółów produktu.")
    name = serializers.CharField()
    sku = serializers.CharField()
    price = serializers.DecimalField(
        max_digits=12, decimal_places=2, allow_null=True,
        help_text="Brutto, tak jak płaci klient; z wariantami najniższa. null, gdy sklep nie ma ceny.",
    )
    regular_price = serializers.DecimalField(
        max_digits=12, decimal_places=2, allow_null=True, help_text="Cena przed promocją, gdy trwa promocja.",
    )
    stock = serializers.IntegerField(allow_null=True, help_text="Sztuki w magazynie; null, gdy sklep ich nie liczy.")
    in_stock = serializers.BooleanField(help_text="Można go kupić.")
    visible = serializers.BooleanField(help_text="Klienci go widzą i mogą kupić.")
    image = serializers.CharField(help_text="Adres głównego zdjęcia albo pusty.")
    has_variants = serializers.BooleanField(help_text="Warianty mają własne ceny i stany, zmieniane w panelu sklepu.")


class ShopProductsSerializer(serializers.Serializer):
    currency = serializers.CharField()
    products = ProductSerializer(many=True, help_text="Od najnowszego.")
    has_more = serializers.BooleanField(help_text="Kolejne są pod ?page= o jeden większym.")


class CategorySerializer(serializers.Serializer):
    id = serializers.CharField()
    name = serializers.CharField()


class TreeCategorySerializer(CategorySerializer):
    parent = serializers.CharField(allow_null=True, help_text="id kategorii nadrzędnej; null na najwyższym poziomie.")
    products = serializers.IntegerField(
        help_text="Liczba produktów według sklepu (WooCommerce: widoczne, bez podkategorii; pozostałe: z podkategoriami).",
    )


class ShopCategoriesSerializer(serializers.Serializer):
    categories = TreeCategorySerializer(
        many=True, help_text="Drzewo w głąb, w kolejności sklepu, bez kategorii głównej.",
    )


class CategoryWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=product_categories.MAX_NAME, error_messages={
        "blank": "Podaj nazwę kategorii.", "required": "Podaj nazwę kategorii.",
        "max_length": f"Nazwa może mieć do {product_categories.MAX_NAME} znaków.",
    })
    parent = serializers.RegexField(
        r"^[0-9]{1,20}$", allow_null=True, required=False, error_messages={"invalid": "Nieznana kategoria."},
        help_text="id kategorii nadrzędnej; null na najwyższym poziomie.",
    )

    def validate_name(self, value):
        if any(character in value for character in product_categories.REFUSED_CHARACTERS):
            raise serializers.ValidationError(
                f"Nazwa nie może mieć znaków {' '.join(product_categories.REFUSED_CHARACTERS)}",
            )
        return value


class ProductImageSerializer(serializers.Serializer):
    id = serializers.CharField()
    url = serializers.CharField()


class ProductImageUploadSerializer(serializers.Serializer):
    image = serializers.FileField(
        help_text="JPG, PNG, WebP albo GIF do 20 MB; do sklepu trafia JPEG do 2048 px bez metadanych.",
    )


class ShopPictureUploadSerializer(serializers.Serializer):
    image = serializers.FileField(
        help_text="JPG, PNG, WebP albo GIF do 20 MB; do sklepu trafia PNG (logo do 800 × 300 px, ikona 512 × 512 px).",
    )


class ShopProductDetailSerializer(ProductSerializer):
    currency = serializers.SerializerMethodField()
    categories = CategorySerializer(many=True)
    url = serializers.CharField(help_text="Strona produktu w sklepie; pusta, gdy jej nie ma (np. produkt ukryty).")
    description = serializers.CharField(help_text="Zwykły tekst; akapity oddziela pusta linia.")
    formatted_description = serializers.BooleanField(
        help_text="Opis w sklepie ma formatowanie (listy, pogrubienia…), które zapis z aplikacji usunie.",
    )
    images = ProductImageSerializer(many=True, help_text="Główne zdjęcie pierwsze.")
    tax = serializers.CharField(
        allow_null=True, help_text="id stawki z products/taxes/; null, gdy platforma ma jedną stawkę w ustawieniach.",
    )

    @extend_schema_field(str)
    def get_currency(self, product):
        return self.context["currency"]


class ProductStockSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=0, max_value=999_999, help_text="Sztuki w magazynie.")


class ProductWriteSerializer(serializers.Serializer):
    """A product's fields from the app's form; for a change, only the fields sent are saved."""

    name = serializers.CharField(max_length=200, error_messages={"blank": "Podaj nazwę produktu."})
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, help_text="Brutto.")
    sale_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=0, allow_null=True, required=False,
        help_text="Brutto, niższa od ceny; null kończy promocję.",
    )
    sku = serializers.CharField(max_length=64, allow_blank=True, required=False)
    description = serializers.CharField(
        max_length=20000, allow_blank=True, required=False, trim_whitespace=False,
        help_text="Zwykły tekst; pusta linia zaczyna nowy akapit.",
    )
    categories = serializers.ListField(
        child=serializers.RegexField(r"^[0-9]{1,20}$", error_messages={"invalid": "Nieznana kategoria."}),
        max_length=30, required=False, help_text="id kategorii.",
    )
    visible = serializers.BooleanField(required=False, help_text="false ukrywa produkt przed klientami.")
    tax = serializers.RegexField(
        r"^[0-9]{1,20}$", required=False, error_messages={"invalid": "Nieznana stawka VAT."},
        help_text="id stawki z products/taxes/; cena brutto zostaje bez zmian.",
    )

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Podaj nazwę produktu.")
        return value

    def validate_sku(self, value):
        return value.strip()

    def validate_description(self, value):
        return value.strip()


class TaxOptionSerializer(serializers.Serializer):
    id = serializers.CharField()
    label = serializers.CharField()


class ShopTaxOptionsSerializer(serializers.Serializer):
    options = TaxOptionSerializer(many=True, help_text="Puste, gdy sklep ma jedną stawkę w ustawieniach.")
    default = serializers.CharField(allow_null=True, help_text="Stawka nowego produktu.")


class ProductCreateSerializer(ProductWriteSerializer):
    stock = serializers.IntegerField(
        min_value=0, max_value=999_999, allow_null=True, required=False,
        help_text="Sztuki w magazynie; bez niej sklep nie liczy sztuk.",
    )
