use super::{hash, BAD};
use solana_program::{
    account_info::AccountInfo,
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
    program_error::ProgramError,
    pubkey::Pubkey,
};

const SPL: Pubkey = solana_program::pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN22: Pubkey = solana_program::pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

// Bind both token accounts, the destination owner and the exact asset on every step.
pub fn commitment<'a>(
    vault: &Pubkey,
    destination: &AccountInfo<'a>,
    extra: &[AccountInfo<'a>],
) -> Result<[u8; 32], ProgramError> {
    let [source, mint, program] = extra else {
        return Err(BAD);
    };
    if ![SPL, TOKEN22].contains(program.key)
        || !program.executable
        || source.key == destination.key
        || [source, mint, destination]
            .iter()
            .any(|a| a.owner != program.key)
    {
        return Err(BAD);
    }
    let m = mint.try_borrow_data()?;
    let src = source.try_borrow_data()?;
    let dst = destination.try_borrow_data()?;
    // Extended mints require separate fee, hook and authority policies.
    if m.len() != 82
        || m[45] != 1
        || src.len() < 165
        || dst.len() < 165
        || src[108] != 1
        || dst[108] != 1
        || &src[..32] != mint.key.as_ref()
        || &dst[..32] != mint.key.as_ref()
        || &src[32..64] != vault.as_ref()
    {
        return Err(BAD);
    }
    Ok(hash(&[
        program.key.as_ref(),
        mint.key.as_ref(),
        source.key.as_ref(),
        destination.key.as_ref(),
        &dst[32..64],
        &m[44..45],
    ]))
}
pub fn transfer<'a>(
    vault: &AccountInfo<'a>,
    destination: &AccountInfo<'a>,
    extra: &[AccountInfo<'a>],
    amount: u64,
    seeds: &[&[u8]],
) -> Result<(), ProgramError> {
    let [source, mint, program] = extra else {
        return Err(BAD);
    };
    let mut data = vec![12]; // SPL TransferChecked
    data.extend_from_slice(&amount.to_le_bytes());
    data.push(mint.try_borrow_data()?[44]);
    let accounts = vec![
        AccountMeta::new(*source.key, false),
        AccountMeta::new_readonly(*mint.key, false),
        AccountMeta::new(*destination.key, false),
        AccountMeta::new_readonly(*vault.key, true),
    ];
    invoke_signed(
        &Instruction {
            program_id: *program.key,
            accounts,
            data,
        },
        &[
            source.clone(),
            mint.clone(),
            destination.clone(),
            vault.clone(),
            program.clone(),
        ],
        &[seeds],
    )
}

