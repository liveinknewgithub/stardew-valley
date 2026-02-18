/**
 * Stardew Terminal — A Stardew Valley-inspired farming game for pi
 *
 * Features: farming (till/plant/water/harvest), seasons, crops, energy,
 * gold economy, shop, shipping bin, day/night cycle, save/load.
 */

import { isKeyRelease, Key, matchesKey, visibleWidth } from "@mariozechner/pi-tui";

// ═══════════════════════════════════════════════════════════
// ENUMS
// ═══════════════════════════════════════════════════════════

enum TileType {
	GRASS,
	FARMLAND,
	TILLED,
	WATERED,
	PLANTED,
	FENCE,
	HOUSE_WALL,
	HOUSE_FLOOR,
	DOOR,
	BED,
	PATH,
	WATER,
	TREE,
	SHOP,
	SHIPPING,
}

enum Season {
	SPRING,
	SUMMER,
	FALL,
	WINTER,
}

enum Tool {
	HOE,
	WATERING_CAN,
	SCYTHE,
	SEEDS,
}

enum Direction {
	UP,
	DOWN,
	LEFT,
	RIGHT,
}

enum Screen {
	PLAYING,
	SHOP,
	SELLING,
	SLEEPING,
	PAUSED,
}

// ═══════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════

interface CropDef {
	name: string;
	season: Season;
	growthDays: number;
	seedPrice: number;
	sellPrice: number;
	stages: string[]; // 4 two-char strings for each visual growth stage
}

interface CropData {
	cropId: number;
	growthDay: number;
	watered: boolean;
}

export interface GameState {
	tiles: TileType[][];
	crops: (CropData | null)[][];
	playerX: number;
	playerY: number;
	facing: Direction;
	tool: Tool;
	selectedSeed: number;
	energy: number;
	maxEnergy: number;
	gold: number;
	day: number;
	season: Season;
	year: number;
	seeds: Record<number, number>;
	harvested: Record<number, number>;
	totalEarned: number;
	cropsHarvested: number;
}

// ═══════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════

const MAP_WIDTH = 30;
const MAP_HEIGHT = 18;
const DAYS_PER_SEASON = 28;
const MAX_ENERGY = 100;
const STARTING_GOLD = 500;
const ANIM_TICK_MS = 500;

const SEASON_NAMES = ["Spring", "Summer", "Fall", "Winter"];
const TOOL_NAMES = ["Hoe", "Watering Can", "Scythe", "Seeds"];

const CROP_DEFS: CropDef[] = [
	// Spring (id 0-2)
	{ name: "Parsnip", season: Season.SPRING, growthDays: 4, seedPrice: 20, sellPrice: 35, stages: ["..", ",;", "||", "¶¶"] },
	{ name: "Potato", season: Season.SPRING, growthDays: 6, seedPrice: 50, sellPrice: 80, stages: ["..", ",;", "||", "%%"] },
	{ name: "Cauliflower", season: Season.SPRING, growthDays: 12, seedPrice: 80, sellPrice: 175, stages: ["..", ",;", "YY", "@@"] },
	// Summer (id 3-5)
	{ name: "Tomato", season: Season.SUMMER, growthDays: 8, seedPrice: 50, sellPrice: 60, stages: ["..", ",;", "||", "oo"] },
	{ name: "Melon", season: Season.SUMMER, growthDays: 12, seedPrice: 80, sellPrice: 250, stages: ["..", ",;", "OO", "()"] },
	{ name: "Blueberry", season: Season.SUMMER, growthDays: 13, seedPrice: 80, sellPrice: 150, stages: ["..", ",;", "||", "::"] },
	// Fall (id 6-8)
	{ name: "Pumpkin", season: Season.FALL, growthDays: 13, seedPrice: 100, sellPrice: 320, stages: ["..", ",;", "||", "{}"] },
	{ name: "Cranberry", season: Season.FALL, growthDays: 7, seedPrice: 60, sellPrice: 75, stages: ["..", ",;", "||", "oo"] },
	{ name: "Eggplant", season: Season.FALL, growthDays: 5, seedPrice: 20, sellPrice: 60, stages: ["..", ",;", "||", "()"] },
];

const ENERGY_COST: Record<string, number> = { till: 5, water: 3, harvest: 4, plant: 2 };

const CHAR_TO_TILE: Record<string, TileType> = {
	"#": TileType.FENCE,
	".": TileType.GRASS,
	g: TileType.FARMLAND,
	H: TileType.HOUSE_WALL,
	_: TileType.HOUSE_FLOOR,
	D: TileType.DOOR,
	B: TileType.BED,
	p: TileType.PATH,
	w: TileType.WATER,
	t: TileType.TREE,
	S: TileType.SHOP,
	X: TileType.SHIPPING,
};

