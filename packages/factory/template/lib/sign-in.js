import { createPublicKey, verify } from "node:crypto";

// The load balancer signs people in with the organisation's single sign-on, then says who it is in a
// signed header. This checks the signature, so nobody can write the header themselves.

const keys = new Map();
async function keyFor(id, region) {
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error("Not a key id");
  if (!keys.has(id)) {
    const answer = await fetch(`https://public-keys.auth.elb.${region}.amazonaws.com/${id}`);
    if (!answer.ok) throw new Error("No such key");
    keys.set(id, createPublicKey(await answer.text()));
  }
  return keys.get(id);
}

/** Who is asking, or null. */
export async function whoIs(header, { region, balancer, now }) {
  const [head, claims, mark, more] = String(header ?? "").split(".");
  if (!head || !claims || !mark || more !== undefined) return null;
  try {
    const { alg, kid, signer, exp } = JSON.parse(Buffer.from(head, "base64url"));
    if (alg !== "ES256" || signer !== balancer || !(exp * 1000 > now.getTime())) return null;
    const good = verify(
      "sha256",
      Buffer.from(`${head}.${claims}`),
      { key: await keyFor(kid, region), dsaEncoding: "ieee-p1363" },
      Buffer.from(mark, "base64url"),
    );
    if (!good) return null;
    const { sub, name, email } = JSON.parse(Buffer.from(claims, "base64url"));
    return sub ? { id: String(sub), name: String(name ?? email ?? "Staff member") } : null;
  } catch {
    return null;
  }
}
