// Plain-word lines both pages show: the connection's status (settings) and what Connect to a relay led to. Text in
// backticks shows as code.
import { cliUpdateCommand, type AgentRelayState, type CliUpdateNotice, type ToStatusPage } from "../shared/protocol"
import { brand } from "../shared/brand"
import { unpackedReloadAdvice } from "../agent-relay/protocol"
import { installCommand } from "./install"

export type RelayResult = Extract<ToStatusPage, { type: "relay.result" }>

/** The line both pages show when the relay's CLI is out of date; backticks mark the command. */
export const cliUpdateText = (notice: CliUpdateNotice) =>
  `${brand.cli.name} ${notice.current} is out of date (${notice.latest} is out). Run \`${notice.command}\`.`

/** What Connect led to, under the relay form. `codeSent`: the extension now holds the code it was given. */
export function relayResultText(result: RelayResult["status"], address: string, codeSent: boolean) {
  const local = address.startsWith("localhost:")
  const at = local ? `on this computer (${address})` : `at ${address}`
  const name = brand.shortName
  const cli = brand.cli.name
  return {
    "invalid-address": `That isn't an address. Use localhost, or a host or IP with an optional port: 100.64.0.2 or ${brand.copy.remoteHostHint}:${brand.defaultPort}.`,
    "invalid-code": `That isn't a pairing code. Enter the 8 characters \`${cli} pair\` prints on the relay's computer (XXXX-XXXX).`,
    connected: `Connected to the relay ${at}.`,
    connecting: `The relay ${at} hasn't answered yet. This updates when it does.`,
    offline: codeSent
      ? `Code saved. No relay answered ${at} yet; it pairs as soon as one runs there (within 10 minutes of \`pair\`).`
      : local
        ? `No relay answered ${at}. It starts the first time an agent uses the ${name} tools.`
        : `No relay answered ${at}. Check the address, that an agent has started the relay there, and that \`${cli} set hostname 0.0.0.0\` was run there.`,
    unpaired: `The relay ${at} answered, but this browser isn't paired with it. Run \`${cli} pair\` there and enter the code it prints.`,
    untrusted: `The relay ${at} didn't accept the pairing. Run \`${cli} pair\` there and enter the new code it prints.`,
    conflict: `The relay ${at} answered, but ${name} in another browser or profile is connected to it.`,
    incompatible: `The relay ${at} and this extension speak different protocols. Update both, then reconnect.`,
  }[result]
}

/** Whether a relay result is good news, bad news or just news. */
export const relayResultTone = (result: RelayResult["status"]): "ok" | "warn" | "neutral" =>
  result === "connected" ? "ok" : result === "connecting" || result === "offline" ? "neutral" : "warn"

/** The connection, in a sentence. `unpacked`: this is the unpacked build install copied, which reloads to update. */
export function describeStatus(state: AgentRelayState, unpacked: boolean) {
  const tabs = state.tabs.length
  const remote = state.relay.remote ? state.relay.address : undefined
  const name = brand.shortName
  const cli = brand.cli.name
  if (state.status === "connected") {
    const connected = remote ? `Connected to the relay at ${remote}.` : "Connected."
    return tabs ? `${connected} Agents are using ${tabs} tab${tabs === 1 ? "" : "s"}.` : `${connected} No agent is using a tab yet.`
  }
  if (state.status === "connecting") return "Connecting to the relay…"
  if (state.status === "conflict")
    return `${name} in another browser or profile is connected. Close it there (or quit that browser), then click Reconnect.`
  if (state.status === "incompatible" && state.skew === "update-cli")
    return `This extension is newer than the ${cli} CLI on this computer. Update the CLI: run \`${state.autoUpdate ? cliUpdateCommand(state.autoUpdate) : installCommand}\` (with automatic updates on, it catches up by itself within a day), then click Reconnect.`
  if (state.status === "incompatible" && state.skew === "update-extension")
    return state.unpacked || unpacked
      ? unpackedReloadAdvice
      : `This extension is older than the ${cli} CLI on this computer. Chrome updates it within a few hours; to update now, open chrome://extensions, turn on Developer mode and click Update.`
  if (state.status === "incompatible") return "This extension and the installed CLI don't match. Run the install command again, then click Reconnect."
  if (state.status === "unpaired")
    return "Not paired yet. Run the install command from the setup page, or enter a pairing code under Advanced; until then no agent can use this browser."
  if (state.status === "untrusted" && remote)
    return `The relay at ${remote} didn't pair with this browser, so it was refused. Run \`${cli} pair\` there, then enter the code under Advanced.`
  if (state.status === "untrusted")
    return state.unpacked
      ? `The relay on this computer didn't pair with this browser, so it was refused. Run the install command again, or enter a code from \`${cli} pair\` under Advanced.`
      : `The relay on this computer didn't pair with this browser, so it was refused. Enter a new code from \`${cli} pair\` under Advanced, or update the CLI.`
  if (remote) return `Waiting for the relay at ${remote}. It starts the first time an agent there uses the ${name} tools.`
  return `Waiting for an agent. The relay starts the first time an agent uses the ${name} tools.`
}

/** Text split into plain parts and `code` parts, for rendering. */
export const richParts = (text: string) => text.split(/`([^`]+)`/).map((part, index) => ({ code: index % 2 === 1, text: part }))
