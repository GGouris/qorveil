# Qorveil protocol v1

## Trust boundary

The browser signs a withdrawal locally. The loopback Node server forwards selected JSON-RPC methods to Solana Devnet. RPC operators can observe addresses and misreport state. Verify destinations, network and confirmations independently. The program upgrade authority can change enforcement. A compromised browser, extension or local server can steal unlocked keys. No privacy or end-to-end quantum resistance is claimed.

## Authorization bytes

Concatenate the fixed three-byte v1 prefix (hex 41 52 43), the ASCII domain suffix including one trailing zero byte, four raw 32-byte fields (network, program, vault, target), then four unsigned little-endian 64-bit integers (amount, nonce, earliest slot, expiry slot). Amount is positive in base units. The slot interval includes both endpoints. Never encode addresses as Base58 text in this frame.

* SOL uses /SOL/withdraw/v1 and the recipient public key as target.
* Tokens use /SPL/withdraw/v1 and SHA-256 over token program, mint, source account, destination account, recipient owner (each 32 bytes), then one decimals byte. Only plain 82-byte mints are supported. Do not assume Token-2022 extensions work.

Vault addresses use the fixed seed bytes 61 72 63 (hex) followed by the owner public key. These identifiers are part of the deployed v1 protocol.

## Verification and retries

A 7,856-byte signature exceeds one Solana packet. The client submits verification work across three transactions. Intermediate program state tracks progress. Settlement checks authorization against vault state and advances the nonce on success. Keep enough SOL in the fee account for fees and rent, including any destination token account creation. A failed later step can still cost earlier fees.

See [instruction builders](../work/instructions.mjs), [staged verifier](../work/staged.rs), [program dispatch](../work/program/program.rs) and [token checks](../work/program/token.rs) for exact account ordering and byte offsets.

After interruption, check Explorer and the nonce before retrying. Resume from the same browser. Closing a session or deleting local data does not revoke an already signed authorization. Treat it as usable until expiry or nonce consumption.

## Recovery

The encrypted JSON protects 48 bytes of SLH seed material and a 32-byte fee seed using PBKDF2-SHA256 (600,000 iterations) and AES-GCM. Choose a unique high-entropy password. Offline guessing is possible with a stolen file. There is no password reset.

Enter the password before selecting Restore from backup. Verify both addresses after recovery. Browser storage is origin-specific, including port. Back up before switching origins or clearing data. Pending signed requests are separate from the key backup. Avoid shared clipboards.

## Recorded Devnet settlements

Historical examples may disappear after ledger pruning or resets.

* [SOL](https://explorer.solana.com/tx/7QL2xQTnxZNGG392vb7p8991mZhpW9HHeaAxCDFeU3vALfen7nAW28mbisdBWwN1KWK54aWzajyuqhhKKgKVU4h?cluster=devnet)
* [SPL](https://explorer.solana.com/tx/5PVoAu6KTJQ8W4yMWxrCCJKK5efnVJe1WDoXjS2FnKXTZBxMjos8vHWx9TgkMxx3JAsEng7W6dJJb4yo46TNKP8w?cluster=devnet)
* [Token-2022](https://explorer.solana.com/tx/4fxCUBPvy3yaAw1upWe41ZwRwsxc9LZD92erD5CZZqGTL2FTuC8LRVEBsHJbwWPMuhb8zFroG8WfY58j3xd4v3ER?cluster=devnet)
