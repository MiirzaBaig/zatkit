# zatkit

**phase 2 e-invoicing for typescript applications in saudi arabia.**

turn sales from your point-of-sale, erp or billing system into electronic invoices for fatoora. build standard invoices for clearance, sign simplified invoices locally, and handle credit notes, debit notes and advance payments through a typed api.

[quick start](#quick-start) · [invoice inputs](docs/invoices.md) · [integration guide](docs/integration.md) · [العربية](README.ar.md)

## quick start

create a standard invoice from a sample sale with one standard-rated item and one zero-rated item. the example runs locally and needs no device certificate or fatoora account.

**1. install the beta.** run these commands in a new directory with node 22 or 24.

```sh
npm init -y
npm install zatkit
```

this installs the current beta. [view the package on npm](https://www.npmjs.com/package/zatkit)

**2. prepare the invoice.** save this example as `invoice.mjs`.

```js
import { randomUUID } from "node:crypto"
import { buildInvoice, nextChain } from "zatkit"

const issuedAt = new Date().toISOString().slice(0, 19) + "Z"
const seller = {
  name: "sample seller",
  vat: "399999999900003",
  crn: "1010123456",
  street: "king road",
  building: "1234",
  district: "north",
  city: "riyadh",
  postal: "12345",
}

const xml = buildInvoice({
  profile: "standard",
  kind: "invoice",
  id: "inv-1",
  uuid: randomUUID(),
  issuedAt,
  deliveryDate: issuedAt.slice(0, 10),
  paymentCode: "10",
  chain: nextChain(),
  seller,
  buyer: { ...seller, name: "sample buyer", vat: "311111111111113" },
  lines: [
    { name: "supplies", quantity: "1", price: "100.00" },
    {
      name: "medicine",
      quantity: "1",
      price: "40.00",
      vat: { category: "Z", reasonCode: "VATEX-SA-35" },
    },
  ],
})

console.log(xml)
```

**3. generate the xml.**

```sh
node invoice.mjs > invoice.xml
```

| check in `invoice.xml` | expected amount |
| --- | ---: |
| amount before vat | 140.00 sar |
| document vat | 15.00 sar |
| amount payable | 155.00 sar |

when you're ready to connect a device, follow the [integration guide](docs/integration.md) for onboarding, signing, reporting and clearance.

## invoice workflows

| workflow | what zatkit provides |
| --- | --- |
| retail sales | signs simplified invoices locally and returns the xml, invoice hash and qr payload |
| business sales | prepares standard invoices and returns the cleared xml on successful clearance |
| corrections | links credit and debit notes to the original document |
| advances and foreign currency | applies advance invoices to the final balance and calculates accounting vat in sar |
| tax and pricing | calculates mixed vat, discounts, charges and rounding from decimal amounts |

start with the [invoice guide](docs/invoices.md) for supported tax categories and input fields. the [sales example](examples/sales.mjs) walks through applying two advances to a usd invoice.

your application keeps custody of its signing keys and stores invoice records. the [sqlite example](examples/outbox.mjs) shows how to reserve the next counter, save the document and hash together, and hold a submission for reconciliation when the gateway response is missing.

## verified

| check | recorded result |
| --- | --- |
| official zatca sdk r4.0.0 | 30 documents passed validation, including qr and signature checks on all 15 simplified documents |
| official samples | 26 sample hashes, signatures and qr payloads checked. the validator accepted 20 valid documents and rejected all six intentional error cases |
| public developer sandbox | 16 requests passed without warnings, including simplified reporting and standard clearance |
| runtime and storage tests | 64 checks passed each on node, bun and deno with external samples. the node sqlite example replayed 100 sales across two workers |

this is a **public beta**. registered taxpayer simulation, certificate renewal and production submission remain unverified. [reproduce the checks](docs/integration.md#verification-and-limits)

## share beta feedback

try the quick start and tell me where the docs or output could be clearer. include your zatkit version, runtime and a minimal example using synthetic data. if you can help test the integration in fatoora simulation with an authorized taxpayer, please get in touch. [open the feedback issue](https://github.com/MiirzaBaig/zatkit/issues/1)

## license

[mit](LICENSE) © 2026 mirza baig. zatkit is independent of zatca.
