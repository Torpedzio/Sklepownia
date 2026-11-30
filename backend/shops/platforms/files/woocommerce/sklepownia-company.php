<?php
/**
 * Plugin Name: ShopBuilder: dane firmy
 * Description: Pokazuje dane firmy ustawione w aplikacji w stopce sklepu i w e-mailach do klientów.
 *
 * Installed by the platform (backend/shops/platforms/woocommerce.py). The address is WooCommerce's own; the phone and
 * tax number, which it has no place for, are in the `sklepownia_company` option. Themes differ in what their footers
 * show, so the line comes after the footer, the same in every theme.
 */

/** The parts of the line as plain text; none until the owner gives the address, phone or tax number. */
function sklepownia_company_parts() {
    $company = get_option('sklepownia_company');
    $company = is_array($company) ? $company : array();
    $city = trim(get_option('woocommerce_store_postcode') . ' ' . get_option('woocommerce_store_city'));
    $address = implode(', ', array_filter(array(
        trim((string) get_option('woocommerce_store_address')), trim((string) get_option('woocommerce_store_address_2')), $city,
    )));
    $tax_labels = array('pl' => 'NIP', 'de' => 'USt-IdNr.');
    $parts = array_filter(array(
        $address,
        !empty($company['phone']) ? 'tel. ' . $company['phone'] : '',
        !empty($company['tax_id']) ? ($tax_labels[substr(get_locale(), 0, 2)] ?? 'VAT') . ' ' . $company['tax_id'] : '',
    ));
    if ($parts) {
        array_unshift($parts, wp_specialchars_decode(get_option('blogname'), ENT_QUOTES));
    }
    return $parts;
}

add_action('wp_footer', function () {
    $parts = sklepownia_company_parts();
    if ($parts) {
        printf(
            '<div class="sklepownia-company" style="clear:both;padding:16px 16px 0;text-align:center;font-size:14px;'
            . 'line-height:1.6">%s</div>',
            implode('<span aria-hidden="true" style="margin:0 12px">|</span>', array_map('esc_html', $parts))
        );
    }
}, 4);

add_filter('woocommerce_email_footer_text', function ($text) {
    $parts = sklepownia_company_parts();
    return $parts ? implode('<br>', array_filter(array($text, esc_html(implode(' | ', $parts))))) : $text;
});
