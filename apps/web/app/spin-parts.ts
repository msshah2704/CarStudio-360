import { useState, useEffect } from "react";
import { api } from "./studio-api";

export function usePart(source?: string) {
	const [ready, set] = useState<{ source: string; img: HTMLImageElement }>();
	useEffect(() => {
		if (!source) return;
		let live = true;
		const img = new Image();
		img.onload = () => {
			if (live) set({ source, img });
		};
		if (source === "wheel") img.src = "/sheet.png";
		else if (source === "led" || source === "rim") img.src = "/upgrades.png";
		else if (source.startsWith("photo:"))
			api("photo?id=" + encodeURIComponent(source.slice(6)))
				.then((r) => {
					if (live) img.src = "data:image/jpeg;base64," + r.jpeg;
				})
				.catch(() => {});
		else if (/^data:image\/jpeg;base64,/i.test(source)) img.src = source;
		else if (source.startsWith("https://")) {
			img.crossOrigin = "anonymous";
			img.referrerPolicy = "no-referrer";
			img.src = source;
		}
		return () => {
			live = false;
		};
	}, [source]);
	return ready && ready.source === source ? ready.img : undefined;
}

// X centres measured on the 836px reference sheets, in frame order.
// Frames 0, 8 and 15 are straight-on, so rims are occluded.
// Lamp positions are local to each half-resolution cell.
const mounts: Record<string, { x: number[][]; lights: number[]; y: number[] }> =
	{
		creta: {
			x: [
				[350, 370],
				[534, 592],
				[699, 804],
				[51, 169],
				[245, 322],
				[457, 512],
				[675, 696],
				[339, 376],
				[527, 592],
				[689, 799],
				[49, 168],
				[249, 309],
				[456, 507],
			],
			lights: [66, 145, 126, 91, 28, 130, 115, 82, 67],
			y: [84, 85, 84, 82, 82, 82, 83],
		},
		venue: {
			x: [
				[349, 377],
				[531, 597],
				[693, 806],
				[48, 170],
				[246, 322],
				[457, 513],
				[679, 695],
				[343, 375],
				[530, 591],
				[678, 796],
				[44, 164],
				[243, 325],
				[454, 510],
			],
			lights: [65, 146, 120, 86, 34, 144, 119, 83, 67],
			y: [88, 88, 85, 83, 83, 83, 84],
		},
		scorpion: {
			x: [
				[353, 381],
				[536, 593],
				[702, 807],
				[45, 169],
				[244, 324],
				[453, 510],
				[670, 692],
				[348, 370],
				[534, 594],
				[683, 802],
				[46, 170],
				[246, 335],
				[456, 513],
			],
			lights: [65, 146, 120, 87, 43, 152, 123, 81, 58],
			y: [88, 88, 86, 81, 82, 82, 83],
		},
		thar: {
			x: [
				[342, 370],
				[525, 587],
				[703, 798],
				[54, 160],
				[254, 324],
				[467, 519],
				[685, 712],
				[337, 365],
				[526, 581],
				[688, 790],
				[55, 162],
				[260, 311],
				[471, 509],
			],
			lights: [81, 132, 110, 82, 51, 127, 116, 83, 55],
			y: [85, 85, 84, 82, 83, 84, 83],
		},
		fortuner: {
			x: [
				[344, 367],
				[536, 589],
				[684, 796],
				[45, 162],
				[246, 324],
				[460, 517],
				[675, 698],
				[346, 373],
				[529, 590],
				[678, 792],
				[47, 165],
				[246, 316],
				[454, 508],
			],
			lights: [72, 139, 115, 88, 27, 135, 116, 75, 55],
			y: [87, 87, 85, 82, 83, 83, 83],
		},
		innovahycross: {
			x: [
				[344, 367],
				[533, 589],
				[695, 801],
				[52, 162],
				[252, 323],
				[465, 515],
				[682, 706],
				[343, 372],
				[528, 586],
				[681, 787],
				[50, 159],
				[251, 322],
				[464, 509],
			],
			lights: [71, 140, 116, 86, 36, 140, 116, 80, 57],
			y: [85, 86, 83, 80, 81, 81, 82],
		},
		altroz: {
			x: [
				[343, 369],
				[530, 589],
				[692, 799],
				[52, 169],
				[250, 337],
				[461, 522],
				[683, 706],
				[338, 369],
				[518, 588],
				[672, 787],
				[44, 161],
				[249, 312],
				[462, 509],
			],
			lights: [71, 141, 113, 86, 36, 140, 115, 79, 62],
			y: [83, 83, 81, 79, 80, 80, 81],
		},
		baleno: {
			x: [
				[346, 370],
				[527, 591],
				[697, 807],
				[50, 175],
				[251, 330],
				[462, 515],
				[682, 704],
				[345, 369],
				[520, 585],
				[668, 790],
				[40, 162],
				[246, 313],
				[461, 501],
			],
			lights: [68, 143, 118, 84, 35, 134, 109, 76, 63],
			y: [85, 86, 84, 82, 82, 82, 83],
		},
	};
