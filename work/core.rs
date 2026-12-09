pub mod wire;
use slh_dsa::{signature::Verifier, Sha2_128s, Signature, VerifyingKey};

pub type Address = [u8; 32];
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Domain {
    pub network: Address,
    pub program: Address,
    pub vault: Address,
}
pub struct Vault {
    pub domain: Domain,
    pub owner: Address,
    pub nonce: u64,
    pub available: u64,
}
pub struct Payment {
    pub domain: Domain,
    pub recipient: Address,
    pub amount: u64,
    pub nonce: u64,
    pub earliest: u64,
    pub expiry: u64,
}
impl Payment {
    pub fn encode(&self) -> Vec<u8> {
        let mut bytes = wire::SOL_DOMAIN.to_vec();
        for address in [
            self.domain.network,
            self.domain.program,
            self.domain.vault,
            self.recipient,
        ] {
            bytes.extend_from_slice(&address);
        }
        for value in [self.amount, self.nonce, self.earliest, self.expiry] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        bytes
    }
}
impl Vault {
    /// Caller must load trusted state and atomically apply the returned credit.
    pub fn settle(
        &mut self,
        p: &Payment,
        proof: &[u8],
        slot: u64,
    ) -> Result<(Address, u64), &'static str> {
        if self.domain != p.domain || p.recipient == self.domain.vault {
            return Err("domain or recipient");
        }
        if self.nonce != p.nonce {
            return Err("nonce");
        }
        if !(p.earliest..=p.expiry).contains(&slot) {
            return Err("slot");
        }
        if p.amount == 0 || p.amount > self.available {
            return Err("amount");
        }
        let next = self.nonce.checked_add(1).ok_or("nonce overflow")?;
        if proof.len() != 7856 {
            return Err("length");
        }
        let key = VerifyingKey::<Sha2_128s>::try_from(self.owner.as_slice()).map_err(|_| "key")?;
        let signature = Signature::<Sha2_128s>::try_from(proof).map_err(|_| "encoding")?;
        key.verify(&p.encode(), &signature)
            .map_err(|_| "signature")?;
        self.available -= p.amount;
        self.nonce = next;
        Ok((p.recipient, p.amount))
    }
}
#[test]
fn openssl_payment() {
    let domain = Domain {
        network: [1; 32],
        program: [2; 32],
        vault: [3; 32],
    };
    let vector = include_bytes!("vector.bin");
    let mut vault = Vault {
        domain,
        owner: vector[..32].try_into().unwrap(),
        nonce: 0,
        available: 500,
    };
    let mut payment = Payment {
        domain,
        recipient: [4; 32],
        amount: 126,
        nonce: 0,
        earliest: 10,
        expiry: 20,
    };
    let proof = &vector[32..];
    assert_eq!(vault.settle(&payment, proof, 15), Err("signature"));
    payment.amount = 125;
    assert_eq!(vault.settle(&payment, proof, 21), Err("slot"));
    assert_eq!(vault.settle(&payment, proof, 20), Ok(([4; 32], 125)));
    assert_eq!(vault.settle(&payment, proof, 20), Err("nonce"));
    assert_eq!(vault.available, 375);
}
pub mod staged;
#[cfg(feature = "reference-tests")]
#[test]
fn resume() {
    use sha2::{Digest, Sha256};
    fn hash(parts: &[&[u8]]) -> [u8; 32] {
        let mut h = Sha256::new();
        for p in parts {
            h.update(p);
        }
        h.finalize().into()
    }
    let payment = crate::Payment {
        domain: crate::Domain {
            network: [1; 32],
            program: [2; 32],
            vault: [3; 32],
        },
        recipient: [4; 32],
        amount: 125,
        nonce: 0,
        earliest: 10,
        expiry: 20,
    };
    for damage in [None, Some(48), Some(3000), Some(7887)] {
        let mut vector = *include_bytes!("vector.bin");
        if let Some(i) = damage {
            vector[i] ^= 1;
        }
        let pk = vector[..32].try_into().unwrap();
        let random = vector[32..48].try_into().unwrap();
        let mut state = [0; 225];
        let mut offset = 48;
        for i in [0, 4, 8, 12, 14, 15, 16, 17, 18, 19, 20] {
            assert_eq!(state[0], i);
            let end = offset
                + if i < 12 {
                    832
                } else if i == 12 {
                    416
                } else {
                    704
                };
            let result = staged::advance_packet(
                &mut state,
                pk,
                &payment.encode(),
                random,
                &vector[offset..end],
                hash,
            );
            if i == 20 && damage.is_some() {
                assert_eq!(result, Err("root"));
                assert_eq!(state[0], 20);
            } else {
                assert_eq!(result, Ok(i == 20));
            }
            offset = end;
        }
        assert_eq!(offset, vector.len());
    }
}
