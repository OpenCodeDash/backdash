import { Module } from "@nestjs/common";
import { WatchesController } from "./watches.controller.js";
import { WATCHES_OPTIONS, WatchesService } from "./watches.service.js";

@Module({
	controllers: [WatchesController],
	providers: [
		{ provide: WATCHES_OPTIONS, useValue: {} },
		WatchesService,
	],
	exports: [WatchesService],
})
export class WatchesModule {}
