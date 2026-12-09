<img src="wallet/logo.png" width="112" alt="Qorveil">

# Qorveil

A browser wallet for Solana Devnet with a custom vault protocol. Withdrawals use SLH-DSA-SHA2-128s signatures verified on chain. A separate Ed25519 account pays fees.

**Experimental, upgradeable and unaudited. Use test assets only.** Solana consensus, transaction signatures and upgrade authority remain separate trust assumptions.

[Protocol and recovery](docs/protocol.md) · [Devnet program](https://explorer.solana.com/address/6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z?cluster=devnet)

## Run locally

Use current Node.js with OpenSSL SLH-DSA support for the reference tests.

    cd wallet
    npm ci
    npm run build
    npm start

Open http://127.0.0.1:4175 and explore the read-only demo or create a vault. Save the encrypted download and password separately. Fund the fee account with Devnet SOL, activate the vault, then copy the vault address for deposits. Check the cluster before approving any external wallet prompt.

The release ZIP includes the browser bundle. Run node wallet/server.cjs from the extracted root for a quick preview.

## Verify from the repository root

    node --test work/*.test.mjs
    cargo test --locked --manifest-path work/Cargo.toml
    cargo test --locked --manifest-path work/program/Cargo.toml

The first suite compares the JavaScript verifier with OpenSSL. Rust tests exercise the core separately. Local tests do not attest to deployed bytecode. Review work/program before deploying with the Solana SBF toolchain. Never commit deployment keys or browser backups.
