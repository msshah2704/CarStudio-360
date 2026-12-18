import {
	argon2,
	randomBytes,
	createCipheriv,
	createDecipheriv,
	timingSafeEqual,
	createHash,
} from "node:crypto";
import { TOTP, Secret } from "otpauth";
export const digest = (s: string) =>
	createHash("sha256").update(s).digest("hex");
export async function hash(
	message: string,
	salt = randomBytes(16).toString("hex"),
) {
	const key = await new Promise<Buffer>((resolve, reject) =>
		argon2(
			"argon2id",
			{
				message,
				nonce: Buffer.from(salt, "hex"),
				memory: 65536,
				passes: 3,
				parallelism: 1,
				tagLength: 32,
			},
			(err, key) => (err ? reject(err) : resolve(key)),
		),
	);
	return `${salt}.${key.toString("hex")}`;
}
export async function matches(input: string, stored: string) {
	return timingSafeEqual(
		Buffer.from(await hash(input, stored.split(".")[0])),
		Buffer.from(stored),
	);
}
const key = () => Buffer.from(process.env.MFA_KEY ?? "", "hex");
export function seal(secret: string) {
	const iv = randomBytes(12),
		c = createCipheriv("aes-256-gcm", key(), iv);
	return Buffer.concat([
		iv,
		c.update(secret),
		c.final(),
		c.getAuthTag(),
	]).toString("base64");
}
export function factor(data: string) {
	const b = Buffer.from(data, "base64"),
		d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
	d.setAuthTag(b.subarray(-16));
	return new TOTP({
		secret: Secret.fromBase32(
			Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString(),
		),
	});
}
