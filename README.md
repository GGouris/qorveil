<p align="center"><img src="wallet/logo.png" width="140" alt="Qorveil logo"></p>

<h1 align="center">Qorveil</h1>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="License: Apache 2.0"></a></p>

<p align="center"><strong>A Solana wallet that verifies post-quantum withdrawal signatures on-chain.</strong></p>

<p align="center">
  <a href="https://qorveil.xyz">qorveil.xyz</a> |
  <a href="https://github.com/GGouris/qorveil/releases">Releases</a> |
  <a href="#roadmap">Roadmap</a> |
  <a href="#support-development">Donate</a> |
  <a href="#try-the-wallet">Try the wallet</a> |
  <a href="#how-a-withdrawal-works">How it works</a> |
  <a href="docs/protocol.md">Protocol specification</a> |
  <a href="https://explorer.solana.com/address/6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z?cluster=devnet">Deployed program</a>
</p>

> [!WARNING]
> **Solana Devnet only.** Qorveil is an experimental, upgradeable program without an independent security audit. Use test assets and a fresh password. Never enter an existing wallet seed phrase.

**Mainnet support is in development.** The current wallet targets Devnet. Security testing and independent review are planned before a public Mainnet release. No launch date has been set.

## Why Qorveil exists

Imagine you want to keep SOL in a vault where every withdrawal requires a hash-based signature. You still want to send funds to an ordinary Solana address, and you want the recipient to receive them without installing special software.

Qorveil builds that experiment into a working browser wallet. You deposit test assets into a program-controlled vault. When you send a payment, your browser signs the exact withdrawal and the Solana program checks that signature before releasing funds.

The motivation is a long-term question for crypto custody. A sufficiently powerful quantum computer could threaten the elliptic-curve signatures used by conventional wallets. Changing the signature scheme of an entire network is a much larger undertaking than changing the rules for one vault. Qorveil explores what developers can do at the **application level**, on Solana as it operates today.

The project has three parts that you can study independently.

- **The [CLI](cli/)** launches either interface and lets you inspect public Devnet accounts from the terminal.
- **The wallet** lets you create a vault, back up its keys, inspect balances and send Devnet assets.
- **The Qorveil protocol** defines what the owner signs, how Solana verifies a large signature across transactions, and when the vault may release funds.

Qorveil uses the existing **SLH-DSA-SHA2-128s** signature algorithm. The original engineering work is the vault protocol around it. The scope of post-quantum protection is the withdrawal authorization step. Solana itself, the fee account and the program upgrade authority retain their own security assumptions.

## Who is it for?

| If you are… | Start here |
| --- | --- |
| Curious about post-quantum wallets | Open the read-only demo and inspect a real Devnet vault without creating keys. |
| A Solana user testing custody options | Create a test vault, make a small withdrawal and follow it in Explorer. |
| A wallet or protocol developer | Trace the signed bytes from the browser through the instruction builder to the Rust program. |
| A security researcher | Review replay protection, interrupted verification, token account substitution and the trust placed in upgrades. |

If you need everyday Mainnet payments, swaps or production custody, this preview is too early for that use.

## See it on Solana

You can inspect the deployment without installing anything.

