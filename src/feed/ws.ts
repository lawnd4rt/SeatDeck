import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

/**
 * A minimal send-only WebSocket (RFC 6455) for the live feed. Browsers allow only 6 open HTTP connections per
 * address, so with Server-Sent Events a 7th OBS widget waited for ever; WebSockets don't count towards that limit.
 * The server only sends text frames; from the page it handles close and ping, and ignores everything else.
 */
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export class WsClient {
	#open = true;
	#buf = Buffer.alloc(0);
	onclose: (() => void) | undefined;

	constructor(private readonly socket: Duplex) {
		(socket as Duplex & { setTimeout?: (ms: number) => void }).setTimeout?.(0);
		socket.on("data", (d: Buffer) => this.#read(d));
		socket.on("close", () => this.#closed());
		socket.on("error", () => this.#closed());
	}

	get open(): boolean {
		return this.#open;
	}

	/** Sends one text message. */
	send(text: string): void {
		if (!this.#open) return;
		this.#frame(0x1, Buffer.from(text, "utf8"));
	}

	close(): void {
		if (!this.#open) return;
		this.#frame(0x8, Buffer.alloc(0));
		this.socket.end();
		this.#closed();
	}

	#frame(opcode: number, payload: Buffer): void {
		const n = payload.length;
		const head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
		if (n >= 126 && n < 65536) {
			head[0] = 0x80 | opcode;
			head[1] = 126;
			head.writeUInt16BE(n, 2);
		} else if (n >= 65536) {
			head[0] = 0x80 | opcode;
			head[1] = 127;
			head.writeBigUInt64BE(BigInt(n), 2);
		}
		this.socket.write(Buffer.concat([head, payload]));
	}

	#read(d: Buffer): void {
		this.#buf = Buffer.concat([this.#buf, d]);
		if (this.#buf.length > 1 << 16) return this.close(); // pages never send much: drop a client that does
		for (;;) {
			const b = this.#buf;
			if (b.length < 2) return;
			const opcode = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
			let len = b[1] & 0x7f, off = 2;
			if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
			else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
			const need = off + (masked ? 4 : 0) + len;
			if (b.length < need) return;
			const mask = masked ? b.subarray(off, off + 4) : undefined;
			const data = Buffer.from(b.subarray(need - len, need));
			if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
			this.#buf = b.subarray(need);
			if (opcode === 0x8) return this.close();
			if (opcode === 0x9) this.#frame(0xa, data); // ping -> pong
		}
	}

	#closed(): void {
		if (!this.#open) return;
		this.#open = false;
		this.socket.destroy();
		this.onclose?.();
	}
}

/** Completes the WebSocket handshake, or returns undefined (and refuses the socket) when it isn't one. */
export function acceptWs(req: IncomingMessage, socket: Duplex): WsClient | undefined {
	const key = req.headers["sec-websocket-key"];
	if (req.method !== "GET" || String(req.headers.upgrade ?? "").toLowerCase() !== "websocket" || typeof key !== "string" || !key) {
		socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
		return undefined;
	}
	const accept = createHash("sha1").update(key + GUID).digest("base64");
	socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
	return new WsClient(socket);
}
