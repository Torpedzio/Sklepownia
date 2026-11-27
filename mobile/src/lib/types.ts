export type User = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  is_email_verified: boolean;
  date_joined: string;
  /** 0 without a plan; test shops don't count. */
  shop_limit: number;
  magento_shop_limit: number;
  plan: string | null;
  can_create_shops: boolean;
  avatar_url: string | null;
  /** Chosen at sign-up, changeable: own shops (the app suggests a plan) or joining others' teams. */
  purpose: AccountPurpose;
};

export type AccountPurpose = 'own_shop' | 'team';

export type Tokens = { access: string; refresh: string };

export type ShopStatus = 'pending' | 'provisioning' | 'active' | 'failed' | 'suspended' | 'deleted';

export type Platform = 'woocommerce' | 'prestashop' | 'magento';

export type Shop = {
  id: number;
  name: string;
  slug: string;
  url: string;
  status: ShopStatus;
  status_display: string;
  platform: Platform;
  platform_display: string;
  /** Pre-plan shop: works without a plan, outside its limit. */
  is_test: boolean;
  created_at: string;
  /** Since when the running shop doesn't answer; null while it works. */
  down_since: string | null;
  /** The signed-in person's role: owner (pays for the plan) or staff, who can only view the shop and its sales. */
  role: ShopRole;
};

export type ShopRole = 'owner' | 'staff';

export type ShopTemplate = {
  slug: string;
  platform: Platform;
  name: string;
  description: string;
  preview_image_url: string;
};

export type ProvisioningStep = {
  key: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  error: string;
};

export type ShopDetail = Shop & {
  /** For the staff: who runs the shop and invited them. */
  owner: Person;
  /** E.g. "panel WordPressa". */
  panel_name: string;
  /** E.g. "około dwóch minut". */
  setup_time: string;
  config: {
    industry: string;
    template: ShopTemplate;
    category_count: number;
    language: string;
    currency: string;
    country: string;
    contact_email: string;
    description: string;
    include_sample_products: boolean;
  };
  provisioning: {
    id: number;
    status: 'queued' | 'running' | 'succeeded' | 'failed';
    error: string;
    completed_steps: number;
    total_steps: number;
    steps: ProvisioningStep[];
  } | null;
};

/** The login and password only ever go by e-mail, to `sent_to`. */
export type ShopAdminAccess = {
  admin_url: string;
  sent_to: string;
};

export type Choice = { value: string; label: string };

export type FormOptions = {
  platforms: (Choice & {
    value: Platform;
    description: string;
    /** Allowed by the plan now. */
    available: boolean;
    /** The plan's limit (e.g. which plans have Magento); empty without one. */
    note: string;
  })[];
  industries: Choice[];
  languages: Choice[];
  currencies: Choice[];
  countries: Choice[];
  templates: ShopTemplate[];
  category_count: { min: number; max: number; default: number };
  base_domain: string;
};

export type NewShop = {
  name: string;
  slug: string;
  platform: Platform;
  industry: string;
  template: string;
  category_count: number;
  language: string;
  currency: string;
  country: string;
  include_sample_products: boolean;
};

