# integration guide

[back to zatkit](../README.md) · [invoice inputs](invoices.md)

1. onboard a device in the environment you intend to use.
2. use `createInvoice(order)` to prepare the document.
3. save the xml, uuid, counter and invoice hash together.
4. report a simplified invoice or request clearance for a standard invoice using the saved document.

## what createinvoice returns

| field | simplified | standard |
| --- | --- | --- |
| `xml` | signed invoice with an xades stamp | invoice prepared for clearance |
| `qr` | base64 tlv payload that you can render as a qr image | `null`. read the qr from the cleared xml after submission |
| `hash` | base64 sha-256 invoice digest | base64 sha-256 invoice digest, checked again on the returned cleared document |

use `buildInvoice(order)` to inspect an unsigned document without contacting the gateway. for a simplified document, `createInvoice` takes the order with a `credentials` field containing the private scalar and an `X509Certificate`.

## onboard a device

the public developer sandbox uses synthetic seller data and test inputs from zatca's [developer portal manual](https://zatca.gov.sa/en/E-Invoicing/Introduction/Guidelines/Documents/DEVELOPER-PORTAL-MANUAL.pdf). create a separate device for testing. when using both profiles, set `device.profile` to `"1100"` and prepare an invoice, a credit note and a debit note for each profile. use distinct ids and uuids. apply the original invoice references to the notes.

the example takes a caller-owned device key and sandbox otp. it signs simplified compliance documents using the compliance certificate and advances a chain dedicated to the test documents.

```ts
import { X509Certificate } from "node:crypto"
import { createClient, createCsr, createInvoice, nextChain } from "zatkit"
import type { Device, Order } from "zatkit"

export async function onboardSandbox(
  device: Device,
  privateKey: Uint8Array,
  otp: string,
  checks: readonly Order[],
) {
  const client = createClient("sandbox")
  const compliance = await client.compliance(createCsr(device, privateKey, "sandbox"), otp)
  const bytes = Buffer.from(compliance.binarySecurityToken, "base64")
  const der = bytes[0] === 0x30
    ? bytes
    : Buffer.from(bytes.toString("utf8").replace(/-----[^-]+-----/g, ""), "base64")
  const certificate = new X509Certificate(der)
  const credentials = { privateKey, certificate }

  let chain = nextChain()
  for (const order of checks) {
    const input = order.profile === "simplified"
      ? { ...order, chain, credentials }
      : { ...order, chain }
    const { xml, hash } = createInvoice(input)
    const result = await client.check({ xml, hash, uuid: order.uuid }, compliance)
    if (result.result !== "checked") throw new Error("unexpected compliance result")
    if (result.warnings.length) console.warn(result.warnings)
    chain = nextChain({ counter: chain.counter, hash })
  }

  return { csid: await client.production(compliance), chain }
}
```

`client.production` requests a production csid inside the environment selected by the client. in the public developer sandbox that response can contain a fixed test certificate. the verification runs used the matching official sdk test key only for simplified sandbox reporting. use the device's matching certificate and key in taxpayer environments. keep the environment field on stored csids.

zatkit accepts the 32-byte secp256k1 private scalar in memory. the signer checks the key match, validity dates, seller vat and device permissions. your app is responsible for storage, access control, issuer trust, revocation and rotation. keep credentials and otps out of source control and logs.

## invoice chains

keep one chain per device. start with `nextChain()`. for the next document, call `nextChain({ counter, hash })` with the previous document's counter and hash. assign counters and save the xml, hash and uuid together. reuse the saved xml and uuid for a retry.

the [sqlite example](../examples/outbox.mjs) shows how to allocate the next counter and save it in the same transaction as the document. replay the same business operation id and uuid. a row left in `sending` needs reconciliation before another attempt. this example uses node 22.13+ and keeps signing credentials out of the database.

## report or clear

use an authenticated csid for the selected environment. pass the saved `xml`, `hash` and `uuid` as a `Submission`. for simplified invoices that xml already contains the signature.

```ts
import { createClient } from "zatkit"
import type { Csid, Submission } from "zatkit"

const client = createClient("sandbox")

export async function submit(
  profile: "simplified" | "standard",
  saved: Submission,
  auth: Csid,
) {
  return profile === "simplified"
    ? client.report(saved, auth)
    : client.clear(saved, auth)
}
```

| outcome | what to do |
| --- | --- |
| `reported` | record successful reporting with the saved invoice |
| `cleared` | save the returned xml before delivering the standard invoice |
| `disabled` | handle clearance availability in your app before delivering the document |
| rejected or unknown | retain the original document and review the error before taking action |

inspect `warnings` even on success. a `GatewayError` includes the http status, errors, warnings and a `kind` of `authentication`, `rate-limit`, `rejected` or `unknown`. a `DeliveryError` can signal that the outcome is unknown. reconcile the saved uuid before retrying. the client leaves retry decisions to your app.

requests time out after 30 seconds by default. for a custom deadline and abort signal, pass `createClient("sandbox", fetch, { timeoutMs: 15000, signal })`. xml input is limited to 10 mib and gateway responses to 16 mib.

## verification and limits

run the offline checks in a checkout with bash and openssl available.

```sh
npm ci
npm run check
```

for the official validator run, install java 21, point `ZATCA_SAMPLES` to the official r4.0.0 sdk's `Data/Samples` directory and run `npm run test:sdk`. the sdk can stay outside the repo. this command exercises the validator and sample fixtures without calling the gateway. see the [recorded results](../README.md#verified).

the gateway results are from the public developer sandbox. they cover compliance and both submission modes, including reporting two usd advances and their final balance. registered taxpayer simulation, certificate renewal and production submission are tracked as next steps.
