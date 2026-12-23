import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { z } from "zod";
import { publicScope } from "./operations";

type Actor = {
	org: string;
	branch: string;
	id: string;
	role: string;
	permissions: string[];
	name: string;
	email: string;
};
const id = z.uuid();
const moderation = z.strictObject({
	invoice: id,
	placement: z.enum(["private", "home", "reviews", "both"]),
});
// Accept only bounded, metadata-free JPEG scans such as the browser canvas export.
function jpeg(b: Buffer) {
	if (
		b.length > 66000 ||
		b.readUInt16BE(0) !== 0xffd8 ||
		b.readUInt16BE(b.length - 2) !== 0xffd9
	)
		return false;
	let frame = false;
	for (let at = 2; at + 4 < b.length; ) {
		if (b[at] !== 255) return false;
		const marker = b[at + 1],
			size = b.readUInt16BE(at + 2);
		if (size < 2 || at + size + 2 >= b.length) return false;
		if (marker === 0xc0 || marker === 0xc2) {
			if (size < 11) return false;
			const h = b.readUInt16BE(at + 5),
				w = b.readUInt16BE(at + 7);
			if (!w || !h || w > 900 || h > 900) return false;
			frame = true;
		}
		if (marker === 0xda) return frame && size >= 6 && at + size + 4 < b.length;
		if (marker === 0xe1 || marker === 0xfe) return false;
		at += size + 2;
	}
	return false;
}
const media = z.strictObject({
	kind: z.enum(["Photo", "Before", "After", "Video"]),
	data: z.string().max(4000000).base64(),
});
export const submission = z
	.strictObject({
		invoice: id,
		displayName: z.string().trim().min(1).max(48),
		rating: z.int().min(1).max(5),
		description: z.string().trim().min(1).max(2000),
		media: z.array(media).max(4),
	})
	.refine(({ media }) => {
		let total = 0;
		return media.every(({ kind, data }) => {
			const b = Buffer.from(data, "base64");
			total += b.length;
			if (total > 3000000 || b.length < 32) return false;
			if (kind !== "Video") return jpeg(b);
			if (
				b.includes("location.ISO6709") ||
				b.includes(Buffer.from([0xa9, 0x78, 0x79, 0x7a]))
			)
				return false;
			if (
				b.toString("ascii", 4, 8) !== "ftyp" ||
				!["isom", "iso2", "mp41", "mp42", "avc1"].includes(
					b.toString("ascii", 8, 12),
				)
			)
				return false;
			let movie = false,
				body = false;
			for (let offset = 0; offset < b.length; ) {
				if (offset + 8 > b.length) return false;
				const size = b.readUInt32BE(offset),
					tag = b.toString("latin1", offset + 4, offset + 8);
				if (size < 8 || offset + size > b.length) return false;
				if (tag === "moov")
					movie =
						size > 32 && b.subarray(offset, offset + size).includes("vide");
				if (tag === "mdat") body = size > 16;
				offset += size;
			}
			return movie && body;
		});
	});

// The immutable record chain supplies customer, service and assignments on every read.
const jobs = ` from identity_service.record i
join identity_service.record j on j.org=i.org and j.branch=i.branch and j.id=i.reference and j.kind='job' and j.person=i.person
left join identity_service.current_team t on t.org=j.org and t.branch=j.branch and t.job=j.id
join identity_service.record done on done.org=j.org and done.branch=j.branch and done.kind='complete' and done.reference=j.id
join identity_service.customer a on a.id=i.person and a.org=i.org and a.branch=i.branch `;
const link =
	" identity_service.review r on r.org=i.org and r.branch=i.branch and r.invoice=i.id ";
