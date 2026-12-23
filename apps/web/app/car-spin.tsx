import { usePart, drawParts } from "./spin-parts";
import creta from "../public/spins/creta.png";
import venue from "../public/spins/venue.png";
import scorpion from "../public/spins/scorpion.png";
import thar from "../public/spins/thar.png";
import fortuner from "../public/spins/fortuner.png";
import innovahycross from "../public/spins/innovahycross.png";
import altroz from "../public/spins/altroz.png";
import baleno from "../public/spins/baleno.png";
const sheets: Record<string, { src: string }> = {
	creta,
	venue,
	scorpion,
	thar,
	fortuner,
	innovahycross,
	altroz,
	baleno,
};
import { useState, useEffect, useRef } from "react";
type Point = [number, number, number];
type Paint = string | CanvasGradient;
type Props = {
	images?: HTMLImageElement[];
	wheelImage?: string;
	lampImage?: string;
	lightsOn?: boolean;
	model: string;
	body?: string;
	colour: string;
	angle: number;
	rotate: (a: number) => void;
	alloy: boolean;
	led: boolean;
	film: string;
	ceramic: boolean;
};
export const films: Record<string, string> = {
	Clear: "",
	"Rose violet": "#ac739a",
	"Midnight blue": "#214986",
	"Racing red": "#be222b",
	Graphite: "#545966",
	Emerald: "#147562",
	"Pearl white": "#dce0e5",
};
const colours: Record<string, string> = {
	black: "#282c34",
	blue: "#234978",
	red: "#ac2027",
	silver: "#939ba4",
	white: "#dce0e5",
	grey: "#565964",
	gray: "#565964",
	green: "#205040",
	brown: "#67463a",
};
function render(ctx: CanvasRenderingContext2D, p: Props) {
	const model = `${p.model} ${p.body || ""}`.toLowerCase();
	const box = /thar|scorpio|jimny/.test(model),
		short = /thar|jimny|venue|baleno|swift|hatch/.test(model),
		low = /sedan|baleno|swift|hatch|coupe/.test(model);
	const L = /innova|fortuner/.test(model) ? 242 : short ? 199 : 220,
		H = low ? 145 : box ? 186 : /innova/.test(model) ? 177 : 166;
	const r = box ? 40 : low ? 32 : 36,
		belt = H * 0.62,
		front = L - (box ? 118 : 145),
		rear = -L + (/sedan|coupe/.test(model) ? 90 : box ? 20 : 44);
	const angle = (p.angle * Math.PI) / 180,
		c = Math.cos(angle),
		s = Math.sin(angle);
	const base =
		films[p.film] ||
		colours[
			Object.keys(colours).find((k) => p.colour.toLowerCase().includes(k)) || ""
		] ||
		"#48627e";
	const shade = (factor: number) =>
		"#" +
		(base.slice(1).match(/../g) || [])
			.map((v) =>
				Math.min(255, Math.round(parseInt(v, 16) * factor))
					.toString(16)
					.padStart(2, "0"),
			)
			.join("");
	const project = ([x, y, z]: Point) => [
		320 + 1.07 * (-s * x + c * y),
		266 + 1.07 * (0.225 * (c * x + s * y) - 0.974 * z),
	];
	const grad = (y: number, end: number, ...stops: string[]) => {
		const g = ctx.createLinearGradient(0, y, 0, end);
		stops.forEach((v, i) => {
			g.addColorStop(i / (stops.length - 1), v);
		});
		return g;
	};
	const poly = (fill: Paint, ...points: Point[]) => {
		ctx.beginPath();
		for (const point of points) {
			const [x, y] = project(point);
			ctx.lineTo(x, y);
		}
		ctx.closePath();
		ctx.fillStyle = fill;
		ctx.fill();
		ctx.strokeStyle = "#080e1766";
		ctx.lineWidth = 0.7;
		ctx.stroke();
	};
	const dark = "#0c1017",
		metal = grad(100, 300, "#fff", "#697481", "#f8ffff", "#50566a");
	const glass = grad(45, 210, "#070e17", "#425463", "#182633", "#080f16");
	const paint = grad(
		110,
		310,
		shade(1.5),
		shade(0.95),
		p.film === "Rose violet" ? "#e99cce" : shade(p.ceramic ? 1.8 : 1.25),
		shade(0.7),
		shade(0.39),
		shade(0.83),
		shade(0.45),
	);
	ctx.clearRect(0, 0, 640, 360);
	ctx.save();
	ctx.translate(320, 266);
	ctx.scale(1, 0.225);
	ctx.rotate(Math.atan2(c, -s));
	ctx.scale(L * 1.38, 155);
	const shadow = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1);
	shadow.addColorStop(0, "#000");
	shadow.addColorStop(1, "#0000");
	ctx.fillStyle = shadow;
	ctx.fillRect(-1, -1, 2, 2);
	ctx.restore();
	const side = s >= 0 ? 1 : -1,
		end = c >= 0 ? 1 : -1;
	const axle = L - (short ? 61 : 75);
	function wheel(x: number, y: number) {
		const [u, v] = project([x, y, r]);
		ctx.save();
		ctx.translate(u, v);
		ctx.transform(-s, 0.225 * c, 0, -0.974, 0, 0);
		ctx.scale(r * 1.07, r * 1.07);
		function disk(radius: number, color: Paint) {
			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(0, 0, radius, 0, 2 * Math.PI);
			ctx.fill();
		}
		disk(1.08, "#06080b");
		disk(1, grad(-1, 1, "#17181b", "#080910", "#42444a"));
		disk(0.86, "#101118");
		const size = p.alloy ? 0.81 : 0.66;
		disk(size, "#d5d9df");
		disk(size - 0.05, "#11151a");
		disk(0.47, "#3c4148");
		if (p.alloy) {
			ctx.fillStyle = "#ef5218";
			ctx.fillRect(0.31, -0.23, 0.15, 0.46);
		}
		const count = p.alloy ? 10 : 5;
		for (let i = 0; i < count; i++) {
			ctx.rotate((Math.PI * 2) / count);
			ctx.fillStyle = p.alloy ? "#eceef4" : "#888e94";
			ctx.beginPath();
			ctx.moveTo(-0.09, 0.1);
			ctx.lineTo(p.alloy ? 0.09 : -0.15, size - 0.06);
			ctx.lineTo(p.alloy ? 0.16 : 0.15, size - 0.06);
			ctx.lineTo(0.09, 0.1);
			ctx.fill();
		}
		disk(0.18, "#17191f");
		disk(0.1, "#bbc3ce");
		ctx.restore();
	}
	// The tread remains visible when the rim is edge-on.
	for (const x of [-axle, axle]) {
		for (const y of [-1, 1]) {
			const point = (a: number, width: number): Point => [
				x + r * Math.cos(a),
				width * y,
				r + r * Math.sin(a),
			];
			for (let i = 0; i < 48; i++) {
				const a = (i * Math.PI) / 24,
					b = ((i + 1) * Math.PI) / 24;
				if (c * Math.cos(a) - 0.23 * Math.sin(a) <= 0) continue;
				poly(
					i % 3 ? "#141518" : "#212126",
					point(a, 68),
					point(a, 92),
					point(b, 92),
					point(b, 68),
				);
			}
		}
		wheel(x, -side * 68);
	}
	const flank = (x: number, z: number, y = 91): Point => [x, y * side, z];
	const face = (y: number, z: number, x = L): Point => [x * end, y, z];
	poly(
		paint,
		flank(-L, 31),
		flank(-L, belt),
		flank(L, belt),
		flank(L, 31),
		flank(L - 15, 20),
		flank(-L + 15, 20),
	);
	poly(
		dark,
		flank(-L, 30),
		flank(L, 30),
		flank(L - 10, 19),
		flank(-L + 10, 19),
	);
	const rearBase = -L + (/sedan|coupe/.test(model) ? 44 : 0),
		frontBase = L - (box ? 105 : 81);
	poly(
		paint,
		flank(rearBase, belt),
		flank(rear, H, 73),
		flank(front, H, 73),
		flank(frontBase, belt),
	);
	const win = (x: number, t: number) =>
		flank(x, belt + t * (H - belt), 91 - 18 * t);
	poly(
		glass,
		win(rearBase + 12, 0.08),
		win(rear + 8, 0.91),
		win(front - 3, 0.91),
		win(frontBase - 10, 0.08),
	);
	for (const x of [front - 83, rear + 43]) {
		if (x < rear + 12 || x > front - 15) continue;
		poly(
			dark,
			win(x, 0.06),
			win(x - 6, 0.94),
			win(x + 4, 0.94),
			win(x + 9, 0.06),
		);
		poly(
			"#10142099",
			flank(x, 30),
			flank(x, belt),
			flank(x + 1, belt),
			flank(x + 1, 30),
		);
		poly(
			metal,
			flank(x + 9, belt - 12),
			flank(x + 9, belt - 8),
			flank(x + 28, belt - 8),
			flank(x + 28, belt - 12),
		);
	}
	poly(
		metal,
		flank(rearBase + 7, belt),
		flank(frontBase, belt),
		flank(frontBase, belt + 2),
		flank(rearBase + 7, belt + 2),
	);
	for (const x of [-axle, axle]) wheel(x, side * 92);
	poly(
		paint,
		face(-91, 31),
		face(-91, belt),
		face(91, belt),
		face(91, 31),
		face(77, 20),
		face(-77, 20),
	);
	poly(dark, face(-85, 38), face(85, 38), face(79, 23), face(-79, 23));
	if (end === 1) {
		poly(
			metal,
			face(-60, belt - 9),
			face(60, belt - 9),
			face(42, 49),
			face(-42, 49),
		);
		poly(
			dark,
			face(-57, belt - 10),
			face(57, belt - 10),
			face(40, 52),
			face(-40, 52),
		);
		for (let i = -4; i <= 4; i++)
			poly(
				"#454954",
				face(i * 9, 55),
				face(i * 9, belt - 13),
				face(i * 9 + 2, belt - 13),
				face(i * 9 + 2, 55),
			);
	}
	for (const k of [-1, 1]) {
		const light = (y: number, z: number) => face(k * y, belt - z);
		poly(dark, light(88, 4), light(48, 10), light(54, 26), light(88, 22));
		ctx.save();
		if (p.led && end === 1) {
			ctx.shadowColor = "#86ddff";
			ctx.shadowBlur = 17;
		}
		poly(
			end < 0 ? "#ed2439" : p.led ? "#e0fbff" : "#687582",
			light(86, 7),
			light(52, 12),
			light(56, 22),
			light(86, 19),
		);
		poly(
			end < 0 ? "#ff9988" : p.led ? "#ffffff" : "#b5c0c7",
			light(86, 5),
			light(46, 9),
			light(51, 13),
			light(86, 9),
		);
		ctx.restore();
	}
	poly("#e1e6ea", face(-24, 47), face(24, 47), face(24, 36), face(-24, 36));
	const bottom = end > 0 ? frontBase : rearBase,
		top = end > 0 ? front : rear;
	poly(
		grad(
			48,
			240,
			"#fafaff",
			shade(1.1),
			p.film === "Rose violet" ? "#efaacf" : shade(1.48),
			shade(0.7),
		),
		[bottom, -91, belt],
		[bottom, 91, belt],
		face(91, belt),
		face(-91, belt),
	);
	poly(
		glass,
		[bottom, -91, belt],
		[bottom, 91, belt],
		[top, 73, H],
		[top, -73, H],
	);
	poly(
		"#ffffff22",
		[top, -65, H],
		[top, -33, H],
		[bottom, 36, belt],
		[bottom, 3, belt],
	);
	poly(
		grad(25, 165, "#e6edf4", shade(1.33), shade(0.8)),
		[front, -73, H],
		[front, 73, H],
		[rear, 73, H],
		[rear, -73, H],
	);
	poly(
		dark,
		flank(frontBase - 23, belt + 1),
		flank(frontBase - 30, belt + 14, 112),
		flank(frontBase - 8, belt + 15, 112),
		flank(frontBase - 6, belt + 4, 100),
	);
}