| Devnet record | What to inspect |
| --- | --- |
| [Qorveil program](https://explorer.solana.com/address/6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z?cluster=devnet) | Program address and upgrade information |
| [Public demo vault](https://explorer.solana.com/address/798HttGjKuzoiwSWzfVwCCbchvCy6e7byTFkzSFEfoaE?cluster=devnet) | Account ownership, balance and activity |
| [SOL withdrawal](https://explorer.solana.com/tx/7QL2xQTnxZNGG392vb7p8991mZhpW9HHeaAxCDFeU3vALfen7nAW28mbisdBWwN1KWK54aWzajyuqhhKKgKVU4h?cluster=devnet) | Native balance changes |
| [SPL withdrawal](https://explorer.solana.com/tx/5PVoAu6KTJQ8W4yMWxrCCJKK5efnVJe1WDoXjS2FnKXTZBxMjos8vHWx9TgkMxx3JAsEng7W6dJJb4yo46TNKP8w?cluster=devnet) | Token movement between accounts |
| [Token-2022 withdrawal](https://explorer.solana.com/tx/4fxCUBPvy3yaAw1upWe41ZwRwsxc9LZD92erD5CZZqGTL2FTuC8LRVEBsHJbwWPMuhb8zFroG8WfY58j3xd4v3ER?cluster=devnet) | Settlement through the Token-2022 program |

These links point to historical settlements. Devnet can reset or prune records. Token support is limited to plain 82-byte mints. Extended Token-2022 mints are unsupported.

## Why does the wallet have two addresses?

| | Vault address | Fee account |
| --- | --- | --- |
| Purpose | Holds test assets under the program's withdrawal rules | Pays transaction fees and account rent |
| Authority | The program verifies the owner's SLH-DSA signature | A conventional Ed25519 key signs Solana transactions |
| What to send here | Assets you want to test in the vault | A small working balance of Devnet SOL |

Knowing the fee key alone does not satisfy the current program's withdrawal check. Anyone who obtains that key can spend its fee balance. Both keys live in the same browser and share an encrypted backup, so a compromised device can expose both.

## How a withdrawal works

Suppose Alice wants to send Bob **0.01 Devnet SOL**. Her vault's current withdrawal counter, called a nonce, is 7.

1. **Review.** Alice checks Bob's address and the amount. Her browser encodes 10,000,000 lamports, Bob's address, the vault, network, program, nonce 7 and a validity window measured in Solana slots.
2. **Sign.** The browser creates an SLH-DSA signature locally. Changing Bob's address or increasing the amount changes the signed message and invalidates that signature.
3. **Verify.** The fee account submits the proof in stages. The program saves intermediate verification progress in a temporary account.
4. **Settle.** Once verification and the withdrawal checks succeed, the program transfers the funds and advances the nonce to 8. Replaying the old request now fails. Bob receives ordinary Devnet SOL.

For token transfers, the signed target also binds the token program, mint, source, destination, recipient owner and decimals. See the [wire format and recovery notes](docs/protocol.md).

### Why three transactions for one payment?

A conventional Ed25519 signature takes 64 bytes. One SLH-DSA-SHA2-128s signature takes **7,856 bytes**, nearly 123 times as much space. It cannot fit in a single Solana transaction. The verifier processes 14 FORS trees and 7 XMSS layers. Each step contributes to reconstructing the root that must match the owner’s public key. The current client groups this work into three transactions and uses on-chain checkpoints so an interrupted payment can resume.

| Stage | What happens | Has the recipient been paid? |
| --- | --- | --- |
| 1 | Open the session and begin verification | No |
| 2 | Continue from the saved checkpoint | No |
| 3 | Finish verification, settle and close the session | Yes, if settlement succeeds |

Three is a batching choice in this implementation. It spreads the verification workload across transactions while keeping each message within the available space. The owner authorizes the payment once. The separate fee key signs each transaction.

Creating a missing recipient token account can require an additional transaction. Earlier transactions can incur fees even if settlement fails. This extra cost and latency are important trade-offs to measure when evaluating the design.

## Transaction Center (v0.3.0-dev.4)

Use Activity in the browser or My wallets → History in the CLI. Search by address, mint or signature. CSV exports include exact amounts, even with balances hidden. Each view covers up to 30 recent signatures, including current vault token accounts in the vault view. Network fees sum only the transactions shown. Separate token account setup, rent and other operations are excluded.

Withdrawals are grouped by verification session. Missing steps may be outside the window or unavailable from the RPC. Check Explorer and the pending request before resuming. A fee estimate uses the current base fee per signature and excludes rent. The browser overview and CLI portfolio check balances every 45 seconds while open. Notifications reflect net balance increases between checks.

## Wallet management (v0.3.0-dev.3)

In the Windows release folder, open **Start-Qorveil.cmd** with Node.js 22+ installed. Choose **Wallets** in the browser or **Wallet settings** and **Address book** in the terminal. Switching locks the previous wallet. Refreshing a browser tab restores a public overview until the idle timeout.

Profiles, contacts, favorites and visibility preferences are local to each interface. They are stored separately from encrypted wallet backups and do not sync. Check the full recipient before signing. Hiding balances masks portfolio values, while MAX and transaction reviews display exact amounts. MAX uses the available vault balance after rent. Keep SOL in your fee account.

Removing a local wallet requires a verified backup and no pending withdrawal. It leaves the on-chain vault intact.

## Try the wallet

### Security preview · v0.3.0-dev.1

Open **Security Center** in My wallets or **Security** in the browser. Verify a backup locally by decrypting it and comparing both addresses without importing. Choose a 1, 3, 5, 10 or 15 minute idle lock per interface.

New withdrawals check the recipient and warn about mint and freeze authorities. These checks cannot establish identity or token legitimacy. Unsupported program accounts and unknown off-curve addresses are rejected. Each transfer stage is simulated with unsigned bytes before signing. A failed simulation stops that stage. Previous stages may already be confirmed. Check history before resuming. Only use trusted Devnet RPCs. This build is experimental and unaudited.

### Published baseline · Qorveil Devnet v0.2.1

**New in 0.2.1** — Fund your active vault from the fee account, inspect token details and browse 30 recent transactions per account in the terminal or browser. The web wallet adds a responsive layout, a local wallet picker, QR codes and a five-minute idle lock. CLI menus now explain the selected action.

[Download the ready-to-run ZIP](https://github.com/GGouris/qorveil/releases/download/v0.2.1/Qorveil-Devnet-v0.2.1.zip) · [Release notes](https://github.com/GGouris/qorveil/releases/tag/v0.2.1) · [Project website](https://qorveil.xyz)

Install **Node.js 22 or later**, extract the ZIP and run this command from the extracted folder.

~~~sh
node cli/qorveil.mjs
~~~

Use **↑ / ↓** to select a mode, **→** to open it and **←** to go back. The attached ZIP includes the built web wallet and CLI core. For a source checkout, follow the build instructions below.

| Mode | What you can do |
| --- | --- |
| Web wallet | Open [127.0.0.1:4175](http://127.0.0.1:4175) in your browser. Explore the demo, create a test vault or send Devnet assets. Keep the terminal running. |
| Terminal CLI | Open **My wallets** for local Devnet wallets or inspect the read-only demo vault. |
| Updates | Check GitHub Releases again and install a newer build in a separate folder. |

### My wallets

1. Choose **Terminal CLI → My wallets**. Create a wallet with a new password of at least 12 characters or import a Qorveil encrypted JSON backup. Use Enter to submit text and Esc to cancel.
2. Choose **Export backup**. The CLI writes an encrypted JSON file to the current directory. Keep a separate copy and store your password separately. Unlock or switch between saved vaults by address.
3. Choose **Faucet > Fee account** and paste the displayed address into [Solana Faucet](https://faucet.solana.com). Custom RPCs can request 1 test SOL directly. If a request times out, check Overview before requesting again. Wait for the balance to appear in **Overview**, then select **Activate vault**.
4. Open **Receive → Vault** for the deposit address and QR code. **Send** supports SOL, SPL and plain Token-2022 mints. Review the asset, amount and recipient before confirming. Check **History** for the vault or fee account. If interrupted, resume the withdrawal on the same device.

The CLI locks after five minutes of inactivity by default. Encrypted wallets, pending withdrawals and RPC preferences live in the user home directory under .qorveil/devnet. Browser storage is separate. Encrypted backups work across both interfaces. Pending requests stay local. RPC settings apply to My wallets only. Use a trusted public HTTPS Devnet endpoint without credentials. The URL is saved as plain text.

### Build from source

Use Git and Node.js 22+ with npm.

~~~sh
git clone https://github.com/GGouris/qorveil.git
cd qorveil
npm --prefix wallet ci
npm --prefix wallet run build
node cli/qorveil.mjs
~~~

The local server forwards selected RPC requests to Solana Devnet. To launch the browser wallet directly after building, run `node cli/qorveil.mjs web`. For the terminal menu, use `node cli/qorveil.mjs cli`.

### CLI commands and updates

~~~sh
node cli/qorveil.mjs --help
node cli/qorveil.mjs --version
node cli/qorveil.mjs --check-update
node cli/qorveil.mjs balance
node cli/qorveil.mjs history
~~~

The commands `balance`, `tokens`, `history`, `account` and `explorer` accept an optional public Solana address. They default to the demo vault.

At startup, the launcher compares the installed version with GitHub Releases. Devnet builds include prereleases. If an update is available, choose **Continue with installed version** or **Install side by side**. The installer checks the ZIP size and SHA-256 digest against GitHub metadata before extraction. Run the command it prints to start the new copy. If GitHub is unavailable, you can still open either mode and retry from **Updates**.

### Explore without creating keys

Choose **Explore demo vault**. Inspect the portfolio and activity, then open a transaction in Explorer. The demo is read-only. You do not need a browser extension or test SOL for this path.

### Make your first test payment

1. Choose **Create vault** with a new, unique password. Save the encrypted JSON download and keep the password separately.
2. Open **Fee account**. Copy its address and fund it with [Devnet SOL](https://faucet.solana.com/). Check the network before approving any external wallet prompt.
3. Select **Activate vault** and wait for confirmation.
4. Copy the **vault address** from the portfolio and send a small amount of Devnet SOL there. Refresh the balance. Some SOL must remain reserved for rent.
5. Open **Send**, choose SOL and enter a second Devnet address you control. Review the amount and recipient before approving.
6. Follow the verification stages. Open the settlement in Explorer and check the recipient's balance change.

## Recovery and common questions

**Can I restore the wallet on another computer?**

Yes, with the encrypted JSON backup and its password. Open a trusted copy of the wallet, enter the password, then select **Restore from backup**. Compare the restored vault and fee addresses with your records. There is no password reset. Test recovery in a separate browser profile before relying on a backup.

**Why does the wallet look empty after I change ports or browsers?**

Browser storage belongs to a specific origin and profile. Return to the original address and profile before creating another vault. Clearing site data can erase your local copy.

**What if I close the tab during verification?**

Reopen the same wallet in the same browser, check activity and use **Resume withdrawal** if available. Pending requests are stored separately from the key backup. Check whether settlement already succeeded before authorizing another payment.

**Does closing a pending session cancel my signature?**

No. A signed request may remain usable until its slot window expires or the vault nonce changes. Treat pending authorization data as sensitive.

## Security boundaries

- **Program upgrades.** An upgrade authority can change the code that controls withdrawals. Review deployment and authority information before drawing conclusions about custody.
- **Device security.** The backup uses PBKDF2-SHA256 and AES-GCM. A stolen file permits offline password guessing. Malicious browser code can also access unlocked keys.
- **Network trust.** RPC providers can observe requests or misreport state. Transfers are public. Qorveil does not provide transaction privacy.
- **After withdrawal.** Funds sent to a conventional address are governed by that destination's security model.
- **Review status.** The implementation is unaudited. Passing local tests does not establish that deployed bytecode matches this repository.

## Roadmap

Checked items are implemented in the Devnet prototype. Unchecked items describe planned work. A checked feature can still contain bugs. Development of Mainnet support can proceed alongside testing, but enabling real deposits depends on the security review.

### 1. Devnet prototype

- [x] Deploy the vault program and verify SLH-DSA withdrawals on Solana.
- [x] Bind authorizations to the network, program, vault, payment details, nonce and slot window.
- [x] Support SOL, SPL tokens and plain Token-2022 mints.
- [x] Resume interrupted verification from on-chain checkpoints.
- [x] Provide a browser wallet, encrypted backups, a read-only demo and public source code.

### 2. Project website and public Devnet access

- [x] Publish the project website at [qorveil.xyz](https://qorveil.xyz).
- [x] Release the terminal wallet with shared signing logic, encrypted backups, QR codes and GitHub Releases update checks.
- [ ] Publish a hosted Devnet wallet so testers can explore the demo or create a test vault without installing Node.js.
- [ ] Keep signing in the browser. Clearly label the network, distinguish the vault from the fee account and publish instructions for running the same release locally.

### 3. Security hardening before Mainnet

#### Program and cryptography

- [ ] Conduct an internal review of the Rust program, including account ownership, signer privileges, arithmetic, token transfers and session cleanup.
- [ ] Add Solana integration tests for forged signatures, altered recipients and amounts, wrong networks, expired requests and substituted token accounts.
- [ ] Test reordered or missing proof fragments, corrupted checkpoints, concurrent withdrawals, replay after settlement and recovery after failure at every stage.
- [ ] Fuzz instruction decoding and verification state transitions. Compare acceptance and rejection against independent SLH-DSA implementations and published test vectors.
- [ ] Design an owner-authorized way to invalidate outstanding withdrawals on-chain. Test races between cancellation and settlement. Until then, closing a session alone cannot revoke a signature.

#### Wallet, keys and release infrastructure

- [ ] Isolate signing from the interface, reduce the time decrypted material stays in memory and evaluate alternatives to browser local storage.
- [ ] Add automatic locking after inactivity and require fresh authorization for sensitive actions. Test backup restoration and failure cases.
- [ ] Review RPC trust, transaction previews and network checks, including stale or misleading responses and incorrect asset displays.
- [ ] Scan JavaScript and Rust dependencies for known vulnerabilities and review dependency changes before release.
- [ ] Harden hosting and deployment credentials. Publish reproducible builds, release hashes and independent verification instructions for both the browser bundle and deployed program.
- [ ] Define upgrade governance. Evaluate multisignature approval and a public delay for upgrades versus making reviewed code immutable. Publish the actual authority and remaining powers.

#### Independent review and disclosure

- [ ] Publish a private vulnerability reporting channel, disclosure policy and incident response procedure.
- [ ] Commission an independent audit covering the program, staged verifier, wallet and deployment process. Publish the reviewed commit, findings, fixes and retest results.
- [ ] Establish a bug bounty with a defined scope, eligibility rules and rewards. No bounty is currently advertised by this roadmap.

### 4. Mainnet wallet support — in development

- [ ] Add explicit Devnet and Mainnet selection with separate configuration, vault state, pending requests and unmistakable network labels.
- [ ] Bind Mainnet authorizations to the correct network and deployment. Verify that Devnet requests cannot settle on Mainnet or vice versa.
- [ ] Measure signing time, fees, rent and recovery behavior on supported devices. Show expected costs before approval.
- [ ] Verify the release against reviewed source, resolve release-blocking findings and publish the program address, upgrade policy and known limitations.
- [ ] Enable public Mainnet access only after those checks. Monitor settlement failures, publish security updates and repeat review for material protocol changes.

## Support development

Voluntary donations help support protocol development, Devnet infrastructure, testing and security review. Donations do not grant tokens, ownership or a financial return.

**Donation address for SOL on Solana Mainnet**

~~~text
E5KyaNXohftpmj17Mh8dptStcL7KNJiLJaTyu5TkZg5Y
~~~

Use an existing Solana wallet and verify the full address before sending. This is a project donation address. Funds sent here will not appear in your personal vault. The Qorveil wallet preview remains **Devnet only**.

## Developer guide

Follow a withdrawal through the implementation in this order.

| Source | Responsibility |
| --- | --- |
| [Launcher](cli/qorveil.mjs) and [menu](cli/menu.mjs) | Mode selection and public Devnet queries |
| [Wallet core](wallet/core.mjs) | Encrypted backup format, vault activation, transaction signing and recovery |
| [CLI wallets](cli/wallets.mjs) | Local wallets, account selection, balances and Devnet actions |
| [Updates](cli/updates.mjs) | Release discovery, checksum verification and installation |
| [Browser wallet](wallet/main.js) | Key handling, payment review, signing and retries |
| [Reference protocol](work/protocol.mjs) | Canonical message encoding and reference state transition |
| [Instruction builder](work/instructions.mjs) | Signature splitting, batching and checkpoint selection |
| [Staged verifier](work/staged.rs) | Incremental verification state |
| [Solana program](work/program/program.rs) | Account checks, session handling and settlement |
| [Token logic](work/program/token.rs) | Token-specific validation and transfers |
| [Local server](wallet/server.cjs) | Static assets and restricted Devnet RPC forwarding |

### Run the checks

From the repository root, use Node.js with OpenSSL SLH-DSA support for the reference tests and a Rust toolchain with Cargo for the native checks.

~~~sh
node --test work/*.test.mjs
cargo test --locked --manifest-path work/Cargo.toml
cargo test --locked --manifest-path work/program/Cargo.toml
~~~

The JavaScript suite includes an independent verifier comparison against OpenSSL. The Rust core exercises payment verification and resumption. The program crate currently has no unit tests, so its command is a compilation check. A full Devnet payment exercises additional behavior.

### Where contributions help most

Useful next steps include adversarial tests for account substitution and replay, recovery tests at every interruption point, reproducible deployment verification, and measurements of fees, compute and signing time across devices.

For reproducible bugs, [open an issue](https://github.com/GGouris/qorveil/issues) with the commit, environment, expected behavior and observed result. Keep private keys, passwords, backups, unexpired signed requests and exploitable vulnerability details out of public issues.

## Web wallet · Devnet
Run `node cli/qorveil.mjs web` and open the loopback URL printed in the terminal. Use the same browser profile, host and port to return to your saved wallets. The CLI stores backups separately. To move between interfaces, export an encrypted JSON backup and restore it with the same password.

- **Devnet** opens network status, custom HTTPS RPC settings and release links. Browser RPC providers must allow cross-origin requests. Use the CLI for automatic package installation.
- **Fee account** receives test SOL and pays fees. Activate the vault before funding it. **Fund vault** shows the fee and remaining balance before confirmation.
- **Overview** shows asset details and the latest 30 operations per account. **Security** exports backups. Verify your backup before funding.
- **Lock** ends the session and returns to the wallet picker. The wallet also locks after five minutes of inactivity by default.

This Devnet release is unaudited. Use only test funds.

### Browser reload · v0.3.0-dev.2

Reloading the current tab before the idle deadline restores a read-only overview. The tab remembers only the public vault address, wallet selector and last activity timestamp. Use Unlock for signing. Lock clears this view. To test, run the web server on port 4335 and run `node wallet/reload-check.cjs` with Playwright Core installed and CHROME_PATH pointing to Chrome.

## License

Copyright 2026 Yevgeniy Guryev

Qorveil is licensed under the [Apache License, Version 2.0](LICENSE).
