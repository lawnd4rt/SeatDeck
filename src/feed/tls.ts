import { execFile } from "node:child_process";
import { X509Certificate, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import forge from "node-forge";
import { dataPath } from "../datadir";

/**
 * A certificate for https://localhost and https://127.0.0.1 only, made on this PC.
 * It is self-signed and marked "not a CA", so it can't vouch for any other site, and its
 * private key never leaves this PC. Kept outside the plugin folder so reinstalls reuse it.
 */
export type LocalCert = { key: string; cert: string; thumbprint: string; derPath: string };

export const TLS_DIR = dataPath("tls");
const DAYS = 730;

export async function ensureCert(dir = TLS_DIR): Promise<LocalCert> {
	const keyPath = path.join(dir, "localhost-key.pem"), certPath = path.join(dir, "localhost.pem"), derPath = path.join(dir, "SeatDeck-localhost.cer");
	if (existsSync(keyPath) && existsSync(certPath) && existsSync(derPath)) {
		const [key, cert] = await Promise.all([readFile(keyPath, "utf8"), readFile(certPath, "utf8")]);
		const x = new X509Certificate(cert);
		// Reuse it unless it expires within 30 days.
		if (new Date(x.validTo).getTime() - Date.now() > 30 * 86_400_000) return { key, cert, thumbprint: thumb(x), derPath };
	}
	const keys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
	const c = forge.pki.createCertificate();
	c.publicKey = keys.publicKey;
	c.serialNumber = "01" + randomBytes(15).toString("hex");
	c.validity.notBefore = new Date(Date.now() - 86_400_000);
	c.validity.notAfter = new Date(Date.now() + DAYS * 86_400_000);
	const name = [{ name: "commonName", value: "SeatDeck localhost" }, { name: "organizationName", value: "SeatDeck (this PC only)" }];
	c.setSubject(name);
	c.setIssuer(name);
	c.setExtensions([
		{ name: "basicConstraints", cA: false, critical: true },
		{ name: "keyUsage", digitalSignature: true, keyEncipherment: true, critical: true },
		{ name: "extKeyUsage", serverAuth: true },
		{ name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }, { type: 7, ip: "127.0.0.1" }, { type: 7, ip: "::1" }] },
		{ name: "subjectKeyIdentifier" },
	]);
	c.sign(keys.privateKey, forge.md.sha256.create());
	const key = forge.pki.privateKeyToPem(keys.privateKey), cert = forge.pki.certificateToPem(c);
	const der = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), "binary");
	await mkdir(dir, { recursive: true });
	await Promise.all([writeFile(keyPath, key, { mode: 0o600 }), writeFile(certPath, cert), writeFile(derPath, der)]);
	return { key, cert, thumbprint: thumb(new X509Certificate(cert)), derPath };
}

/** The thumbprint of the certificate on disk, if there is one. */
export async function existingThumbprint(dir = TLS_DIR): Promise<string | undefined> {
	try {
		return thumb(new X509Certificate(await readFile(path.join(dir, "localhost.pem"), "utf8")));
	} catch {
		return undefined;
	}
}

export async function deleteCertFiles(dir = TLS_DIR): Promise<void> {
	await rm(dir, { recursive: true, force: true });
}

const thumb = (x: X509Certificate) => x.fingerprint.replace(/:/g, "").toLowerCase();

function certutil(args: string[], timeout = 15_000): Promise<number> {
	return new Promise((resolve) => {
		const p = execFile("certutil.exe", args, { windowsHide: true, timeout }, (err) => resolve(err ? ((err as { code?: number }).code ?? 1) : 0));
		p.on("error", () => resolve(1));
	});
}

/** True when the certificate is in the current user's Trusted Root store. */
export async function isTrusted(c: Pick<LocalCert, "thumbprint">): Promise<boolean> {
	return (await certutil(["-user", "-store", "Root", c.thumbprint])) === 0;
}

/** Adds it to the current user's Trusted Root store. Windows asks the user to confirm. */
export async function trust(c: LocalCert): Promise<boolean> {
	return (await certutil(["-user", "-addstore", "Root", c.derPath], 300_000)) === 0;
}

/** Removes it from the current user's Trusted Root store (Windows may ask to confirm). */
export async function untrust(thumbprint: string): Promise<boolean> {
	return (await certutil(["-user", "-delstore", "Root", thumbprint], 300_000)) === 0;
}
