# Architecture

NoSnitch is two static sites and one scheduled job. There is no API, no database, no account, and no
smart contract. Everything that involves a user's address, invoice, or payment happens in the
browser.

Everything on this page is built. Payments, receipts, and cash-outs have not been used with real money
yet, so the navigation names them as "in testing" and links only to Snitch Check.

## Principles

1. **We cannot leak what we never receive.** No address, amount, or invoice reaches our server.
2. **A check asks everyone's question, not the user's.** The browser requests only data that is the
   same for every visitor, and compares it on the device.
3. **Never overstate privacy.** The app says what stays public, and which period an answer covers.
4. **Fail closed with money.** If a check cannot run, the payment does not start.

## System

```mermaid
flowchart LR
  subgraph device [Visitor's browser]
    landing[Landing page]
    app[App]
  end
  subgraph vps [Our server]
    web[web: static files]
    volume[(payouts.bin)]
    job[history: hourly job]
  end
  zcash[Zcash light servers]
  oneclick[NEAR Intents 1Click]
  wallet[BNB Chain wallet]
  noir[NoirWallet]

  landing --> web
  app -->|sites, payouts.bin| web
  web --- volume
  job --> volume
  job -->|all bridge payouts| zcash
  app -->|newest bridge payouts| zcash
  app -->|quote, status| oneclick
  app -->|USDT transfer| wallet
  app -->|ZEC transfer| noir
```

| Part             | Responsibility                                                            |
| ---------------- | ------------------------------------------------------------------------- |
| `apps/landing`   | Explains the leak. Static HTML, no JavaScript                             |
| `apps/app`       | The product. One folder per feature, such as `check` or `cash-out`        |
| `apps/history`   | Writes `payouts.bin`: every past payout, 27 bytes each                    |
| `packages/zcash` | Reads and verifies Zcash data. No UI, and it runs in Node.js and browsers |

Dependencies point one way: apps import packages, and features do not import each other. Code moves
to a package when a second app needs it.

## Data flows

### Snitch Check

1. The page downloads `payouts.bin`, the same file for every visitor.
2. It asks a light server for the newest transactions of the _bridge_ address, starting where the
   file ends.
3. The visitor pastes an address or a viewing key, or lets NoirWallet hand over the key. The page compares
   it with the payouts on the device.

The file stores the first 11 bytes of each receiver, its diversifier. That is enough to confirm an
address you know, but not to work out one you don't. So the file is not a ready-made list of addresses.

**Viewing keys.** A wallet numbers its addresses, and encrypts the number into the diversifier (ZIP 32).
With the viewing key, the page decrypts all diversifiers in about 2 seconds. A small number means that the
payout went to this wallet. A stranger's address gives a random number of 88 bits, and the chance that it
is below 2⁴⁸ is 1 in a trillion.

A viewing key can't spend, but it shows everything the wallet gets, also in the future. So:

- It is optional. A single address works without it.
- It stays in the memory of the open page. The app never saves it, sends it, or puts it in a link. The
  browser tests check that.
- The app keeps only the part that finds incoming Orchard payments, and drops the rest of the key.
- A key from NoirWallet must also own the address that NoirWallet shows. Otherwise the app rejects it.

### Invoice and payment

An invoice is a link. The ZEC address, amount, and note are in the part after `#`, which browsers do
not send to servers. Each invoice gets a new shielded address. The person getting paid copies one
from their wallet, or the page makes one with the viewing key of their NoirWallet.

A new address has a random number between 2⁴⁷ and 2⁴⁸. The wallet never gives out such numbers itself, so
the two can't use the same address, and Snitch Check still finds the payout. The wallet needs no list of
these addresses, because it tries its key on every payment. So restoring it from the seed phrase brings
back this ZEC too.

The app keeps only the Orchard receiver of that address, because 1Click publishes all of it. Another
receiver could link invoices to each other.

