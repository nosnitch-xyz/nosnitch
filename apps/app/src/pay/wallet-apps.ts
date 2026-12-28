/** Binance's browser inside its app. The same for every site that opens there. */
const BINANCE_BROWSER = `appId=yFK5FCqYprrXDiVFbhyRx7&startPagePath=${btoa("/pages/browser/index")}`;

function binanceLink(page: string): string {
  const query = btoa(`url=${page}&defaultChainId=56`);
  const inApp = `bnc://app.binance.com/mp/app?${BINANCE_BROWSER}&startPageQuery=${query}`;
  return `https://app.binance.com/en/download?_dp=${encodeURIComponent(btoa(inApp))}`;
}

function okxLink(page: string): string {
  const inApp = `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(page)}`;
  return `https://www.okx.com/download?deeplink=${encodeURIComponent(inApp)}`;
}

/**
 * Links that open the empty payment page in the browser of a wallet app. They must not contain the
 * invoice: MetaMask passes every link on to an analytics service, and without the app the phone sends
 * the whole link to the wallet's website.
 */
export function walletApps(origin: string): { name: string; href: string }[] {
  const page = `${origin}/pay`;
  return [
    { name: "Binance", href: binanceLink(page) },
    {
      name: "MetaMask",
      href: `https://link.metamask.io/dapp/${page.replace("https://", "")}`,
    },
    {
      name: "Trust Wallet",
      // 20000714 is BNB Chain.
      href: `https://link.trustwallet.com/open_url?coin_id=20000714&url=${encodeURIComponent(page)}`,
    },
    { name: "OKX Wallet", href: okxLink(page) },
  ];
}
