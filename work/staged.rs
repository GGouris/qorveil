// State must be held by the verifier and bound to one immutable payment and key.
// The first byte counts completed steps. Only a successful final step sets 21.
pub type State = [u8; 225];
type Node = [u8; 16];
pub type Hash = fn(&[&[u8]]) -> [u8; 32];

struct Tree {
    hash: Hash,
    prefix: [u8; 64],
    layer: u8,
    tree: u64,
}
impl Tree {
    fn compress(&self, kind: u8, key: u32, height: u32, index: u32, data: &[u8]) -> Node {
        let mut address = [0; 22];
        address[0] = self.layer;
        address[1..9].copy_from_slice(&self.tree.to_be_bytes());
        address[9] = kind;
        address[10..14].copy_from_slice(&key.to_be_bytes());
        address[14..18].copy_from_slice(&height.to_be_bytes());
        address[18..].copy_from_slice(&index.to_be_bytes());
        (self.hash)(&[&self.prefix, &address, data])[..16]
            .try_into()
            .unwrap()
    }
    fn climb(&self, kind: u8, key: u32, mut index: u32, mut node: Node, path: &[u8]) -> Node {
        for (level, sibling) in path.chunks_exact(16).enumerate() {
            let mut pair = [0; 32];
            let pos = (index as usize & 1) * 16;
            pair[pos..pos + 16].copy_from_slice(&node);
            pair[16 - pos..32 - pos].copy_from_slice(sibling);
            index >>= 1;
            node = self.compress(kind, key, level as u32 + 1, index, &pair);
        }
        node
    }
    fn xmss(&self, leaf: u32, root: &[u8], part: &[u8]) -> Node {
        let mut digits = [0u8; 35];
        let mut sum = 0u16;
        for (i, b) in root.iter().enumerate() {
            digits[2 * i] = b >> 4;
            digits[2 * i + 1] = b & 15;
            sum += 30 - (b >> 4) as u16 - (b & 15) as u16;
        }
        digits[32] = (sum >> 8) as u8;
        digits[33] = (sum >> 4) as u8 & 15;
        digits[34] = sum as u8 & 15;
        let mut chains = [0; 560];
        for (i, out) in chains.chunks_exact_mut(16).enumerate() {
            let mut node: Node = part[i * 16..i * 16 + 16].try_into().unwrap();
            for j in digits[i]..15 {
                node = self.compress(0, leaf, i as u32, j as u32, &node);
            }
            out.copy_from_slice(&node);
        }
        self.climb(
            2,
            0,
            leaf,
            self.compress(1, leaf, 0, 0, &chains),
            &part[560..],
        )
    }
}

/// Supply the same public key, message and signature randomizer on every call.
/// Only trusted program state may be resumed. Initialize it to all zeros.
pub fn advance(
    state: &mut State,
    pk: &[u8; 32],
    message: &[u8],
    random: &Node,
    part: &[u8],
    hash: Hash,
) -> Result<bool, &'static str> {
    let step = state[0] as usize;
    if step >= 21 || part.len() != if step < 14 { 208 } else { 704 } {
        return Err("step or size");
    }
    let inner = hash(&[random, pk, &[0, 0], message]);
    let digest = hash(&[random, &pk[..16], &inner, &[0; 4]]);
    let mut tree = Tree {
        hash,
        prefix: [0; 64],
        layer: 0,
        tree: u64::from_be_bytes(digest[20..28].try_into().unwrap()) & ((1 << 54) - 1),
    };
    tree.prefix[..16].copy_from_slice(&pk[..16]);
    let mut leaf = u16::from_be_bytes([digest[28], digest[29]]) as u32 & 511;
    if step < 14 {
        let pos = step * 3 / 2;
        let bits = u16::from_be_bytes([digest[pos], digest[pos + 1]]);
        let index =
            4096 * step as u32 + ((bits >> if step % 2 == 0 { 4 } else { 0 }) & 4095) as u32;
        let node = tree.compress(3, leaf, 0, index, &part[..16]);
        let root = tree.climb(3, leaf, index, node, &part[16..]);
        state[1 + step * 16..17 + step * 16].copy_from_slice(&root);
        if step == 13 {
            let root = tree.compress(4, leaf, 0, 0, &state[1..]);
            state[1..17].copy_from_slice(&root);
        }
    } else {
        tree.layer = (step - 14) as u8;
        for _ in 0..tree.layer {
            leaf = tree.tree as u32 & 511;
            tree.tree >>= 9;
        }
        let root = tree.xmss(leaf, &state[1..17], part);
        if step == 20 && root != pk[16..] {
            return Err("root");
        }
        state[1..17].copy_from_slice(&root);
    }
    state[0] += 1;
    Ok(state[0] == 21)
}

/// Process up to four consecutive FORS trees or one XMSS layer.
/// Commit the checkpoint only after every fragment succeeds.
pub fn advance_packet(
    state: &mut State,
    pk: &[u8; 32],
    message: &[u8],
    random: &Node,
    packet: &[u8],
    hash: Hash,
) -> Result<bool, &'static str> {
    let start = usize::from(state[0]);
    let size = if start < 14 { 208 } else { 704 };
    let limit = if start < 14 { (14 - start).min(4) } else { 1 };
    if packet.is_empty() || packet.len() % size != 0 || packet.len() > size * limit {
        return Err("packet size");
    }
    let mut next = *state;
    let mut done = false;
    for part in packet.chunks_exact(size) {
        done = advance(&mut next, pk, message, random, part, hash)?;
    }
    *state = next;
    Ok(done)
}
