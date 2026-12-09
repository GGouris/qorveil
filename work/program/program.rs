#[path = "../wire.rs"]
mod wire;
#[path = "../staged.rs"]
mod staged;
mod token;
use solana_program::{
    account_info::AccountInfo,
    entrypoint,
    entrypoint::ProgramResult,
    program::invoke_signed,
    program_error::ProgramError,
    pubkey::Pubkey,
    sysvar::{clock::Clock, rent::Rent, Sysvar},
};
use solana_system_interface::instruction as system_instruction;
entrypoint!(process);
const BAD: ProgramError = ProgramError::InvalidInstructionData;
const NETWORK: Pubkey = solana_program::pubkey!("EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
fn number(b: &[u8]) -> u64 {
    u64::from_le_bytes(b.try_into().unwrap())
}
fn hash(parts: &[&[u8]]) -> [u8; 32] {
    solana_program::hash::hashv(parts).to_bytes()
}
fn process(id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    let (&op, data) = input.split_first().ok_or(BAD)?;
    if op == 0 {
        let [vault, system] = accounts else {
            return Err(BAD);
        };
        if data.len() != 32 || vault.lamports() < Rent::get()?.minimum_balance(40) {
            return Err(BAD);
        }
        let (key, bump) = Pubkey::find_program_address(&[wire::VAULT_SEED, data], id);
        if key != *vault.key {
            return Err(BAD);
        }
        let seeds: &[&[u8]] = &[wire::VAULT_SEED, data, &[bump]];
        for ix in [
            system_instruction::allocate(&key, 40),
            system_instruction::assign(&key, id),
        ] {
            invoke_signed(&ix, &[vault.clone(), system.clone()], &[seeds])?;
        }
        vault.try_borrow_mut_data()?[..32].copy_from_slice(data);
        return Ok(());
    }
    let [session, payer, rest @ ..] = accounts else {
        return Err(BAD);
    };
    if session.owner != id
        || session.data_len() != 454
        || !payer.is_signer
        || session.key == payer.key
    {
        return Err(BAD);
    }
    let mut s = session.try_borrow_mut_data()?;
    if op == 3 {
        if s[0] != 1 || s[1..33] != payer.key.to_bytes() {
            return Err(BAD);
        }
        s.fill(0);
        **payer.try_borrow_mut_lamports()? = payer
            .lamports()
            .checked_add(session.lamports())
            .ok_or(BAD)?;
        **session.try_borrow_mut_lamports()? = 0;
        return Ok(());
    }
    let [vault, recipient, extra @ ..] = rest else {
        return Err(BAD);
    };
    if vault.owner != id
        || vault.data_len() != 40
        || vault.key == recipient.key
        || recipient.key == session.key
    {
        return Err(BAD);
    }
    let mut v = vault.try_borrow_mut_data()?;
    let pk: [u8; 32] = v[..32].try_into().unwrap();
    let (expected, bump) = Pubkey::find_program_address(&[wire::VAULT_SEED, &pk], id);
    if expected != *vault.key {
        return Err(BAD);
    }
    let (domain, target) = if extra.is_empty() {
        (wire::SOL_DOMAIN, recipient.key.to_bytes())
    } else {
        (
            wire::TOKEN_DOMAIN,
            token::commitment(vault.key, recipient, extra)?,
        )
    };
    if op == 1 {
        if !session.is_signer || data.len() != 40 || s.iter().any(|x| *x != 0) {
            return Err(BAD);
        }
        s[0] = 1;
        s[1..33].copy_from_slice(payer.key.as_ref());
        s[33..53].copy_from_slice(domain);
        s[53..85].copy_from_slice(NETWORK.as_ref());
        s[85..117].copy_from_slice(id.as_ref());
        s[117..149].copy_from_slice(vault.key.as_ref());
        s[149..181].copy_from_slice(&target);
        s[181..189].copy_from_slice(&data[..8]);
        s[189..197].copy_from_slice(&v[32..]);
        s[197..229].copy_from_slice(&data[8..]);
        return Ok(());
    }
    if op != 2
        || s[0] != 1
        || s[1..33] != payer.key.to_bytes()
        || s[117..149] != vault.key.to_bytes()
        || &s[33..53] != domain
        || s[149..181] != target
        || s[189..197] != v[32..]
        || data.first() != Some(&s[229])
    {
        return Err(BAD);
    }
    let (header, state) = s.split_at_mut(229);
    let done = staged::advance_packet(
        state.try_into().unwrap(),
        &pk,
        &header[33..213],
        header[213..].try_into().unwrap(),
        &data[1..],
        hash,
    )
    .map_err(|_| BAD)?;
    if done {
        let slot = Clock::get()?.slot;
        let amount = number(&header[181..189]);
        if amount == 0 || slot < number(&header[197..205]) || slot > number(&header[205..213]) {
            return Err(BAD);
        }
        if !extra.is_empty() {
            let next = number(&v[32..]).checked_add(1).ok_or(BAD)?;
            v[32..].copy_from_slice(&next.to_le_bytes());
            drop(v);
            return token::transfer(vault, recipient, extra, amount, &[wire::VAULT_SEED, &pk, &[bump]]);
        }
        let balance = vault.lamports().checked_sub(amount).ok_or(BAD)?;
        if balance < Rent::get()?.minimum_balance(40) {
            return Err(BAD);
        }
        let credit = recipient.lamports().checked_add(amount).ok_or(BAD)?;
        let nonce = number(&v[32..]).checked_add(1).ok_or(BAD)?;
        v[32..].copy_from_slice(&nonce.to_le_bytes());
        **vault.try_borrow_mut_lamports()? = balance;
        **recipient.try_borrow_mut_lamports()? = credit;
    }
    Ok(())
}
