import { useState, useEffect, useRef } from "react";
import { AlertOptions } from "./alert-options";
import { Bell } from "lucide-react";
import {
	events,
	channels,
	defaults,
	quoteMessage,
} from "../../../packages/validation/showroom";
import {
	rupees,
	cents,
	type Invoice,
} from "../../../packages/validation/operations";
import { api } from "./studio-api";
import { pdf } from "./document-pdf";

export const headings: Record<string, string> = {
	referrals: "Referral management",
	tasks: "Workshop tasks",
	inbox: "Notifications",
	settings: "Notification settings",
	quotes: "Quotations",
};
export function useData<T>(path: string, interval = 0) {
	const [data, set] = useState<T>(),
		[error, fail] = useState(false),
		[version, reload] = useState(0);
	useEffect(() => {
		let live = true;
		if (version) fail(false);
		const load = () =>
			api("showroom/" + path)
				.then((value) => {
					if (live) {
						set(value);
						fail(false);
					}
				})
				.catch(() => {
					if (live) fail(true);
				});
		load();
		const refreshVisible = () => {
			if (!document.hidden) load();
		};
		if (interval) document.addEventListener("visibilitychange", refreshVisible);
		const timer = interval
			? setInterval(() => {
					if (!document.hidden) load();
				}, interval)
			: undefined;
		return () => {
			live = false;
			clearInterval(timer);
			if (interval)
				document.removeEventListener("visibilitychange", refreshVisible);
		};
	}, [path, interval, version]);
	return {
		data,
		refresh: () => reload((v) => v + 1),
		state: error ? (
			<p role="alert">
				This section is unavailable.{" "}
				<button type="button" onClick={() => reload((v) => v + 1)}>
					Retry
				</button>
			</p>
		) : !data ? (
			<p role="status">Loading…</p>
		) : null,
	};
}
export type Save = (body: object) => Promise<boolean>;
export function useSave(refresh: () => void) {
	const [message, set] = useState(""),
		busy = useRef(false);
	const save: Save = async (body) => {
		if (busy.current) return false;
		busy.current = true;
		set("Saving…");
		try {
			await api("showroom", body);
			set("Saved.");
			refresh();
			return true;
		} catch (e) {
			set(
				String(e) === "Error: 403"
					? "Check permissions and customer communication consent."
					: String(e) === "Error: 409"
						? "This record changed or already exists. Refresh before retrying."
						: "Unable to save. Check the details and retry.",
			);
			return false;
		} finally {
			busy.current = false;
		}
	};
	return { save, feedback: message ? <p role="status">{message}</p> : null };
}
type Notice = {
	id: string;
	event: string;
	job: string;
	body: string;
	created: string;
	seen: boolean;
};
export const stamp = (s: string) =>
	new Date(s).toLocaleString("en-IN", {
		dateStyle: "medium",
		timeStyle: "short",
	});
