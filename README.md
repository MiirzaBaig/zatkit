# zatkit

**saudi phase 2 e-invoicing for typescript.**

build standard invoices for clearance and sign simplified invoices locally. zatkit fits into your existing pos, erp or billing app, with a typed order model and support for node, bun and deno.

[العربية](README.ar.md) · [invoice guide](docs/invoices.md) · [integration guide](docs/integration.md) · [beta feedback](https://github.com/MiirzaBaig/zatkit/issues/1)

> **public beta.** the official zatca sdk and public developer sandbox checks passed. registered taxpayer simulation, certificate renewal and production submission remain unverified.

## install the beta

use node 22 or 24 for this quick start. the npm stage placeholder occupies the default tag, so install with `@beta`.

```sh
npm install zatkit@beta
```

## quick start

try a mixed-vat invoice with synthetic data. after installation this example runs locally without credentials.

1. in a fresh directory, run `npm init -y` and install the beta.
2. save the example below as `invoice.mjs`.
3. run `node invoice.mjs > invoice.xml`.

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

| field in invoice.xml | expected |
| --- | ---: |
| `TaxExclusiveAmount` | 140.00 sar |
| `TaxAmount` for the document | 15.00 sar |
| `PayableAmount` | 155.00 sar |

the xml is ready to send through the standard clearance flow once your device is onboarded.

## what you can build

| use case | zatkit handles |
| --- | --- |
| retail sale | simplified invoice, local xades signature, invoice hash and nine-tag qr payload |
| business sale | standard invoice and clearance, with the returned xml available to save |
| sale correction | credit and debit notes tied to the original document |
| complex totals | mixed vat, discounts, document charges, payable rounding, linked advances and foreign currency |
| device integration | csr creation, compliance checks, reporting and clearance with environment-specific clients |

start with the [invoice guide](docs/invoices.md) for tax categories, inputs and examples. use the [integration guide](docs/integration.md) for signing, onboarding and safe submission. your app keeps custody of keys and stores invoice records. the [sqlite example](examples/outbox.mjs) shows how to store the invoice, its counter and its hash together and handle an unknown submission outcome.

## verified

| check | result |
| --- | --- |
| official zatca sdk r4.0.0 | 30 zatkit documents passed. all 15 simplified documents also passed qr and signature checks |
| official fixtures | 26 sample hashes and related signature and qr fixtures matched. the validator rejected all six intentional error samples |
| live public developer sandbox | 16 of 16 requests returned http 200 without warnings, including reporting and clearance |
| runtime checks | 64 tests each on node, bun and deno with official fixtures. the node sqlite test replayed 100 sales through two concurrent workers |

see [how to rerun the checks and what they cover](docs/integration.md#verification-and-limits).

## beta feedback

run the quick start and tell me where the result or documentation surprised you. include the zatkit version, runtime, expected result and a minimal example with synthetic data. if you can help test with an authorized taxpayer in fatoora simulation, that is especially useful. [share feedback](https://github.com/MiirzaBaig/zatkit/issues/1)

## license

[mit](LICENSE) © 2026 mirza baig. zatkit is independent and is not affiliated with zatca.
