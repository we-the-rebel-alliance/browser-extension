// The one-line installers configured for the active brand. This browser's own computer
// gets the lines for its system; another computer's relay is usually a Mac or Linux box, so it gets the shell ones.
import { brand } from "../shared/brand"

const SHELL = brand.cli.installCommand
const POWERSHELL = brand.cli.installPowerShellCommand
const NPM = brand.cli.npmInstallCommand

const windows = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)

/** One way to install the relay CLI: the word in the picker, the line to run, and what step 1 says while it's picked. */
export type InstallMethod = {
  id: string
  label: string
  command: string
  title: string
}

const TERMINAL = "Run this in your terminal"

const curl: InstallMethod = { id: "curl", label: "curl", command: SHELL, title: TERMINAL }
const powershell: InstallMethod = { id: "powershell", label: "PowerShell", command: POWERSHELL, title: "Run this in PowerShell" }
const npm: InstallMethod = { id: "npm", label: "npm", command: NPM, title: TERMINAL }
const remoteCurl: InstallMethod = { ...curl, command: `${SHELL} -s -- --remote` }
const remoteNpm: InstallMethod = { ...npm, command: `${NPM} --remote` }

/** Installs the relay CLI on this computer, the method that suits this system first. */
export const installMethods = windows ? [powershell, npm] : [curl, npm]

/** Installs the relay CLI on another computer and opens its relay to this one. */
export const remoteInstallMethods = [remoteCurl, remoteNpm]

export const installMethod = installMethods[0]!
export const remoteInstallMethod = remoteInstallMethods[0]!

/** Installs the relay CLI on this computer. */
export const installCommand = installMethod.command