// 30 chars wide × 18 rows — every row MUST be exactly 30 characters
const MAP_TEMPLATE = [
	"##############################", // 0  top fence
	"#....HHHHHHH.ppp........ttt..#", // 1  house top, trees
	"#....HB____H.ppp.........tt..#", // 2  bed (6,2), interior
	"#....H_____H.ppp.............#", // 3  interior
	"#....HHDDHH..ppp.............#", // 4  door (7-8,4)
	"#............ppp.............#", // 5  front yard
	"#pppppppppppppppp............#", // 6  main path
	"#............................#", // 7  transition
	"#.gggggggggggggg..wwww.......#", // 8  farm + pond
	"#.gggggggggggggg..wwww.......#", // 9
	"#.gggggggggggggg..wwww.......#", // 10
	"#.gggggggggggggg.............#", // 11
	"#.gggggggggggggg.............#", // 12
	"#.gggggggggggggg.............#", // 13
	"#.gggggggggggggg.............#", // 14
	"#.gggggggggggggg.............#", // 15
	"#..SSSS....pp..........XX....#", // 16 shop + shipping
	"##############################", // 17 bottom fence
];

const WALKABLE = new Set<TileType>([
	TileType.GRASS,
	TileType.FARMLAND,
	TileType.TILLED,
	TileType.WATERED,
	TileType.PLANTED,
	TileType.HOUSE_FLOOR,
	TileType.DOOR,
	TileType.BED,
	TileType.PATH,
]);

// ═══════════════════════════════════════════════════════════
// ANSI HELPERS
// ═══════════════════════════════════════════════════════════

type RGB = [number, number, number];

/** Render text with 24-bit fg + bg color, no trailing reset */
function cc(fg: RGB, bg: RGB, text: string): string {
	return `\x1b[38;2;${fg[0]};${fg[1]};${fg[2]}m\x1b[48;2;${bg[0]};${bg[1]};${bg[2]}m${text}`;
}

const dim = (s: string) => `\x1b[2m${s}\x1b[22m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const red = (s: string) => `\x1b[31m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const magenta = (s: string) => `\x1b[35m${s}\x1b[39m`;

function brighten(c: RGB, amount: number): RGB {
	return [Math.min(255, c[0] + amount), Math.min(255, c[1] + amount), Math.min(255, c[2] + amount)];
}

// ═══════════════════════════════════════════════════════════
// TILE COLORS
// ═══════════════════════════════════════════════════════════

function getGrassBg(season: Season): RGB {
	switch (season) {
		case Season.SPRING:
			return [42, 95, 28];
		case Season.SUMMER:
			return [32, 85, 22];
		case Season.FALL:
			return [78, 68, 30];
		case Season.WINTER:
			return [160, 170, 180];
	}
}

function getGrassFg(season: Season): RGB {
	switch (season) {
		case Season.SPRING:
			return [62, 125, 45];
		case Season.SUMMER:
			return [48, 105, 35];
		case Season.FALL:
			return [105, 92, 45];
		case Season.WINTER:
			return [190, 200, 210];
	}
}

function getTreeFg(season: Season): RGB {
	switch (season) {
		case Season.SPRING:
			return [30, 85, 22];
		case Season.SUMMER:
			return [22, 75, 15];
		case Season.FALL:
			return [185, 105, 32];
		case Season.WINTER:
			return [115, 105, 90];
	}
}

function getTreeChars(season: Season): string {
	return season === Season.WINTER ? "**" : "&&";
}

function getTileRender(
	tile: TileType,
	season: Season,
	crop: CropData | null,
	animTick: number,
): { fg: RGB; bg: RGB; chars: string } {
	const gBg = getGrassBg(season);
	const gFg = getGrassFg(season);

	switch (tile) {
		case TileType.GRASS:
			return { fg: gFg, bg: gBg, chars: "  " };
		case TileType.FARMLAND:
			return { fg: brighten(gFg, 12), bg: gBg, chars: ". " };
		case TileType.TILLED:
			return { fg: [110, 82, 48] as RGB, bg: [76, 56, 32] as RGB, chars: "==" };
		case TileType.WATERED:
			return { fg: [68, 78, 58] as RGB, bg: [50, 42, 30] as RGB, chars: "~~" };
		case TileType.PLANTED: {
			if (!crop) return { fg: [76, 56, 32] as RGB, bg: [76, 56, 32] as RGB, chars: "  " };
			const def = CROP_DEFS[crop.cropId];
			const progress = Math.min(crop.growthDay / def.growthDays, 1);
			const stageIdx = progress >= 1 ? 3 : Math.min(2, Math.floor(progress * 3));
			const soilBg: RGB = crop.watered ? [50, 42, 30] : [76, 56, 32];
			const cropFg: RGB[] = [
				[125, 155, 85], // stage 0: seeds
				[85, 185, 60], // stage 1: sprout
				[55, 165, 38], // stage 2: growing
				[235, 200, 50], // stage 3: mature (gold!)
			];
			return { fg: cropFg[stageIdx], bg: soilBg, chars: def.stages[stageIdx] };
		}
		case TileType.FENCE:
			return { fg: [92, 72, 48] as RGB, bg: [62, 48, 28] as RGB, chars: "██" };
		case TileType.HOUSE_WALL:
			return { fg: [138, 98, 58] as RGB, bg: [102, 72, 42] as RGB, chars: "▓▓" };
		case TileType.HOUSE_FLOOR:
			return { fg: [178, 148, 105] as RGB, bg: [148, 122, 82] as RGB, chars: "  " };
		case TileType.DOOR:
			return { fg: [195, 165, 92] as RGB, bg: [135, 105, 58] as RGB, chars: "[]" };
		case TileType.BED:
			return { fg: [92, 105, 175] as RGB, bg: [58, 68, 135] as RGB, chars: "zZ" };
		case TileType.PATH:
			return { fg: [158, 138, 98] as RGB, bg: [128, 108, 72] as RGB, chars: "::" };
		case TileType.WATER: {
			const wc = animTick % 2 === 0 ? "~~" : "~~"; // chars stay; colors shift
			const shift = animTick % 2 === 0 ? 0 : 15;
			return { fg: [58 + shift, 115 + shift, 195] as RGB, bg: [38, 78, 148] as RGB, chars: wc };
		}
		case TileType.TREE:
			return { fg: getTreeFg(season), bg: gBg, chars: getTreeChars(season) };
		case TileType.SHOP:
			return { fg: [215, 185, 58] as RGB, bg: [88, 68, 40] as RGB, chars: "$$" };
		case TileType.SHIPPING:
			return { fg: [175, 135, 68] as RGB, bg: [88, 68, 40] as RGB, chars: "[]" };
		default:
			return { fg: [200, 200, 200] as RGB, bg: [30, 30, 30] as RGB, chars: "??" };
	}
}

// ═══════════════════════════════════════════════════════════
// GAME STATE HELPERS
// ═══════════════════════════════════════════════════════════

function parseMap(): TileType[][] {
	return MAP_TEMPLATE.map((row) => Array.from(row).map((ch) => CHAR_TO_TILE[ch] ?? TileType.GRASS));
}

function createInitialState(): GameState {
	const tiles = parseMap();
	const crops: (CropData | null)[][] = Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(null));
	return {
		tiles,
		crops,
		playerX: 7,
		playerY: 5, // front yard, below door
		facing: Direction.DOWN,
		tool: Tool.HOE,
		selectedSeed: 0,
		energy: MAX_ENERGY,
		maxEnergy: MAX_ENERGY,
		gold: STARTING_GOLD,
		day: 1,
		season: Season.SPRING,
		year: 1,
		seeds: { 0: 15 }, // 15 Parsnip seeds to start
		harvested: {},
		totalEarned: 0,
		cropsHarvested: 0,
	};
}