export type ShopSettingsValues = {
  general: { name: string; description: string; contact_email: string };
  /** Shown to customers in the shop. */
  company: { street: string; postal_code: string; city: string; phone: string; tax_id: string };
  availability: { is_open: boolean };
  shopping: {
    guest_checkout: boolean;
    signup_at_checkout: boolean;
    reviews: boolean;
    manage_stock: boolean;
    low_stock_threshold: number;
  };
  payments: {
    bank_transfer_enabled: boolean;
    bank_account_name: string;
    bank_account_number: string;
    bank_name: string;
    cash_on_delivery_enabled: boolean;
    przelewy24_enabled: boolean;
    przelewy24_sandbox: boolean;
    przelewy24_merchant_id: string;
    /** CRC and API keys of the chosen mode are saved. Keys are only ever sent, never returned. */
    przelewy24_keys_saved: boolean;
    payu_enabled: boolean;
    payu_sandbox: boolean;
    payu_pos_id: string;
    payu_client_id: string;
    /** Same for the second MD5 key and client_secret. */
    payu_keys_saved: boolean;
  };
  shipping: {
    courier_enabled: boolean;
    /** Money goes both ways as text with two decimals, e.g. "15.00". */
    courier_cost: string;
    free_shipping_enabled: boolean;
    free_shipping_min_amount: string;
    local_pickup_enabled: boolean;
  };
  taxes: { enabled: boolean; prices_include_tax: boolean; standard_rate: string };
  region: { language: string; currency: string; country: string; timezone: string };
  appearance: { theme: string };
  /** Read only: pictures are changed on their own (see `ShopPicture`). Empty when the shop has just its theme's. */
  branding: { logo_url: string; icon_url: string };
  documents: {
    /** The app republishes the documents after every change they describe. */
    managed: boolean;
    seller_name: string;
    register: SellerRegister;
    street: string;
    postal_code: string;
    city: string;
    tax_id: string;
    regon: string;
    krs: string;
    phone: string;
    return_days: number;
    free_returns: boolean;
    /** Working days from payment to dispatch. */
    dispatch_days: number;
    /** Empty until the first publication. */
    terms_url: string;
    privacy_url: string;
    /** E.g. "2026-11-18". */
    version: string;
  };
};

export type SellerRegister = 'ceidg' | 'krs' | 'unregistered';

export type SettingsSection = keyof ShopSettingsValues;

export type ShopOperationKind =
  | 'update_settings'
  | 'sync_settings'
  | 'reset_admin_password'
  | 'remove_sample_products'
  | 'publish_documents'
  | 'create_backup'
  | 'restore_backup'
  | 'reconnect'
  | 'set_logo'
  | 'remove_logo'
  | 'set_icon'
  | 'remove_icon';

/** As in the address: POST and DELETE /shops/{id}/logo/. */
export type ShopPicture = 'logo' | 'icon';

/** One level of items can sit inside. */
export type DocumentListItem = { text: string; items?: DocumentListItem[] };

export type DocumentBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: DocumentListItem[] };

export type ShopDocument = { key: 'terms' | 'privacy'; title: string; blocks: DocumentBlock[] };

