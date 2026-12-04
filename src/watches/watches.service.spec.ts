import {
	BadGatewayException,
	BadRequestException,
	HttpException,
	NotFoundException,
} from "@nestjs/common";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WatchesService } from "./watches.service.js";

function json(
	res: import("node:http").ServerResponse,
	status: number,
	body: unknown
) {
	res.writeHead(status, { "content-type": "application/json" });
	res.end(JSON.stringify(body));
}

function readBody(req: import("node:http").IncomingMessage): Promise<string> {
	return new Promise((resolve) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => resolve(body));
	});
}

let server: Server;
let baseUrl: string;
let seenAuth: string | undefined;

beforeAll(async () => {
	server = createServer((req, res) => {
		seenAuth = req.headers.authorization;
		const url = new URL(req.url ?? "/", "http://localhost");

		if (url.pathname === "/watches" && req.method === "GET") {
			return json(res, 200, { watches: [{ id: "w1", name: "IKEA" }] });
		}

		if (url.pathname === "/watches" && req.method === "POST") {
			void readBody(req).then((body) => {
				const input = JSON.parse(body) as {
					name?: string;
					url?: string;
					instruction?: string;
				};
				json(res, 201, {
					watch: {
						id: "w2",
						name: input.name,
						url: input.url,
						instruction: input.instruction,
					},
				});
			});
			return;
		}

		if (url.pathname === "/watches/test" && req.method === "POST") {
			void readBody(req).then((body) => {
				const input = JSON.parse(body) as { url?: string };
				json(res, 200, {
					result: {
						state: { available: true, confidence: 1 },
						url: input.url,
					},
				});
			});
			return;
		}

		if (url.pathname === "/watches/w1" && req.method === "GET") {
			return json(res, 200, {
				watch: { id: "w1", name: "IKEA" },
				specs: [],
			});
		}

		if (url.pathname === "/watches/w1" && req.method === "PATCH") {
			void readBody(req).then((body) => {
				const input = JSON.parse(body) as { name?: string };
				json(res, 200, { watch: { id: "w1", name: input.name } });
			});
			return;
		}

		if (url.pathname === "/watches/w1" && req.method === "DELETE") {
			res.writeHead(204);
			res.end();
			return;
		}

		if (url.pathname === "/watches/w1/check") {
			return json(res, 200, {
				watch: { id: "w1" },
				check: { id: 1 },
				alert: null,
			});
		}

		if (url.pathname === "/watches/w1/pause") {
			return json(res, 200, { watch: { id: "w1", paused: true } });
		}

		if (url.pathname === "/watches/w1/resume") {
			return json(res, 200, { watch: { id: "w1", paused: false } });
		}

		if (url.pathname === "/watches/w1/history") {
			return json(res, 200, { checks: [], alerts: [], specs: [] });
		}

		if (url.pathname === "/watches/missing") {
			return json(res, 404, { error: "not found" });
		}

		if (url.pathname === "/watches/error") {
			return json(res, 500, { error: "boom" });
		}

		if (url.pathname === "/watches/capped/check") {
			return json(res, 429, { error: "daily cap reached" });
		}

		json(res, 404, { error: "no route" });
	});

	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve())
	);
	const address = server.address() as AddressInfo;
	baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
	server.closeAllConnections();
	await new Promise<void>((resolve) => server.close(() => resolve()));
});

function service() {
	return new WatchesService({ baseUrl, token: "secret" });
}

describe("WatchesService", () => {
	it("proxies the watch list with the service token", async () => {
		const result = (await service().list()) as {
			watches: Array<{ id: string }>;
		};
		expect(result.watches[0]?.id).toBe("w1");
		expect(seenAuth).toBe("Bearer secret");
	});

	it("requires name, url, and instruction when creating", async () => {
		await expect(service().create({ name: "x" })).rejects.toBeInstanceOf(
			BadRequestException
		);

		const result = (await service().create({
			name: "IKEA",
			url: "https://example.com",
			instruction: "in stock?",
		})) as { watch: { id: string; name: string } };
		expect(result.watch.id).toBe("w2");
		expect(result.watch.name).toBe("IKEA");
	});

	it("proxies a dry-run check", async () => {
		await expect(service().test({ url: "https://example.com" })).rejects.toBeInstanceOf(
			BadRequestException
		);

		const result = (await service().test({
			url: "https://example.com",
			instruction: "in stock?",
		})) as { result: { state: { available: boolean } } };
		expect(result.result.state.available).toBe(true);
	});

	it("gets, updates, checks, pauses, resumes, and reads history", async () => {
		const detail = (await service().get("w1")) as {
			watch: { name: string };
		};
		expect(detail.watch.name).toBe("IKEA");

		const updated = (await service().update("w1", { name: "Grillplats" })) as {
			watch: { name: string };
		};
		expect(updated.watch.name).toBe("Grillplats");

		const checked = (await service().check("w1")) as {
			check: { id: number };
		};
		expect(checked.check.id).toBe(1);

		const paused = (await service().pause("w1")) as {
			watch: { paused: boolean };
		};
		expect(paused.watch.paused).toBe(true);

		const resumed = (await service().resume("w1")) as {
			watch: { paused: boolean };
		};
		expect(resumed.watch.paused).toBe(false);

		const history = (await service().history("w1")) as {
			checks: unknown[];
			alerts: unknown[];
			specs: unknown[];
		};
		expect(history.checks).toEqual([]);
		expect(history.alerts).toEqual([]);
	});

	it("deletes a watch", async () => {
		await expect(service().remove("w1")).resolves.toBeUndefined();
	});

	it("maps missing, budget, and 5xx responses", async () => {
		await expect(service().get("missing")).rejects.toBeInstanceOf(
			NotFoundException
		);
		await expect(service().get("error")).rejects.toBeInstanceOf(
			BadGatewayException
		);

		const error = await service()
			.check("capped")
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(HttpException);
		expect((error as HttpException).getStatus()).toBe(429);
	});
});