function getSeasonCropIds(season: Season): number[] {
	return CROP_DEFS.map((d, i) => ({ id: i, s: d.season }))
		.filter((d) => d.s === season)
		.map((d) => d.id);
}

function getTargetTile(state: GameState): { x: number; y: number } {
	let tx = state.playerX;
	let ty = state.playerY;
	switch (state.facing) {
		case Direction.UP:
			ty--;
			break;
		case Direction.DOWN:
			ty++;
			break;
		case Direction.LEFT:
			tx--;
			break;
		case Direction.RIGHT:
			tx++;
			break;
	}
	return { x: tx, y: ty };
}

function inBounds(x: number, y: number): boolean {
	return x >= 0 && x < MAP_WIDTH && y >= 0 && y < MAP_HEIGHT;
}

function isAdjacent(state: GameState, type: TileType): boolean {
	const dirs = [
		[-1, 0],
		[1, 0],
		[0, -1],
		[0, 1],
	];
	for (const [dx, dy] of dirs) {
		const nx = state.playerX + dx;
		const ny = state.playerY + dy;
		if (inBounds(nx, ny) && state.tiles[ny][nx] === type) return true;
	}
	return false;
}

function selectedCropName(state: GameState): string {
	const ids = getSeasonCropIds(state.season);
	if (state.selectedSeed < ids.length) return CROP_DEFS[ids[state.selectedSeed]].name;
	return "None";
}

// ═══════════════════════════════════════════════════════════
// COMPONENT
// ═══════════════════════════════════════════════════════════

export class StardewComponent {
	private state: GameState;
	private screen: Screen = Screen.PLAYING;
	private message: string | null = null;
	private messageExpiry = 0;
	private dayReport: string[] = [];
	private interval: ReturnType<typeof setInterval> | null = null;
	private animTick = 0;
	private version = 0;
	private cachedLines: string[] = [];
	private cachedWidth = 0;
	private cachedVersion = -1;
	private tui: { requestRender: () => void };
	private onClose: () => void;
	private onSave: (state: GameState | null) => void;

	wantsKeyRelease = false;

	constructor(
		tui: { requestRender: () => void },
		onClose: () => void,
		onSave: (state: GameState | null) => void,
		savedState?: GameState,
	) {
		this.tui = tui;
		this.onClose = onClose;
		this.onSave = onSave;

		if (savedState) {
			this.state = savedState;
			// Rehydrate the crop array — JSON round-trip may have nullified sparse rows
			if (!this.state.crops || this.state.crops.length !== MAP_HEIGHT) {
				this.state.crops = Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(null));
			}
			this.screen = Screen.PAUSED;
		} else {
			this.state = createInitialState();
		}

