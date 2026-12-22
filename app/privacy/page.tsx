import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <Link className="legal-brand" href="/">BASELINE</Link>
      <article>
        <p className="eyebrow">PRIVACY</p>
        <h1>Privacy at Baseline.</h1>
        <p className="legal-updated">Effective December 22, 2026</p>

        <h2>What Baseline stores</h2>
        <p>Baseline’s public beta does not require an account. Your grip preference, six-frame watchlist, target prices, completed Baseline Coach fit, and browser-notification preference are stored locally on your device. The protected Baseline admin service stores its own operational retailer settings and scheduled-monitoring preferences separately.</p>

        <h2>Technical information</h2>
        <p>The server may create standard operational logs such as request time, IP address, browser type and error details. These logs are used to keep the service reliable and secure. To count people and not crawlers, Baseline looks at the browser type and network name of a request, and does not store them with its counts. Baseline does not use advertising trackers or sell personal information.</p>

        <h2>Retailers and marketplaces</h2>
        <p>Baseline reads publicly available product and marketplace information. Opening a deal goes through a Baseline link that records the time, the listing, the retailer, the market and the affiliate network, if any. It also notes which part of the site the listing is in (for example racquets or strings) and, for racquets, the model. These records do not include accounts, names, IP addresses or device identifiers, and are kept for up to 90 days. Some retailer links may be affiliate links, and the retailer or its affiliate network may use cookies on its own site to credit the referral; the <Link href="/affiliate-disclosure">affiliate disclosure</Link> explains how this works. Once you reach the retailer or marketplace, that company’s privacy terms apply. Baseline does not receive payment-card details or marketplace passwords.</p>

        <h2>Notifications</h2>
        <p>If notifications are enabled, the browser or mobile operating system records that permission. Baseline uses it only for requested price-check alerts. Notifications can be disabled in the browser, device, or Baseline settings.</p>

        <h2>Your choices</h2>
        <p>Clearing Baseline’s site data removes your device-local preferences. Public-beta preferences are not connected to a public profile or shared with other visitors.</p>

        <h2>Changes</h2>
        <p>Baseline’s public beta records privacy-light, aggregate product analytics: page views, visits (one per browser tab session), the name of the site a visit came from (for example google.com, never the full address), section browsing, comparison opens, Baseline Coach opens and completions, which explanations and sale filters are used, racquets picked in search, views of each racquet page, kinds of price alerts set, and retailer-link clicks. These counts do not include accounts, names, IP addresses, device identifiers, precise location, or individual browsing histories. Aggregate analytics are stored on Baseline’s own service for up to 90 days and are used only to improve the beta. This page will be updated before Baseline adds accounts, payments, advertising, native push notifications, or other personal-data handling.</p>
        <p>If you turn on a price alert, your browser gives Baseline a notification address (issued by your browser’s maker, such as Google, Mozilla, Apple or Microsoft) and encryption keys for it. Baseline stores these with the racquets you chose, the kind of alert and your target price, and uses them only to send you price alerts. No name, email address, IP address or device details are stored. Turning an alert off deletes it, and the address is deleted when your browser reports that it no longer exists. You can also block notifications for this site in your browser at any time.</p>
      </article>
      <Link className="legal-back" href="/">← Back to Baseline</Link>
    </main>
  );
}
