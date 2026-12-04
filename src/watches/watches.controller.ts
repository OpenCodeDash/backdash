import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	Param,
	Patch,
	Post,
	Query,
} from "@nestjs/common";
import {
	ApiBearerAuth,
	ApiCreatedResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from "@nestjs/swagger";
import { WatchesService } from "./watches.service.js";

type WatchBody = Record<string, unknown>;

@ApiTags("watches")
@ApiBearerAuth()
@Controller("watches")
export class WatchesController {
	constructor(private readonly watches: WatchesService) {}

	@Get()
	@ApiOperation({ summary: "List watches" })
	@ApiOkResponse({ description: "Watches from the watches service" })
	list(): Promise<unknown> {
		return this.watches.list();
	}

	@Post()
	@HttpCode(201)
	@ApiOperation({ summary: "Create a watch" })
	@ApiCreatedResponse({ description: "Watch created" })
	create(@Body() body: WatchBody): Promise<unknown> {
		return this.watches.create(body);
	}

	@Post("test")
	@ApiOperation({
		summary: "Run a watch check without recording or notifying",
		description:
			"Authoring loop: render the URL, extract the state with the model, and return it with cost and evidence sizes.",
	})
	test(@Body() body: WatchBody): Promise<unknown> {
		return this.watches.test(body);
	}

	@Get(":id")
	@ApiOperation({ summary: "Watch status and spec" })
	get(@Param("id") id: string): Promise<unknown> {
		return this.watches.get(id);
	}

	@Patch(":id")
	@ApiOperation({ summary: "Update a watch" })
	update(@Param("id") id: string, @Body() body: WatchBody): Promise<unknown> {
		return this.watches.update(id, body);
	}

	@Delete(":id")
	@HttpCode(204)
	@ApiOperation({ summary: "Delete a watch" })
	async remove(@Param("id") id: string): Promise<void> {
		await this.watches.remove(id);
	}

	@Post(":id/check")
	@ApiOperation({ summary: "Check a watch now" })
	check(@Param("id") id: string): Promise<unknown> {
		return this.watches.check(id);
	}

	@Post(":id/pause")
	@ApiOperation({ summary: "Pause a watch" })
	pause(@Param("id") id: string): Promise<unknown> {
		return this.watches.pause(id);
	}

	@Post(":id/resume")
	@ApiOperation({ summary: "Resume a watch" })
	resume(@Param("id") id: string): Promise<unknown> {
		return this.watches.resume(id);
	}

	@Get(":id/history")
	@ApiOperation({ summary: "Checks, alerts, and spec versions" })
	history(
		@Param("id") id: string,
		@Query("limit") limit?: string
	): Promise<unknown> {
		const parsed = limit === undefined ? undefined : Number(limit);
		return this.watches.history(
			id,
			parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined
		);
	}
}