		this.interval = setInterval(() => {
			this.animTick++;
			if (this.message && Date.now() > this.messageExpiry) {
				this.message = null;
			}
			this.version++;
			this.tui.requestRender();
		}, ANIM_TICK_MS);
	}

	// ── Messaging ──

	private msg(text: string, ms = 2500): void {
		this.message = text;
		this.messageExpiry = Date.now() + ms;
		this.version++;
	}

	// ── Input ──

	handleInput(data: string): void {
		if (isKeyRelease(data)) return;

		switch (this.screen) {
			case Screen.PLAYING:
				this.inputPlaying(data);
				break;
			case Screen.SHOP:
				this.inputShop(data);
				break;
			case Screen.SELLING:
				this.inputSelling(data);
				break;
			case Screen.SLEEPING:
				this.inputSleeping(data);
				break;
			case Screen.PAUSED:
				this.inputPaused(data);
				break;
		}

		this.version++;
		this.tui.requestRender();
	}

	private inputPlaying(data: string): void {
		// Quit / save
		if (data === "q" || data === "Q") {
			this.onSave(this.state);
			this.dispose();
			this.onClose();
			return;
		}

		// Movement
		if (matchesKey(data, Key.up) || matchesKey(data, "w") || data === "w" || data === "W") {
			this.move(Direction.UP);
			return;
		}
		if (matchesKey(data, Key.down) || matchesKey(data, "s") || data === "s" || data === "S") {
			this.move(Direction.DOWN);
			return;
		}
		if (matchesKey(data, Key.left) || matchesKey(data, "a") || data === "a" || data === "A") {
			this.move(Direction.LEFT);
			return;
		}
		if (matchesKey(data, Key.right) || matchesKey(data, "d") || data === "d" || data === "D") {
			this.move(Direction.RIGHT);
			return;
		}

		// Use tool
		if (matchesKey(data, Key.space) || data === " ") {
			this.useTool();
			return;
		}

		// Cycle tool
		if (matchesKey(data, Key.tab) || data === "\t") {
			this.state.tool = ((this.state.tool + 1) % 4) as Tool;
			const label =
				this.state.tool === Tool.SEEDS ? `Seeds: ${selectedCropName(this.state)}` : TOOL_NAMES[this.state.tool];
			this.msg(`Equipped ${label}`, 1500);
			return;
		}

		// Select seed (1-3)
		if (data >= "1" && data <= "3") {
			const idx = parseInt(data) - 1;
			const ids = getSeasonCropIds(this.state.season);
			if (idx < ids.length) {
				this.state.selectedSeed = idx;
				this.state.tool = Tool.SEEDS;
				this.msg(`Seeds: ${CROP_DEFS[ids[idx]].name}`, 1500);
			} else {
				this.msg("No crop available for that slot", 1500);
			}
			return;
		}

		// Interact
		if (matchesKey(data, Key.enter) || matchesKey(data, "e") || data === "e" || data === "E") {
			this.interact();
			return;
		}
	}

	private inputShop(data: string): void {
		if (matchesKey(data, Key.escape) || data === "q" || data === "Q" || data === "e" || data === "E") {
			this.screen = Screen.PLAYING;
			return;
		}
		if (data >= "1" && data <= "3") {
			const idx = parseInt(data) - 1;
			const ids = getSeasonCropIds(this.state.season);
			if (idx < ids.length) {
				const cropId = ids[idx];
				const def = CROP_DEFS[cropId];
				if (this.state.gold >= def.seedPrice) {
					this.state.gold -= def.seedPrice;
					this.state.seeds[cropId] = (this.state.seeds[cropId] || 0) + 1;
					this.msg(`Bought ${def.name} seeds for ${def.seedPrice}g`, 2000);
				} else {
					this.msg("Not enough gold!", 2000);
				}
			}
		}
	}

	private inputSelling(data: string): void {
		if (matchesKey(data, Key.escape) || data === "q" || data === "Q" || data === "e" || data === "E") {
			this.screen = Screen.PLAYING;
			return;
		}
		// Sell all
		if (data === "a" || data === "A") {
			let total = 0;
			for (const [idStr, count] of Object.entries(this.state.harvested)) {
				if (count > 0) total += CROP_DEFS[parseInt(idStr)].sellPrice * count;
			}
			if (total > 0) {
				this.state.gold += total;
				this.state.totalEarned += total;
				this.state.harvested = {};
				this.msg(`Sold everything for ${total}g!`, 3000);
			} else {
				this.msg("Nothing to sell!", 1500);
			}
			return;
		}
		// Sell one
		if (data >= "1" && data <= "9") {
			const idx = parseInt(data) - 1;
			const items = Object.entries(this.state.harvested).filter(([, n]) => n > 0);
			if (idx < items.length) {
				const [idStr, count] = items[idx];
				const cropId = parseInt(idStr);
				const price = CROP_DEFS[cropId].sellPrice;
				this.state.gold += price;
				this.state.totalEarned += price;
				this.state.harvested[cropId] = count - 1;
				if (this.state.harvested[cropId] <= 0) delete this.state.harvested[cropId];
				this.msg(`Sold ${CROP_DEFS[cropId].name} for ${price}g`, 2000);
			}
		}
	}

	private inputSleeping(_data: string): void {
		this.screen = Screen.PLAYING;
		this.msg(`Day ${this.state.day} of ${SEASON_NAMES[this.state.season]}`, 2000);
	}

	private inputPaused(data: string): void {
		if (data === "q" || data === "Q") {
			this.dispose();
			this.onSave(null);
			this.onClose();
			return;
		}
		this.screen = Screen.PLAYING;
		this.msg("Game resumed", 1500);
	}

	// ── Game Logic ──

	private move(dir: Direction): void {
		this.state.facing = dir;
		let nx = this.state.playerX;
		let ny = this.state.playerY;
		switch (dir) {
			case Direction.UP:
				ny--;
				break;
			case Direction.DOWN:
				ny++;
				break;
			case Direction.LEFT:
				nx--;
				break;
			case Direction.RIGHT:
				nx++;
				break;
		}
		if (inBounds(nx, ny) && WALKABLE.has(this.state.tiles[ny][nx])) {
			this.state.playerX = nx;
			this.state.playerY = ny;
		}
	}

	private useTool(): void {
		const { x, y } = getTargetTile(this.state);
		if (!inBounds(x, y)) {
			this.msg("Can't use that there", 1200);
			return;
		}
		const tile = this.state.tiles[y][x];
		const s = this.state;

		switch (s.tool) {
			case Tool.HOE:
				if (tile === TileType.GRASS || tile === TileType.FARMLAND) {
					if (s.energy < ENERGY_COST.till) {
						this.msg("Too tired...", 2000);
						return;
					}
					s.tiles[y][x] = TileType.TILLED;
					s.energy -= ENERGY_COST.till;
					this.msg("Tilled the soil", 1200);
				} else {
					this.msg("Can't till that", 1200);
				}
				break;

			case Tool.WATERING_CAN:
				if (tile === TileType.TILLED) {
					if (s.energy < ENERGY_COST.water) {
						this.msg("Too tired...", 2000);
						return;
					}
					s.tiles[y][x] = TileType.WATERED;
					s.energy -= ENERGY_COST.water;
					this.msg("Watered the soil", 1200);
				} else if (tile === TileType.PLANTED) {
					const crop = s.crops[y][x];
					if (crop) {
						if (crop.watered) {
							this.msg("Already watered today", 1200);
							return;
						}
						if (s.energy < ENERGY_COST.water) {
							this.msg("Too tired...", 2000);
							return;
						}
						crop.watered = true;
						s.energy -= ENERGY_COST.water;
						this.msg("Watered the crop", 1200);
					}
				} else {
					this.msg("Nothing to water here", 1200);
				}
				break;

			case Tool.SCYTHE:
				if (tile === TileType.PLANTED) {
					const crop = s.crops[y][x];
					if (crop) {
						const def = CROP_DEFS[crop.cropId];
						if (crop.growthDay >= def.growthDays) {
							if (s.energy < ENERGY_COST.harvest) {
								this.msg("Too tired...", 2000);
								return;
							}
							s.harvested[crop.cropId] = (s.harvested[crop.cropId] || 0) + 1;
							s.cropsHarvested++;
							s.crops[y][x] = null;
							s.tiles[y][x] = TileType.TILLED;
							s.energy -= ENERGY_COST.harvest;
							this.msg(`Harvested ${def.name}! (${def.sellPrice}g)`, 2500);
						} else {
							const pct = Math.floor((crop.growthDay / def.growthDays) * 100);
							this.msg(`Not ready yet (${pct}% grown)`, 1500);
						}
					}
				} else {
					this.msg("Nothing to harvest", 1200);
				}
				break;

			case Tool.SEEDS:
				if (tile === TileType.TILLED || tile === TileType.WATERED) {
					if (s.season === Season.WINTER) {
						this.msg("Can't plant in winter!", 2000);
						return;
					}
					const ids = getSeasonCropIds(s.season);
					if (s.selectedSeed >= ids.length) {
						this.msg("No seed selected", 1200);
						return;
					}
					const cropId = ids[s.selectedSeed];
					const count = s.seeds[cropId] || 0;
					if (count <= 0) {
						this.msg(`No ${CROP_DEFS[cropId].name} seeds! Buy at shop`, 2000);
						return;
					}
					if (s.energy < ENERGY_COST.plant) {
						this.msg("Too tired...", 2000);
						return;
					}
					const wasWatered = tile === TileType.WATERED;
					s.tiles[y][x] = TileType.PLANTED;
					s.crops[y][x] = { cropId, growthDay: 0, watered: wasWatered };
					s.seeds[cropId]--;
					if (s.seeds[cropId] <= 0) delete s.seeds[cropId];
					s.energy -= ENERGY_COST.plant;
					this.msg(`Planted ${CROP_DEFS[cropId].name}`, 1500);
				} else {
					this.msg("Need tilled soil to plant!", 1500);
				}
				break;
		}
	}

	private interact(): void {
		const s = this.state;
		const onTile = s.tiles[s.playerY][s.playerX];

		// Bed — sleep
		if (onTile === TileType.BED || isAdjacent(s, TileType.BED)) {
			this.advanceDay();
			return;
		}
		// Shop
		if (isAdjacent(s, TileType.SHOP)) {
			if (s.season === Season.WINTER) {
				this.msg("Shop is closed in winter", 2000);
				return;
			}
			this.screen = Screen.SHOP;
			return;
		}
		// Shipping bin
		if (isAdjacent(s, TileType.SHIPPING)) {
			const hasItems = Object.values(s.harvested).some((n) => n > 0);
			if (hasItems) {
				this.screen = Screen.SELLING;
			} else {
				this.msg("No crops to sell", 1500);
			}
			return;
		}
		this.msg("Nothing to interact with here", 1500);
	}

	private advanceDay(): void {
		const s = this.state;
		this.dayReport = [];

		// Grow watered crops
		let grew = 0;
		for (let y = 0; y < MAP_HEIGHT; y++) {
			for (let x = 0; x < MAP_WIDTH; x++) {
				if (s.tiles[y][x] === TileType.PLANTED && s.crops[y][x]) {
					const crop = s.crops[y][x]!;
					if (crop.watered) {
						crop.growthDay++;
						grew++;
					}
					crop.watered = false;
				}
				if (s.tiles[y][x] === TileType.WATERED) {
					s.tiles[y][x] = TileType.TILLED;
				}
			}
		}

		s.day++;
		s.energy = s.maxEnergy;

		// Season change
		if (s.day > DAYS_PER_SEASON) {
			s.day = 1;
			s.season = ((s.season + 1) % 4) as Season;

			if (s.season === Season.SPRING) {
				s.year++;
				this.dayReport.push(`Happy New Year! Year ${s.year} begins`);
			}
			this.dayReport.push(`${SEASON_NAMES[s.season]} has arrived!`);
			s.selectedSeed = 0;

			// Kill out-of-season crops
			let killed = 0;
			for (let y = 0; y < MAP_HEIGHT; y++) {
				for (let x = 0; x < MAP_WIDTH; x++) {
					if (s.tiles[y][x] === TileType.PLANTED && s.crops[y][x]) {
						const crop = s.crops[y][x]!;
						if (CROP_DEFS[crop.cropId].season !== s.season) {
							s.tiles[y][x] = TileType.TILLED;
							s.crops[y][x] = null;
							killed++;
						}
					}
				}
			}
			if (killed > 0) this.dayReport.push(`${killed} crop${killed > 1 ? "s" : ""} withered`);
		}

		if (grew > 0) this.dayReport.push(`${grew} crop${grew > 1 ? "s" : ""} grew overnight`);

		this.screen = Screen.SLEEPING;
	}

	// ── Rendering ──

	render(width: number): string[] {
		const gameWidth = MAP_WIDTH * 2; // 60 visible chars for tile content
		const boxInner = gameWidth; // inner width between │…│
		const minWidth = boxInner + 4; // " │" + content + "│" + pad

		if (width < minWidth) {
			return [`Terminal too narrow (need ${minWidth}, have ${width}). Please resize.`];
		}

		if (width === this.cachedWidth && this.version === this.cachedVersion) {
			return this.cachedLines;
		}

		const lines: string[] = [];

		// ── Top border ──
		const title = " Stardew Terminal ";
		const bLen = boxInner - title.length;
		const bL = Math.max(0, Math.floor(bLen / 2));
		const bR = Math.max(0, Math.ceil(bLen / 2));
		lines.push(this.pad(dim(` \u256d${"─".repeat(bL)}`) + bold(green(title)) + dim(`${"─".repeat(bR)}\u256e`), width));

		// ── Header ──
		lines.push(this.pad(this.renderHeader(boxInner), width));

		// ── Separator ──
		lines.push(this.pad(dim(` \u251c${"─".repeat(boxInner)}\u2524`), width));

		// ── Main area ──
		switch (this.screen) {
			case Screen.PLAYING:
				for (let y = 0; y < MAP_HEIGHT; y++) {
					lines.push(this.pad(this.renderMapRow(y, boxInner), width));
				}
				break;
			case Screen.SHOP:
				lines.push(...this.wrapScreen(this.buildShop(), boxInner, width));
				break;
			case Screen.SELLING:
				lines.push(...this.wrapScreen(this.buildSelling(), boxInner, width));
				break;
			case Screen.SLEEPING:
				lines.push(...this.wrapScreen(this.buildSleep(), boxInner, width));
				break;
			case Screen.PAUSED:
				lines.push(...this.wrapScreen(this.buildPaused(), boxInner, width));
				break;
		}

		// ── Separator ──
		lines.push(this.pad(dim(` \u251c${"─".repeat(boxInner)}\u2524`), width));

		// ── Message / hint line ──
		const msgText = this.message ?? this.contextHint();
		lines.push(this.pad(this.boxLine(msgText, boxInner), width));

		// ── Controls line ──
		lines.push(this.pad(this.boxLine(dim(this.controlsText()), boxInner), width));

		// ── Bottom border ──
		lines.push(this.pad(dim(` \u2570${"─".repeat(boxInner)}\u256f`), width));

		this.cachedLines = lines;
		this.cachedWidth = width;
		this.cachedVersion = this.version;
		return lines;
	}

	/** Render one row of the tile map */
	private renderMapRow(y: number, _boxInner: number): string {
		const s = this.state;
		const tgt = getTargetTile(s);
		let row = "";

		for (let x = 0; x < MAP_WIDTH; x++) {
			const isPlayer = x === s.playerX && y === s.playerY;
			const isTarget = inBounds(tgt.x, tgt.y) && x === tgt.x && y === tgt.y;

			if (isPlayer) {
				const { bg } = getTileRender(s.tiles[y][x], s.season, s.crops[y][x], this.animTick);
				row += `\x1b[1;38;2;255;255;220m\x1b[48;2;${bg[0]};${bg[1]};${bg[2]}m@@`;
			} else {
				const r = getTileRender(s.tiles[y][x], s.season, s.crops[y][x], this.animTick);
				const bg = isTarget ? brighten(r.bg, 28) : r.bg;
				row += `\x1b[38;2;${r.fg[0]};${r.fg[1]};${r.fg[2]}m\x1b[48;2;${bg[0]};${bg[1]};${bg[2]}m${r.chars}`;
			}
		}
		row += "\x1b[0m";
		return `\x1b[2m \u2502\x1b[0m${row}\x1b[2m\u2502\x1b[0m`;
	}

	/** Render the top status bar */
	private renderHeader(boxInner: number): string {
		const s = this.state;
		const seasonC = [green, yellow, red, cyan][s.season];
		const seasonStr = seasonC(bold(SEASON_NAMES[s.season]));
		const dayStr = `Day ${s.day}`;
		const yearStr = `Yr ${s.year}`;
		const ePct = s.energy / s.maxEnergy;
		const eColor = ePct > 0.5 ? green : ePct > 0.25 ? yellow : red;
		const eStr = eColor(`E:${s.energy}/${s.maxEnergy}`);
		const gStr = yellow(`${s.gold}g`);
		const toolLabel =
			s.tool === Tool.SEEDS ? `Seeds: ${selectedCropName(s)}` : TOOL_NAMES[s.tool];
		const tStr = cyan(`[${toolLabel}]`);
		const header = ` ${seasonStr} ${dayStr}  ${yearStr}  ${eStr}  ${gStr}  ${tStr} `;
		const vis = visibleWidth(header);
		const rPad = Math.max(0, boxInner - vis);
		return `\x1b[2m \u2502\x1b[0m${header}${" ".repeat(rPad)}\x1b[2m\u2502\x1b[0m`;
	}

	// ── Menu builders (return plain lines, wrapped later) ──

	private buildShop(): string[] {
		const s = this.state;
		const ids = getSeasonCropIds(s.season);
		const out: string[] = ["", bold(yellow("  ═══ SEED SHOP ═══")), ""];

		if (s.season === Season.WINTER) {
			out.push("  The shop is closed during winter.");
		} else {
			out.push(`  ${bold(SEASON_NAMES[s.season])} Seeds:`);
			out.push("");
			for (let i = 0; i < ids.length; i++) {
				const def = CROP_DEFS[ids[i]];
				const owned = s.seeds[ids[i]] || 0;
				out.push(`  ${bold(`[${i + 1}]`)} ${def.name.padEnd(14)} ${String(def.seedPrice).padStart(4)}g   (have: ${owned})`);
			}
		}

		out.push("");
		out.push(`  Your gold: ${yellow(s.gold + "g")}`);
		out.push("");
		out.push(`  ${dim("1-3 = buy seed | ESC/E = close")}`);
		out.push("");
		return out;
	}

	private buildSelling(): string[] {
		const s = this.state;
		const items = Object.entries(s.harvested).filter(([, n]) => n > 0);
		const out: string[] = ["", bold(yellow("  ═══ SHIPPING BIN ═══")), ""];

		if (items.length === 0) {
			out.push("  Nothing to sell!");
		} else {
			let total = 0;
			for (let i = 0; i < items.length; i++) {
				const [idStr, count] = items[i];
				const def = CROP_DEFS[parseInt(idStr)];
				const val = def.sellPrice * count;
				total += val;
				out.push(`  ${bold(`[${i + 1}]`)} ${def.name.padEnd(14)} x${String(count).padStart(2)}   ${String(val).padStart(5)}g`);
			}
			out.push("");
			out.push(`  Total value: ${yellow(total + "g")}`);
			out.push("");
			out.push(`  ${bold("[A]")} Sell all`);
		}

		out.push("");
		out.push(`  ${dim("1-9 = sell one | A = sell all | ESC/E = close")}`);
		out.push("");
		return out;
	}

	private buildSleep(): string[] {
		const s = this.state;
		const out: string[] = [];
		out.push("");
		out.push("");
		out.push(bold(magenta("       zzZ... Good night ...Zzz")));
		out.push("");
		out.push(`  ${bold(SEASON_NAMES[s.season])} Day ${s.day}, Year ${s.year}`);
		out.push(`  Energy restored to ${green(String(s.maxEnergy))}`);
		out.push("");
		for (const r of this.dayReport) out.push(`  ${dim("•")} ${r}`);
		out.push("");
		out.push(`  ${dim("Press any key to continue...")}`);
		out.push("");
		return out;
	}

	private buildPaused(): string[] {
		const s = this.state;
		const out: string[] = [];
		out.push("");
		out.push("");
		out.push(bold(yellow("       ═══ PAUSED ═══")));
		out.push("");
		out.push(`  ${SEASON_NAMES[s.season]} Day ${s.day}, Year ${s.year}`);
		out.push(`  Gold: ${yellow(s.gold + "g")}  Harvested: ${s.cropsHarvested}  Earned: ${s.totalEarned}g`);
		out.push("");
		out.push("  Press any key to resume");
		out.push(`  Press ${bold("Q")} to quit without saving`);
		out.push("");
		return out;
	}

	/** Wrap an array of content lines into boxed rows, padded to MAP_HEIGHT */
	private wrapScreen(content: string[], boxInner: number, width: number): string[] {
		while (content.length < MAP_HEIGHT) content.push("");
		return content.slice(0, MAP_HEIGHT).map((text) => this.pad(this.boxLine(text, boxInner), width));
	}

	/** Wrap a text string into a bordered line: " │ text...padding │" */
	private boxLine(text: string, boxInner: number): string {
		const vis = visibleWidth(text);
		const rPad = Math.max(0, boxInner - vis - 1);
		return `\x1b[2m \u2502\x1b[0m ${text}${" ".repeat(rPad)}\x1b[2m\u2502\x1b[0m`;
	}

	/** Context-sensitive hint when no message is active */
	private contextHint(): string {
		const s = this.state;

		// Seed tool — show what we're planting
		if (s.tool === Tool.SEEDS) {
			const ids = getSeasonCropIds(s.season);
			if (s.season === Season.WINTER) return dim("No seeds available in winter");
			if (s.selectedSeed < ids.length) {
				const id = ids[s.selectedSeed];
				const def = CROP_DEFS[id];
				const cnt = s.seeds[id] || 0;
				return `${green("Seeds:")} ${def.name} (${cnt}) — 1-3 to change`;
			}
		}

		// Target tile info
		const tgt = getTargetTile(s);
		if (inBounds(tgt.x, tgt.y)) {
			const tile = s.tiles[tgt.y][tgt.x];
			if (tile === TileType.FARMLAND) return dim("Farmable — use Hoe to till");
			if (tile === TileType.TILLED) return dim("Tilled — plant seeds or water");
			if (tile === TileType.WATERED) return dim("Watered soil — plant seeds here");
			if (tile === TileType.PLANTED) {
				const crop = s.crops[tgt.y][tgt.x];
				if (crop) {
					const def = CROP_DEFS[crop.cropId];
					const pct = Math.min(100, Math.floor((crop.growthDay / def.growthDays) * 100));
					if (pct >= 100) return `${def.name} — ${bold(green("Ready to harvest!"))}`;
					const ws = crop.watered ? green("watered") : yellow("needs water");
					return `${def.name} — ${pct}% grown — ${ws}`;
				}
			}
		}

		// Proximity hints
		if (isAdjacent(s, TileType.BED) || s.tiles[s.playerY][s.playerX] === TileType.BED)
			return dim("Press E to sleep and end the day");
		if (isAdjacent(s, TileType.SHOP)) return dim("Press E to open the shop");
		if (isAdjacent(s, TileType.SHIPPING)) return dim("Press E to sell crops");

		return "";
	}

	/** Controls string for current screen */
	private controlsText(): string {
		switch (this.screen) {
			case Screen.PLAYING:
				return "WASD Move | Space Tool | Tab Switch | 1-3 Seeds | E Act | Q Save";
			case Screen.SHOP:
				return "1-3 Buy | ESC/E Close";
			case Screen.SELLING:
				return "1-9 Sell | A All | ESC/E Close";
			case Screen.SLEEPING:
				return "Any key to continue...";
			case Screen.PAUSED:
				return "Any key resume | Q quit";
			default:
				return "";
		}
	}

	/** Pad a line to terminal width */
	private pad(line: string, width: number): string {
		const vis = visibleWidth(line);
		return line + " ".repeat(Math.max(0, width - vis));
	}

	invalidate(): void {
		this.cachedWidth = 0;
		this.cachedVersion = -1;
	}

	dispose(): void {
		if (this.interval) {
			clearInterval(this.interval);
			this.interval = null;
		}
	}
}
