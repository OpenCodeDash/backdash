import {
	BadGatewayException,
	BadRequestException,
	HttpException,
	HttpStatus,
	Inject,
	Injectable,
	NotFoundException,
	Optional,
} from "@nestjs/common";

export const WATCHES_OPTIONS = Symbol("WATCHES_OPTIONS");

export interface WatchesServiceOptions {
	baseUrl?: string;
	token?: string;
	fetchImpl?: typeof fetch;
}

type Body = Record<string, unknown>;

function messageFrom(data: unknown, fallback: string): string {
	if (data && typeof data === "object" && "error" in data) {
		const error = (data as { error: unknown }).error;
		if (typeof error === "string" && error.trim()) return error;
	}
	return fallback;
}

// Thin authenticated proxy to the standalone watches service. The service owns
// watches, checks, history, and alert delivery; backdash never copies that data.
@Injectable()
export class WatchesService {
	private readonly baseUrl: string;
	private readonly token?: string;
	private readonly fetchImpl: typeof fetch;

	constructor(
		@Optional()
		@Inject(WATCHES_OPTIONS)
		options: WatchesServiceOptions = {}
	) {
		this.baseUrl = (
			options.baseUrl ??
			process.env.WATCHES_URL ??
			"http://127.0.0.1:7333"
		).replace(/\/$/, "");
		this.token = options.token ?? process.env.WATCHES_TOKEN;
		this.fetchImpl = options.fetchImpl ?? fetch;
	}

	private headers(hasBody: boolean): Record<string, string> {
		return {
			...(hasBody ? { "content-type": "application/json" } : {}),
			...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
		};
	}

	private async request(
		path: string,
		init: RequestInit = {}
	): Promise<unknown> {
		const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
			...init,
			headers: {
				...this.headers(Boolean(init.body)),
				...(init.headers as Record<string, string> | undefined),
			},
		});

		if (response.status === 204) return null;

		const text = await response.text().catch(() => "");
		let data: unknown = null;
		if (text) {
			try {
				data = JSON.parse(text) as unknown;
			} catch {
				data = text;
			}
		}

		if (response.status === 404) {
			throw new NotFoundException("watch not found");
		}
		if (response.status === 400) {
			throw new BadRequestException(
				messageFrom(data, "invalid watch request")
			);
		}
		if (response.status === 429) {
			throw new HttpException(
				messageFrom(data, "watch check budget reached"),
				HttpStatus.TOO_MANY_REQUESTS
			);
		}
		if (!response.ok) {
			throw new BadGatewayException(
				`watches ${response.status}: ${text.slice(0, 200)}`
			);
		}
		return data;
	}

	private createBody(input: Body): Body {
		const url = typeof input.url === "string" ? input.url.trim() : "";
		const instruction =
			typeof input.instruction === "string"
				? input.instruction.trim()
				: "";
		const name = typeof input.name === "string" ? input.name.trim() : "";
		if (!url || !instruction || !name) {
			throw new BadRequestException("name, url, and instruction are required");
		}
		return input;
	}

	async list(): Promise<unknown> {
		return this.request("/watches");
	}

	async get(id: string): Promise<unknown> {
		return this.request(`/watches/${encodeURIComponent(id)}`);
	}

	async create(input: Body): Promise<unknown> {
		return this.request("/watches", {
			method: "POST",
			body: JSON.stringify(this.createBody(input)),
		});
	}

	async update(id: string, input: Body): Promise<unknown> {
		return this.request(`/watches/${encodeURIComponent(id)}`, {
			method: "PATCH",
			body: JSON.stringify(input),
		});
	}

	async remove(id: string): Promise<void> {
		await this.request(`/watches/${encodeURIComponent(id)}`, {
			method: "DELETE",
		});
	}

	async test(input: Body): Promise<unknown> {
		const url = typeof input.url === "string" ? input.url.trim() : "";
		const instruction =
			typeof input.instruction === "string"
				? input.instruction.trim()
				: "";
		if (!url || !instruction) {
			throw new BadRequestException("url and instruction are required");
		}
		return this.request("/watches/test", {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	async check(id: string): Promise<unknown> {
		return this.request(`/watches/${encodeURIComponent(id)}/check`, {
			method: "POST",
		});
	}

	async pause(id: string): Promise<unknown> {
		return this.request(`/watches/${encodeURIComponent(id)}/pause`, {
			method: "POST",
		});
	}

	async resume(id: string): Promise<unknown> {
		return this.request(`/watches/${encodeURIComponent(id)}/resume`, {
			method: "POST",
		});
	}

	async history(id: string, limit?: number): Promise<unknown> {
		const query =
			limit !== undefined && Number.isFinite(limit)
				? `?limit=${encodeURIComponent(String(limit))}`
				: "";
		return this.request(
			`/watches/${encodeURIComponent(id)}/history${query}`
		);
	}
}
