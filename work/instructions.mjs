// Instruction data only. Account metadata is specified in program/README.md.
export function withdrawalInstructions(amount, earliest, expiry, signature) {
  if (signature.length !== 7856 || amount <= 0n || earliest > expiry)
    throw Error('Invalid payment');
  const proof = Buffer.from(signature);
  const begin = Buffer.alloc(41);
  begin[0] = 1;
  [amount, earliest, expiry].forEach((value, index) =>
    begin.writeBigUInt64LE(value, 1 + index * 8),
  );
  proof.copy(begin, 25, 0, 16);
  const instructions = [begin];
  let offset = 16;
  for (let step = 0; step < 21; step++) {
    const end = offset + (step < 14 ? 208 : 704);
    instructions.push(Buffer.concat([Buffer.from([2, step]), proof.subarray(offset, end)]));
    offset = end;
  }
  return instructions;
}

// Compatible with v0.5 programs. Keep withdrawalInstructions for v0.4 callers.
export function compactWithdrawal(amount, earliest, expiry, signature) {
  const [begin, ...steps] = withdrawalInstructions(amount, earliest, expiry, signature);
  const packets = [begin];
  for (let start = 0; start < 14; start += 4) {
    const group = steps.slice(start, Math.min(start + 4, 14));
    const payloads = group.map((step) => step.subarray(2));
    packets.push(Buffer.concat([Buffer.from([2, start]), ...payloads]));
  }
  return packets.concat(steps.slice(14));
}

export function resumeWithdrawal(packets, checkpoint) {
  if (checkpoint === 21) return [];
  const index = packets.findIndex((packet) => packet[0] === 2 && packet[1] === checkpoint);
  if (index < 1) throw Error('Checkpoint does not match packet boundaries');
  return packets.slice(index);
}

// Leave room for account creation and the second signature in the first transaction.
export function bundledWithdrawal(amount, earliest, expiry, signature) {
  const [begin, ...steps] = withdrawalInstructions(amount, earliest, expiry, signature);
  const groups = [
    [0, 3],
    [3, 7],
    [7, 11],
    [11, 14],
  ];
  const packets = groups.map(([start, end]) =>
    Buffer.concat([
      Buffer.from([2, start]),
      ...steps.slice(start, end).map((step) => step.subarray(2)),
    ]),
  );
  return [begin, ...packets, ...steps.slice(14)];
}
