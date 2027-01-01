import { studioName, brandImage } from "./studio-name";
import {
	rupees,
	cents,
	paid,
	totalBill,
	type Entry,
} from "../../../packages/validation/operations";
import { download } from "./reports";
export type DocumentEntry = Extract<Entry, { kind: "invoice" | "payslip" }>;
export function documentText(e: DocumentEntry, entries: Entry[]) {
	const s = e.snapshot;
	const lines = [
		studioName(s?.showroom),
		s?.businessAddress || "",
		s?.businessPhone || "",
		e.kind === "invoice"
			? `${e.taxType} invoice · ${e.number}`
			: `Payslip · ${e.month}`,
		e.day,
		"",
		s?.name || "",
		s?.code || "",
		s?.email || "",
		s?.mobile || "",
		s?.address || "",
		s?.gstin ? `GSTIN ${s.gstin}` : "",
		"",
	];
	if (e.kind === "invoice") {
		const total = totalBill(e.lines),
			received = paid(entries, e.id);
		lines.push(
			e.vehicle,
			"",
			...e.lines.flatMap((l, i) => [
				`${i + 1}. ${l.name}   ${l.category}`,
				`${l.quantity} × ${rupees(cents(l.price))}    Tax ${rupees(cents(l.tax))}    Total ${rupees(BigInt(l.quantity) * cents(l.price) + cents(l.tax))}`,
				l.warranty,
			]),
			"",
			`Total billed  ${rupees(total)}`,
			`Paid  ${rupees(received)}`,
			`Outstanding  ${rupees(total - received)}`,
			"",
			...entries.flatMap((p) =>
				p.kind === "payment" && p.reference === e.id
					? [`${p.day}  ${p.method}  ${rupees(cents(p.amount))}  ${p.receipt}`]
					: [],
			),
			e.notes,
		);
	} else if (e.pay)
		lines.push(
			...Object.entries(e.pay).map(([k, v]) => `${k}  ${rupees(cents(v))}`),
			`Net pay  ${rupees(cents(e.total || "0"))}`,
			entries.some((p) => p.kind === "paid" && p.reference === e.id)
				? "Paid"
				: "Payment pending",
		);
	return lines.filter(Boolean).join("\n");
}
// Rasterize with browser fonts so regional scripts and rupee symbols survive PDF export.
type Configuration = {
	kind: "configuration";
	quote?: { id: string; showroom: string; contact: string; customer: string };
	vehicle: string;
	day: string;
	lines: Extract<Entry, { kind: "invoice" }>["lines"];
};
export function pdf(
	e: DocumentEntry | Configuration,
	entries: Entry[],
	preview = false,
) {
	const file = pdfFile(e, entries);
	if (!preview) return download(file.name, file);
	const url = URL.createObjectURL(file);
	window.open(url, "_blank", "noopener,noreferrer");
	window.setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export function pdfFile(e: DocumentEntry | Configuration, entries: Entry[]) {
	const canvas = document.createElement("canvas");
	canvas.width = 1240;
	canvas.height = 1754;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw Error("Canvas unavailable");
	const pages: string[] = [];
	let y = 0;
	function start() {
		if (!ctx) return;
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, 1240, 1754);
		ctx.fillStyle = "#16191d";
		ctx.fillRect(0, 0, 1240, 136);
		ctx.fillStyle = "#ff832c";
		ctx.font = "bold 44px sans-serif";
		const logo = brandImage();
		let x = 70;
		if (logo) {
			const scale = Math.min(140 / logo.naturalWidth, 88 / logo.naturalHeight);
			const w = logo.naturalWidth * scale,
				h = logo.naturalHeight * scale;
			ctx.drawImage(logo, x, (136 - h) / 2, w, h);
			x += w + 20;
		}
		ctx.fillText(
			e.kind === "configuration" && e.quote ? e.quote.showroom : studioName(),
			x,
			86,
			630 - x,
		);
		ctx.fillStyle = "#202428";
		ctx.font = "26px sans-serif";
		ctx.fillText(`Page ${pages.length + 1}`, 1020, 1690);
		y = 210;
	}
	function finish() {
		pages.push(atob(canvas.toDataURL("image/jpeg", 0.94).split(",")[1]));
	}
	start();
	function line(s: string) {
		if (!ctx) return;
		if (y > 1600) {
			finish();
			start();
		}
		ctx.fillText(s, 70, y);
		y += 40;
	}
	if (e.kind === "payslip") {
		for (const raw of documentText(e, entries).split("\n")) {
			let part = "";
			for (const ch of raw) {
				if (ctx.measureText(part + ch).width > 1090) {
					line(part);
					part = "";
				}
				part += ch;
			}
			line(part);
		}
	} else {
		const g = ctx,
			invoice = e.kind === "invoice" ? e : null;
		const ink = "#171f2b",
			muted = "#526176";
		const total = totalBill(e.lines),
			received = invoice ? paid(entries, invoice.id) : BigInt(0);
		function text(
			value: string,
			x: number,
			top: number,
			width: number,
			size = 24,
			bold = false,
			color = ink,
			right = false,
		) {
			g.fillStyle = color;
			g.font = (bold ? "bold " : "") + size + "px sans-serif";
			g.textAlign = right ? "right" : "left";
			g.fillText(value, x, top, width);
			g.textAlign = "left";
		}
		function box(top: number, height: number, color: string) {
			g.fillStyle = color;
			g.fillRect(70, top, 1100, height);
		}
		function wrap(value: string, width: number, size: number) {
			g.font = size + "px sans-serif";
			const result: string[] = [];
			let row = "";
			for (const token of value.split(/(\s+)/)) {
				if (g.measureText(row + token).width > width && row) {
					result.push(row.trim());
					row = "";
				}
				for (const ch of token) {
					if (g.measureText(row + ch).width > width) {
						result.push(row);
						row = "";
					}
					row += ch;
				}
			}
			if (row.trim()) result.push(row.trim());
			return result;
		}
		const footer = invoice ? invoice.number : e.vehicle;
		function heading() {
			text(
				invoice ? "INVOICE" : "VEHICLE CONFIGURATION",
				1170,
				85,
				550,
				29,
				true,
				"#ffffff",
				true,
			);
			box(136, 6, "#ff832c");
			box(1645, 2, "#dce2eb");
			text(footer, 70, 1690, 840, 21, false, muted);
			y = 210;
		}
		function columns() {
			box(y - 34, 52, "#eef2f6");
			for (const [label, x] of [
				["QTY", 632],
				["UNIT PRICE", 825],
				[invoice ? "TAX" : "", 965],
				["AMOUNT", 1150],
			] as const)
				text(label, x, y, 155, 18, true, muted, true);
			text("PRODUCT / SERVICE", 90, y, 450, 18, true, muted);
			y += 62;
		}
		function space(height: number, table = false) {
			if (y + height > 1615) {
				finish();
				start();
				heading();
				if (table) columns();
			}
		}
		function paragraph(value: string, size = 23) {
			for (const part of wrap(value, 1080, size)) {
				space(35);
				text(part, 70, y, 1100, size, false, muted);
				y += 34;
			}
		}
		heading();
		text(
			invoice ? invoice.taxType + " invoice" : "Configuration estimate",
			70,
			y,
			740,
			42,
			true,
		);
		text(e.day, 1170, y, 300, 26, true, ink, true);
		y += 50;
		if (e.kind === "configuration" && e.quote) {
			paragraph("Quotation " + e.quote.id);
			paragraph(
				[e.quote.customer, e.quote.contact].filter(Boolean).join(" · "),
			);
		}
		if (invoice) {
			const s = invoice.snapshot;
			paragraph(
				[studioName(s?.showroom), s?.businessAddress, s?.businessPhone]
					.filter(Boolean)
					.join("  ·  "),
			);
			paragraph("Invoice no. " + invoice.number);
			y += 16;
			paragraph(
				["Bill to", s?.name, s?.code, s?.mobile, s?.email]
					.filter(Boolean)
					.join("  ·  "),
			);
			paragraph(
				[s?.address, s?.gstin && "GSTIN " + s.gstin]
					.filter(Boolean)
					.join("  ·  "),
			);
		}
		y += 20;
		space(180);
		text("VEHICLE", 70, y, 300, 19, true, muted);
		y += 40;
		paragraph(e.vehicle, 30);
		y += 42;
		space(130);
		columns();
		for (const [index, l] of e.lines.entries()) {
			const title = wrap(index + 1 + ". " + l.name, 465, 25);
			const details = wrap(
				[l.category, l.warranty].filter(Boolean).join(" · "),
				465,
				21,
			);
			space(Math.min(1200, 40 + title.length * 33 + details.length * 28), true);
			const unit = cents(l.price),
				tax = cents(l.tax);
			text(String(l.quantity), 632, y, 70, 22, false, ink, true);
			text(rupees(unit), 825, y, 181, 22, false, ink, true);
			if (invoice) text(rupees(tax), 965, y, 130, 21, false, muted, true);
			text(
				rupees(unit * BigInt(l.quantity) + tax),
				1150,
				y,
				175,
				23,
				true,
				ink,
				true,
			);
			for (const part of title) {
				space(33, true);
				text(part, 90, y, 465, 25, true);
				y += 33;
			}
			for (const part of details) {
				space(28, true);
				text(part, 90, y, 465, 21, false, muted);
				y += 28;
			}
			box(y - 6, 2, "#e0e5ec");
			y += 36;
		}
		space(220);
		if (invoice) {
			const tax = e.lines.reduce((n, l) => n + cents(l.tax), BigInt(0));
			for (const [label, amount] of [
				["Subtotal", total - tax],
				["Tax", tax],
				["Invoice total", total],
				["Received", received],
			] as const) {
				text(label, 715, y, 200, 23, false, muted);
				text(rupees(amount), 1150, y, 255, 23, true, ink, true);
				y += 39;
			}
		}
		box(y - 27, 68, ink);
		text(
			invoice
				? received === total
					? "PAID"
					: received > BigInt(0)
						? "PARTIALLY PAID"
						: "UNPAID"
				: "ESTIMATE",
			90,
			y + 16,
			370,
			23,
			true,
			"#ff9b52",
		);
		text(
			invoice ? "Balance due" : "Estimated total",
			650,
			y + 16,
			235,
			25,
			true,
			"white",
		);
		text(rupees(total - received), 1150, y + 16, 265, 30, true, "white", true);
		y += 96;
		if (invoice) {
			for (const p of entries)
				if (p.kind === "payment" && p.reference === invoice.id)
					paragraph(
						[p.day, p.method, rupees(cents(p.amount)), p.receipt]
							.filter(Boolean)
							.join(" · "),
					);
			if (invoice.notes) paragraph(invoice.notes);
		} else
			paragraph(
				"Includes listed installation charges. Confirm final pricing, fitment and availability with the studio before ordering.",
			);
	}
	finish();
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`,
	];
	pages.forEach((bytes, i) => {
		const n = 3 + i * 3;
		const draw = "q 595 0 0 842 0 0 cm /Img Do Q";
		objects.push(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`,
			`<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n${bytes}\nendstream`,
			`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
		);
	});
	let out = "%PDF-1.4\n",
		xref = "0000000000 65535 f \n";
	objects.forEach((obj, i) => {
		xref += `${String(out.length).padStart(10, "0")} 00000 n \n`;
		out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
	});
	out += `xref\n0 ${objects.length + 1}\n${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
	return new File(
		[Uint8Array.from(out, (c) => c.charCodeAt(0))],
		`${e.kind}-${e.kind === "invoice" ? e.number : e.kind === "configuration" ? e.day : e.month}.pdf`,
		{ type: "application/pdf" },
	);
}
