# zatkit

saudi zatca e-invoicing for typescript. one call, signed invoice.

zatkit builds phase 2 invoices and credit and debit notes for node, bun and deno. it signs simplified invoices locally and prepares standard invoices for clearance.

**public beta.** try zatkit with test data. the official sdk and public developer sandbox checks have passed. registered taxpayer simulation, certificate renewal and production use are still unverified.

## why zatkit

the earlier [typescript library](https://github.com/wes4m/zatca-xml-js) has gone years without a commit. its open issues include reused invoice identifiers, discount calculations and rejected responses with warnings. zatkit gives each document its own uuid, calculates money with integer arithmetic and returns gateway warnings to your app.

## install the beta

```sh
npm install zatkit@beta
```

use the `beta` tag for `0.1.0-beta.1`. you can also install the matching github tag.

```sh
npm install github:MiirzaBaig/zatkit#v0.1.0-beta.1
```

use node 22 or 24. the github install requires git and builds the tagged version from source.

## quick start

try a standard invoice locally in a fresh folder. run `npm init -y`, then `npm install zatkit@beta`. save this as `invoice.mjs` and run `node invoice.mjs > invoice.xml`. this example uses synthetic data and needs no device credentials or network requests after installation.

```js
import { randomUUID } from "node:crypto"
import { buildInvoice, nextChain } from "zatkit"

const seller = {
  name: "sample seller", vat: "399999999900003", crn: "1010123456",
  street: "king road", building: "1234", district: "north",
  city: "riyadh", postal: "12345",
}
const issuedAt = new Date().toISOString().slice(0, 19) + "Z"
const xml = buildInvoice({
  profile: "standard", kind: "invoice", id: "inv-1", uuid: randomUUID(),
  issuedAt, deliveryDate: issuedAt.slice(0, 10), paymentCode: "10",
  chain: nextChain(), seller,
  buyer: { ...seller, name: "sample buyer", vat: "311111111111113" },
  lines: [
    { name: "supplies", quantity: "1", price: "100.00" },
    { name: "medicine", quantity: "1", price: "40.00",
      vat: { category: "Z", reasonCode: "VATEX-SA-35" } },
  ],
})
console.log(xml)
```

look for `TaxExclusiveAmount` of 140.00 sar, `TaxAmount` of 15.00 sar and `PayableAmount` of 155.00 sar in `invoice.xml`.

## sign a simplified invoice

this example signs the first simplified invoice on a test device. pass the device credentials from your app. replace the sample seller with the one on your certificate.

```ts
import { createInvoice, nextChain, type Credentials } from "zatkit"
export function firstSale(credentials: Credentials) {
  const issuedAt = new Date().toISOString().slice(0, 19) + "Z"
  const { xml, qr, hash } = createInvoice({
    profile: "simplified", kind: "invoice", id: "inv-1", uuid: crypto.randomUUID(),
    issuedAt, deliveryDate: issuedAt.slice(0, 10), paymentCode: "10", chain: nextChain(), credentials,
    seller: { name: "test shop", vat: "399999999900003", crn: "1010123456", street: "king road", building: "1234", district: "north", city: "riyadh", postal: "12345" },
    lines: [{ name: "coffee", quantity: "2", price: "10.00" }] })
  return { xml, qr, hash }
}
```

the two cups cost 20.00 sar before tax. vat is 3.00 sar and the payable amount is 23.00 sar.

| result | simplified | standard |
| --- | --- | --- |
| `xml` | signed ubl 2.1 with an xades stamp | unsigned ubl 2.1 ready for clearance |
| `qr` | base64 tlv payload for a qr renderer | `null` until clearance. use the qr in the returned xml |
| `hash` | base64 sha-256 invoice digest | same digest before and after clearance |

## what works today

- domestic sales with standard, zero-rated, exempt and out-of-scope lines, decimal quantities, line discounts and half-up rounding
- standard and simplified invoices, credit notes and debit notes. notes require `original` and `reason`
- invoice hashing, previous invoice hash and counter, secp256k1 signing and nine qr tags for simplified invoices
- device requests, compliance checks, reporting and clearance with separate sandbox, simulation and production clients

pass prices before vat and quantities as decimal strings. the current builder uses pieces as the unit. standard invoices require a buyer. see the [order types](src/order.ts) for the full input.

### mixed vat

omit `vat` for the default 15% rate. this basket totals 140.00 sar before tax, 15.00 sar vat and 155.00 sar payable.

```ts
const lines = [
  { name: "supplies", quantity: "1", price: "100" },
  { name: "medicine", quantity: "1", price: "40",
    vat: { category: "Z", reasonCode: "VATEX-SA-35" } },
] satisfies import("zatkit").Line[]
```

| category | supported reasons |
| --- | --- |
| standard (`S`) | omit the reason |
| zero-rated (`Z`) | `VATEX-SA-35`, `VATEX-SA-36`, `VATEX-SA-MLTRY` |
| exempt (`E`) | `VATEX-SA-29`, `VATEX-SA-29-7`, `VATEX-SA-30` |
| out of scope (`O`) | `VATEX-SA-OOS` and a free-text `reason` |

choose the reason that applies to the sale. zatkit calculates vat on each category total and requires one consistent reason per category. exports and special buyer identification cases are outside this set.

### discounts, rounding and advances

run `node examples/sales.mjs` after `npm ci` in a checkout. the [example](examples/sales.mjs) prepares four standard documents locally without submitting them.

- a line `discount` reduces that line before vat. for document `adjustments`, split the amount across the affected categories yourself. assign every cent once. a charge needs a reason code. `rounding` adjusts the payable balance after vat.
- issue an advance with `kind: "advance"` (386). on the final invoice, pass `advances` with each original id, uuid, issue timestamp and applied net amount. use the same currency and 15% standard-rated lines. the caller tracks unused balances across invoices.
- the default currency is sar. for usd, eur, gbp or aed, supply `sarPerUnit` as a positive decimal string with up to six decimal places. the example applies two advances to a usd sale. the remaining balance is 1,035 usd and the accounting vat is 1,068.75 sar.

### invoice chains

**keep one chain per device.** use `nextChain()` only once. for the following document use `nextChain({ counter: order.chain.counter, hash })`. reserve the next counter and save the document and chain together before submission. serialize concurrent sales on the same device. keep the original xml for retries.

the [sqlite example](examples/outbox.mjs) stores documents by device and business operation. use the same operation id and uuid for a replay. the unique keys and transaction protect the chain across workers. a row left in `sending` needs reconciliation before another attempt. protect the database as invoice data. the example uses node 22.13+ and keeps signing credentials out of the database.

## onboard a device

continue in the same file as the simplified invoice example. these examples target the public developer sandbox. use dummy seller data and the test inputs from the [developer portal manual](https://zatca.gov.sa/en/E-Invoicing/Introduction/Guidelines/Documents/DEVELOPER-PORTAL-MANUAL.pdf). keep credentials for each environment separate.

```ts
import { X509Certificate } from "node:crypto"
import { createClient, createCsr, type Device, type Order } from "zatkit"

const client = createClient("sandbox")

export async function onboard(device: Device, privateKey: Uint8Array, otp: string, checks: Order[]) {
  const csr = createCsr(device, privateKey, "sandbox")
  const compliance = await client.compliance(csr, otp)
  const encoded = Buffer.from(compliance.binarySecurityToken, "base64").toString()
  const certificate = new X509Certificate(Buffer.from(encoded, "base64"))
  const credentials = { privateKey, certificate }

  for (const order of checks) {
    const input = order.profile === "simplified" ? { ...order, credentials } : order
    const doc = createInvoice(input)
    const result = await client.check({ uuid: order.uuid, ...doc }, compliance)
    if (result.warnings.length) console.warn(result.warnings)
  }
  return client.production(compliance)
}
```

for both profiles, set the [device](src/csr.ts) profile to `"1100"`. supply six test orders with distinct ids, uuids and chain positions. include an invoice, credit note and debit note for each profile. `client.production` requests a production csid **inside the selected environment**.

## report or clear

use the client above. pass the issued csid for authentication and the matching signing credentials for simplified sales.

```ts
import type { Csid } from "zatkit"

export async function submit(order: Order, auth: Csid, credentials: Credentials) {
  if (order.profile === "simplified") {
    const doc = createInvoice({ ...order, credentials })
    return client.report({ uuid: order.uuid, ...doc }, auth)
  }
  const doc = createInvoice(order)
  const result = await client.clear({ uuid: order.uuid, ...doc }, auth)
  if (result.result !== "cleared") throw new Error("clearance unavailable")
  return result
}
```

save the cleared xml before delivering a standard invoice. inspect `warnings` even on success. a `GatewayError` carries the http status, errors, warnings and a `kind` of `authentication`, `rate-limit`, `rejected` or `unknown`.

requests time out after 30 seconds by default. pass `createClient("sandbox", fetch, { timeoutMs: 15000, signal })` for a custom deadline and abort signal. xml input is limited to 10 mib and gateway responses to 16 mib. after a `DeliveryError` or an unknown gateway outcome, reconcile the saved uuid before retrying. the client never retries automatically.

**keys stay with you.** zatkit never stores private keys. pass a 32-byte secp256k1 private key and a matching `X509Certificate` in memory. the signer checks the key match, validity dates, seller vat and simplified permissions in the device certificate. certificates without a device identity are rejected. your app manages issuer trust, revocation and rotation. preserve the environment field when storing issued csids. keep keys, csids and one-time codes out of logs and source control.

## verified

| check | result |
| --- | --- |
| official zatca sdk 238-r4.0.0 | 30 documents passed xsd, european and saudi business rules and previous hash checks. all 15 simplified documents also passed qr and signature validation |
| official samples | 26 of 26 hashes, signed properties, signatures and qr payloads matched. the validator accepted 20 valid cases and rejected all six intentional errors |
| public developer sandbox | 16 of 16 requests returned http 200 with zero warnings. both csids, six compliance checks, four reports and four clearances |
| node, bun and deno | 64 checks passed on each runtime with external samples. a separate node test replayed 100 sales across two sqlite workers |

the sandbox issued a fixed production certificate matching the official sdk test pair. the final reporting test used that pair. compliance used a fresh device key. real taxpayer onboarding and production submission remain unverified.

### run the checks

```sh
npm ci
npm run check
```

the offline tests use bash and openssl. for the full validation run, install java 21, set `ZATCA_SAMPLES` to the official sdk's `Data/Samples` directory and run `npm run test:sdk`. the sdk stays outside the project. the suite makes no gateway calls.

## beta feedback

run the [quick start](#quick-start) with synthetic data. it should produce 140.00 sar before vat, 15.00 sar vat and 155.00 sar payable. if something differs, share the version, runtime, expected result and smallest example that reproduces it in [github issues](https://github.com/MiirzaBaig/zatkit/issues). keep real invoices, seller information and credentials out of reports.

## roadmap

- independent review of the signing, tax and recovery paths
- registered taxpayer simulation and certificate rotation tests

## license

[mit](LICENSE) © 2026 mirza baig. zatkit is independent and is not affiliated with zatca.
