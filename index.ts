/**
 * Stardew Terminal — A Stardew Valley-inspired farming game
 *
 * Usage: pi --extension ./stardew-valley
 * Then:  /stardew
 *
 * Controls: WASD move, Space use tool, Tab cycle tools,
 *           1-3 select seeds, E interact, Q save & quit
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { StardewComponent, type GameState } from "./stardew.js";

const SAVE_TYPE = "stardew-save";

export default function (pi: ExtensionAPI) {
	pi.registerCommand("stardew", {
		description: "Play Stardew Terminal! A farming game with crops, seasons, and a shop.",

		handler: async (_args, ctx) => {
			if (!ctx.hasUI) {
				ctx.ui.notify("Stardew Terminal requires interactive mode", "error");
				return;
			}

			// Load most recent save from session entries
			const entries = ctx.sessionManager.getEntries();
			let savedState: GameState | undefined;
			for (let i = entries.length - 1; i >= 0; i--) {
				const entry = entries[i];
				if (entry.type === "custom" && entry.customType === SAVE_TYPE) {
					savedState = entry.data as GameState;
					break;
				}
			}

			ctx.ui.notify("Starting Stardew Terminal...", "info");

			await ctx.ui.custom((tui, _theme, _kb, done) => {
				return new StardewComponent(
					tui,
					() => done(undefined),
					(state) => {
						pi.appendEntry(SAVE_TYPE, state);
					},
					savedState,
				);
			});
		},
	});
}