function noticesLink(n: Notice, admin: boolean) {
	return (
		(admin ? "/admin?section=jobs" : "/staff?section=tasks") + "&job=" + n.job
	);
}
export function Inbox({
	onOpen,
	admin,
	compact = false,
	customer = false,
	alerts = false,
}: {
	admin: boolean;
	compact?: boolean;
	onOpen?: () => void;
	customer?: boolean;
	alerts?: boolean;
}) {
	const { data, state, refresh } = useData<Notice[]>("inbox", 10000);
	const bell = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		if (!compact) return;
		const outside = (e: PointerEvent) => {
			if (bell.current?.open && !bell.current.contains(e.target as Node))
				bell.current.open = false;
		};
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, [compact]);
	const { save, feedback } = useSave(refresh);
	const [category, filter] = useState(""),
		[date, day] = useState(""),
		[unread, only] = useState(false),
		[page, more] = useState(1);
	const items = (data ?? []).filter(
		(n) =>
			(!category || n.event === category) &&
			(!unread || !n.seen) &&
			(!date || new Date(n.created).toLocaleDateString("en-CA") === date),
	);
	const count = data?.filter((n) => !n.seen).length ?? 0;
	const list = (
		<div className="showOps">
			{state}
			{alerts && !compact && !customer && <AlertOptions />}
			<div className="opsLine">
				<strong>{count} unread</strong>
				<button
					type="button"
					disabled={!count}
					onClick={() => save({ action: "read", seen: true })}
				>
					Mark all as read
				</button>
			</div>
			{!compact && (
				<div className="opsLine">
					<select
						aria-label="Category"
						value={category}
						onChange={(e) => filter(e.target.value)}
					>
						<option value="">All categories</option>
						{(customer
							? [
									"Booking confirmed",
									"Completed",
									"Invoice generated",
									"Payment received",
								]
							: events
						).map((e) => (
							<option key={e}>{e}</option>
						))}
					</select>
					<input
						type="date"
						aria-label="Notification date"
						value={date}
						onChange={(e) => day(e.target.value)}
					/>
					<button
						type="button"
						aria-pressed={unread}
						onClick={() => only(!unread)}
					>
						Unread only
					</button>
				</div>
			)}
			{feedback}
			{items.slice(0, compact ? 5 : page * 15).map((n) => (
				<section className="opsCard" key={n.id}>
					<strong className="noticeTitle" data-unread={!n.seen}>
						{n.event}
					</strong>
					<p>{n.body}</p>
					<small>{stamp(n.created)}</small>
					<div className="opsLine">
						{!customer && n.event !== "Removed" && (
							<a
								href={noticesLink(n, admin)}
								onClick={async (e) => {
									e.preventDefault();
									await save({ action: "read", id: n.id, seen: true });
									location.assign(noticesLink(n, admin));
								}}
							>
								View job ↗
							</a>
						)}
						<button
							type="button"
							onClick={() => save({ action: "read", id: n.id, seen: !n.seen })}
						>
							Mark {n.seen ? "unread" : "read"}
						</button>
					</div>
				</section>
			))}
			{data && !items.length && (
				<p>
					{data.length
						? "No matching notifications."
						: "No notifications for this account yet."}
				</p>
			)}
			{!compact && items.length > page * 15 && (
				<button type="button" onClick={() => more(page + 1)}>
					Show more
				</button>
			)}
			{compact && (
				<a href={(admin ? "/admin" : "/staff") + "?section=inbox"}>
					View all notifications ↗
				</a>
			)}
		</div>
	);
	return compact ? (
		<details
			className="noticeBell"
			ref={bell}
			onToggle={(e) => {
				if (e.currentTarget.open) {
					onOpen?.();

					refresh();
				}
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					e.currentTarget.open = false;
					e.currentTarget.querySelector("summary")?.focus();
				}
			}}
		>
			<summary aria-label={"Notifications, " + count + " unread"}>
				<Bell size={18} /> {count || ""}
			</summary>
			{list}
		</details>
	) : (
		list
	);
}
type Job = {
	id: string;
	customer: string;
	service: string;
	vehicle: string;
	complete: boolean;
	lead: string;
	people: { id: string; name: string }[];
};
type Task = {
	worker: string;
	job: string;
	description: string;
	status: string;
	revision: number;
	created: string;
};
export function Tasks({ admin }: { admin: boolean }) {
	const { data, state, refresh } = useData<{
		work: Job[];
		tasks: Task[];
		self: string;
	}>("tasks", 20000);
	const { save, feedback } = useSave(refresh);
	const [target, show] = useState(
		new URLSearchParams(location.search).get("job"),
	);
	const work = data?.work.filter((j) => !target || target === j.id);
	return (
		<div className="showOps">
			{state}
			{feedback}
			{target && (
				<button type="button" onClick={() => show(null)}>
					All jobs
				</button>
			)}
			{work?.length === 0 && <p>No matching assignments.</p>}
			{work?.map((j) => (
				<section className="opsCard taskBlock" key={j.id}>
					<small>
						{j.complete ? "Job completed" : "In progress"} ·{" "}
						<span title={j.id}>Job #{j.id.slice(0, 8)}</span>
					</small>
					<h3>
						{j.customer} · {j.vehicle}
					</h3>
					<p>{j.service}</p>
					{j.people
						.filter((p) => admin || p.id === data?.self)
						.map((p) => {
							const history =
								data?.tasks.filter(
									(t) => t.job === j.id && t.worker === p.id,
								) ?? [];
							const task = history[0],
								status = task?.status ?? "Assigned",
								description = task?.description ?? j.service;
							return (
								<form
									className="opsLine"
									key={p.id + status + task?.revision}
									onSubmit={(e) => {
										e.preventDefault();
										const f = new FormData(e.currentTarget);
										save({
											action: "task",
											job: j.id,
											worker: p.id,
											revision: task?.revision ?? 0,
											status: f.get("status"),
											description: f.get("description") || description,
										});
									}}
								>
									<strong>
										{p.name} · {j.lead === p.id ? "Lead" : "Worker"}
									</strong>
									<span>{status}</span>
									{!j.complete &&
									status !== "Completed" &&
									(admin || status !== "Cancelled") ? (
										<>
											{admin ? (
												<label>
													Task
													<input
														name="description"
														required
														maxLength={3000}
														defaultValue={description}
													/>
												</label>
											) : (
												<span>{description}</span>
											)}
											<label>
												Update status
												<select
													name="status"
													defaultValue={
														admin
															? status
															: status === "Assigned"
																? "In progress"
																: "Completed"
													}
												>
													{(admin
														? [
																"Assigned",
																"In progress",
																"Completed",
																"Cancelled",
															]
														: ["In progress", "Completed"]
													).map((s) => (
														<option key={s}>{s}</option>
													))}
												</select>
											</label>
											<button type="submit">Save task</button>
										</>
									) : (
										<span>{description}</span>
									)}
									{history.length > 0 && (
										<details>
											<summary>History</summary>
											{history.map((h) => (
												<p key={h.revision}>
													{stamp(h.created)} · {h.status} · {h.description}
												</p>
											))}
										</details>
									)}
								</form>
							);
						})}
				</section>
			))}
		</div>
	);
}
type Setting = { via: string[]; template: string };
type Delivery = {
	id: string;
	event: string;
	channel: string;
	actor: string;
	recipient: string;
	quote: string;
	reason: string;
	created: string;
	status: string;
	attempts: number;
	log?: { created: string; status: string; reason: string }[];
};
function ChannelList({
	via,
	allowed = channels,
}: {
	via: string[];
	allowed: readonly string[];
}) {
	return (
		<div className="opsLine">
			{channels.map((k) => (
				<label key={k}>
					<input
						type="checkbox"
						name="via"
						value={k}
						disabled={!allowed.includes(k)}
						defaultChecked={via.includes(k)}
					/>
					{k}
				</label>
			))}
		</div>
	);
}
function History({ rows, save }: { rows: Delivery[]; save?: Save }) {
	return (
		<details>
			<summary>Delivery history ({rows.length})</summary>
			{rows.map((r) => (
				<section className="opsCard" key={r.id}>
					<strong>
						{r.channel} · {r.status}
					</strong>
					<p>
						{stamp(r.created)} · {r.event ?? "Quotation"} · {r.attempts}{" "}
						attempts
					</p>
					<p>
						Recipient {r.recipient} · Sender {r.actor}
					</p>
					{r.reason && <p>{r.reason}</p>}
					{r.log?.map((a) => (
						<p key={a.created}>
							{stamp(a.created)} · {a.status} {a.reason}
						</p>
					))}
					{save && !r.quote && r.status === "Failed" && (
						<button
							type="button"
							onClick={() => save({ action: "retry", id: r.id })}
						>
							Retry
						</button>
					)}
				</section>
			))}
		</details>
	);
}
const routing = [
	[
		"assignmentPush",
		"Device alerts for assigned work",
		"Only the assigned staff member’s registered devices.",
	],
	[
		"assignmentEmail",
		"Email for assigned work",
		"Only the assigned staff member, including reassignment.",
	],
	[
		"completionEmail",
		"Email for completed tasks",
		"Administrators in this branch.",
	],
	[
		"accountEmail",
		"Email for new accounts",
		"One welcome email to the new staff member or customer. No password is sent.",
	],
] as const;
type DeliveryPolicy = Record<(typeof routing)[number][0], boolean>;
export function Settings({ alerts = false }: { alerts?: boolean }) {
	const { data, state, refresh } = useData<{
		demoOnly?: boolean;
		browserPush?: boolean;
		policy: DeliveryPolicy;
		settings: { subject: string; data: Setting }[];
		deliveries: Delivery[];
	}>("settings");
	const { save, feedback } = useSave(refresh);
	return (
		<div className="showOps">
			{state}
			{feedback}
			{alerts ? (
				<>
					<p>
						Website notifications stay in each person’s inbox. Leave all options
						off for website-only updates.
					</p>
					{data && (
						<form
							className="opsCard"
							onSubmit={(e) => {
								e.preventDefault();
								const f = new FormData(e.currentTarget);
								save({
									action: "deliveryPolicy",
									policy: Object.fromEntries(
										routing.map(([key]) => [key, f.has(key)]),
									),
								});
							}}
						>
							<h3>Delivery options</h3>
							{data.demoOnly && (
								<p role="note">
									{data.browserPush
										? "Device alerts send real assignment notifications to staff who opt in. Email stays in demo mode."
										: "Demo mode · Website notifications are active. Emails and device alerts are off."}
								</p>
							)}
							{routing.map(([key, label, detail]) => (
								<div key={key}>
									<label
										style={{
											display: "flex",
											gap: 10,
											alignItems: "center",
											minHeight: 44,
										}}
									>
										<input
											type="checkbox"
											name={key}
											defaultChecked={data.policy[key]}
											style={{ width: 20, height: 20, flexShrink: 0 }}
										/>
										{label}
									</label>
									<small>{detail}</small>
								</div>
							))}
							<p>
								Device alerts need browser permission. Team email requires a
								verified address. SMS and WhatsApp are off.
							</p>
							<button type="submit">Save delivery options</button>
						</form>
					)}
				</>
			) : (
				<p>
					Website notifications stay enabled. External delivery is in test mode.
				</p>
			)}
			<details>
				<summary>Template fields</summary>
				<p>
					{
						"{{showroom_name}} {{vehicle_name}} {{customer_name}} {{service_name}} · Jobs: {{job_id}} {{staff_name}} {{status}} · Quotes: {{quotation_id}} {{quotation_amount}} {{secure_link}} {{showroom_contact}}"
					}
				</p>
			</details>
			{data && (
				<>
					<History rows={data.deliveries} save={save} />
					<div className="opsGrid">
						{events.map((event) => {
							const s =
								data.settings.find((x) => x.subject === event)?.data ??
								defaults(event);
							return (
								<form
									className="opsCard"
									key={event}
									onSubmit={(e) => {
										e.preventDefault();
										const f = new FormData(e.currentTarget);
										save({
											action: "settings",
											event,
											via:
												alerts && event !== "Quotation" ? [] : f.getAll("via"),
											template: f.get("template"),
										});
									}}
								>
									<h3>{event}</h3>
									{(!alerts || event === "Quotation") && (
										<ChannelList via={s.via} allowed={channels} />
									)}
									<label>
										Website message template
										<textarea
											name="template"
											maxLength={1000}
											placeholder="Use default message"
											defaultValue={s.template}
										/>
									</label>
									<button type="submit">Save settings</button>
								</form>
							);
						})}
					</div>
				</>
			)}
		</div>
	);
}
type QuoteData = {
	showroom: string;
	contact: string;
	vehicle: string;
	lines: Invoice["lines"];
	total: string;
	customer: string;
};
type Quote = {
	id: string;
	created: string;
	expires: string;
	revoked: boolean;
	data: QuoteData;
};
type QuotesData = {
	quotes: Quote[];
	history: Delivery[];
	settings: Setting;
	consent: string[];
};
function Preview({
	q,
	settings,
	save,
}: {
	q: Quote;
	settings: Setting;
	save: Save;
}) {
	const [sent, setSent] = useState(false);
	const [draft, manual] = useState(""),
		[warning, report] = useState("");
	const key = useRef(crypto.randomUUID());
	const message = quoteMessage(
		q.data,
		q.id,
		settings.template,
		location.origin,
	);
	return (
		<form
			className="opsCard"
			onSubmit={async (e) => {
				e.preventDefault();
				const via = new FormData(e.currentTarget).getAll("via");
				if (!via.length) {
					report("Select at least one channel.");
					return;
				}
				report("");

				if (await save({ action: "send", id: q.id, request: key.current, via }))
					setSent(true);
			}}
		>
			{warning && <p role="alert">{warning}</p>}
			<p style={{ whiteSpace: "pre-wrap" }}>{message}</p>
			<ChannelList via={[]} allowed={settings.via} />
			<p>
				Test mode · Only consented channels with contact details can be queued.
				No external delivery.
			</p>
			<button type="submit" disabled={sent || !settings.via.length}>
				{sent
					? "Queued"
					: settings.via.length
						? "Confirm & send"
						: "No channels enabled"}
			</button>
			{settings.via.includes("WhatsApp") &&
				(draft ? (
					<a href={draft} target="_blank" rel="noreferrer">
						Open WhatsApp with customer details ↗
					</a>
				) : (
					<button
						type="button"
						onClick={async () => {
							try {
								const result = await api("showroom", {
									action: "manual",
									id: q.id,
									request: crypto.randomUUID(),
								});
								manual(result.url);
								report("");
							} catch {
								report(
									"Check consent and WhatsApp number including country code.",
								);
							}
						}}
					>
						Prepare manual WhatsApp draft
					</button>
				))}
		</form>
	);
}
export function Quotes({ customer = false }: { customer?: boolean }) {
	const { data, state, refresh } = useData<QuotesData>("quotes");
	const { save, feedback } = useSave(refresh);
	const [target, select] = useState(
		new URLSearchParams(location.search).get("quote"),
	);
	const [query, search] = useState("");
	const list = data?.quotes.filter(
		(q) =>
			(!target || q.id === target) &&
			[q.id, q.data.customer, q.data.vehicle]
				.join(" ")
				.toLowerCase()
				.includes(query.trim().toLowerCase()),
	);
	return (
		<div className="showOps">
			{state}
			{feedback}
			{target && (
				<button type="button" onClick={() => select(null)}>
					All quotations
				</button>
			)}
			{customer && data && (
				<form
					className="opsCard"
					onSubmit={(e) => {
						e.preventDefault();
						save({
							action: "consent",
							via: new FormData(e.currentTarget).getAll("via"),
						});
					}}
				>
					<h3>Quotation communication preferences</h3>
					<p>
						Allow the showroom to share your quotations through selected
						channels. Clear a channel to withdraw consent.
					</p>
					<ChannelList via={data.consent} allowed={channels} />
					<button type="submit">Save preferences</button>
				</form>
			)}
			{!target && !!data?.quotes.length && (
				<div className="quoteSearch">
					<input
						type="search"
						aria-label="Search quotations"
						placeholder="Find by name, vehicle or quote number"
						value={query}
						onChange={(e) => search(e.target.value)}
					/>
					<span className="quoteCount">
						{list?.length} {list?.length === 1 ? "quotation" : "quotations"}
					</span>
				</div>
			)}
			{list?.length === 0 && (
				<p>{query ? "No matching quotations." : "No available quotations."}</p>
			)}
			{list?.map((q) => (
				<section key={q.id} className="opsCard quoteBlock">
					<div className="quoteHeader">
						<div>
							<h3>{q.data.customer}</h3>
							<p>{q.data.vehicle}</p>
						</div>
						<div className="quoteTotal">
							<strong>{rupees(cents(q.data.total))}</strong>
							<p>
								{q.revoked
									? "Revoked"
									: (new Date(q.expires) > new Date()
											? "Expires "
											: "Expired ") + stamp(q.expires)}
							</p>
						</div>
					</div>
					<div className="quoteItems">
						{q.data.lines.map((l) => (
							<p key={l.name}>
								<span>
									{l.name} × {l.quantity}
								</span>
								<span>{rupees(cents(l.price) * BigInt(l.quantity))}</span>
							</p>
						))}
					</div>
					<small title={q.id}>
						Quote #{q.id.slice(0, 8)} · {stamp(q.created)}
					</small>
					<div className="quoteControls">
						<button
							type="button"
							onClick={() =>
								pdf(
									{
										kind: "configuration",
										quote: { id: q.id, ...q.data },
										day: q.created.slice(0, 10),
										vehicle: q.data.vehicle,
										lines: q.data.lines,
									},
									[],
								)
							}
						>
							Download quotation PDF
						</button>
						{!customer && (
							<>
								<History
									rows={data?.history.filter((h) => h.quote === q.id) ?? []}
								/>
								{!q.revoked && new Date(q.expires) > new Date() && (
									<>
										<details>
											<summary>Preview & send</summary>
											<Preview
												q={q}
												settings={data?.settings ?? defaults("Quotation")}
												save={save}
											/>
										</details>
										<button
											className="revokeQuote"
											type="button"
											onClick={() => {
												if (
													confirm("Revoke customer access to this quotation?")
												)
													save({ action: "revoke", id: q.id });
											}}
										>
											Revoke access
										</button>
									</>
								)}
							</>
						)}
					</div>
				</section>
			))}
		</div>
	);
}
export function MakeQuote({
	customer,
	vehicle,
	vehicleId,
	lines,
}: {
	customer: string;
	vehicle: string;
	vehicleId: string;
	lines: (Invoice["lines"][number] & { id: string })[];
}) {
	const { data, state } = useData<QuotesData>("quotes");
	const [saved, set] = useState(""),
		[preview, open] = useState(false);
	const { save, feedback } = useSave(() => {});
	async function generate(send: boolean) {
		const id = crypto.randomUUID();
		if (
			await save({ action: "quote", customer, vehicle, vehicleId, lines, id })
		) {
			set(id);
			open(send);
		}
	}
	return (
		<div className="showOps">
			{state}
			{feedback}
			{saved ? (
				<>
					<strong>Quotation saved · {saved}</strong>
					<p>View in Quotations to download or resend.</p>
					{preview && <SavedPreview id={saved} />}
				</>
			) : (
				<div className="opsLine">
					<button type="button" onClick={() => generate(false)}>
						Generate without notification
					</button>
					{data && (
						<button type="button" onClick={() => generate(true)}>
							Generate & send notification
						</button>
					)}
					<p>Creates a quotation only. Preview and confirm before sending.</p>
				</div>
			)}
		</div>
	);
}
function SavedPreview({ id }: { id: string }) {
	const { data, state } = useData<QuotesData>("quotes");
	const { save, feedback } = useSave(() => {});
	const q = data?.quotes.find((q) => q.id === id);
	return (
		<>
			{state}
			{feedback}
			{q && data && <Preview q={q} settings={data.settings} save={save} />}
		</>
	);
}
