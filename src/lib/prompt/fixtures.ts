/*
 * Real bodies from HUMANIZER_RULES.md, used by the tests. Appendix A: bodies
 * that passed the detector, verbatim. Appendix B1: telegraf v2, which failed.
 */

/** A1. telegraf, v4, passed Task Prompt Quality 2026-11-27. */
export const TELEGRAF_V4 =
  'Most outputs are all-or-nothing: unwritable metrics are still considered successfully written, and an error in a batch can re-transmit what was already output or discard what was not. Every output plugin should report partial writes through internal.PartialWriteError, except the ones that already do, the ones that never send metrics anywhere (discard, health, heartbeat, prometheus_client), and azure_data_explorer, cratedb, elasticsearch, event_hubs, iotdb, microsoft_fabric, mongodb, newrelic, opentelemetry, stackdriver, stomp, warp10, wavefront and zabbix. Metrics which cannot be outputted should be rejected, in batch formats too. Only accept metrics once all their derived outputs have been delivered; a failover server list counts as one destination. For transient errors (network issues, timeouts, throttling, 408, 429 and 5xx), affected metrics are retained; all other refusals, including failed items in a batch response, reject them. Accepted metrics will not be resent.';

/** A2. pandapower, v7, passed 2026-11-23. */
export const PANDAPOWER_V7 =
  "DC networks aren't handled correctly. `create_nxgraph` ignores `include_vsc` and `include_line_dc`. The diagnostic doesn't check DC bus references. When the toolbox renumbers or removes buses, DC components and converters still reference the old ones. The power flow, topology, toolbox and diagnostic must agree on which buses are supplied. A bus is supplied if it reaches an external grid, slack generator or DC source. Converters only pass supply to their DC side if they control DC voltage, and only to their AC side if they're the AC slack. `runpp` should isolate unsupplied buses like an AC area with no slack. DC buses are indexed separately. Everything attached to a bus follows it when it's renumbered, removed, merged or copied, and goes out of service when it's isolated. In graphs and `unsupplied_buses`, DC bus `i` is `(\"bus_dc\", i)`. Without DC buses, graph nodes are integer indices. `select_subnet` keeps converters whose AC bus it keeps, plus the DC section they reach.";

/** A3. sfepy, round 6, approved 2026-11-03. */
export const SFEPY_R6 =
  "Make `tr()` on mirror regions give correct traces for Lagrange fields of approximation order above 1. A traced variable evaluates to the other side's values at the quadrature points of the term region, on one-dimensional meshes too, including fields on a lower-dimensional interface mesh traced into a facet region or the other way round. Results depend on geometry only. Traced variables of volume fields are also valid in `facet_extra` terms: `ev_grad`, `ev_surface_flux` and `dw_surface_flux` with a `tr()` argument use the other side's gradient at those points, including when the trace is the term's only state, though assembling such a term's matrix on its own is not required. An interface-mesh field has no gradient inside the volume cells, so it can only be traced by value. Prism (`3_6`) meshes are out of scope, since sfepy cannot create their Lagrange fields above order 1.";

/** B1, left column: telegraf v2, flagged "too prescriptive". */
export const TELEGRAF_V2 = [
  'Most outputs still treat a batch as all or nothing: metrics that can never be written are counted as written, and a failure partway re-sends delivered data or drops the rest.',
  'Reject a metric that produces nothing writable, in batch formats too.',
  'Accept a metric only once everything made from it was delivered; a failover server list is one destination.',
  'Temporary failures (network errors, timeouts, throttling, 408, 429, 5xx) keep the metrics they hit; any other refusal, including a failed item in a bulk reply, rejects them.',
  'Never send an accepted metric again.',
].join(' ');

/** A header like the real ones, for whole-file tests. */
export const HEADER = [
  'URL: https://github.com/influxdata/telegraf',
  'Commit: 3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39',
  'Title: Report partial writes from every output plugin',
  'Type: feature',
];

export const fileOf = (body: string, header: string[] = HEADER) => `${header.join('\n')}\n\n${body}\n`;