const service = "coalesce(nullif(j.data->>'service',''), 'Vehicle service')";
export async function details(c: PoolClient, u: Actor) {
	if (u.role !== "Customer") throw new ForbiddenException();
	const p = (
		await c.query(
			"select data from identity_service.profile where org=$1 and branch=$2 and person=$3",
			[u.org, u.branch, u.id],
		)
	).rows[0]?.data;
	return {
		name: u.name,
		email: u.email,
		mobile: p?.mobile,
		address: p?.address,
		vehicles: p?.vehicles ?? [],
	};
}
export async function list(c: PoolClient, u: Actor) {
	const own = u.role === "Customer",
		admin = !own && u.permissions.includes("accounts.manage");
	const staff = `(select string_agg(e.name,', ') from membership m join employee e on e.id=m.employee_id where m.org=i.org and m.branch=i.branch and (m.id::text in (j.data->>'lead',j.data->>'assistant') or m.id=any(t.workers)))`;
	return (
		await c.query(
			`select i.id as invoice,i.data->>'number' as number,i.day::text as day,j.id as job,j.day::text as "jobDay",${service} as service,
 r.id,r.display_name as name,r.rating,r.description,r.placement,r.created,jsonb_array_length(r.media) as attachments
 ${admin ? ",a.name as customer,i.data->>'vehicle' as vehicle,i.data->>'total' as total," + staff + " as staff" : ""}
 ${jobs} ${own ? "left" : ""} join ${link} where i.kind='invoice' and i.org=$1 and i.branch=$2
 ${own ? "and i.person=$3" : admin ? "" : "and (j.data->>'lead'=$3 or j.data->>'assistant'=$3 or $3::text=any(t.workers::text[]))"} order by i.day desc,i.created desc`,
			admin ? [u.org, u.branch] : [u.org, u.branch, u.id],
		)
	).rows;
}
export async function change(
	c: PoolClient,
	u: Actor,
	input: unknown,
	approve: boolean,
) {
	let invoice: string, action: string;
	if (approve) {
		if (u.role === "Customer" || !u.permissions.includes("accounts.manage"))
			throw new ForbiddenException();
		const d = moderation.safeParse(input);
		if (!d.success) throw new BadRequestException();
		invoice = d.data.invoice;
		action = d.data.placement;
		const saved = await c.query(
			"update identity_service.review set placement=$4 where org=$1 and branch=$2 and invoice=$3 and (rating>=3 or $4='private')",
			[u.org, u.branch, invoice, action],
		);
		if (!saved.rowCount) throw new ForbiddenException();
	} else {
		if (u.role !== "Customer") throw new ForbiddenException();
		const d = submission.safeParse(input);
		if (!d.success) throw new BadRequestException();
		invoice = d.data.invoice;
		action = "submitted";
		const saved = await c.query(
			`insert into identity_service.review(org,branch,invoice,rating,display_name,description,media)
 select i.org,i.branch,i.id,$5,$6,$7,$8::jsonb ${jobs}
 where i.kind='invoice' and i.org=$1 and i.branch=$2 and i.person=$3 and i.id=$4 on conflict do nothing`,
			[
				u.org,
				u.branch,
				u.id,
				invoice,
				d.data.rating,
				d.data.displayName,
				d.data.description,
				JSON.stringify(d.data.media),
			],
		);
		if (!saved.rowCount) throw new ConflictException();
	}
	await c.query(
		"insert into identity_service.review_event(org,branch,invoice,actor,action) values($1,$2,$3,$4,$5)",
		[u.org, u.branch, invoice, u.id, action],
	);
	return { ok: true };
}
export async function published(c: PoolClient, page: "home" | "reviews") {
	if (!(await publicScope(c))) return [];
	return (
		await c.query(
			`select r.id,r.display_name as name,r.rating,r.description,${service} as service,jsonb_array_length(r.media) as attachments ${jobs} join ${link}
 where i.kind='invoice' and r.rating>=3 and r.placement in ($1,'both') order by r.created desc`,
			[page],
		)
	).rows;
}

export async function attachments(c: PoolClient, input: unknown, u?: Actor) {
	const d = z.strictObject({ id }).safeParse(input);
	if (!d.success) throw new BadRequestException();
	if (!u && !(await publicScope(c))) throw new ForbiddenException();
	const clause = !u
		? "r.rating>=3 and r.placement<>'private'"
		: u.role === "Customer"
			? "i.person=$2"
			: u.permissions.includes("accounts.manage")
				? "true"
				: "(j.data->>'lead'=$2 or j.data->>'assistant'=$2 or $2::text=any(t.workers::text[]))";
	const row = await c.query(
		`select r.media ${jobs} join ${link} where i.kind='invoice' and r.id=$1 and ${clause}`,
		u && clause !== "true" ? [d.data.id, u.id] : [d.data.id],
	);
	if (!row.rowCount) throw new ForbiddenException();
	return row.rows[0].media;
}