The browser that made an invoice keeps its link in `localStorage` and lists it with what arrived. It
searches the same payouts as Snitch Check, on the device. If two invoices in the list have the same
address, it doesn't guess which one was paid.

On a phone, wallets work only in their own browser. The payment page links to four of them, but those
links open an empty `/pay`, where the client pastes the invoice link. With the invoice in it, a link
would give it away: MetaMask passes every link it opens to an analytics service, and a phone without
the app sends the whole link to the wallet's website.

```mermaid
sequenceDiagram
  participant P as Payer's browser
  participant W as Payer's wallet
  participant B as BNB Chain
  participant N as NEAR Intents 1Click
  participant Z as Zcash
  P->>Z: Is there already a payout to this invoice?
  P->>W: Connect
  P->>B: Is the payer on the sanctions list?
  P->>N: Price preview, without a deposit address
  Note over P: The payer presses "Pay"
  P->>Z: Is there still no payout?
  P->>N: Quote: USDT to ZEC, refund to the payer
  N-->>P: Signed quote with a deposit address
  P->>P: Check the signature
  P->>P: Save the quote
  P->>W: Send USDT to the deposit address
  W->>B: Transfer
  loop Until the payment is final
    P->>N: Status of the deposit
  end
  N->>Z: Shielded payout to the invoice address
  P->>Z: Find and verify the payout
```

