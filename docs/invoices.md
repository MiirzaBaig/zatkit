# invoice inputs

[back to zatkit](../README.md) · [integration guide](integration.md)

start with `buildInvoice(order)` to inspect the xml. use `createInvoice(order)` for the final xml and invoice hash. simplified documents require signing credentials. standard documents require buyer details and get their qr through clearance.

| document | input |
| --- | --- |
| tax invoice | `kind: "invoice"` |
| credit or debit note | `kind: "credit"` or `kind: "debit"`, with `original` and `reason` |
| advance invoice | `kind: "advance"` (386) |
| final invoice applying advances | `kind: "invoice"` with `advances` |

each document needs its own id and uuid. pass prices before vat and quantities as decimal strings. the current builder uses pieces as the unit. `issuedAt` takes a utc timestamp to second precision, such as `2026-12-21T10:30:00Z`. `deliveryDate` takes a date in `yyyy-mm-dd` format. see the [order type](../src/order.ts) for the required fields and [invoice chains](integration.md#invoice-chains) for assigning a counter.

## mixed vat

omit `vat` for the default 15% rate. the [quick start](../README.md#quick-start) combines 100.00 sar at 15% and 40.00 sar zero-rated. the result is 140.00 sar before tax, 15.00 sar vat and 155.00 sar payable.

| category | supported reasons |
| --- | --- |
| standard (`S`) | omit the reason |
| zero-rated (`Z`) | `VATEX-SA-35`, `VATEX-SA-36`, `VATEX-SA-MLTRY` |
| exempt (`E`) | `VATEX-SA-29`, `VATEX-SA-29-7`, `VATEX-SA-30` |
| out of scope (`O`) | `VATEX-SA-OOS` and a free-text `reason` |

choose the reason that applies to the sale. zatkit calculates vat on each category total and requires one consistent reason per category. exports and special buyer identification cases are outside this set.

## discounts, charges and rounding

- a line `discount` reduces that line before vat.
- use `adjustments` for document allowances and charges. assign each amount to the applicable vat category. split discounts across categories in your order and allocate each cent once. a charge needs a `reasonCode`.
- pass `rounding` to adjust the payable amount after calculating vat.

## advances and foreign currency

issue an advance with `kind: "advance"`. on the final invoice, include each original advance's id, uuid, issue timestamp and applied net amount in `advances`. use the same currency and 15% standard-rated lines for these advances. the app tracks unused balances across invoices.

the default currency is sar. for usd, eur, gbp or aed, pass `sarPerUnit` as a positive decimal string with up to six decimal places. zatkit calculates the document amounts in the chosen currency and converts the accounting vat to sar.

to see these cases, run the [sales example](../examples/sales.mjs) from a git checkout. it prepares four local documents. the final invoice applies two advances and shows 1,035.00 usd payable and 1,068.75 sar in accounting vat.

```sh
npm ci
node examples/sales.mjs
```