export type ShopOperation = {
  id: number;
  kind: ShopOperationKind;
  kind_display: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  status_display: string;
  changes: Partial<{ [S in SettingsSection]: Partial<ShopSettingsValues[S]> }>;
  /** Field labels, e.g. ["Waluta"]. */
  changed_fields: string[];
  /** removed: sample products deleted; before: the backup made before restoring. */
  result: { removed?: number; before?: number };
  /** Of the backup made (create_backup) or restored (restore_backup). */
  backup_created_at: string | null;
  error: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type PaymentOperator = 'przelewy24' | 'payu';

export type ShopBackup = {
  id: number;
  kind: 'nightly' | 'manual' | 'before_restore' | 'before_delete';
  kind_display: string;
  created_at: string;
  /** Bytes. */
  size: number | null;
};

export type ShopBackups = {
  /** The platform supports backups. */
  enabled: boolean;
  /** Newest first. */
  backups: ShopBackup[];
  manual_left: number;
  manual_per_day: number;
  /** The newest backup of each of this many last days and weeks stays. */
  keep_daily: number;
  keep_weekly: number;
  nightly_at: string;
};

export type ShopSettings = {
  values: ShopSettingsValues;
  /** Changeable here on this platform; the rest only in the admin panel. */
  sections: SettingsSection[];
  /** Fields of those sections that this platform sets only in its panel; the app doesn't show them. */
  panel_fields: Partial<Record<SettingsSection, string[]>>;
  payment_operators: PaymentOperator[];
  /** Przelewy24 wants this address in its panel; null until known. */
  server_ip: string | null;
  panel_name: string;
  synced_at: string | null;
  operation: ShopOperation | null;
  busy: boolean;
  options: {
    languages: Choice[];
    currencies: Choice[];
    countries: Choice[];
    timezones: Choice[];
    themes: Choice[];
    vat_rates: Record<string, string[]>;
    registers: Choice[];
  };
};

export type Plan = {
  code: string;
  name: string;
  description: string;
  /** Gross, per period, e.g. "49.00". */
  price: string;
  currency: string;
  vat_rate: string;
  interval_months: number;
  max_shops: number;
  max_magento_shops: number;
  /** Staff per shop, not counting the owner; null: no limit. */
  max_staff: number | null;
  shop_memory_mb: number;
  is_featured: boolean;
  features: string[];
};

export type BillingProfile = {
  kind: 'individual' | 'company';
  full_name: string;
  company_name: string;
  tax_id: string;
  street: string;
  postal_code: string;
  city: string;
  country: string;
};

export type SubscriptionStatus = 'incomplete' | 'active' | 'past_due' | 'canceled' | 'expired';

export type Subscription = {
  plan: Plan;
  status: SubscriptionStatus;
  status_display: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  next_attempt_at: string | null;
  card: { brand: string; tail: string; expiry: string } | null;
  /** Overpaid money (e.g. after downgrading mid-period); renewals use it first. */
  credit: string;
  allows_new_shops: boolean;
};

export type Payment = {
  id: number;
  kind: 'initial' | 'renewal' | 'upgrade';
  kind_display: string;
  status: 'pending' | 'paid' | 'failed';
  status_display: string;
  plan_name: string;
  amount: string;
  /** From the balance, not the card. */
  credit_used: string;
  currency: string;
  gateway_title: string;
  period_start: string | null;
  period_end: string | null;
  error: string;
  created_at: string;
  paid_at: string | null;
  /** Null when there is none (e.g. a renewal paid from the balance). */
  invoice: Invoice | null;
};

export type Invoice = {
  /** Empty until issued. */
  number: string;
  issue_date: string | null;
  gross: string;
  currency: string;
  ksef_number: string;
  /** Issued (and accepted in KSeF when it goes there), so downloadable. */
  ready: boolean;
  /** Signed PDF link valid for a day; null until ready. */
  url: string | null;
};

export type BillingOverview = {
  subscription: Subscription | null;
  profile: BillingProfile | null;
  payments: Payment[];
};

export type Checkout = { payment: Payment; redirect_url: string };

export type ShopBrief = {
  id: number;
  name: string;
  status: ShopStatus;
  platform: Platform;
  platform_display: string;
};

export type PlanChangePreview = {
  plan: Plan;
  direction: 'upgrade' | 'downgrade' | '';
  /** For the rest of the paid period. */
  surcharge: string;
  credit_used: string;
  amount_due: string;
  /** Below 5 zł, not charged. */
  waived: boolean;
  credit_added: string;
  credit_after: string;
  keep: ShopBrief[];
  suspend: ShopBrief[];
  resume: ShopBrief[];
  /** Empty when the change is possible. */
  blocked: string;
};

export type PlanChangeResult = {
  change: PlanChangePreview;
  payment: Payment | null;
  redirect_url: string | null;
};

/** Placed, non-cancelled orders, in the shop's currency. */
export type SalesPeriod = { orders: number; revenue: string; average: string };

export type SalesDay = { date: string; orders: number; revenue: string };

export type OrderStatus = 'new' | 'processing' | 'completed' | 'cancelled' | 'unfinished';

/** As last read from the shop; the customer is a first name and an initial. */
export type ShopOrder = {
  /** The shop's own id, for the order's details. */
  external_id: string;
  number: string;
  status: OrderStatus;
  status_display: string;
  total: string;
  currency: string;
  items: number;
  customer: string;
  placed_at: string;
};

/** One page of the order list, from the same copy as the sales (90 days). */
export type ShopOrders = {
  available: boolean;
  synced_at: string | null;
  refreshing: boolean;
  error: string;
  /** Per status, of the whole copy: the search doesn't change them. */
  counts: Record<OrderStatus, number>;
  /** Newest first. */
  orders: ShopOrder[];
  /** More under `?before=` with the last order's external_id. */
  has_more: boolean;
};

/** What an order's row in a list needs; a customer's own list has no `items` and `customer`. */
export type OrderSummary = Omit<ShopOrder, 'items' | 'customer'> & Partial<Pick<ShopOrder, 'items' | 'customer'>>;

export type OrderAddress = {
  name: string;
  company: string;
  /** Street, building and flat. */
  lines: string[];
  postcode: string;
  city: string;
  country: string;
  phone: string;
};

export type OrderLine = {
  name: string;
  sku: string;
  quantity: number;
  /** Gross, before the order's discount. */
  price: string;
  total: string;
};

/** Read from the shop each time it's opened; the platform doesn't keep the customer's data. */
export type ShopOrderDetail = {
  external_id: string;
  number: string;
  status: OrderStatus;
  status_display: string;
  currency: string;
  products_total: string;
  shipping_total: string;
  discount_total: string;
  total: string;
  payment_method: string;
  shipping_method: string;
  customer_name: string;
  email: string;
  phone: string;
  billing: OrderAddress | null;
  shipping: OrderAddress | null;
  lines: OrderLine[];
  customer_note: string;
  placed_at: string;
  /** The parcel's number; empty when the shop has none. */
  tracking_number: string;
  carrier: string;
  /** What can be done with the order now, in this order. */
  actions: OrderAction[];
  /** The team's notes, oldest first. */
  notes: OrderNote[];
};

export type OrderAction = 'mark_paid' | 'mark_shipped' | 'cancel';

/** Kept by the platform, seen only by the shop's team. */
export type OrderNote = {
  id: number;
  text: string;
  /** Null after the author's account was deleted. */
  author: Person | null;
  created_at: string;
  /** The author and the shop's owner may delete it. */
  can_delete: boolean;
};

/** From a copy of the orders the platform reads every few minutes. */
export type ShopSales = {
  /** The shop runs, so its orders are read. */
  available: boolean;
  synced_at: string | null;
  /** A read is under way: ask again in a few seconds. */
  refreshing: boolean;
  error: string;
  currency: string;
  today: SalesPeriod;
  last_7_days: SalesPeriod;
  last_30_days: SalesPeriod;
  previous_30_days: SalesPeriod;
  /** Oldest first. */
  daily: SalesDay[];
  to_handle: { new: number; processing: number };
  /** Newest first. */
  recent: ShopOrder[];
};

export type ChecklistStepKey =
  | 'payments'
  | 'shipping'
  | 'company'
  | 'documents'
  | 'logo'
  | 'products'
  | 'sample_products'
  | 'notifications'
  | 'test_order';

/** Every step ticks itself off from what the platform sees in the shop. */
export type ShopChecklist = {
  /** The shop runs and the owner hasn't hidden the list. */
  available: boolean;
  hidden: boolean;
  /** Applicable steps, in order. */
  steps: { key: ChecklistStepKey; done: boolean }[];
  /** Own products and samples left; null until counted. */
  products: number | null;
  sample_products: number | null;
  counted_at: string | null;
  /** Counting, reading orders or saving: ask again in a few seconds. */
  refreshing: boolean;
};

export type PushPreferences = {
  new_orders: boolean;
  shops: boolean;
  team: boolean;
  billing: boolean;
  devices: { name: string; platform: 'ios' | 'android'; platform_display: string; last_seen_at: string }[];
};

export type Person = {
  id: number;
  name: string;
  email: string;
};

/** An invitation to a shop's staff, waiting for the signed-in person. */
export type Invitation = {
  id: number;
  shop: { id: number; name: string; url: string; platform: Platform; platform_display: string };
  invited_by: Person | null;
  created_at: string;
  expires_at: string;
};

export type TeamMember = Person & { joined_at: string };

export type TeamInvitation = {
  id: number;
  email: string;
  created_at: string;
  expires_at: string;
  /** Past its term: inviting the address again sends a new one. */
  expired: boolean;
};

/** `GET /shops/{id}/team/`, for the owner. */
export type Team = {
  owner: Person;
  members: TeamMember[];
  invitations: TeamInvitation[];
  /** Staff the owner's plan allows, not counting the owner; null: no limit. */
  limit: number | null;
  /** Members and valid invitations. */
  used: number;
};

/** One line of `GET /shops/{id}/history/`. */
export type ShopEvent = {
  id: number;
  kind: string;
  /** E.g. "Zmiana ustawień". */
  title: string;
  /** E.g. the changed fields or the invited address; empty when the title says it all. */
  detail: string;
  /** Null for the platform and deleted accounts. */
  actor: Person | null;
  actor_role: 'owner' | 'staff' | 'system' | 'deleted';
  /** Changes in the shop only. */
  status: 'queued' | 'running' | 'succeeded' | 'failed' | null;
  error: string;
  created_at: string;
};

export type ShopHistory = { events: ShopEvent[]; has_more: boolean };

/** Read from the shop each time; the platform keeps no copy of the products. */
export type Product = {
  external_id: string;
  name: string;
  sku: string;
  /** Gross, as the customer pays it; with variants, the lowest. */
  price: string | null;
  /** The price before the sale, while there is one. */
  regular_price: string | null;
  /** Null when the shop doesn't count the pieces. */
  stock: number | null;
  in_stock: boolean;
  visible: boolean;
  image: string;
  /** Variants (or a set of products) keep their own stock, changed in the panel. */
  has_variants: boolean;
};

export type ShopProducts = {
  currency: string;
  products: Product[];
  has_more: boolean;
};

export type Category = { id: string; name: string };

/** `parent` is null at the top; `products` as the shop counts them. */
export type TreeCategory = Category & { parent: string | null; products: number };

/** The tree depth first: a category comes before its subcategories. */
export type ProductCategories = { categories: TreeCategory[] };

export type ProductPhoto = { id: string; url: string };

export type ProductDetail = Product & {
  currency: string;
  categories: Category[];
  /** The product's page in the shop; empty when it has none (e.g. hidden). */
  url: string;
  /** Plain text, paragraphs apart by a blank line. */
  description: string;
  /** The shop's description has formatting (lists, bold…) that saving it from the app drops. */
  formatted_description: boolean;
  /** The main one first. */
  images: ProductPhoto[];
  /** One of the shop's tax rates; null on platforms with one rate for everything, set in the settings. */
  tax: string | null;
};

export type ProductTaxes = {
  /** Empty where the shop has one rate for everything. */
  options: { id: string; label: string }[];
  /** For a new product. */
  default: string | null;
};

/** What the app saves in a product; a change sends only some. Prices gross, with a dot. */
export type ProductFields = {
  name: string;
  price: string;
  /** Null ends the sale. */
  sale_price: string | null;
  sku: string;
  description: string;
  categories: string[];
  visible: boolean;
  /** Only where the shop has tax rates to choose from. The gross price stays. */
  tax?: string;
  /** Only when adding one; null leaves the stock uncounted. */
  stock?: number | null;
};

/** Read from the shop each time; the platform keeps no copy of the customers' data. */
export type Customer = {
  /** An account's id, or "order-<id>" for who bought without one. */
  external_id: string;
  /** May be empty. */
  name: string;
  email: string;
  /** Null without an account. */
  registered_at: string | null;
  /** Buys without an account: there are only the orders. */
  guest: boolean;
};

export type ShopCustomers = { customers: Customer[]; has_more: boolean };

export type CustomerDetail = Customer & {
  first_name: string;
  last_name: string;
  phone: string;
  addresses: OrderAddress[];
  /** Null where the shop doesn't keep the consent. */
  newsletter: boolean | null;
  /** Newest first, also those made without signing in. */
  orders: OrderSummary[];
  more_orders: boolean;
  /** Paid for, of the orders listed. */
  spent: string;
  currency: string;
};

/** Addresses of the copy of a customer's data, good for 10 minutes. */
export type CustomerExport = { pdf: string; json: string };

export type DiscountState = 'on' | 'off' | 'scheduled' | 'expired' | 'used_up';

export type Discount = {
  external_id: string;
  code: string;
  /** Off the cart; "other" is made only in the shop's panel, e.g. free delivery. */
  kind: 'percent' | 'amount' | 'other';
  /** Percent or gross money; null for "other". */
  amount: string | null;
  /** The smallest cart, gross and without delivery; null for any. */
  minimum: string | null;
  /** The first day, when the panel set one. */
  starts: string | null;
  /** The last day. */
  ends: string | null;
  limit: number | null;
  per_customer: number | null;
  used: number;
  /** The switch; `state` says whether it works. */
  active: boolean;
  state: DiscountState;
  /** Has something only the panel sets: the app switches and deletes it. */
  advanced: boolean;
  currency: string;
};

export type ShopDiscounts = { discounts: Discount[]; has_more: boolean };

export type DiscountFields = Pick<Discount, 'code' | 'kind' | 'amount' | 'minimum' | 'ends' | 'limit' | 'per_customer'>;