The person getting paid opens the same link to see whether it is paid. No server notifies them.
Cloudflare refuses the payment and cash-out pages [where the 1Click terms exclude
them](DEPLOYMENT.md#country-rule).

Two rules decide what the page offers: never lose track of money that was sent, and never pay twice.

- **Before paying:** any payout to the address since the invoice was made counts as its payment,
  whatever the amount, because Zcash shows only ZEC. If the search fails, nobody can pay. The end of
  the chain is the highest block that any light server reports, so one that is stuck hides nothing.
- **Saving:** the signed quote is saved _before_ the wallet opens, so a closed tab does not lose a
  payment. A browser that cannot save cannot pay. The saved copy holds no name and no note, and its
  signature is checked again on every read. It belongs to the address, so a corrected invoice for the
  same address finds the first payment.
- **Declined in the wallet:** the next try uses the same quote. If the wallet sent the USDT after all,
  1Click returns the second transfer. A new deposit address would mean a second payment.
- **No clear answer from the wallet:** the page watches 1Click from the moment the wallet opens, because
  some wallets send and never answer. There is no pay button until 15 minutes after the last moment
  to send, by the clock of our server. Then 1Click must report no deposit, and BNB Chain must not know
  the transfer.
- **A new quote after an old one:** only if 1Click reports no deposit to the old address, and that
  address holds no USDT.
- **Two tabs:** a lock for each invoice lets only one of them open the wallet.
- **Two browsers:** they cannot know of each other. The page warns before paying, because a payment
  from another browser shows up only with its payout.
- **A bad price:** the page refuses a quote that keeps less than 96% of the value. About 98% is normal.
- **Paid:** 1Click reports success, and a payout of at least the signed minimum is in a block after the
  last one that was searched before paying. Only then does the page offer a receipt.
- **Forgetting:** a payment can be removed from the browser only when it is final.

| 1Click status                    | What the app shows                                              |
| -------------------------------- | --------------------------------------------------------------- |
| `PENDING_DEPOSIT`, unknown       | Waiting for the transfer                                        |
| `KNOWN_DEPOSIT_TX`, `PROCESSING` | 1Click is exchanging the USDT                                   |
| `SUCCESS`                        | Paid, once the payout is also verified on Zcash                 |
| `INCOMPLETE_DEPOSIT`             | Too little arrived: how much is missing, and that it comes back |
| `REFUNDED`                       | Not paid, and the USDT is back in the payer's wallet            |
| `FAILED`                         | Not paid, with the deposit address for support                  |

### Receipt

A receipt is also a link. The payer's browser makes it after the payment. It holds the invoice, the
signed quote, the hash of the BNB Chain transaction, and the height of the Zcash block. The reader's
browser checks three facts, and only all three together mean "paid":

| Check            | Passes if                                                                                                                               | Stops                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1Click signed it | The signature fits a swap of USDT to ZEC with the invoice's address and amount, at a normal price                                       | A made-up or changed quote, another amount or receiver, and a payer who takes a fee out of it |
| The USDT arrived | The transaction sent at least the quoted USDT to the quote's deposit address, and not before the invoice                                | A quote nobody paid, and someone else's transaction                                           |
| The ZEC arrived  | 1Click reports success, and that block has a verified payout of at least the promised ZEC to the invoice's address, at a time that fits | A refunded swap, and an older or later payout to the address                                  |

- **Times:** the payout may be 15 minutes before the USDT, because its time is estimated from nearby
  blocks, and up to a day after it. The USDT may be a day before the invoice, because that date comes
  from a clock that can be wrong.
- **Price:** the payout must be worth at least 96% of the USDT, and about 98% is normal. Whoever asks
  1Click for a quote can add a fee of up to 5% for themselves, which 1Click does not sign.
- **Block:** Zcash can replace its newest blocks, so the payout may be up to 10 blocks away.
- **Sender:** anyone may pay. The page says so if the USDT came from another wallet than the refund
  address in the quote, and shows the wallet that paid.
- **No answer is not a failure.** If a server is down, the page says that it could not finish, and
  offers to try again.
- **What the servers learn:** the two BNB Chain servers see the transaction hash. The light server
  must not learn which payout is meant, so the chain is cut into fixed parts of 250 blocks, about 20
  payouts each, and the browser reads the whole part. The newest part is read together with the one
  before it. Everyone with a payout in the same part asks the same question.

A receipt does not prove:

- **That its sender has anything to do with it.** Anyone can make a receipt for any payment, because
  1Click and the chains publish all of its data.
- **Who the people are**, or whose address it is. The name, the note, and the date of the invoice are
  not signed, so whoever makes the link can change them.
- **That it is a separate payment.** Two receipts can show the same transaction. No signature ties
  the payout to the transfer either: if an address is used again, two receipts can point to the same
  payout. A new address for each invoice prevents that.
- **That the public servers are honest.** After an hour or two, only one BNB Chain server still has
  the result of a transaction. The page links to two public explorers for a second opinion.

A receipt can be checked as long as 1Click keeps its signing key, its format, and the status of the
swap. A printed copy proves nothing by itself, so it contains the link.

### Cash-out

The same exchange in the other direction. The user sends ZEC from their own wallet to a deposit
address, and USDT arrives at a BNB Chain address they choose.

1. The user enters an amount, the BNB Chain address, and a ZEC refund address. The page shows a price.
2. The page gets a signed quote and saves it in the browser. Only then does it show the deposit
   address. If the browser does not save it, there is no address to pay to.
3. The user pays with NoirWallet, or with any Zcash wallet through a QR code (ZIP 321).
4. The page asks 1Click for the status until the swap is over. A reload continues there.

- The deposit address disappears when a payment would come too late for the quote. The page keeps
  following a payment that is already on its way.
- The page marks the quote before NoirWallet opens. Only a clear "declined" removes the mark. After any
  other problem the ZEC may be on its way, so the page does not offer to pay again by itself.
- There is one cash-out at a time. Starting over needs the user's word that they sent nothing.
- The page calls the NoirWallet extension directly. Its official adapter has no license yet, and it
  would add WalletConnect and more packages for two calls.

| 1Click status        | What the app shows                                                      |
| -------------------- | ----------------------------------------------------------------------- |
| `PENDING_DEPOSIT`    | How to pay, or that the time is up, or that NoirWallet sent the payment |
| `KNOWN_DEPOSIT_TX`   | 1Click sees the ZEC and waits for Zcash to confirm it                   |
| `PROCESSING`         | The swap is running                                                     |
| `SUCCESS`            | 1Click paid out, with a link to the transfer on BNB Chain               |
| `INCOMPLETE_DEPOSIT` | Too little arrived, and it comes back                                   |
| `REFUNDED`           | No swap, and how much ZEC came back                                     |
| `FAILED`             | The deposit address and a link to 1Click's support                      |

1Click does not sign its status, and the app does not check the USDT transfer itself.

The deposit address is transparent. Everyone can read the amount on Zcash, and the NEAR Intents
explorer adds the BNB Chain address and the refund address, of which the app keeps only the Orchard
receiver. A payment from a shielded balance does not show which payments the ZEC came from.

The amount can still give it away. So the form compares it, on the device, with the payouts that everyone
can read:

- If it is within 1% of what an invoice in this browser brought in, the form names that invoice. It also
  counts the other payouts of that size since then. With fewer than 10, it warns.
- Otherwise it says how many payouts of the last 7 days had about this size.
- Without the newest payouts it says that it can't compare, and never that an amount is fine.

This matters most right after a payment. In the first 44,832 payouts, a cash-out of the same amount within
a day would match no other payout in a third of the cases. The check looks at amounts only. It can't see
other hints, such as a BNB Chain address that was used before, and it doesn't promise that nobody can guess.

## Who sees what

| Who                                    | Learns                                                                                                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Our server, Cloudflare                 | An IP address opened a page, such as the one for payments, and when. No address, amount, or invoice                                                                                                                               |
| Zcash light servers                    | An IP address asked for the bridge's newest transactions, or, for a receipt, for a fixed part of the chain. While a payment is delivered the payer's browser asks every 20 seconds, so the last time can show which payout it was |
| Everyone, on BNB Chain                 | The payer's wallet sent USDT to a one-time deposit address                                                                                                                                                                        |
| Everyone, on Zcash                     | The ZEC amount and the invoice's address                                                                                                                                                                                          |
| NEAR Intents 1Click                    | Both sides of a payment or a cash-out, and the IP address of whoever makes it or opens its receipt. Also each account with enough USDT that a payer connects, even without paying                                                 |
| Two public BNB Chain servers           | An IP address, and the transaction hash of a payment that is late or of a receipt that is opened                                                                                                                                  |
| Everyone, in the NEAR Intents explorer | The payer's wallet, the invoice's address, and the amounts, searchable by address                                                                                                                                                 |
| Everyone, after a cash-out             | The ZEC amount, the BNB Chain address that got the USDT, and the refund address                                                                                                                                                   |
| Anyone with an invoice link            | Everything in that invoice                                                                                                                                                                                                        |
| Our app, in the open page only         | The viewing key, if the user gives it one. It never leaves the browser                                                                                                                                                            |
| Anyone who uses the same browser       | The invoices made in it, until they are removed from the list                                                                                                                                                                     |

**What NoSnitch does not hide:** the link between a payer's wallet and one invoice. NEAR Intents
publishes it.

**What it does hide:** everything around that invoice. Each one has its own address, so the address
does not connect it to the others. A client who knows one does not see the others, the balance, or
where the ZEC goes next. Invoices paid from the same wallet can still be linked through that wallet.

A Content Security Policy lets the pages request only the services in this document. It cannot stop a
bad script from opening another site with data in its link. So the pages load no script from any
other site.

## What is verified

| Claim                                      | Checked by                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| The list of transactions is complete       | The server's final status. A cut-off answer is an error                                         |
| A payout is real                           | Its receiver and amount reproduce the note commitment, which every Zcash node verifies          |
| The receiver can find the payout           | Its one-time key and note format follow the protocol, so the receiver's wallet accepts the note |
| The deposit address belongs to the invoice | 1Click's signature on the quote                                                                 |
| The payer is not on Chainalysis's list     | The list's contract on BNB Chain, read through the payer's wallet. No answer means no payment   |

An output that fails one of the payout checks is skipped, so nobody can add a made-up payout or stop
the job with a bad one. A note format we do not know is skipped too, because no wallet accepts it
either. Only a network upgrade can change that: after one we do not know, an unknown format stops the
job.

The sender is not verified. Anyone can pay an address with the same public key, in a transaction that
touches the bridge's address, and that payout is listed as well. It is real and just as public.

The light servers are trusted to list every transaction. NoSnitch does not verify the chain itself.

## When something fails

| Failure                        | Result                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| One light server is down       | The other one answers                                                                                         |
| Both are down                  | The page answers from the file and says which period it covers                                                |
| The job stops                  | The last file stays online, browsers read more blocks, and the job turns unhealthy                            |
| An unknown transaction version | The job stops instead of skipping payouts                                                                     |
| 1Click is down                 | No payment can start. A running one resumes when the page is reopened                                         |
| The quote expires              | The app asks for a new one. A transfer that comes late is refunded, but one that comes days later can be lost |

## Hosting

```text
browser ──HTTPS──▶ Cloudflare ──HTTPS──▶ nginx on the VPS ──HTTP──▶ web container
                                         Cloudflare IPs only        both sites, by host name
                                                                         │ read-only
                          Zcash light servers ◀── history container ──▶ volume
```

- One `compose.yaml` with two containers: `web` serves both sites, and `history` runs the job every
  hour. They share one volume. The same file runs the whole system on a laptop.
- A deployment builds the current `main` on the server. Deploying an earlier commit is the rollback.
- There are no secrets and no environment variables.
- The volume needs no backup. The job rebuilds it from the chain in 5 to 20 minutes, and the sites stay
  online meanwhile.
- `history` turns unhealthy when its file is more than three hours old.
- `web` sends the security headers. The Content Security Policy of the app allows connections only to
  the services in this document, and the landing page may not connect to anything.
- Access logs are off, and nginx does not read the visitor's address that Cloudflare passes on. So our
  server keeps no record of visitors. Cloudflare still handles every request.

[DEPLOYMENT.md](DEPLOYMENT.md) explains how to install, run, and check it.

## Decisions

| Decision                        | Reason                                                                                                                  | Instead of                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| No API                          | A server that answers questions about addresses learns the addresses                                                    | A lookup service on `api.nosnitch.xyz`                  |
| One history file for everyone   | About 1.2 MB for four months, and a lookup takes milliseconds                                                           | Reading the chain in the browser, which takes minutes   |
| Invoices in the link            | Nothing to store, leak, or delete                                                                                       | A database with a short link for each invoice           |
| No smart contract               | A plain USDT transfer works in every wallet, with nothing to audit                                                      | An escrow or router contract                            |
| 1Click without an API key       | It costs 0.25% of each payment, but a key in the browser would be public                                                | A key behind an API, which would then see every payment |
| Public swaps                    | 1Click offers confidential swaps only with a key, and its documentation says the deposit and payout can still be paired | Promising a privacy that the swap does not give         |
| Verify the note, not the sender | 39 of 113 sampled payouts were not signed with the bridge address's key                                                 | Accepting only transactions signed with that key        |
| Addresses from a viewing key    | A new address for every invoice in one click, and nothing to remember: the key finds all of them                        | A server that hands out addresses and would know them   |
| Our VPS                         | The job needs a schedule and a disk, and the team already runs one                                                      | Cloudflare Pages with a separate scheduler              |

## Limits

- Snitch Check covers one bridge, NEAR Intents. Other swap services are not checked.
- With a viewing key, it misses wallets that number their addresses at random. The common wallet library
  uses a counter or the time.
- The sanctions list on BNB Chain does not contain every sanctioned address. 1Click also screens
  payments itself.
- History starts at block 3,467,876 on 1 September 2026, the first payout the light servers return.
- The file grows with use, by about 10 kB a day so far. If it becomes too large for phones, it can be
  split by month without changing the format.
- If the bridge starts using a private key for its payouts, new payouts become unreadable. Snitch
  Check would then only cover the past, and receipts would need another proof.