// Each generated sheet has four rows of four views with a narrow gutter.
function studioFrame(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	p: Props,
) {
	const frame = Math.round((((p.angle % 360) + 360) % 360) / 22.5) % 16;
	const w = img.naturalWidth / 4,
		h = img.naturalHeight / 4;
	ctx.drawImage(
		img,
		(frame % 4) * w + 4,
		Math.floor(frame / 4) * h + 4,
		w - 8,
		h - 8,
		0,
		0,
		640,
		360,
	);
	const paint = films[p.film] || colours[p.colour.toLowerCase()];
	const rgb = paint?.match(/[a-f0-9]{2}/gi)?.map((x) => Number.parseInt(x, 16));
	const pixels = ctx.getImageData(0, 0, 1280, 720),
		d = pixels.data;
	for (let i = 0; i < d.length; i += 4) {
		const r = d[i],
			g = d[i + 1],
			b = d[i + 2];
		const y = Math.floor(i / 5120) / 720;
		// Dark blue bodywork has a stronger blue channel than neutral studio surfaces.
		if (rgb && b > r + 6 && b > g + 3 && y < 0.85) {
			const weight = Math.min(1, (b - r - 6) / 13, (b - g - 3) / 7);
			for (let c = 0; c < 3; c++) {
				const shade = g * (0.45 + rgb[c] / 95) + (p.ceramic ? g * 0.18 : 0);
				d[i + c] += weight * (shade - d[i + c]);
			}
		}
	}
	ctx.putImageData(pixels, 0, 0);
}
function sheetUrl(model: string) {
	const key = model.toLowerCase().replace(/[^a-z0-9]/g, "");
	return Object.hasOwn(sheets, key) ? sheets[key].src : undefined;
}
export function hasSheet(model: string) {
	return Boolean(sheetUrl(model));
}
function placeGlow(
	layer: HTMLSpanElement,
	canvas: HTMLCanvasElement,
	points: ReturnType<typeof drawParts>,
) {
	layer.dataset.active = String(Boolean(points?.length));
	if (!points?.length) return;
	const rect = canvas.getBoundingClientRect();
	for (const [i, point] of points.entries()) {
		layer.style.setProperty(
			"--lamp" + i,
			rect.left +
				rect.width * point.x +
				"px " +
				(rect.top + rect.height * point.y) +
				"px",
		);
	}
	if (points.length === 1) layer.style.removeProperty("--lamp1");
}
export function Spin(p: Props) {
	const wheel = usePart(p.wheelImage),
		lamp = usePart(p.lampImage);
	const [sheet, setSheet] = useState<HTMLImageElement>();
	useEffect(() => {
		const url = sheetUrl(p.model);
		if (!url) return;
		const img = new Image();
		img.onload = () => setSheet(img);
		img.src = url;
		return () => {
			img.onload = null;
		};
	}, [p.model]);
	const ambient = useRef<HTMLSpanElement | null>(null);
	const sources = useRef<ReturnType<typeof drawParts>>([]);
	const ref = useRef<HTMLCanvasElement>(null),
		start = useRef<number | null>(null);
	// A native dialog sits above the document, so give each preview its own layer.
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas || !sheet || p.images || !p.led) return;
		const layer = document.createElement("span");
		layer.className = "headlightAmbient";
		layer.setAttribute("aria-hidden", "true");
		(canvas.closest("dialog") ?? document.body).append(layer);
		ambient.current = layer;
		const update = () => placeGlow(layer, canvas, sources.current);
		const observer = new ResizeObserver(update);
		observer.observe(canvas);
		window.addEventListener("scroll", update, true);
		window.addEventListener("resize", update);
		return () => {
			observer.disconnect();
			window.removeEventListener("scroll", update, true);
			window.removeEventListener("resize", update);
			layer.remove();
			ambient.current = null;
		};
	}, [sheet, p.images, p.led]);
	useEffect(() => {
		const ctx = ref.current?.getContext("2d", { willReadFrequently: true });
		if (ctx) {
			ctx.setTransform(2, 0, 0, 2, 0, 0);
			if (p.images) {
				ctx.clearRect(0, 0, 640, 360);
				for (const img of p.images) {
					const scale = Math.min(
						640 / img.naturalWidth,
						360 / img.naturalHeight,
					);
					const w = img.naturalWidth * scale,
						h = img.naturalHeight * scale;
					ctx.drawImage(img, (640 - w) / 2, (360 - h) / 2, w, h);
				}
			} else if (sheet) {
				studioFrame(ctx, sheet, p);
				sources.current = drawParts(
					ctx,
					p.model,
					Math.round((((p.angle % 360) + 360) % 360) / 22.5) % 16,
					wheel,
					lamp,
					p.lightsOn,
				);
				if (ambient.current)
					placeGlow(ambient.current, ctx.canvas, sources.current);
			} else render(ctx, p);
		}
	}, [p, sheet, wheel, lamp]);
	return (
		<canvas
			ref={ref}
			data-view={p.images ? "photos" : sheet ? "sheet" : "diagram"}
			data-wheel={Boolean(wheel)}
			data-lamp={Boolean(lamp)}
			data-angle={p.angle}
			width={1280}
			height={720}
			aria-label={`${p.images ? "Photo" : "Illustrative"} 360° preview of ${p.model}`}
			style={{ width: "100%", touchAction: "pan-y", cursor: "grab" }}
			onPointerDown={(e) => {
				start.current = e.clientX;
				e.currentTarget.setPointerCapture(e.pointerId);
			}}
			onPointerMove={(e) => {
				if (start.current === null) return;
				p.rotate(p.angle + (e.clientX - start.current) * 0.65);
				start.current = e.clientX;
			}}
			onLostPointerCapture={() => {
				start.current = null;
			}}
		/>
	);
}