export function drawParts(
	ctx: CanvasRenderingContext2D,
	model: string,
	frame: number,
	wheel?: HTMLImageElement,
	lamp?: HTMLImageElement,
	lightsOn = false,
) {
	const table = mounts[model.toLowerCase().replace(/[^a-z0-9]/g, "")];
	if (!table) return;
	const f = frame === 15 ? 0 : Math.min(frame, 16 - frame);
	ctx.save();
	ctx.scale(640 / 205, 360 / 113.5);
	ctx.translate(-2, -2);
	if (wheel && f > 0 && f < 8) {
		const pair = table.x[frame < 8 ? frame - 1 : frame - 2];
		const radius = /thar|scorpio/i.test(model) ? 11.5 : 11;
		const box = wheel.src.endsWith("/sheet.png")
			? [0.067, 0.04, 0.37, 0.4]
			: wheel.src.endsWith("/upgrades.png")
				? [0.59, 0.53, 0.37, 0.43]
				: [0, 0, 1, 1];
		for (const [index, globalX] of pair.entries()) {
			const near = (frame < 8 ? index : 1 - index) === (f < 4 ? 0 : 1);
			const x = globalX - 209 * (frame % 4);
			const y = table.y[f - 1] - (near ? 0 : [0, 8, 8, 3, 0, 4, 5, 4][f]);
			const aspect = near
				? [0, 0.32, 0.65, 0.88, 1, 0.82, 0.58, 0.24][f]
				: [0, 0.17, 0.41, 0.78, 1, 0.56, 0.35, 0.14][f];
			ctx.save();
			ctx.translate(x, y);
			ctx.scale(aspect, 1);
			ctx.beginPath();
			ctx.arc(0, 0, radius, 0, Math.PI * 2);
			ctx.clip();
			if (wheel.src.endsWith("/sheet.png"))
				ctx.filter = "brightness(65%) contrast(125%)";
			ctx.drawImage(
				wheel,
				box[0] * wheel.width,
				box[1] * wheel.height,
				box[2] * wheel.width,
				box[3] * wheel.height,
				-radius,
				-radius,
				2 * radius,
				2 * radius,
			);
			ctx.restore();
		}
	}
	const sources: { x: number; y: number }[] = [];
	if (lightsOn) {
		ctx.fillStyle = "rgba(0,0,0,0.48)";
		ctx.fillRect(0, 0, 210, 118);
	}
	if ((lamp || lightsOn) && f < 4) {
		let lens: HTMLCanvasElement | undefined;
		const lights = table.lights;
		if (lamp) {
			const box = lamp.src.endsWith("/upgrades.png")
				? [0.05, 0.14, 0.39, 0.2]
				: [0, 0, 1, 1];
			// Feather the product photo before blending so the factory trim stays visible.
			lens = document.createElement("canvas");
			lens.width = 96;
			lens.height = 64;
			const layer = lens.getContext("2d");
			if (!layer) {
				ctx.restore();
				return;
			}
			layer.drawImage(
				lamp,
				box[0] * lamp.width,
				box[1] * lamp.height,
				box[2] * lamp.width,
				box[3] * lamp.height,
				0,
				0,
				96,
				64,
			);
			layer.scale(48, 32);
			const mask = layer.createRadialGradient(1, 1, 0, 1, 1, 1);
			mask.addColorStop(0.45, "white");
			mask.addColorStop(1, "transparent");
			layer.globalCompositeOperation = "destination-in";
			layer.fillStyle = mask;
			layer.fillRect(0, 0, 2, 2);
		}
		ctx.globalCompositeOperation = "screen";
		const creta = table === mounts.creta;
		for (const side of [-1, 1]) {
			if (f !== 0 && side !== (frame < 8 ? 1 : -1)) continue;
			ctx.save();
			const x =
				f === 0
					? lights[side === 1 ? 1 : 0] + (creta && frame === 15 ? -2 : 0)
					: lights[frame < 8 ? f + 1 : frame - 8];
			ctx.translate(x, lights[8] - (f === 3 ? 2 : 0));
			const width = (creta ? 11 : 17) * (f === 3 ? 0.6 : 1);
			ctx.scale(side, 1);
			if (lens) ctx.drawImage(lens, -width / 2, -4, width, 8);
			if (lightsOn) {
				const origin = ctx.getTransform();
				sources.push({
					x: origin.e / ctx.canvas.width,
					y: origin.f / ctx.canvas.height,
				});
				ctx.scale(width / 12, 1);
				const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 16);
				glow.addColorStop(0, "white");
				glow.addColorStop(0.14, "#def6ff");
				glow.addColorStop(0.32, "rgba(143,210,255,.62)");
				glow.addColorStop(1, "rgba(95,167,255,0)");
				ctx.fillStyle = glow;
				ctx.fillRect(-16, -16, 32, 32);
				ctx.fillStyle = "white";
				ctx.beginPath();
				ctx.ellipse(0, 0, 4, 1.6, 0, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		}
	}
	ctx.restore();
	return sources;
}
